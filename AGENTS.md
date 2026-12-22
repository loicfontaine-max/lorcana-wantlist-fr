# AGENTS.md — Guide technique pour un futur LLM

Ce document condense tout ce qu'il faut savoir pour comprendre, maintenir, auditer et faire évoluer le projet **Wantlist Disney Lorcana (FR)** sans casser le site en production ni perdre les règles métier déjà vérifiées.

---

## 1. Identité du projet

| Élément | Valeur |
| :--- | :--- |
| **Site en ligne (GitHub Pages)** | `https://loicfontaine-max.github.io/lorcana-wantlist-fr/` |
| **Dépôt GitHub (public)** | `https://github.com/loicfontaine-max/lorcana-wantlist-fr` (branche `main`, déploiement root `/`) |
| **Dossier local du dépôt** | `/Users/loicfontaine/Documents/Lorcana/lorcana-wantlist-live` |
| **Dossier archives local** | `/Users/loicfontaine/Documents/Lorcana/archives` (contient le zip initial Export #26) |
| **Dossier Google Drive source** | ID `192C1lAjZ4nuxRSh-Iol5GyJynk3lPvdA` (contient les exports `lorcery_collection (N).csv` + docs V12) |
| **Stack** | Zéro build, HTML/CSS/JS natifs dans un seul `index.html` + fichiers JSON/CSV statiques |
| **Déploiement** | GitHub Pages legacy sur branche `main`, dossier `/`, avec `.nojekyll` |
| **Dernier export intégré** | `Export Lorcery #27` (base #26 + 14 promos exclusives passées en `lang=en`, `3 077` lignes uniques / `3 125` exemplaires) |

---

## 2. Arborescence & rôle de chaque fichier

| Fichier | Rôle | Modifié par |
| :--- | :--- | :--- |
| `index.html` | Application complète (CSS thème *Grand Illuminarium*, HTML, moteur JS `parseCSV` + `computeState` + UI + fallback embarqué `DEFAULT_CATALOG`, `DEFAULT_META`, `FALLBACK_ROWS`). | Manuel / LLM (re-synchroniser les constantes embarquées lors des mises à jour de schéma/catalogue) |
| `lorcery_collection.csv` | Export brut de l'app **Lorcery** (UTF-8, virgules, RFC-4180). Lu **dynamiquement** via `fetch('./lorcery_collection.csv?t=...')` au chargement. | Auto (`sync_from_drive.py`) ou manuel |
| `meta.json` | Métadonnées d'en-tête (`exportLabel`, `updatedAt`, `deltaLabel`, `language`, `condition`, `sourceFile`, `totalUniqueRows`, `totalPhysicalCopies`). | Auto (`sync_from_drive.py`) ou manuel |
| `promos_catalog.json` | Source de vérité des **15 chapitres**, **3 quêtes (`Q1–Q3`)**, **18 séries promo (`338` entrées)**, **couleurs d'encre**, et **disponibilité officielle par langue (`langs[]`, `langsPartial`)**. | Manuel / LLM (à chaque sortie de nouveau set/promo) |
| `cards_names_fr.json` | Dictionnaire `{ "001": { "1": "Ariel - ...", ... }, "003": { "4a": "...", ... }, "009": { "0": "Bruno Madrigal - ...", ... }, "Q1": {...}, ... }` (**3 341 cartes**). | Régénéré depuis LorcanaJSON FR |
| `scripts/sync_from_drive.py` | Script Python qui récupère le dernier `lorcery_collection (N).csv` sur Google Drive, compare SHA-256, recalcule `meta.json` et écrit les 2 fichiers. Si `GDRIVE_SA_KEY` est absent, affiche `::warning::` et **sort avec code `0`**. | Rarement (ne pas casser la gestion doublons ni `compute_stats`) |
| `.github/workflows/sync-lorcery.yml` | Workflow horaire (`0 * * * *`) + manuel (`workflow_dispatch`) qui exécute `scripts/sync_from_drive.py` et commit/push uniquement si `lorcery_collection.csv` ou `meta.json` a changé. | Rarement |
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

### 3.3 `promos_catalog.json`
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
6. **Promos (`18` séries, `338` références : `169` FR + `169` hors-FR)** :
   - Finitions NF vérifiées (NE PAS remettre en `foil`) : `1/P1`, `11–13/P1`, `15–17/P2`, `24A/P2`, `32/P2`, `38/P2`, `4/P3`, `23/P3`, `33/P3`, `53/P3`, `61/P3`, `7/P4`, `15/P4`, `6/RPH`, `3–4/C1` NF, `8–10/C1` NF, `5–10/C2`, `15–18/C2`, `20/C2`, `1–5/C3`, `11–12/C3`.
   - Séries complètes : `P1` (41), `P2` (41), `P3` (63), `P4` (12 — `2..6/P4` non révélés), `P5` (1), `PD1` (23), `PD2` (1), `RPH` (7), `DIS` (22), `D23` (16), `C1` (15), `C2` (20), `C3` (17), `FA` (30), `RF` (16), `CC1` (6), `CC2` (6), `RAV` (1).
   - **Règle de validation de langue** dans `computeState()` :
     - Chapitres `001–015`, Quêtes `Q1–Q3` et promos avec `lang === "FR"` → **exigent `Language = fr`**.
     - Promos exclusives hors-FR (`lang !== "FR"`) → acceptent **`en`/`ja`/`zh` ET `fr`** (compatibilité rétroactive avec l'ancien bug de tag par défaut de Lorcery, qui est tracé dans `STATE.autoCorrectedEnStock`).
7. **Subtilité officielle Italien (`IT`)** (stockée dans `langsPartial`) :
   - Les boosters Sets 1 et 2 ne sont **pas** sortis en italien, mais `49` cartes du Set 1 et `34` du Set 2 existent en `IT` via le coffret *Preludio / Gateway*.
   - `Q2` et `Q3` (ainsi que les cartes hors-grille associées `223–224` Sets 7–8, `243` Sets 11–12, `246–247` Set 13) n'existent pas en `IT`.

---

## 5. Constantes embarquées dans `index.html` (mode hors-ligne)

`index.html` charge les données en live via `fetch()`. En secours (si ouvert en `file://`), il embarque :
- `const DEFAULT_CATALOG = {...};` — copie minifiée sur **une seule ligne** de `promos_catalog.json`.
- `const DEFAULT_META = {...};` — copie minifiée sur **une seule ligne** de `meta.json`.
- `const FALLBACK_ROWS = [...];` — tableau compact `[setNo, cardNo, isFoil(0|1), count, optLang]`.

> Dès que tu modifies `promos_catalog.json` ou `meta.json`, resynchronise `DEFAULT_CATALOG` / `DEFAULT_META` (et idéalement `FALLBACK_ROWS` si le CSV change de façon majeure) avec le script Python ci-dessous.

---

## 6. Sources externes vérifiées

- **LorcanaJSON FR / EN / DE / IT** (dérivé de l'app officielle Ravensburger) :
  - `https://lorcanajson.org/files/current/fr/allCards.json`
  - `https://lorcanajson.org/files/current/en/allCards.json`
  - `https://lorcanajson.org/files/current/de/allCards.json`
  - `https://lorcanajson.org/files/current/it/allCards.json`
- **Lorcast API** : `https://api.lorcast.com/v0/sets` et `/v0/sets/{id}/cards`
- **DLPromos.ink** (promos multi-langues `fr`, `en`, `de`, `it`, `ja`, `zh`) : `https://dlpromos.ink/sets` et `https://dlpromos.ink/language/{lang}`

---

## 7. Commandes de validation & de maintenance

### 7.1 Valider `index.html` (syntaxe JS + calcul exact) dans Node.js
```bash
node - << 'EOF'
const fs = require("fs");
const vm = require("vm");
let js = fs.readFileSync("index.html", "utf8").match(/<script>([\s\S]*?)<\/script>/)[1].replace(/\binit\(\);\s*$/, "");
const el = () => ({ innerHTML:"", textContent:"", style:{}, value:"", classList:{add(){},remove(){},toggle(){}}, addEventListener(){}, querySelectorAll:()=>[], querySelector:()=>el() });
const sb = { console, localStorage:{getItem:()=>null,setItem(){}}, CSS:{escape:s=>s}, document:{getElementById:()=>el(),querySelectorAll:()=>[],documentElement:{getAttribute:()=>null,setAttribute(){},removeAttribute(){}}}, navigator:{}, window:{} };
vm.createContext(sb);
vm.runInContext(js + "\nCARD_NAMES=" + fs.readFileSync("cards_names_fr.json","utf8") + ";\nconst p=parseCSV(" + JSON.stringify(fs.readFileSync("lorcery_collection.csv","utf8")) + ");\nSTATE=computeState(p.rows,p.physical);renderAll();renderPromos();renderSummary();renderAdmin();renderSearch('Elsa');this.__T=STATE.totals;this.__O=STATE.overMax.length;this.__A=STATE.autoCorrectedEnStock.length;", sb);
console.log({ totals: sb.__T, overMax: sb.__O, autoCorrectedEnStock: sb.__A });
EOF
```

### 7.2 Valider `scripts/sync_from_drive.py` et `.github/workflows/sync-lorcery.yml`
```bash
python3 -m py_compile scripts/sync_from_drive.py && \
ruby -e 'require "yaml"; YAML.load_file(".github/workflows/sync-lorcery.yml"); puts "YAML OK"'
```

### 7.3 Resynchroniser `DEFAULT_CATALOG` et `DEFAULT_META` dans `index.html`
```bash
python3 - << 'EOF'
import json, re
from pathlib import Path
html = Path("index.html").read_text(encoding="utf-8")
for const_name, fname in [("DEFAULT_CATALOG", "promos_catalog.json"), ("DEFAULT_META", "meta.json")]:
    payload = json.dumps(json.loads(Path(fname).read_text(encoding="utf-8")), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    html, n = re.subn(rf"const {const_name} = \{{[^\n]*\}};", lambda _: f"const {const_name} = {payload};", html, count=1)
    assert n == 1, f"{const_name} not updated"
Path("index.html").write_text(html, encoding="utf-8")
EOF
```

### 7.4 Vérifier la mise en ligne GitHub Pages après `git push`
```bash
gh api /repos/loicfontaine-max/lorcana-wantlist-fr/pages/builds/latest --jq '{status:.status,commit:.commit[0:7],error:.error.message}'
```

---

## 8. Pièges courants à éviter

1. **Ne jamais committer de clé de compte de service Google Cloud ni de token GitHub** : le dépôt est **public**. Utiliser uniquement le secret GitHub `GDRIVE_SA_KEY`.
2. **Ne pas supprimer la sortie `return 0` quand `GDRIVE_SA_KEY` est absent** dans `scripts/sync_from_drive.py`, sinon le cron horaire échouera en rouge tant que l'utilisateur n'a pas ajouté le secret.
3. **Ne jamais modifier les noms de colonnes de `lorcery_collection.csv`**.
4. **Ne pas remettre l'onglet « Priorités »** : l'utilisateur a explicitement demandé son retrait (ouverture par défaut sur **Par Chapitre 1–15**).
5. **Toujours vérifier que les lignes de `lorcery_collection.csv` possédées par l'utilisateur matchent à 100 % `promos_catalog.json`** après toute modification du catalogue (`0` promo ignorée).
6. **Éviter les appels répétés au CLI `gdrive` en rafale** : le projet OAuth partagé peut renvoyer un `403 rateLimitExceeded` (quota/minute).
