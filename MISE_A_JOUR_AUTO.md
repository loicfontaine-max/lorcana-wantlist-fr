# Mise à jour automatique — Export Lorcery → Site Live

Ce guide explique comment mettre à jour automatiquement le site [Wantlist Disney Lorcana (FR)](https://loicfontaine-max.github.io/lorcana-wantlist-fr/) dès qu'un nouvel export `lorcery_collection (X).csv` est déposé dans Google Drive.

## Vue d'ensemble

- **Dossier Google Drive source** : ID `192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA`
- **Format des fichiers d'export** : `lorcery_collection (X).csv` (encodage UTF-8, colonnes : `Set Number,Card Number,Variant,Count,Language,Name`)
- **Dépôt cible** : `loicfontaine-max/lorcana-wantlist-fr` (branche `main`)
- **Fichiers mis à jour automatiquement** :
  - `lorcery_collection.csv` (remplacé à l'identique)
  - `meta.json` (recalculé : `exportLabel`, `updatedAt`, `deltaLabel`, `totalUniqueRows`, `totalPhysicalCopies`)
- **Fichier à maintenir ponctuellement à la main** :
  - `promos_catalog.json` (uniquement lors de la sortie de nouvelles cartes promo ou de doubles finitions NF/Foil)

---

## Option 1 — 100 % automatique dans le cloud (Recommandée)

**Principe** : une **GitHub Action** s'exécute automatiquement (par exemple toutes les heures ou à la demande), lit le dernier `lorcery_collection (X).csv` dans ton dossier Google Drive en lecture seule, recalcule `meta.json` et pousse les changements sur `main`. GitHub Pages se met alors à jour en ~1 minute.

### 1. Créer un compte de service Google Cloud (gratuit)
1. Aller sur [Google Cloud Console](https://console.cloud.google.com/) et créer (ou choisir) un projet.
2. Activer l'API **Google Drive API**.
3. Aller dans **IAM & Admin → Service Accounts** → créer un compte de service (ex. `lorcana-drive-sync`).
4. Dans l'onglet **Keys** du compte de service → **Add Key → Create new key → JSON** et télécharger le fichier `.json`.

### 2. Partager le dossier Google Drive en lecture seule
1. Ouvrir le dossier Google Drive contenant les exports `lorcery_collection (X).csv`.
2. Cliquer sur **Partager** et ajouter l'adresse email du compte de service (`lorcana-drive-sync@...iam.gserviceaccount.com`) avec le rôle **Lecteur**.

### 3. Ajouter le secret dans GitHub
1. Sur `https://github.com/loicfontaine-max/lorcana-wantlist-fr`, aller dans **Settings → Secrets and variables → Actions**.
2. Cliquer sur **New repository secret** :
   - Name : `GDRIVE_SA_KEY`
   - Secret : coller l'intégralité du contenu du fichier JSON téléchargé à l'étape 1.
3. Ajouter également une variable (ou un secret) si tu souhaites paramétrer le dossier :
   - Name : `GDRIVE_FOLDER_ID`
   - Value : `192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA`

### 4. Logique du workflow `.github/workflows/sync-lorcery.yml`
À chaque exécution (ex. cron `0 * * * *` + `workflow_dispatch`) :
1. Authentifier auprès de Google Drive API avec `GDRIVE_SA_KEY` (scope `drive.readonly`).
2. Lister les fichiers `mimeType = 'text/csv'` dans `GDRIVE_FOLDER_ID` dont le nom correspond à `lorcery_collection (\d+).csv`.
3. Sélectionner le plus récent (numéro d'export `N` le plus élevé ; en cas d'égalité de numéro comme deux `(18).csv`, prendre le `modifiedTime` le plus récent).
4. Télécharger le CSV et comparer son empreinte SHA-256 avec `lorcery_collection.csv` dans le dépôt :
   - **Identique** → ne rien faire (sortie propre sans commit vide).
   - **Différent** → passer à l'étape 5.
5. Calculer les statistiques et le diff par rapport à l'ancien `lorcery_collection.csv` :
   - `totalUniqueRows` = nombre de lignes de données
   - `totalPhysicalCopies` = somme de la colonne `Count`
   - `deltaTotal` = nouveau total − ancien total (ventilé en `normal` / `foil` pour `deltaLabel`)
   - `exportLabel` = `"Export Lorcery #N"`
   - `updatedAt` = date du jour (`YYYY-MM-DD`)
6. Écrire `lorcery_collection.csv` et `meta.json`, puis exécuter :
   ```bash
   git add lorcery_collection.csv meta.json
   git commit -m "chore: update Lorcery export #N"
   git push origin main
   ```

> **Astuce** : le workflow peut être lancé à la main à tout moment depuis l'onglet **Actions → Run workflow** sur GitHub.

---

## Option 2 — Google Apps Script (sans compte Google Cloud)

Si tu ne veux pas créer de compte de service Google Cloud, tu peux utiliser un script **Google Apps Script** directement rattaché à ton compte Google :

1. Créer un **Personal Access Token (fine-grained)** sur GitHub :
   - **Settings → Developer settings → Personal access tokens → Fine-grained tokens**
   - Limité au dépôt `lorcana-wantlist-fr`
   - Permission : **Contents → Read and write**
2. Aller sur [script.google.com](https://script.google.com/) et créer un projet.
3. Stocker le token GitHub dans **Paramètres du projet → Propriétés du script** (`GITHUB_TOKEN`).
4. Utiliser `DriveApp.getFolderById('192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA')` pour récupérer le dernier fichier `lorcery_collection (X).csv`, comparer son hash avec la dernière propriété stockée (`LAST_HASH`), puis appeler l'API GitHub `PUT /repos/loicfontaine-max/lorcana-wantlist-fr/contents/lorcery_collection.csv` et `.../meta.json` via `UrlFetchApp.fetch`.
5. Configurer un **Déclencheur** (horloge) toutes les heures.

**Avantages** : aucune facturation ni console GCP, tout reste dans ton compte Google.  
**Inconvénient** : il faut renouveler le token GitHub avant son expiration.

---

## Option 3 — Mise à jour rapide en local (depuis ton Mac)

Sans automatisation cloud, la mise à jour manuelle depuis ce dossier prend quelques secondes :

1. Remplacer `lorcery_collection.csv` par le nouvel export `lorcery_collection (X).csv`.
2. Mettre à jour `meta.json` :
   ```json
   {
     "exportLabel": "Export Lorcery #27",
     "updatedAt": "YYYY-MM-DD",
     "deltaLabel": "+X cartes vs #26 (+Y NF, +Z Foils)",
     "language": "Français (FR) uniquement",
     "condition": "Near Mint (NM) / Mint",
     "sourceFile": "lorcery_collection.csv",
     "totalUniqueRows": 0,
     "totalPhysicalCopies": 0
   }
   ```
   *(Astuce : l'onglet **Mettre à jour** du site web permet aussi de glisser-déposer le CSV, voir le diff exact et télécharger un `meta.json` déjà pré-rempli.)*
3. Pousser sur GitHub :
   ```bash
   git add lorcery_collection.csv meta.json
   git commit -m "Update Export #27"
   git push
   ```

---

## Schéma de référence de `meta.json`

| Champ | Type | Exemple | Description |
| :--- | :--- | :--- | :--- |
| `exportLabel` | `string` | `"Export Lorcery #26"` | Libellé affiché dans l'en-tête |
| `updatedAt` | `string` | `"2026-12-18"` | Date de mise à jour (`YYYY-MM-DD`) |
| `deltaLabel` | `string` | `"+40 cartes vs #25 (+9 NF, +31 Foils)"` | Écart depuis l'export précédent |
| `language` | `string` | `"Français (FR) uniquement"` | Langue recherchée |
| `condition` | `string` | `"Near Mint (NM) / Mint"` | État minimum accepté |
| `sourceFile` | `string` | `"lorcery_collection.csv"` | Nom du CSV lu par `index.html` |
| `totalUniqueRows` | `number` | `3077` | Nombre de lignes uniques du CSV |
| `totalPhysicalCopies` | `number` | `3125` | Somme de la colonne `Count` |

---

## Dépannage & bonnes pratiques

- **Doublon de numéro d'export** : si deux fichiers portent le même numéro (ex. `lorcery_collection (18).csv`), toujours départager par `modifiedTime` décroissant.
- **Encodage** : conserver l'UTF-8 sans modifier les noms de colonnes (`Set Number,Card Number,Variant,Count,Language,Name`).
- **Gestion des langues (`Language` dans Lorcery)** :
  - Pour toutes les cartes éditées en français (Sets 1–15, Quêtes `Q1–Q3` et les 169 promos FR), garder `Language = fr` dans Lorcery (une carte de chapitre saisie en `en` ne validera pas une carte FR manquante).
  - Pour les **promos exclusives hors-FR (`[EN]`, `[JP]`, `[ZH]`)**, tu peux désormais saisir leur vraie langue (`en`, `ja`, `zh`) dans Lorcery lors des prochains ajouts : le site accepte aussi bien `en`/`ja`/`zh` que `fr` (utilisé par défaut par Lorcery sur les 14 promos EN du stock existant, que le site corrige automatiquement en **EN**).
- **Sécurité** : ne jamais committer de fichier `.json` de compte de service ni de token GitHub dans le dépôt public. Tout doit passer par **GitHub Secrets** ou les **Propriétés du script** Apps Script.
- **Vérification après déploiement** : contrôler que le site et les données répondent bien en HTTP 200 :
  - `https://loicfontaine-max.github.io/lorcana-wantlist-fr/`
  - `https://loicfontaine-max.github.io/lorcana-wantlist-fr/meta.json`
  - `https://loicfontaine-max.github.io/lorcana-wantlist-fr/lorcery_collection.csv`
- **Cartes promo** : penser à vérifier `promos_catalog.json` si un nouvel export introduit une série promo ou une double finition NF/Foil inédite.
