# Wantlist Disney Lorcana (FR) — Site Live

Application web statique **sans build, sans serveur backend et sans clé API**, hébergée gratuitement sur **GitHub Pages** :

- **Lien court (partage rapide)** : https://tinyurl.com/lorcana-silver
- **Site public** : https://loicfontaine-max.github.io/lorcana-wantlist-fr/
- **Dépôt GitHub** : https://github.com/loicfontaine-max/lorcana-wantlist-fr
- **Documentation technique (pour maintenance / futur LLM)** : [AGENTS.md](./AGENTS.md)
- **Guide de synchronisation automatique (Google Drive → GitHub)** : [MISE_A_JOUR_AUTO.md](./MISE_A_JOUR_AUTO.md)

## Fonctionnalités

- Thème **Disney Lorcana** (*Grand Illuminarium* — mode sombre **Nuit d'Encre** permanent) avec logo cliquable qui réinitialise les filtres.
- **Indicateurs en en-tête** : **% de complétion** et **valeur estimée Cardmarket** de la collection (sur `3 090 / 3 090` références cotées), qui s'adaptent aussi au mode Multi-Langues.
- **Mode Multi-Langues (`?mode=multi`)** : bouton discret **`🌍 Multi-Langues`** en haut à droite pour suivre le **Master Set Mondial** (`FR`, `EN`, `DE`, `IT`, `JP`, `ZH`) en respectant strictement la disponibilité officielle de chaque carte (`—` = non édité, `*` = sortie partielle).
- **4 onglets clairs** :
  - **Chapitres (1–15)** : tout replié par défaut, accès direct `S1–S15`, filtres combinables (*Tout / Non-Foil / ✦ Foil / ❖ Secrètes*, encre, rareté officielle FR), tri *Presque complets d'abord*, vue *Puces* / *Plages*.
  - **Quêtes & Promos** : **18 séries promo** (affichées en premier) + **3 coffrets Quêtes** en bas, filtre par langue (`Toutes / FR / Hors-FR`), et suivi **×2 exemplaires** sur la série **`FA` (*Extended Art*)**.
  - **Doubles** : cartes en surplus (hors 2e exemplaire `FA` réservé aux 2 classeurs), recherche, lien prix Cardmarket et copie prête pour échange / Vinted.
  - **Récapitulatif** : courbe SVG d'historique (`history.json`), tableau détaillé et conformité linguistique.
- **Aperçu visuel Lorcast & prix Cardmarket au clic** : cliquer sur n'importe quelle puce ouvre la modale avec l'image HD, les prix EUR cohérents (médiane `trend / avg7 / avg30`), le lien direct **Cardmarket** adapté à la langue et le bouton **✦ Ajouter à Ma sélection**.
- **URLs partageables** (`?tab=`, `?filter=`, `?ink=`, `?rarity=`, `?set=`, `?lang=`, `?mode=multi`) et copie rapide **Fins de sets** (Discord / Vinted).
- **PWA installable & hors-ligne** (`manifest.json`, `assets/icon.svg`, `sw.js`).
- **3 automatisations GitHub Actions** :
  - **Sync Lorcery horaire** (`sync-lorcery.yml`) : récupère le dernier export depuis Google Drive (CSV desktop, CSV mobile `text/comma-separated-values`, ou Google Sheet) avec sécurité anti-retour arrière.
  - **Prix Cardmarket quotidiens** (`update-prices.yml`) : met à jour `prices_cardmarket.json` chaque matin (`06:30 UTC`) depuis le Price Guide officiel Cardmarket (#19).
  - **Audit catalogue hebdomadaire** (`audit-catalog.yml`) : compare `promos_catalog.json` à LorcanaJSON FR chaque lundi.

## Structure du dépôt

```text
lorcana-wantlist-live/
├── index.html                         # Coquille HTML légère
├── assets/
│   ├── style.css                      # Styles Nuit d'Encre & responsive
│   ├── app.js                         # Moteur CSV, filtres, Lorcast, Multi-Langues, SVG
│   └── icon.svg                       # Icône losange Lore dorée (favicon + PWA)
├── manifest.json                      # Manifeste Web App
├── sw.js                              # Service Worker (network-first + mode hors-ligne)
├── lorcery_collection.csv             # Export Lorcery brut (auto-sync Google Drive)
├── meta.json                          # Métadonnées de l'export courant
├── history.json                       # Historique des exports (courbe SVG)
├── promos_catalog.json                # Référentiel vérifié (15 chapitres, 3 quêtes, 18 promos)
├── cards_names_fr.json                # Dictionnaire officiel FR (3 341 noms)
├── cards_rarities.json                # Raretés officielles FR
├── prices_cardmarket.json             # Prix EUR Cardmarket quotidiens (3 341 cartes + 263 promos)
├── scripts/
│   ├── sync_from_drive.py             # Synchro Google Drive -> CSV + meta.json + history.json
│   ├── update_prices.py               # Mise à jour quotidienne Cardmarket -> prices_cardmarket.json
│   └── audit_catalog.py               # Audit hebdomadaire LorcanaJSON FR
├── .github/workflows/
│   ├── ci.yml                         # Validation Python, JSON, JS et invariants catalogue
│   ├── sync-lorcery.yml               # Synchro horaire Google Drive
│   ├── update-prices.yml              # Prix Cardmarket quotidiens
│   └── audit-catalog.yml              # Audit catalogue hebdomadaire
├── .nojekyll                          # Désactive Jekyll sur GitHub Pages
├── .gitignore                         # Exclut fichiers système, caches et secrets
├── README.md                          # Présentation du projet
├── MISE_A_JOUR_AUTO.md                # Guide de la synchro automatique
└── AGENTS.md                          # Guide technique exhaustif pour un futur LLM
```

## Chiffres de référence (Export Lorcery #29)

- **Inventaire** : **`3 090` références uniques** (`3 144` exemplaires physiques, **`3 090 / 3 090` cotées sur Cardmarket** pour **`~2 362 €`**).
- **Chapitres 1–14** : `2 864` cartes de base (`Set 3` = `208` avec `4a–4e`, `Set 9` = `205` avec `0/204`, `Set 13` = `207`) + `360` secrètes + `13` spéciales hors-grille (`specialCards`, toutes possédées).
- **Quêtes `Q1–Q3`** : `104 / 104` complètes (`Q3` numérotée `0–37`).
- **Promos (18 séries · `343` références)** : `169` FR + `174` hors-FR · **`FA` (*Extended Art*) suivie en `×2` exemplaires/carte** (`60` ex. cibles : 1 classeur chapitre + 1 classeur Extended Art).
- **Conformité linguistique** : `0` anomalie (`14` promos exclusives EN enregistrées en `en`).

## Aperçu local

```bash
python3 -m http.server 8000
```
*(Les fichiers CSV/JSON étant chargés via `fetch()`, un serveur HTTP est requis.)*
