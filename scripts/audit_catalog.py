#!/usr/bin/env python3
"""Audit hebdomadaire du catalogue local face à LorcanaJSON FR.
Détecte les nouveaux chapitres, les nouvelles cartes publiées (Set 15/16…)
et les écarts de comptage sans modifier le dépôt automatiquement."""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

LORCANAJSON_FR_URL = "https://lorcanajson.org/files/current/fr/allCards.json"
CATALOG_PATH = Path("promos_catalog.json")


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "lorcana-wantlist-audit/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> int:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    remote = fetch_json(LORCANAJSON_FR_URL)

    local_sets = {s["code"]: s for s in catalog.get("sets", [])}
    remote_counts: dict[str, set[str]] = {}
    remote_names: dict[str, str] = {}

    raw_sets = remote.get("sets", {})
    if isinstance(raw_sets, dict):
        for k, s in raw_sets.items():
            code = str(k).strip()
            if code.isdigit():
                code = code.zfill(3)
            if code:
                remote_names[code] = str((s or {}).get("name") or "") if isinstance(s, dict) else str(s)
    elif isinstance(raw_sets, list):
        for s in raw_sets:
            code = str(s.get("code") or s.get("id") or "").strip()
            if code.isdigit():
                code = code.zfill(3)
            if code:
                remote_names[code] = str(s.get("name") or "")

    for c in remote.get("cards", []):
        sc = str(c.get("setCode") or "").strip()
        if sc.isdigit():
            sc = sc.zfill(3)
        num = str(c.get("number") or "").strip()
        if sc and num:
            remote_counts.setdefault(sc, set()).add(num)

    new_sets = [
        f"{code} ({remote_names.get(code, '')}, {len(nums)} cartes)"
        for code, nums in sorted(remote_counts.items())
        if code.isdigit() and code not in local_sets and len(nums) > 0
    ]

    print(f"LorcanaJSON FR sets avec cartes : {len([k for k in remote_counts if k.isdigit()])}")
    for code, s in sorted(local_sets.items()):
        r_cnt = len(remote_counts.get(code, set()))
        expected = s.get("baseCount", 204) + s.get("secCount", 0)
        if r_cnt > 0 and r_cnt != expected:
            print(f"  ℹ️  Set {code} ({s['name']}): local attendu={expected}, LorcanaJSON={r_cnt}")

    if new_sets:
        print(f"::warning::Nouveaux chapitres LorcanaJSON FR non catalogués : {', '.join(new_sets)}")
    else:
        print("✅ Aucun nouveau chapitre absent du catalogue.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
