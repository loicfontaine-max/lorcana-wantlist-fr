# Wantlist Disney Lorcana (FR) — Site Live

Application web statique **sans build, sans serveur backend et sans clé API**, hébergée gratuitement sur **GitHub Pages** :

- **Lien court (partage rapide)** : https://tinyurl.com/lorcana-silver
- **Site public** : https://loicfontaine-max.github.io/lorcana-wantlist-fr/
- **Dépôt GitHub** : https://github.com/loicfontaine-max/lorcana-wantlist-fr
- **Documentation technique (pour maintenance / futur LLM)** : [AGENTS.md](./AGENTS.md)
- **Guide de synchronisation automatique (Google Drive → GitHub)** : [MISE_A_JOUR_AUTO.md](./MISE_A_JOUR_AUTO.md)

## Fonctionnalités

- Thème **Disney Lorcana** (*Grand Illuminarium*) avec deux ambiances : **☀️ Parchemin Clair** et **🌙 Nuit d'Encre**.
- **Suivi live** des cartes manquantes en **Français (FR, Near Mint / Mint)** + **promos exclusives internationales** badgées `[EN]`, `[JP]`, `[ZH]`.
- **Noms officiels français** intégrés pour les **3 341 cartes** (`cards_names_fr.json`) : visibles au survol, affichables en ligne sur les puces et recherchables instantanément.
- **Aperçu d'image à la demande (Lorcast) & lien Cardmarket FR** : clic sur l'icône œil d'une carte pour ouvrir une modale haute résolution avec lien direct de recherche Cardmarket (FR, NM/Mint).
- **Onglet Doubles** : liste automatiquement toutes les cartes en surplus (`Count > 1`), filtrables par type/recherche avec lien prix Cardmarket et copie prête pour échange / Vinted.
- **Filtre par rareté** : filtrage des manquantes par rareté officielle FR (`Commune`, `Inhabituelle`, `Rare`, `Très Rare`, `Légendaire`, `Épique`, `Enchantée`, `Iconique`) via `cards_rarities.json`.
- **Audit catalogue hebdomadaire** : `scripts/audit_catalog.py` compare chaque lundi le catalogue local avec **LorcanaJSON FR** pour détecter les nouveaux chapitres/cartes.
- **URL partageables** : les filtres actifs (onglet, finition, encre, recherche, chapitre, langue promo, vue compacte) sont synchronisés dans l'URL via le bouton **🔗 Partager**.
- **Copie rapide « Fins de sets »** : génère un récapitulatif compact prêt à poster sur Discord ou Vinted.
- **Historique & graphique de progression** : suivi export par export dans `history.json` avec courbe SVG intégrée dans le **Récapitulatif**.
- **PWA installable & hors-ligne** : `manifest.json`, icône SVG dorée et Service Worker (`sw.js`, stratégie *network-first* avec cache de secours).
- **Filtres ergonomiques** : barre d'accès direct (`S1`–`S15`), filtres combinables par finition (*Standards NF*, *✦ Foil*, *❖ Secrètes*) et par couleur d'encre, tri *Presque complets d'abord*, bascule *Puces cliquables* / *Texte compact*.
- **Ma sélection** : panier persistant en `localStorage` qui génère un message propre prêt à copier/envoyer aux vendeurs.
- **Onglet Mise à jour CSV** : glisser-déposer d'un nouvel export Lorcery pour visualiser le diff et télécharger `meta.json`.
- **CI automatisée** : validation JSON, Python, syntaxe JS et invariants moteur à chaque push/PR (`.github/workflows/ci.yml`).

## Structure du dépôt

```text
lorcana-wantlist-live/
├── index.html                         # Coquille HTML légère (~7 Ko)
├── assets/
│   ├── style.css                      # Feuille de styles thème Grand Illuminarium
│   ├── app.js                         # Moteur CSV, filtres, aperçu Lorcast, URL share, SVG
│   └── icon.svg                       # Icône losange Lore dorée (favicon + PWA)
├── manifest.json                      # Manifeste Web App (installable sur mobile)
├── sw.js                              # Service Worker (network-first + mode hors-ligne)
├── lorcery_collection.csv             # Export Lorcery brut lu en live via fetch()
├── meta.json                          # Métadonnées affichées (exportLabel, updatedAt, totaux)
├── history.json                       # Historique des exports pour le graphique SVG
├── promos_catalog.json                # Référentiel vérifié (15 chapitres, 3 quêtes, 18 séries promo)
├── cards_names_fr.json                # Dictionnaire officiel FR (3 341 noms de cartes)
├── scripts/sync_from_drive.py         # Synchro Google Drive -> CSV + meta.json + history.json
├── .github/workflows/
│   ├── ci.yml                         # Validation JSON, Python, JS et invariants catalogue
│   └── sync-lorcery.yml               # GitHub Action horaire (lecture seule Drive)
├── .nojekyll                          # Désactive Jekyll sur GitHub Pages
├── .gitignore                         # Exclut les fichiers système, caches et secrets
├── README.md                          # Présentation du projet (ce fichier)
├── MISE_A_JOUR_AUTO.md                # Guide d'activation de la synchro auto
└── AGENTS.md                          # Guide technique exhaustif pour un futur LLM
```

## Règles de comptage & de langue (état Export #27)

- **Chapitres 1–14** (`2 864` cartes de base + `360` secrètes) :
  - **Chapitre 3 (*Les Terres d'Encres*)** : `208` cartes de base (les 5 illustrations *Chiot dalmatien* `4a` à `4e` suivies individuellement en NF & Foil).
  - **Chapitre 9 (*Fabuleux*)** : `205` cartes de base (`0–204`, incluant `0/204` *Bruno Madrigal - Oncle inaperçu* rattachée à l'encre Améthyste).
  - **Chapitre 13 (*Invasion Épineuse !*)** : `207` cartes de base (`1–207`).
- **Cartes spéciales hors-grille** : les `13` cartes Foil numérotées au-delà de `222 / 242 / 245` (toutes possédées) sont isolées en note hors secrètes standard.
- **Chapitre 15 (*Entrez en Encresombre*, sortie FR 12/02/2027)** : pré-suivi automatiquement tant qu'aucune carte `015` n'est présente dans le CSV.
- **Quêtes `Q1`, `Q2`, `Q3`** : `104 / 104` complètes (`Q3` numérotée `0–37`).
- **Promos (18 séries · 343 références vérifiées)** : `169` éditées en FR + `174` exclusivités hors-FR badgées avec leurs langues officielles exactes (`[EN]`, `[JP]`, `[ZH]`, etc.), incluant `0/D23` (*Oswald*), les trophées Worlds `0/C1` & `0/C2`, les variantes NF `[ZH]` de `1/C1` & `2/C1`, et les noms officiels FR + prix Cardmarket sur les `30` `FA` et `16` `RF`.
- **Inventaire actuel** : `3 077` références uniques (`3 125` exemplaires physiques), dont les `14` promos exclusives `EN` (`36/P2`, `10/C1`, `10–15/D23`, `1–6/CC2`) corrigées en `Language = en`.

## Aperçu & mise à jour rapide en local

> Comme l'application charge ses fichiers CSV/JSON via `fetch()`, ouvrez-la via un serveur HTTP local plutôt qu'en `file://` :
> ```bash
> python3 -m http.server 8000
> ```

1. Remplacer `lorcery_collection.csv` par le nouvel export `lorcery_collection (X).csv`.
2. Mettre à jour `meta.json` et `history.json` (manuellement, via `scripts/sync_from_drive.py`, ou via l'onglet **Mise à jour CSV** du site).
3. Vérifier la syntaxe & les totaux puis pousser sur `main` :
   ```bash
   git add lorcery_collection.csv meta.json history.json
   git commit -m "chore: update Export Lorcery #X"
   git push origin main
   ```
   GitHub Pages met à jour le site public en ~1 minute.
