# Wantlist Disney Lorcana (FR) — Site Live

Application web statique **sans build, sans serveur backend et sans clé API**, conçue pour permettre aux vendeurs de consulter en direct l'état des recherches **Disney Lorcana (FR uniquement, Near Mint / Mint)**.

## Structure du projet

- `index.html` — Application complète au thème **Disney Lorcana** (*Parchemin Clair* & *Nuit d'Encre*, polices *Cinzel* & *Plus Jakarta Sans*, filtres combinés par finition & couleur d'encre, accès direct par chapitre, affichage des noms FR, recherche instantanée par nom/numéro/promo, panier de sélection).
- `cards_names_fr.json` — Dictionnaire officiel français des **3 341 cartes** (Chapitres 1 à 14 + Quêtes `Q1–Q3`) pour l'affichage des noms et la recherche par personnage.
- `lorcery_collection.csv` — Export Lorcery brut (lu **dynamiquement en live** au chargement de la page via `fetch('./lorcery_collection.csv')`).
- `meta.json` — Métadonnées affichées dans l'en-tête (`exportLabel`, `updatedAt`, `deltaLabel`, `language`, `condition`).
- `promos_catalog.json` — Référentiel complet vérifié : 15 chapitres (Sets 1 à 15, incluant `4a–4e` sur Set 3 et `0/204` Bruno sur Set 9), 3 quêtes (`Q1–Q3`) et **18 séries promotionnelles** (`338` références vérifiées : `169` éditées en FR + `169` exclusivités internationales badgées `[EN]`, `[JP]`, `[ZH]`).
- `.nojekyll` — Désactive le traitement Jekyll sur GitHub Pages pour servir tous les fichiers tels quels.

## Déploiement rapide (pour Antigravity / Codex / manuel)

### Option recommandée — GitHub Pages (gratuit, URL fixe, 0 CORS)

1. Créer un dépôt GitHub public (ex. `lorcana-wantlist-fr`).
2. Copier tous les fichiers de ce dossier à la racine du dépôt (`index.html`, `lorcery_collection.csv`, `meta.json`, `promos_catalog.json`, `README.md`, `.nojekyll`).
3. Pousser sur la branche `main` :
   ```bash
   git init
   git add index.html lorcery_collection.csv meta.json promos_catalog.json README.md .nojekyll
   git commit -m "Deploy wantlist Lorcana FR live (Export #26)"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/lorcana-wantlist-fr.git
   git push -u origin main
   ```
4. Dans GitHub → **Settings → Pages → Source** : sélectionner **Deploy from a branch**, branche `main`, dossier `/ (root)`, puis enregistrer.
5. L'URL publique fixe sera : `https://<USERNAME>.github.io/lorcana-wantlist-fr/`.

### Alternatives gratuites (également sans build)

- **Cloudflare Pages** : connecter le dépôt GitHub, *Build command* vide, *Output directory* `/`.
- **Netlify** : glisser-déposer le dossier ou connecter le dépôt GitHub (*Publish directory* `.`).

## Mise à jour live à chaque nouvel export Lorcery

À chaque nouvel export `lorcery_collection (X).csv` :
1. Remplacer `lorcery_collection.csv` à la racine du dépôt (conserver exactement ce nom de fichier).
2. Mettre à jour `meta.json` (`exportLabel`, `updatedAt`, `deltaLabel`, `totalUniqueRows`, `totalPhysicalCopies`).
3. Si de nouvelles cartes promo sont sorties (ou de nouvelles doubles finitions NF+Foil identifiées), mettre à jour `promos_catalog.json`.
4. `git add lorcery_collection.csv meta.json && git commit -m "Update Export #X" && git push`
   → Le site public se met à jour en ~1 minute, sans jamais rebuilder ni retoucher `index.html`.

> Pour automatiser ce flux (GitHub Actions + Google Drive, Google Apps Script, ou mise à jour locale), voir [MISE_A_JOUR_AUTO.md](./MISE_A_JOUR_AUTO.md).

*(Astuce : si le site est ouvert localement en double-cliquant sur `index.html` sans serveur web, il bascule automatiquement sur l'aperçu intégré Export #26. L'onglet **Mettre à jour** permet aussi de tester un nouveau CSV par glisser-déposer, de voir le diff exact et de télécharger `meta.json`.)*

## Règles de comptage & de langue intégrées

- **Sets 1–14 (2 864 cartes de base + 360 secrètes)** : Base `1–204` standard, avec 3 cas particuliers officiels intégrés :
  - **Set 3 (*Les Terres d'Encres*)** : `208` cartes de base (les 5 illustrations *Chiot dalmatien* `4a, 4b, 4c, 4d, 4e` suivies individuellement en NF et Foil).
  - **Set 9 (*Fabuleux*)** : `205` cartes de base (`0–204`, incluant la carte secrète `0/204` *Bruno Madrigal - Oncle inaperçu* rattachée à l'encre Améthyste en NF et Foil).
  - **Set 13 (*Invasion Épineuse !*)** : `207` cartes de base (`1–207`).
- **Cartes hors-grille** : les 13 cartes Foil numérotées au-delà de `222 / 242 / 245` (toutes possédées) sont isolées en note de bas de tableau (non mélangées aux `360` secrètes standard).
- **Set 15 (*Entrez en Encresombre*, sortie FR 12/02/2027)** : pré-ajouté automatiquement tant qu'il est absent du CSV, puis basculé en suivi réel dès qu'une carte `015` apparaît.
- **Quêtes `Q1`, `Q2`, `Q3`** : `104 / 104` complètes (`Q3` numérotée `0–37`).
- **Promos (18 séries · 338 références vérifiées : 169 FR + 169 hors-FR)** :
  - Finitions **NF** et **Foil** vérifiées carte par carte (incluant `1/P1` & `11–13/P1` NF, `15–17/P2` · `24A/P2` · `32/P2` · `38/P2` NF, les promos de participation Set Championship `4/P3` · `23/P3` · `33/P3` · `53/P3` · `61/P3` NF, `7/P4` · `15/P4` NF, `6/RPH` NF, doubles finitions `C1`, `C2`, `C3`, ainsi que `1/PD2`, `P5`, `RAV`, `20–23/PD1`, `9–23/DIS`).
  - **Badges de langue (`[EN]`, `[JP]`, `[ZH]`) & stock Lorcery** : les cartes de chapitres et promos éditées en français exigent `Language = fr`. Pour les promos qui **n'existent pas en français** (exclusivités EN/JP/ZH), le moteur accepte aussi bien `Language = fr` (étiquette mise par défaut par l'app Lorcery sur les 14 promos EN du stock existant : `36/P2`, `10–15/D23`, `10/C1`, `1–6/CC2`, comptées automatiquement comme EN) que `Language = en / ja / zh` sur les prochains ajouts Lorcery.

## Évolution optionnelle (import direct depuis téléphone)

Si un jour vous souhaitez uploader votre CSV directement depuis une page admin mobile sans passer par Git, vous pouvez brancher le dépôt sur **Firebase Firestore** ou **Supabase** (lecture publique + écriture authentifiée) en remplaçant uniquement la fonction `fetch('./lorcery_collection.csv')` dans `init()`.
