#!/usr/bin/env python3
"""Récupère les prix officiels Cardmarket (idGame=19, Disney Lorcana)
et génère prices_cardmarket.json avec un prix EUR cohérent (médiane trend/avg7/avg30)
et l'idProduct exact pour les chapitres, quêtes et promos (incluant FA et RF)."""

from __future__ import annotations

import json
import statistics
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

CM_PRICE_GUIDE_URL = "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_19.json"
LORCANAJSON_EN_URL = "https://lorcanajson.org/files/current/en/allCards.json"
CATALOG_PATH = Path("promos_catalog.json")
OUT_PATH = Path("prices_cardmarket.json")

# Correspondances manuelles vérifiées pour les cartes récentes absentes de LorcanaJSON EN
EXTRA_CARD_CM_IDS: dict[tuple[str, str], int] = {
    ("011", "243"): 915837,  # Sven - Leaping Reindeer
    ("012", "243"): 915838,  # Mr. Incredible - Super Strong
    ("013", "246"): 915839,  # Christopher Robin - Hunny Sage
    ("013", "247"): 915840,  # Violet Parr - Super Resilient
    ("Q3", "0"): 915880,     # Vine Tendril / Liane
}
EXTRA_PROMO_CM_IDS: dict[str, int] = {
    "1/CC2": 915884,  # Be Our Guest
    "2/CC2": 915885,  # Mrs. Potts - Enchanted Teapot
    "3/CC2": 915886,  # Belle - Hidden Archer
    "4/CC2": 915887,  # Lumiere - Fiery Friend
    "5/CC2": 915888,  # Gaston - Intellectual Powerhouse
    "6/CC2": 915889,  # Beast - Tragic Hero
}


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
    promos_out: dict[str, list] = {}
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

        nf_price = pick_coherent_price(pg, is_foil=False)
        foil_price = pick_coherent_price(pg, is_foil=True)
        if nf_price is None and foil_price is None:
            continue

        p_group = str(c.get("promoGrouping") or "").strip().upper()
        num = str(c.get("number") or "").strip()
        var_letter = str(c.get("variant") or "").strip().upper()
        if p_group and num:
            ref = f"{num}{var_letter}/{p_group}"
            promos_out[ref] = [nf_price, foil_price, cm_id]
            mapped += 1
            continue

        sc = str(c.get("setCode") or "").strip()
        if sc.isdigit():
            sc = sc.zfill(3)
        if not sc or not num:
            continue

        rarity = str(c.get("rarity") or "").strip().lower()
        is_base = (rarity != "special") and (not str(c.get("fullIdentifier") or "").endswith("P"))
        key = (sc, num)
        if key in cards_is_base and (cards_is_base[key] and not is_base):
            continue
        if key in cards_is_base and cards_is_base[key] == is_base and cm_id > cards_out[sc][num][2]:
            continue

        entry = [nf_price, foil_price, cm_id]
        cards_out.setdefault(sc, {})[num] = entry
        cards_is_base[key] = is_base
        if sc == "003" and num == "4":
            for suffix in ("a", "b", "c", "d", "e"):
                cards_out[sc][f"4{suffix}"] = entry
        mapped += 1

    # Ajouter les promos enrichies avec cmId explicite dans promos_catalog.json (ex. FA, RF)
    if CATALOG_PATH.exists():
        cat = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        for p_set in cat.get("promos", []):
            for e in p_set.get("entries", []):
                cm_id = e.get("cmId")
                ref = str(e.get("ref") or "").strip().upper()
                if cm_id and ref and int(cm_id) in pg_by_id:
                    pg = pg_by_id[int(cm_id)]
                    nf_p = pick_coherent_price(pg, is_foil=False)
                    f_p = pick_coherent_price(pg, is_foil=True)
                    if nf_p is not None or f_p is not None:
                        promos_out[ref] = [nf_p, f_p, int(cm_id)]
                        mapped += 1

    # Ajouter les correspondances manuelles vérifiées (cartes récentes absentes de LorcanaJSON EN)
    for (sc, num), cm_id in EXTRA_CARD_CM_IDS.items():
        if cm_id in pg_by_id and num not in cards_out.get(sc, {}):
            pg = pg_by_id[cm_id]
            nf_p = pick_coherent_price(pg, is_foil=False)
            f_p = pick_coherent_price(pg, is_foil=True)
            if nf_p is not None or f_p is not None:
                cards_out.setdefault(sc, {})[num] = [nf_p, f_p, cm_id]
                mapped += 1

    for ref, cm_id in EXTRA_PROMO_CM_IDS.items():
        if cm_id in pg_by_id and ref not in promos_out:
            pg = pg_by_id[cm_id]
            nf_p = pick_coherent_price(pg, is_foil=False)
            f_p = pick_coherent_price(pg, is_foil=True)
            if nf_p is not None or f_p is not None:
                promos_out[ref] = [nf_p, f_p, cm_id]
                mapped += 1

    created = str(cm_data.get("createdAt") or "")[:10]
    if not created:
        created = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    payload = {
        "updatedAt": created,
        "source": "Cardmarket Price Guide #19 (médiane trend / avg7 / avg30)",
        "count": mapped,
        "cards": dict(sorted(cards_out.items())),
        "promos": dict(sorted(promos_out.items())),
    }
    OUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=False),
        encoding="utf-8",
    )
    print(
        f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size} bytes, "
        f"{len(promos_out)} promos + {sum(len(v) for v in cards_out.values())} set cards, date={created})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
