# AGENTS.md — Guide technique pour un futur LLM

Ce document condense tout ce qu'il faut savoir pour comprendre, maintenir, auditer et faire évoluer le projet **Wantlist Disney Lorcana (FR)** sans casser le site en production ni perdre les règles métier déjà vérifiées.

---

## 1. Identité du projet

| Élément | Valeur |
| :--- | :--- |
| **Lien court** | `https://tinyurl.com/lorcana-silver` → `https://loicfontaine-max.github.io/lorcana-wantlist-fr/` |
| **Site en ligne (GitHub Pages)** | `https://loicfontaine-max.github.io/lorcana-wantlist-fr/` |
| **Dépôt GitHub (public)** | `https://github.com/loicfontaine-max/lorcana-wantlist-fr` (branche `main`, déploiement root `/`) |
| **Dossier local du dépôt** | `/Users/loicfontaine/Documents/Lorcana/lorcana-wantlist-live` |
| **Dossier archives local** | `/Users/loicfontaine/Documents/Lorcana/archives` (contient le zip initial Export #26) |
| **Dossier Google Drive source** | [Lorcana](https://drive.google.com/drive/folders/192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA) (ID `192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA`) |
| **Guide Drive (`LISEZ_MOI_LLM.md`)** | [LISEZ_MOI_LLM.md](https://drive.google.com/file/d/1MltVt_JwRvDqiL_vTDVZbKRjwaAecMct/view) (ID `1MltVt_JwRvDqiL_vTDVZbKRjwaAecMct`) |
| **Miroir Drive (`Site_Wantlist_Live`)** | [Site_Wantlist_Live](https://drive.google.com/drive/folders/173RC6fLs2tynNulzzKLj4EL7TvO18vX9) (ID `173RC6fLs2tynNulzzKLj4EL7TvO18vX9`) |
| **Archives Drive** | `Archives` (`142h8kggvfnymq-r_CbiVQOejGlc6IlQw`) → `Exports_Lorcery` (`1-gZWTB31NqoATlWbenlDart13RSZFtJ7`) & `Anciennes_Wantlists` (`11iEWIHgpj40ingH8vARWRQ3-Doa_lGe8`) |
| **Stack** | Zéro build, architecture modulaire statique (`index.html` + `assets/style.css` + `assets/app.js` + JSON/CSV + PWA) |
| **Déploiement** | GitHub Pages legacy sur branche `main`, dossier `/`, avec `.nojekyll` |
| **Dernier export intégré** | `Export Lorcery #33` (`3 296` lignes uniques / `3 351` exemplaires, `+4` Jumbo `OVR`, **`~2 511 €`** Cardmarket, `50,0 %` complétion) |
| **Modes d'affichage** | Défaut **Cartes manquantes** (`/`) · **Ma Collection** (`?mode=owned` : Vue Classeur, Pépites & Valeur, Journal) · **Multi-Langues** (`?mode=multi`) |

---

## 2. Arborescence & rôle de chaque fichier

| Fichier | Rôle | Modifié par |
| :--- | :--- | :--- |
| `index.html` | Coquille HTML légère (~7 Ko) : en-tête, navigation, barre de filtres, conteneurs de vues, modale d'aperçu Lorcast (`#previewBackdrop`), liens PWA. | Rarement (structure UI) |
| `assets/style.css` | Styles complets thème *Grand Illuminarium* (*Parchemin Clair* & *Nuit d'Encre*), responsive, puces, modale Lorcast, graphique SVG. | Manuel / LLM (UI) |
| `assets/app.js` | Moteur JS pur (`parseCSV`, `computeState`, rendu des onglets, recherche multi-langues, URLs partageables, copie « Fins de sets », aperçu Lorcast en cache mémoire, graphique SVG d'historique, enregistrement SW). **Plus aucune constante embarquée** (`DEFAULT_CATALOG`, `DEFAULT_META`, `FALLBACK_ROWS` supprimés). | Manuel / LLM |
| `assets/icon.svg` | Icône losange Lore dorée (favicon et PWA). | Rarement |
| `manifest.json` | Manifeste PWA (`standalone`, couleurs *Grand Illuminarium*, icône SVG). | Rarement |
| `sw.js` | Service Worker (*network-first* avec fallback cache hors-ligne pour les assets statiques, JSON et CSV). | Rarement |
| `lorcery_collection.csv` | Export brut de l'app **Lorcery** (UTF-8, virgules, RFC-4180). Lu **dynamiquement** via `fetch('./lorcery_collection.csv?t=...')` au chargement. | Auto (`sync_from_drive.py`) ou manuel |
| `meta.json` | Métadonnées d'en-tête (`exportLabel`, `updatedAt`, `deltaLabel`, `language`, `condition`, `sourceFile`, `totalUniqueRows`, `totalPhysicalCopies`). | Auto (`sync_from_drive.py`) ou manuel |
| `history.json` | Historique des exports (plafonné aux 50 derniers) pour le graphique SVG de progression (`nf_poss`, `foil_poss`, `sec_poss`, `promos_poss`, `rows`, `copies`, etc.). | Auto (`sync_from_drive.py`) ou manuel |
| `promos_catalog.json` | Source de vérité des **15 chapitres** (avec `specialCards` explicites pour les `13` cartes hors-grille), **3 quêtes (`Q1–Q3`)**, **21 séries promo/annexes (`353` entrées : `P1–P5`, `PD1–PD2`, `RPH`, `DIS`, `D23`, `C1–C3`, `FA`, `RF`, `CC1–CC2`, `RAV`, `OVR`, `TOK`, `ERR`)**, **couleurs d'encre**, et **disponibilité officielle par langue (`langs[]`, `langsPartial`)**. | Manuel / LLM (à chaque sortie de nouveau set/promo) |
| `cards_names_fr.json` | Dictionnaire `{ "001": { "1": "Ariel - ...", ... }, "003": { "4a": "...", ... }, "009": { "0": "Bruno Madrigal - ...", ... }, "Q1": {...}, ... }` (**3 341 cartes**). | Régénéré depuis LorcanaJSON FR |
| `cards_rarities.json` | Raretés officielles FR par set/numéro (`Commune`, `Inhabituelle`, `Rare`, `Très Rare`, `Légendaire`, `Épique`, `Enchantée`, `Iconique`, `Spécial`). | Régénéré depuis LorcanaJSON FR |
| `prices_cardmarket.json` | Prix EUR cohérents (médiane `trend/avg7/avg30`) et `idProduct` exacts depuis le Price Guide officiel Cardmarket (#19) — `3 341` cartes de sets + `263` promos (incluant `FA`, `RF`, `CC2`, `Q3 #0` et les 4 hors-grille récentes). | Auto (`update_prices.py`) |
| `scripts/update_prices.py` | Récupère quotidiennement Cardmarket `#19` + LorcanaJSON EN + `EXTRA_CARD_CM_IDS` / `EXTRA_PROMO_CM_IDS` pour les 11 fiches récentes. | Rarement |
| `scripts/sync_from_drive.py` | Récupère le dernier `lorcery_collection.csv` ou `lorcery_collection (N)` sur Google Drive (trié par `modifiedTime` desc., CSV desktop, mobile `text/comma-separated-values` ou Google Sheet), mappe `/RBF` → `/RF`, bloque les retours arrière, gère `targetQty` (ex. `FA ×2`), met à jour `meta.json` et `history.json`. | Rarement |
| `scripts/audit_catalog.py` | Audit hebdomadaire lecture seule comparant `promos_catalog.json` à LorcanaJSON FR. | Rarement |
| `.github/workflows/ci.yml` | CI sur push/PR `main` : valide Python, tous les JSON, `node --check` sur `assets/app.js` et `sw.js`, et exécute un smoke test `vm` vérifiant les invariants du catalogue (`Set 3 = 208`, `Set 9 = 205`, `Doubles`, rendu complet). | Rarement |
| `.github/workflows/audit-catalog.yml` | Cron hebdomadaire (lundi 08:00 UTC) lançant `scripts/audit_catalog.py`. | Rarement |
| `.github/workflows/sync-lorcery.yml` | Workflow horaire (`0 * * * *`) + manuel (`workflow_dispatch`) qui exécute `scripts/sync_from_drive.py` et commit/push uniquement si `lorcery_collection.csv`, `meta.json` ou `history.json` a changé. | Rarement |
| `.nojekyll` | Empêche GitHub Pages d'ignorer les fichiers ou de passer Jekyll. | Ne pas supprimer |
| `.gitignore` | Protège contre le commit de `.DS_Store`, `__pycache__/`, `.env`, `*service-account*.json`. | Ne pas affaiblir |
| `README.md` | Documentation utilisateur/vendeur concise. | Lors d'évolutions majeures |
| `MISE_A_JOUR_AUTO.md` | Guide pas-à-pas pour activer la synchro Google Drive (GitHub Actions / Apps Script / manuel). | Si workflow change |
| `AGENTS.md` | Ce fichier — référence technique complète pour futurs agents/LLM. | Lors d'évolutions majeures |

---

## 3. Schémas de données

### 3.1 `lorcery_collection.csv`
En-tête **obligatoire** (ne jamais renommer les colonnes) :
```csv
Set Number,Card Number,Variant,Count,Language,Name
002,6/CC2,foil,1,en,Beast - Tragic Hero
003,4e,normal,1,fr,Dalmatian Puppy - Tail Wagger
001,71,foil,1,fr,Cheshire Cat - Not All There
```
- `Set Number` : `"001"`–`"015"` (zero-padded 3 chiffres) ou `"Q1"`, `"Q2"`, `"Q3"`.
- `Card Number` : entier (`"1"`–`"247"`), variante (`"4a"`–`"4e"`), ou promo (`"10/C1"`, `"24A/P2"`, `"1/PD2"`).
- `Variant` : `"normal"` (NF) ou `"foil"`.
- `Count` : entier ≥ 1.
- `Language` : `"fr"`, `"en"`, `"ja"`, `"zh"`, `"de"`, `"it"`.

### 3.2 `meta.json`
```json
{
  "exportLabel": "Export Lorcery #27",
  "updatedAt": "2026-12-21",
  "deltaLabel": "14 promos exclusives passées en EN · Inventaire langues 100 % conforme",
  "language": "Français (FR) + Promos exclusives [EN/JP/ZH] badgées",
  "condition": "Near Mint (NM) / Mint",
  "sourceFile": "lorcery_collection.csv",
  "totalUniqueRows": 3077,
  "totalPhysicalCopies": 3125
}
```

### 3.3 `history.json`
Tableau JSON d'entrées chronologiques (plafonné aux 50 dernières par `sync_from_drive.py`) alimentant le graphique SVG du Récapitulatif :
```json
[
  {
    "date": "2026-12-21",
    "label": "Export Lorcery #27",
    "rows": 3077,
    "copies": 3125,
    "nf_poss": 2098,
    "foil_poss": 749,
    "sec_poss": 38,
    "promos_poss": 75
  }
]
```

### 3.4 `promos_catalog.json`
- `version` : date ISO (`"YYYY-MM-DD"`).
- `sets[]` : `{ code, num, name, baseMin, baseMax, baseCount, secCount, release, upcoming, note, langs[], langsPartial?, splitCards?, zeroInk? }`.
- `quests[]` : `{ code, name, min, max, total, note, langs[] }`.
- `promos[]` : `{ code, name, note, entries: [{ ref, variant, finish, lang, langs[], name }] }`.
- `inks[]` : 6 encres standard (`Ambre` 1–34, `Améthyste` 35–68, `Émeraude` 69–102, `Rubis` 103–136, `Saphir` 137–170, `Acier` 171–204) + `Base sup.` (205–207, affichée uniquement si `baseMax > 204`).

---

## 4. Règles métier & cas particuliers vérifiés (NE PAS RÉGRESSER)

1. **Chapitres parus (`001`–`014`) = `2 864` cartes de base + `360` secrètes** :
   - **Set 3 (`003`, *Les Terres d'Encres*)** : `baseCount = 208` grâce à `splitCards: { "4": ["4a", "4b", "4c", "4d", "4e"] }` (*Chiot dalmatien*). Chaque variante est suivie **individuellement** en NF et Foil.
   - **Set 9 (`009`, *Fabuleux*)** : `baseMin = 0`, `baseCount = 205`, `zeroInk = "Améthyste"` (*`0/204` Bruno Madrigal - Oncle inaperçu*, NF et Foil).
   - **Set 13 (`013`, *Invasion Épineuse !*)** : `baseMax = 207`, `baseCount = 207`, secrètes `208–245` (`38` secrètes).
   - **Sets 1–2** : `12` secrètes (`205–216`). **Sets 3–8** : `18` secrètes (`205–222`). **Sets 9–12, 14–15** : `38` secrètes (`205–242`).
2. **Cartes spéciales hors-grille (`13`, toutes possédées)** :
   - Numérotées au-delà de `baseMax + secCount` : Set 3 `223`, Set 4 `223–225`, Set 5 `223`, Set 7 `223–224`, Set 8 `223–224`, Set 11 `243`, Set 12 `243`, Set 13 `246–247`.
   - Isolées dans `STATE.overMax`, **jamais** comptées dans les `360` secrètes standard.
3. **Set 15 (`015`, *Entrez en Encresombre*, sortie FR `2027-02-12`)** :
   - `upcoming: true` tant qu'aucune carte `015` n'est présente dans le CSV. Bascule automatiquement en actif dès qu'une carte `015` apparaît.
4. **Set 16** : nom FR officiel annoncé dans LorcanaJSON (`Aventure Cosmique`) mais `0` carte au 21/12/2026 — ne pas l'ajouter tant que les cartes ne sont pas publiées.
5. **Quêtes `Q1`–`Q3` (`104 / 104`, toutes possédées)** :
   - `Q1` (`1–31`), `Q2` (`1–35`), `Q3` (`0–37`, `0` = *Liane*).
6. **Promos & séries annexes (`21` séries, `353` références)** :
   - Finitions NF vérifiées (NE PAS remettre en `foil`) : `1/P1`, `11–13/P1`, `15–17/P2`, `24A/P2`, `32/P2`, `38/P2`, `4/P3`, `23/P3`, `33/P3`, `53/P3`, `61/P3`, `7/P4`, `15/P4`, `6/RPH`, `1–2/C1` NF `[ZH]`, `3–4/C1` NF, `8–10/C1` NF, `5–10/C2`, `15–18/C2`, `20/C2`, `1–5/C3`, `11–12/C3`.
   - Séries complètes : `P1` (41), `P2` (41), `P3` (63), `P4` (12 — `2..6/P4` non révélés), `P5` (1), `PD1` (23), `PD2` (1), `RPH` (7), `DIS` (22), `D23` (17 : `0/D23` + `1–16/D23`), `C1` (18 : `0/C1` + `1–10/C1` avec 7 doubles finitions), `C2` (21 : `0/C2` + `1–20/C2`), `C3` (17), `FA` (30, **`targetQty: 2` → 60 ex. cibles**, exclue de `Doubles` jusqu'à 2 ex., avec noms FR et `cmId`), `RF` (16 *Rainbow Foils*, suffixe Lorcery **`/RBF` mappé vers `/RF`** dans `app.js` et `sync_from_drive.py`), `CC1` (6), `CC2` (6), `RAV` (1), **`OVR` (4 Jumbo *Oversized* marquées `"owned": true` dans `promos_catalog.json` pour persister hors CSV Lorcery)**, **`TOK` (4 jetons *Ink Drop* Set 14)**, **`ERR` (`62/ERR` *Befuddle* + `73/ERR` *Bucky*)**.
   - **Règle de validation de langue** dans `computeState()` :
     - Chapitres `001–015`, Quêtes `Q1–Q3` et promos avec `lang === "FR"` → **exigent `Language = fr`**.
     - Promos exclusives hors-FR (`lang !== "FR"`) → acceptent **`en`/`ja`/`zh` ET `fr`** (compatibilité rétroactive avec l'ancien bug de tag par défaut de Lorcery, qui est tracé dans `STATE.autoCorrectedEnStock`).
8. **Conventions UI à NE PAS régresser** :
   - Ne jamais réintroduire : onglet `Priorités`, bouton `Aide`, bouton `Import CSV`, pill de statut hero, badges hero, toggle thème clair/sombre (Nuit d'Encre permanent), estimation de coût des manquantes dans les en-têtes de chapitres.
   - Bouton discret **`📚 Ma Collection`** (`?mode=owned`) : inverse le site sur les cartes possédées, masque le panier vendeur et active `📖 Classeur`, `💎 Pépites & Valeur` et `🗓️ Journal de progression`.
   - Boutons **`📄 Export vendeur`** (modale avec filtres `Non-Foil / Foil / Secrètes / Promos`, copier & `.txt`) et **`📋 Fins de sets`** utilisent les mêmes séparateurs visuels `━` / `─` et en-têtes `▸ Set X — Nom (nb)`.
   - **Règle d'organisation Google Drive (`192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA`)** : **toujours laisser le dernier `lorcery_collection.csv` (ou `lorcery_collection (N).csv`) à la racine** du dossier car `scripts/sync_from_drive.py` requête uniquement `'192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA' in parents`. Les anciens exports et documents de référence peuvent être rangés dans des sous-dossiers (`01_Exports_Archives/`, `02_Documentation/`, `03_Guides_Achat/`).
7. **Subtilité officielle Italien (`IT`)** (stockée dans `langsPartial`) :
   - Les boosters Sets 1 et 2 ne sont **pas** sortis en italien, mais `49` cartes du Set 1 et `34` du Set 2 existent en `IT` via le coffret *Preludio / Gateway*.
   - `Q2` et `Q3` (ainsi que les cartes hors-grille associées `223–224` Sets 7–8, `243` Sets 11–12, `246–247` Set 13) n'existent pas en `IT`.

---

## 5. Sources externes vérifiées & notes

- **LorcanaJSON FR / EN / DE / IT** (dérivé de l'app officielle Ravensburger) :
  - `https://lorcanajson.org/files/current/fr/allCards.json`
  - `https://lorcanajson.org/files/current/en/allCards.json`
  - `https://lorcanajson.org/files/current/de/allCards.json`
  - `https://lorcanajson.org/files/current/it/allCards.json`
- **Lorcast API** : `https://api.lorcast.com/v0/sets`, `/v0/sets/{id}/cards`, et `/v0/cards/{code}/{num}` (utilisé côté client pour l'aperçu d'image en cache mémoire dans `assets/app.js`).
- **DLPromos.ink** (promos multi-langues `fr`, `en`, `de`, `it`, `ja`, `zh`) : `https://dlpromos.ink/sets` et `https://dlpromos.ink/language/{lang}`.
- **Note Drive** : le fichier `Guide_Achat_Lorcana_FR` présent sur Google Drive n'a pas été re-téléchargé à cause de la limite de quota partagé `gdrive` (`403 rateLimitExceeded`) ; il pourra être consulté plus tard si on ajoute des estimations budgétaires Cardmarket.

---

## 6. Commandes de validation & de maintenance

### 6.1 Valider `assets/app.js` et `sw.js` (syntaxe JS + calcul exact) dans Node.js
```bash
node --check assets/app.js && node --check sw.js && node - << 'EOF'
const fs = require("fs");
const vm = require("vm");
let js = fs.readFileSync("assets/app.js", "utf8").replace(/\binit\(\);\s*$/, "");
const el = () => ({ innerHTML:"", textContent:"", style:{}, value:"", classList:{add(){},remove(){},toggle(){}}, addEventListener(){}, querySelectorAll:()=>[], querySelector:()=>el() });
const sb = {
  console, URL, URLSearchParams,
  localStorage: { getItem: () => null, setItem() {} },
  CSS: { escape: s => s },
  document: { getElementById: () => el(), querySelectorAll: () => [], addEventListener(){}, documentElement: { getAttribute: () => null, setAttribute(){}, removeAttribute(){} } },
  navigator: {},
  location: { protocol: "https:", origin: "https://example.com", pathname: "/" },
  window: { location: { href: "https://example.com/", origin: "https://example.com", pathname: "/", search: "" }, history: { replaceState(){} } }
};
vm.createContext(sb);
vm.runInContext(
  js +
  "\nCATALOG = " + fs.readFileSync("promos_catalog.json", "utf8") + ";" +
  "\nCARD_NAMES = " + fs.readFileSync("cards_names_fr.json", "utf8") + ";" +
  "\nMETA = " + fs.readFileSync("meta.json", "utf8") + ";" +
  "\nHISTORY = " + fs.readFileSync("history.json", "utf8") + ";" +
  "\nconst p = parseCSV(" + JSON.stringify(fs.readFileSync("lorcery_collection.csv", "utf8")) + ");" +
  "\nSTATE = computeState(p.rows, p.physical);" +
  "\nrenderAll(); renderPromos(); renderSummary(); renderAdmin(); renderSearch('Elsa'); renderSearch('Bruno');" +
  "\nthis.__RES = { rows: p.rows.length, physical: p.physical, overMax: STATE.overMax.length, autoEn: STATE.autoCorrectedEnStock.length, s3Base: STATE.sets.find(s=>s.num===3).baseCount, s9Base: STATE.sets.find(s=>s.num===9).baseCount };",
  sb
);
console.log("ENGINE OK:", JSON.stringify(sb.__RES));
EOF
```

### 6.2 Valider `scripts/sync_from_drive.py`, les JSON et les workflows YAML
```bash
python3 -m py_compile scripts/sync_from_drive.py && \
python3 scripts/sync_from_drive.py && \
python3 -c 'import json,pathlib; [json.loads(pathlib.Path(f).read_text(encoding="utf-8")) for f in ["promos_catalog.json","cards_names_fr.json","meta.json","history.json","manifest.json"]]; print("JSON OK")' && \
ruby -e 'require "yaml"; [".github/workflows/ci.yml",".github/workflows/sync-lorcery.yml"].each{|f| YAML.load_file(f)}; puts "YAML OK"'
```

### 6.3 Vérifier la mise en ligne GitHub Pages après `git push`
```bash
gh api /repos/loicfontaine-max/lorcana-wantlist-fr/pages/builds/latest --jq '{status:.status,commit:.commit[0:7],error:.error.message}'
```

---

## 7. Pièges courants à éviter

1. **Ne jamais committer de clé de compte de service Google Cloud ni de token GitHub** : le dépôt est **public**. Utiliser uniquement le secret GitHub `GDRIVE_SA_KEY`.
2. **Ne pas supprimer la sortie `return 0` quand `GDRIVE_SA_KEY` est absent** dans `scripts/sync_from_drive.py`, sinon le cron horaire échouera en rouge tant que l'utilisateur n'a pas ajouté le secret.
3. **Ne jamais modifier les noms de colonnes de `lorcery_collection.csv`**.
4. **Ne pas remettre l'onglet « Priorités »** : l'utilisateur a explicitement demandé son retrait (ouverture par défaut sur **Par Chapitre 1–15**).
5. **Toujours vérifier que les lignes de `lorcery_collection.csv` possédées par l'utilisateur matchent à 100 % `promos_catalog.json`** après toute modification du catalogue (`0` promo ignorée).
6. **Éviter les appels répétés au CLI `gdrive` en rafale** : le projet OAuth partagé peut renvoyer un `403 rateLimitExceeded` (quota/minute).
7. **L'application ne fonctionne pas en `file://`** (constantes embarquées supprimées) : utiliser un serveur HTTP local (`python3 -m http.server 8000`) ou GitHub Pages.
8. **Ne pas casser la synchro Drive en déplaçant le dernier export** : `sync_from_drive.py` cherche `lorcery_collection` uniquement à la **racine** de `192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA` (jamais récursivement dans les sous-dossiers).
9. **Cache navigateur / Service Worker** : à chaque modification de `assets/style.css` ou `assets/app.js`, incrémenter `?v=...` dans `index.html` ET `CACHE_NAME` dans `sw.js`.
