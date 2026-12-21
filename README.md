# Wantlist Disney Lorcana (FR) — Site Live

Application web statique **sans build, sans serveur backend et sans clé API**, conçue pour permettre aux vendeurs de consulter en direct l'état des recherches **Disney Lorcana (FR uniquement, Near Mint / Mint)**.

## Structure du projet

- `index.html` — Application complète (HTML/CSS/JS natifs, mobile-first, mode sombre, recherche instantanée, panier de proposition vendeur).
- `lorcery_collection.csv` — Export Lorcery brut (lu **dynamiquement en live** au chargement de la page via `fetch('./lorcery_collection.csv')`).
- `meta.json` — Métadonnées affichées dans l'en-tête (`exportLabel`, `updatedAt`, `deltaLabel`, `language`, `condition`).
- `promos_catalog.json` — Référentiel des 15 chapitres (Sets 1 à 15), des 3 quêtes (`Q1–Q3`) et des 14 séries promotionnelles (avec variantes vérifiées NF / Foil).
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

## Règles de comptage intégrées

- **Sets 1–14** : Base `1–204` (`1–207` sur **Set 13 — Invasion Épineuse**).
- **Set 3 `#4`** : couvert automatiquement par les variantes `4d` / `4e`.
- **Cartes hors-grille** : les 13 cartes Foil numérotées au-delà de `222 / 242 / 245` sont isolées en note de bas de tableau (non mélangées aux `360` secrètes standard).
- **Set 15 (*Entrez en Encresombre*, sortie FR 12/02/2027)** : pré-ajouté automatiquement tant qu'il est absent du CSV, puis basculé en suivi réel dès qu'une carte `015` apparaît.
- **Quêtes `Q1`, `Q2`, `Q3`** : `104 / 104` complètes (`Q3` numérotée `0–37`).
- **Promos (14 séries · 298 variantes vérifiées)** : finitions **NF** et **Foil** séparées sur `C1` (`3, 4, 8, 9, 10`) et numéros distincts (`24A/24B P2`, `32/33 P2`, `4/5 P3`, `15/16 P4`, `6/7 RPH`, `1/5 C2`).

## Évolution optionnelle (import direct depuis téléphone)

Si un jour vous souhaitez uploader votre CSV directement depuis une page admin mobile sans passer par Git, vous pouvez brancher le dépôt sur **Firebase Firestore** ou **Supabase** (lecture publique + écriture authentifiée) en remplaçant uniquement la fonction `fetch('./lorcery_collection.csv')` dans `init()`.
