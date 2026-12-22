#!/usr/bin/env python3
"""Récupère les prix officiels Cardmarket (idGame=19, Disney Lorcana)
et génère prices_cardmarket.json avec un prix EUR cohérent (médiane trend/avg7/avg30)
et l'idProduct exact via LorcanaJSON EN."""

from __future__ import annotations

import json
import statistics
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

CM_PRICE_GUIDE_URL = "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_19.json"
LORCANAJSON_EN_URL = "https://lorcanajson.org/files/current/en/allCards.json"
OUT_PATH = Path("prices_cardmarket.json")


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "lorcana-wantlist-prices/1.0"})
    with urllib.request.urlopen(req, timeout=45) as resp:
        return json.loads(resp.read().decode("utf-8"))


def pick_coherent_price(pg: dict, is_foil: bool) -> float | None:
    """Calcule un prix EUR cohérent en limitant l'impact des annonces extrêmes."""
    suffix = "-foil" if is_foil else ""
    primary_keys = [f"trend{suffix}", f"avg7{suffix}", f"avg30{suffix}"]
    primary = [float(pg[k]) for k in primary_keys if pg.get(k) not in (None, 0, "") and float(pg[k]) > 0]
    if len(primary) >= 2:
        return round(float(statistics.median(primary)), 2)
    if len(primary) == 1:
        return round(primary[0], 2)

    for k in [f"avg{suffix}", f"avg1{suffix}", f"low{suffix}"]:
        val = pg.get(k)
        if val not in (None, 0, "") and float(val) > 0:
            return round(float(val), 2)
    return None


def main() -> int:
    cm_data = fetch_json(CM_PRICE_GUIDE_URL)
    en_data = fetch_json(LORCANAJSON_EN_URL)

    pg_by_id = {
        int(item["idProduct"]): item
        for item in cm_data.get("priceGuides", [])
        if item.get("idProduct") is not None
    }

    cards_out: dict[str, dict[str, list]] = {}
    cards_is_base: dict[tuple[str, str], bool] = {}
    mapped = 0
    for c in en_data.get("cards", []):
        ext = c.get("externalLinks") or {}
        cm_id = ext.get("cardmarketId")
        if not cm_id:
            continue
        cm_id = int(cm_id)
        pg = pg_by_id.get(cm_id)
        if not pg:
            continue

        sc = str(c.get("setCode") or "").strip()
        if sc.isdigit():
            sc = sc.zfill(3)
        num = str(c.get("number") or "").strip()
        if not sc or not num:
            continue

        # Éviter qu'une réédition promo ou carte spéciale écrase la carte principale du set
        rarity = str(c.get("rarity") or "").strip().lower()
        is_base = (rarity != "special") and (not c.get("promoGrouping")) and (not str(c.get("fullIdentifier") or "").endswith("P"))
        key = (sc, num)
        if key in cards_is_base and (cards_is_base[key] and not is_base):
            continue
        if key in cards_is_base and cards_is_base[key] == is_base and cm_id > cards_out[sc][num][2]:
            continue

        nf_price = pick_coherent_price(pg, is_foil=False)
        foil_price = pick_coherent_price(pg, is_foil=True)
        if nf_price is None and foil_price is None:
            continue

        # Pour Set 3 Chiot dalmatien (4a..4e), dupliquer le prix sur les variantes
        entry = [nf_price, foil_price, cm_id]
        cards_out.setdefault(sc, {})[num] = entry
        cards_is_base[key] = is_base
        if sc == "003" and num == "4":
            for suffix in ("a", "b", "c", "d", "e"):
                cards_out[sc][f"4{suffix}"] = entry
        mapped += 1

    created = str(cm_data.get("createdAt") or "")[:10]
    if not created:
        created = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    payload = {
        "updatedAt": created,
        "source": "Cardmarket Price Guide #19 (médiane trend / avg7 / avg30)",
        "count": mapped,
        "cards": dict(sorted(cards_out.items())),
    }
    OUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=False),
        encoding="utf-8",
    )
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size} bytes, {mapped} cartes mappées, date={created})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
