#!/usr/bin/env python3
"""Synchronise le dernier export lorcery_collection (N).csv depuis Google Drive,
met à jour meta.json et history.json, et alerte si une promo n'est pas cataloguée."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
from pathlib import Path

DEFAULT_FOLDER_ID = "192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA"
EXPORT_RE = re.compile(r"^lorcery_collection(?:\s*\((\d+)\))?(?:\.csv)?$", re.IGNORECASE)
SHEET_MIME = "application/vnd.google-apps.spreadsheet"
SCOPES = ["https://www.googleapis.com/auth/drive.readonly"]
CSV_PATH = Path("lorcery_collection.csv")
META_PATH = Path("meta.json")
CATALOG_PATH = Path("promos_catalog.json")
HISTORY_PATH = Path("history.json")


def compute_stats(csv_bytes: bytes, catalog: dict | None = None) -> dict:
    """Calcule les lignes uniques, copies physiques et compteurs par catégorie."""
    text = csv_bytes.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    unique_rows = 0
    total_copies = 0
    normal_copies = 0
    foil_copies = 0
    nf_slots: set[tuple[str, str]] = set()
    foil_slots: set[tuple[str, str]] = set()
    sec_slots: set[tuple[str, str]] = set()
    promo_counts: dict[tuple[str, str], int] = {}
    unmapped_promos: list[str] = []

    set_map = {s["code"]: s for s in (catalog or {}).get("sets", [])}
    promo_target_map = {
        (e["ref"], e["variant"]): int(p.get("targetQty") or 1)
        for p in (catalog or {}).get("promos", [])
        for e in p.get("entries", [])
    }

    for row in reader:
        if not any((v or "").strip() for v in row.values()):
            continue
        unique_rows += 1
        try:
            count = int((row.get("Count") or "0").strip())
        except ValueError:
            count = 0
        total_copies += count
        set_no = (row.get("Set Number") or "").strip()
        card_no = (row.get("Card Number") or "").strip()
        variant = (row.get("Variant") or "").strip().lower()
        if variant == "foil":
            foil_copies += count
        else:
            normal_copies += count

        if "/" in card_no:
            np_part, sp_part = card_no.split("/", 1)
            sp_norm = "RF" if sp_part.strip().upper() == "RBF" else sp_part.strip().upper()
            pkey = (f"{np_part.strip()}/{sp_norm}", variant)
            promo_counts[pkey] = promo_counts.get(pkey, 0) + count
            if promo_target_map and pkey not in promo_target_map:
                unmapped_promos.append(f"{card_no} ({variant})")
        elif set_no in set_map:
            sc = set_map[set_no]
            b_min = sc.get("baseMin", 1)
            b_max = sc.get("baseMax", 204)
            s_cnt = sc.get("secCount", 38)
            if card_no.isdigit():
                num = int(card_no)
                if b_min <= num <= b_max:
                    (foil_slots if variant == "foil" else nf_slots).add((set_no, card_no))
                elif b_max < num <= b_max + s_cnt:
                    sec_slots.add((set_no, card_no))
            elif set_no == "003" and re.fullmatch(r"4[a-z]", card_no, re.IGNORECASE):
                (foil_slots if variant == "foil" else nf_slots).add((set_no, card_no.lower()))

    return {
        "unique_rows": unique_rows,
        "total_copies": total_copies,
        "normal_copies": normal_copies,
        "foil_copies": foil_copies,
        "nf_poss": len(nf_slots),
        "foil_poss": len(foil_slots),
        "sec_poss": len(sec_slots),
        "promos_poss": sum(
            min(promo_target_map.get(k, 1), c) for k, c in promo_counts.items()
        ),
        "unmapped_promos": unmapped_promos,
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
        "and mimeType != 'application/vnd.google-apps.folder' "
        "and mimeType != 'application/vnd.google-apps.document' "
        "and name contains 'lorcery_collection'"
    )
    files: list[dict] = []
    page_token = None
    while True:
        resp = (
            service.files()
            .list(
                q=query,
                fields="nextPageToken, files(id, name, mimeType, modifiedTime)",
                pageSize=100,
                pageToken=page_token,
            )
            .execute()
        )
        files.extend(resp.get("files", []))
        page_token = resp.get("nextPageToken")
        if not page_token:
            break

    candidates: list[tuple[str, int, int, dict]] = []
    for f in files:
        match = EXPORT_RE.match(f["name"].strip())
        if match:
            export_num = int(match.group(1)) if match.group(1) else 0
            is_csv = 0 if f.get("mimeType") == SHEET_MIME else 1
            candidates.append((f.get("modifiedTime", ""), is_csv, export_num, f))

    if not candidates:
        return None

    # Priorité absolue au modifiedTime le plus récent (gère les exports sans "(N)"), puis CSV brut, puis numéro
    candidates.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)
    _, _, export_num, chosen = candidates[0]
    chosen["exportNum"] = export_num or None
    return chosen


def download_file(service, file_item: dict) -> bytes:
    from googleapiclient.http import MediaIoBaseDownload

    buf = io.BytesIO()
    if file_item.get("mimeType") == SHEET_MIME:
        request = service.files().export_media(fileId=file_item["id"], mimeType="text/csv")
    else:
        request = service.files().get_media(fileId=file_item["id"])
    downloader = MediaIoBaseDownload(buf, request)
    done = False
    while not done:
        _, done = downloader.next_chunk()
    return buf.getvalue()


def update_history(export_label: str, updated_at: str, stats: dict, note: str) -> None:
    history: list[dict] = []
    if HISTORY_PATH.exists():
        try:
            data = json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
            if isinstance(data, list):
                history = data
        except Exception:
            history = []

    entry = {
        "exportLabel": export_label,
        "date": updated_at,
        "uniqueRows": stats["unique_rows"],
        "physicalCopies": stats["total_copies"],
        "nfPoss": stats["nf_poss"],
        "foilPoss": stats["foil_poss"],
        "secPoss": stats["sec_poss"],
        "promosPoss": stats["promos_poss"],
        "note": note,
    }
    history = [h for h in history if h.get("exportLabel") != export_label]
    history.append(entry)
    HISTORY_PATH.write_text(json.dumps(history[-50:], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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

    export_num = latest.get("exportNum")
    print(f"Dernier export trouvé : {latest['name']} (modifiedTime={latest.get('modifiedTime')})")

    old_meta = json.loads(META_PATH.read_text(encoding="utf-8")) if META_PATH.exists() else {}
    prev_num = extract_prev_export_num(old_meta)
    if export_num is not None and prev_num is not None and export_num < prev_num:
        print(
            f"Export Drive #{export_num} plus ancien que l'export actuel #{prev_num} — "
            "synchronisation ignorée pour éviter un retour arrière."
        )
        return 0
    if export_num is None:
        export_num = (prev_num + 1) if prev_num is not None else 1

    new_bytes = download_file(service, latest)
    new_hash = hashlib.sha256(new_bytes).hexdigest()

    old_bytes = CSV_PATH.read_bytes() if CSV_PATH.exists() else b""
    old_hash = hashlib.sha256(old_bytes).hexdigest() if old_bytes else ""

    if new_hash == old_hash:
        print(f"Déjà à jour (SHA-256 identique : {new_hash[:12]}).")
        return 0

    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8")) if CATALOG_PATH.exists() else None
    old_stats = compute_stats(old_bytes, catalog) if old_bytes else None
    new_stats = compute_stats(new_bytes, catalog)

    if new_stats["unmapped_promos"]:
        print(
            f"::warning::Nouvelles promos absentes de promos_catalog.json : "
            f"{', '.join(new_stats['unmapped_promos'])}"
        )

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
    export_label = f"Export Lorcery #{export_num}"

    new_meta = {
        "exportLabel": export_label,
        "updatedAt": updated_at,
        "deltaLabel": delta_label,
        "language": old_meta.get("language", "Français (FR) + Promos exclusives [EN/JP/ZH] badgées"),
        "condition": old_meta.get("condition", "Near Mint (NM) / Mint"),
        "sourceFile": CSV_PATH.name,
        "totalUniqueRows": new_stats["unique_rows"],
        "totalPhysicalCopies": new_stats["total_copies"],
    }
    if "links" in old_meta:
        new_meta["links"] = old_meta["links"]

    CSV_PATH.write_bytes(new_bytes)
    META_PATH.write_text(json.dumps(new_meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    update_history(export_label, updated_at, new_stats, delta_label)

    print(f"Mis à jour vers {export_label} : {delta_label}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
