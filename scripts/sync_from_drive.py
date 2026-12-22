#!/usr/bin/env python3
"""Synchronise le dernier export lorcery_collection (N).csv depuis Google Drive."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
from pathlib import Path

DEFAULT_FOLDER_ID = "192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA"
EXPORT_RE = re.compile(r"^lorcery_collection\s*\((\d+)\)\.csv$", re.IGNORECASE)
SCOPES = ["https://www.googleapis.com/auth/drive.readonly"]
CSV_PATH = Path("lorcery_collection.csv")
META_PATH = Path("meta.json")


def compute_stats(csv_bytes: bytes) -> dict[str, int]:
    """Calcule le nombre de lignes uniques et de copies physiques (NF / Foil)."""
    text = csv_bytes.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    unique_rows = 0
    total_copies = 0
    normal_copies = 0
    foil_copies = 0

    for row in reader:
        if not any((v or "").strip() for v in row.values()):
            continue
        unique_rows += 1
        try:
            count = int((row.get("Count") or "0").strip())
        except ValueError:
            count = 0
        total_copies += count
        variant = (row.get("Variant") or "").strip().lower()
        if variant == "foil":
            foil_copies += count
        else:
            normal_copies += count

    return {
        "unique_rows": unique_rows,
        "total_copies": total_copies,
        "normal_copies": normal_copies,
        "foil_copies": foil_copies,
    }


def format_signed(value: int) -> str:
    return f"+{value}" if value >= 0 else str(value)


def extract_prev_export_num(meta: dict) -> int | None:
    label = str(meta.get("exportLabel") or "")
    match = re.search(r"#(\d+)", label)
    return int(match.group(1)) if match else None


def find_latest_export(service, folder_id: str) -> dict | None:
    query = (
        f"'{folder_id}' in parents "
        "and trashed = false "
        "and mimeType = 'text/csv' "
        "and name contains 'lorcery_collection'"
    )
    files: list[dict] = []
    page_token = None
    while True:
        resp = (
            service.files()
            .list(
                q=query,
                fields="nextPageToken, files(id, name, modifiedTime)",
                pageSize=100,
                pageToken=page_token,
            )
            .execute()
        )
        files.extend(resp.get("files", []))
        page_token = resp.get("nextPageToken")
        if not page_token:
            break

    candidates: list[tuple[int, str, dict]] = []
    for f in files:
        match = EXPORT_RE.match(f["name"].strip())
        if match:
            export_num = int(match.group(1))
            candidates.append((export_num, f.get("modifiedTime", ""), f))

    if not candidates:
        return None

    # Plus grand numéro d'export, puis modifiedTime le plus récent en cas de doublon
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    export_num, _, chosen = candidates[0]
    chosen["exportNum"] = export_num
    return chosen


def download_file(service, file_id: str) -> bytes:
    from googleapiclient.http import MediaIoBaseDownload

    buf = io.BytesIO()
    request = service.files().get_media(fileId=file_id)
    downloader = MediaIoBaseDownload(buf, request)
    done = False
    while not done:
        _, done = downloader.next_chunk()
    return buf.getvalue()


def main() -> int:
    sa_key_raw = os.environ.get("GDRIVE_SA_KEY", "").strip()
    if not sa_key_raw:
        print(
            "::warning::Secret GitHub GDRIVE_SA_KEY non configuré — "
            "synchronisation Google Drive ignorée (voir MISE_A_JOUR_AUTO.md Option 1)."
        )
        return 0

    folder_id = os.environ.get("GDRIVE_FOLDER_ID", DEFAULT_FOLDER_ID).strip() or DEFAULT_FOLDER_ID
    from google.oauth2 import service_account
    from googleapiclient.discovery import build

    sa_info = json.loads(sa_key_raw)
    creds = service_account.Credentials.from_service_account_info(sa_info, scopes=SCOPES)
    service = build("drive", "v3", credentials=creds, cache_discovery=False)

    latest = find_latest_export(service, folder_id)
    if not latest:
        print(f"Aucun fichier lorcery_collection (N).csv trouvé dans le dossier {folder_id}.")
        return 0

    export_num = latest["exportNum"]
    print(f"Dernier export trouvé : {latest['name']} (modifiedTime={latest.get('modifiedTime')})")

    new_bytes = download_file(service, latest["id"])
    new_hash = hashlib.sha256(new_bytes).hexdigest()

    old_bytes = CSV_PATH.read_bytes() if CSV_PATH.exists() else b""
    old_hash = hashlib.sha256(old_bytes).hexdigest() if old_bytes else ""

    if new_hash == old_hash:
        print(f"Déjà à jour (SHA-256 identique : {new_hash[:12]}).")
        return 0

    old_meta = json.loads(META_PATH.read_text(encoding="utf-8")) if META_PATH.exists() else {}
    old_stats = compute_stats(old_bytes) if old_bytes else None
    new_stats = compute_stats(new_bytes)

    prev_num = extract_prev_export_num(old_meta)
    if old_stats:
        d_total = new_stats["total_copies"] - old_stats["total_copies"]
        d_nf = new_stats["normal_copies"] - old_stats["normal_copies"]
        d_foil = new_stats["foil_copies"] - old_stats["foil_copies"]
        vs_label = f" vs #{prev_num}" if prev_num is not None and prev_num != export_num else ""
        delta_label = (
            f"{format_signed(d_total)} cartes{vs_label} "
            f"({format_signed(d_nf)} NF, {format_signed(d_foil)} Foils)"
        )
    else:
        delta_label = f"Import initial ({new_stats['total_copies']} cartes)"

    updated_at = (latest.get("modifiedTime") or "")[:10] or "unknown"

    new_meta = {
        "exportLabel": f"Export Lorcery #{export_num}",
        "updatedAt": updated_at,
        "deltaLabel": delta_label,
        "language": old_meta.get("language", "Français (FR) uniquement"),
        "condition": old_meta.get("condition", "Near Mint (NM) / Mint"),
        "sourceFile": CSV_PATH.name,
        "totalUniqueRows": new_stats["unique_rows"],
        "totalPhysicalCopies": new_stats["total_copies"],
    }

    CSV_PATH.write_bytes(new_bytes)
    META_PATH.write_text(json.dumps(new_meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Mis à jour vers Export Lorcery #{export_num} : {delta_label}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
