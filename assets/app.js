// =========================================================================
// CONFIGURATION & CATALOGUE EMBARQUÉ (surchargé par promos_catalog.json)
// =========================================================================

// État global de l'application
let CATALOG = { sets: [], quests: [], promos: [], inks: [] };
let META = { exportLabel: "Lorcery", updatedAt: "", deltaLabel: "", language: "Français (FR) + Promos exclusives [EN/JP/ZH] badgées", condition: "Near Mint (NM) / Mint" };
let HISTORY = [];
const LORCAST_CACHE = new Map();
const CHIP_REGISTRY = new Map();
let previewCurrentItem = null;
let CARD_NAMES = {};       // dictionnaire officiel FR chargé depuis cards_names_fr.json
let CARD_RARITIES = {};    // dictionnaire des raretés FR chargé depuis cards_rarities.json
let CARD_PRICES = { updatedAt: "", cards: {} }; // prix Cardmarket EUR (prices_cardmarket.json)
let STATE = null;          // résultat calculé (sets, quests, promos, totals, overMax, duplicates)
let SOURCE_MODE = "local"; // "live" | "local" | "custom"
let activeTab = "chapters";
let chapterFilter = "all"; // all | nf | foil | sec
let inkFilter = "all";     // all | Ambre | Améthyste | Émeraude | Rubis | Saphir | Acier
let rarityFilter = "all";  // all | Commune | Inhabituelle | Rare | Très Rare | Légendaire | Épique | Enchantée | Iconique
let chapterView = "chips"; // chips (cliquable par défaut !) | compact
let showCardNames = false; // afficher le nom FR sur chaque puce de chapitre
let chapterSort = "num";   // num | closest (presque complets en NF d'abord)
let filtersOpen = false;   // tiroir filtres avancés (encre / rareté / noms / tri) fermé par défaut
let promoLangFilter = "all"; // all | fr | nonfr
let doublesFilter = "all"; // all | normal | foil | promo
let doublesQuery = "";
let ownedMode = false;     // false = Cartes manquantes (défaut) | true = Ma Collection (cartes possédées)
let gemsFilter = "all";    // all | sec | promo | foil | nf | over10
let gemsQuery = "";
let multiLangMode = false; // false = Master Set FR | true = Collection Multi-Langues
let mlSelectedLang = "all"; // all | FR | EN | DE | IT | JP | ZH
let RAW_OWNED_ROWS = [];

const ALL_LANGS = [
  { code: "FR", csv: "fr", flag: "🇫🇷", name: "Français", cmLang: 2 },
  { code: "EN", csv: "en", flag: "🇬🇧", name: "English", cmLang: 1 },
  { code: "DE", csv: "de", flag: "🇩🇪", name: "Deutsch", cmLang: 3 },
  { code: "IT", csv: "it", flag: "🇮🇹", name: "Italiano", cmLang: 5 },
  { code: "JP", csv: "ja", flag: "🇯🇵", name: "日本語", cmLang: null },
  { code: "ZH", csv: "zh", flag: "🇨🇳", name: "中文", cmLang: null }
];
const LANG_BY_CODE = Object.fromEntries(ALL_LANGS.map(l => [l.code, l]));
let openChapters = new Set();
let openPromos = new Set();
let openQuests = new Set();

// Panier vendeur (persisté en localStorage)
const CART_KEY = "lorcana_wantlist_seller_cart_v1";
let cart = new Map();
try {
  const saved = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
  if (Array.isArray(saved)) saved.forEach(item => cart.set(item.key, item));
} catch (_) {}

function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify([...cart.values()])); } catch (_) {}
  updateCartUI();
}

// Utilitaires
const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const fmtInt = n => Number(n).toLocaleString("fr-FR");
const fmtPct = (num, den) => den ? ((num / den) * 100).toFixed(1).replace(".", ",") + " %" : "0,0 %";
const normSearch = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

function getCardName(setCodeOrNum, tok) {
  const code = typeof setCodeOrNum === "number" ? String(setCodeOrNum).padStart(3, "0") : String(setCodeOrNum);
  const map = CARD_NAMES[code];
  if (!map) return "";
  return map[String(tok).toLowerCase()] || map[String(tok)] || "";
}

function getCardRarity(setCodeOrNum, tok) {
  const code = typeof setCodeOrNum === "number" ? String(setCodeOrNum).padStart(3, "0") : String(setCodeOrNum);
  const map = CARD_RARITIES[code];
  if (!map) return "";
  return map[String(tok).toLowerCase()] || map[String(tok)] || "";
}

function matchesRarity(setCode, tok) {
  if (rarityFilter === "all") return true;
  const r = getCardRarity(setCode, tok);
  return r === rarityFilter;
}

function buildCardmarketUrl(item) {
  const lt = (item && item.langTag ? String(item.langTag).toUpperCase() : "FR");
  const cmLang = LANG_BY_CODE[lt] ? LANG_BY_CODE[lt].cmLang : 2;
  const langParam = cmLang ? `&language=${cmLang}` : "";
  const entry = item && (item.promoRef || (item.previewSet && item.previewNum))
    ? getCardPriceEntry(item.promoRef ? "" : item.previewSet, item.promoRef || item.previewNum)
    : null;
  if (entry && entry[2]) {
    return `https://www.cardmarket.com/fr/Lorcana/Products?idProduct=${encodeURIComponent(entry[2])}${langParam}&minCondition=2`;
  }
  const baseName = (item && item.cardName ? item.cardName.split(" - ")[0] : (item && item.label) || "").trim();
  const q = encodeURIComponent(baseName);
  return `https://www.cardmarket.com/fr/Lorcana/Products/Search?searchString=${q}${langParam}&minCondition=2`;
}

function fmtEur(val) {
  if (val == null || isNaN(val)) return "";
  return Number(val).toFixed(2).replace(".", ",") + " €";
}

function fmtEurCompact(val) {
  if (val == null || isNaN(val) || val <= 0) return "—";
  return Math.round(Number(val)).toLocaleString("fr-FR") + " €";
}

function computeCollectionValueEur() {
  if (STATE && STATE.valueSummary && STATE.valueSummary.totalVal > 0) {
    return { total: STATE.valueSummary.totalVal, pricedRows: STATE.valueSummary.pricedCount };
  }
  let total = 0;
  let pricedRows = 0;
  for (const r of RAW_OWNED_ROWS) {
    const p = getCardPrice(r.setNo, r.cardNo, r.variant === "foil");
    if (p && p > 0) {
      total += p * (r.count || 1);
      pricedRows++;
    }
  }
  return { total, pricedRows };
}

function updateHeroStats(pctStr) {
  const pctEl = document.getElementById("heroPctVal");
  const eurEl = document.getElementById("heroEurVal");
  const pill = document.getElementById("heroStatPill");
  if (pctEl) pctEl.textContent = pctStr;
  if (eurEl) {
    const { total, pricedRows } = computeCollectionValueEur();
    eurEl.textContent = total > 0 ? `~${fmtEurCompact(total)}` : "—";
    if (pill && pill.setAttribute && pricedRows > 0) {
      pill.setAttribute(
        "title",
        `Complétion : ${pctStr} · Valeur estimée Cardmarket : ${fmtEur(total)} (${pricedRows} réf. cotées au ${formatDateFR(CARD_PRICES.updatedAt)})`
      );
    }
  }
}

function getCardPriceEntry(setCodeOrNum, tok) {
  const tokStr = String(tok ?? "").trim();
  const prMap = CARD_PRICES && CARD_PRICES.promos;
  if (tokStr.includes("/") && prMap) {
    return prMap[tokStr.toUpperCase()] || null;
  }
  const raw = String(setCodeOrNum ?? "").trim();
  if (raw && !/^\d+$/.test(raw) && !raw.startsWith("Q") && prMap) {
    const pHit = prMap[`${tokStr.toUpperCase()}/${raw.toUpperCase()}`];
    if (pHit) return pHit;
  }
  const code = /^\d+$/.test(raw) ? raw.padStart(3, "0") : raw;
  const map = CARD_PRICES && CARD_PRICES.cards && CARD_PRICES.cards[code];
  if (!map) return null;
  return map[tokStr.toLowerCase()] || map[tokStr] || null;
}

function getCardPrice(setCodeOrNum, tok, isFoil = false) {
  const entry = getCardPriceEntry(setCodeOrNum, tok);
  if (!entry) return null;
  const v = isFoil ? (entry[1] ?? entry[0]) : (entry[0] ?? entry[1]);
  return typeof v === "number" && v > 0 ? v : null;
}

function displayInkName(name) {
  return name === "Base sup." ? "Cartes 205–207" : name;
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2400);
}

function copyText(txt, okMsg = "Copié dans le presse-papiers !") {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => toast(okMsg)).catch(() => fallbackCopy(txt, okMsg));
  } else {
    fallbackCopy(txt, okMsg);
  }
}
function fallbackCopy(txt, okMsg) {
  const ta = document.createElement("textarea");
  ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); toast(okMsg); } catch (_) { toast("Impossible de copier automatiquement."); }
  document.body.removeChild(ta);
}

// Parseur CSV RFC-4180 (gère virgules, guillemets et colonne Language)
function parseCSV(text) {
  const rows = [];
  let row = [], cur = "", inQuotes = false;
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cur += '"'; i++; }
        else { inQuotes = false; }
      } else { cur += ch; }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") { row.push(cur); cur = ""; }
      else if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) { row.push(cur); rows.push(row); }
  if (!rows.length) return { rows: [], physical: 0 };
  const hdr = rows[0].map(h => h.trim().toLowerCase());
  const iSet = hdr.indexOf("set number");
  const iCard = hdr.indexOf("card number");
  const iVar = hdr.indexOf("variant");
  const iCnt = hdr.indexOf("count");
  const iLang = hdr.indexOf("language");
  const iName = hdr.indexOf("name");
  if (iSet < 0 || iCard < 0 || iVar < 0) {
    throw new Error("En-tête CSV Lorcery non reconnu (colonnes attendues : Set Number, Card Number, Variant, Count, Language, Name).");
  }
  const dedup = new Map();
  let physical = 0;
  for (let r = 1; r < rows.length; r++) {
    const line = rows[r];
    if (!line || line.length < 3) continue;
    const setNo = (line[iSet] || "").trim();
    const cardNoRaw = (line[iCard] || "").trim();
    let cardNo = cardNoRaw;
    if (cardNoRaw.includes("/")) {
      const [np, sp] = cardNoRaw.split("/", 2);
      const npNorm = /^\d+[a-z]$/i.test(np) ? np.slice(0, -1) + np.slice(-1).toUpperCase() : np;
      const spRaw = sp.toUpperCase();
      const spNorm = spRaw === "RBF" ? "RF" : spRaw;
      cardNo = `${npNorm}/${spNorm}`;
    } else if (/^\d+[a-z]$/i.test(cardNoRaw)) {
      cardNo = cardNoRaw.toLowerCase();
    }
    const variant = (line[iVar] || "").trim().toLowerCase();
    if (!setNo || !cardNo || !variant) continue;
    const cnt = Math.max(1, parseInt((line[iCnt] || "1").trim(), 10) || 1);
    const lang = (iLang >= 0 ? (line[iLang] || "fr") : "fr").trim().toLowerCase() || "fr";
    const name = iName >= 0 ? (line[iName] || "").trim() : "";
    const k = `${setNo}|${cardNo}|${variant}`;
    physical += cnt;
    if (!dedup.has(k)) {
      dedup.set(k, {
        setNo, cardNo, variant, count: cnt, lang,
        hasFr: lang === "fr",
        frCount: lang === "fr" ? cnt : 0,
        langCounts: { [lang]: cnt },
        langs: [lang], name
      });
    } else {
      const prev = dedup.get(k);
      prev.count += cnt;
      if (lang === "fr") { prev.hasFr = true; prev.lang = "fr"; prev.frCount = (prev.frCount || 0) + cnt; }
      prev.langCounts[lang] = (prev.langCounts[lang] || 0) + cnt;
      if (!prev.langs.includes(lang)) prev.langs.push(lang);
      if (!prev.name && name) prev.name = name;
    }
  }
  return { rows: [...dedup.values()], physical };
}

// Utilitaires pour jetons de cartes (entiers 0..207 + variantes ex. 4a..4e)
function tokenBaseNum(tok) {
  if (typeof tok === "number") return tok;
  const m = String(tok).match(/^(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

function tokenSortVal(tok) {
  if (typeof tok === "number") return tok;
  const m = String(tok).match(/^(\d+)([a-z])$/i);
  if (m) return parseInt(m[1], 10) + (m[2].toLowerCase().charCodeAt(0) - 96) * 0.01;
  return parseFloat(tok) || 0;
}

function expectedBaseTokens(sc) {
  const out = [];
  const bMin = sc.baseMin ?? 1;
  const splits = sc.splitCards || {};
  for (let n = bMin; n <= sc.baseMax; n++) {
    const sp = splits[String(n)];
    if (sp && sp.length) sp.forEach(t => out.push(t));
    else out.push(n);
  }
  return out;
}

function compactRanges(tokens) {
  if (!tokens.length) return "—";
  const uniq = [];
  const seen = new Set();
  for (const t of tokens) {
    const k = String(t);
    if (!seen.has(k)) { seen.add(k); uniq.push(t); }
  }
  uniq.sort((a, b) => tokenSortVal(a) - tokenSortVal(b));
  const out = [];
  let rangeStart = null, rangePrev = null;
  const flushRange = () => {
    if (rangeStart !== null) {
      out.push(rangeStart === rangePrev ? `${rangeStart}` : `${rangeStart}–${rangePrev}`);
      rangeStart = rangePrev = null;
    }
  };
  for (const tok of uniq) {
    if (typeof tok === "number" && Number.isInteger(tok)) {
      if (rangeStart === null) { rangeStart = rangePrev = tok; }
      else if (tok === rangePrev + 1) { rangePrev = tok; }
      else { flushRange(); rangeStart = rangePrev = tok; }
    } else {
      flushRange();
      out.push(String(tok));
    }
  }
  flushRange();
  return out.join(", ");
}

function groupByInk(tokens, baseMax, zeroInk = "") {
  const groups = [];
  for (const ink of CATALOG.inks) {
    if (ink.name === "Base sup." && baseMax <= 204) continue;
    if (inkFilter !== "all" && ink.name !== inkFilter && !(inkFilter === "Base sup." && ink.name === "Base sup.")) {
      // Si filtre d'encre actif, on garde uniquement l'encre choisie
      if (ink.name !== inkFilter) continue;
    }
    const hi = ink.name === "Base sup." ? baseMax : ink.max;
    const sub = tokens.filter(t => {
      const n = tokenBaseNum(t);
      if (n === 0) return zeroInk ? ink.name === zeroInk : ink.min === 1;
      return n >= ink.min && n <= hi;
    }).sort((a, b) => tokenSortVal(a) - tokenSortVal(b));
    if (sub.length) groups.push({ ink, nums: sub });
  }
  return groups;
}

// Moteur de calcul complet
function computeState(ownedRows, physicalCopies) {
  RAW_OWNED_ROWS = ownedRows;
  const rowKeySet = new Set();
  const bySet = new Map();
  const promoOwnedMap = new Map();
  const questOwned = new Map();
  let nonFrIgnoredSetRows = 0;

  for (const r of ownedRows) {
    rowKeySet.add(`${r.setNo}|${r.cardNo}|${r.variant}`);
    if (r.cardNo.includes("/")) {
      const pk = `${r.cardNo}|${r.variant}`;
      if (!promoOwnedMap.has(pk)) {
        promoOwnedMap.set(pk, { ...r, langCounts: { ...(r.langCounts || {}) } });
      } else {
        const prev = promoOwnedMap.get(pk);
        prev.count += r.count;
        prev.frCount = (prev.frCount || 0) + (r.frCount || 0);
        if (r.hasFr) prev.hasFr = true;
        for (const [lg, c] of Object.entries(r.langCounts || {})) {
          prev.langCounts[lg] = (prev.langCounts[lg] || 0) + c;
          if (!prev.langs.includes(lg)) prev.langs.push(lg);
        }
      }
    } else if (r.setNo.startsWith("Q")) {
      if (!r.hasFr) { nonFrIgnoredSetRows++; continue; }
      if (!questOwned.has(r.setNo)) questOwned.set(r.setNo, new Set());
      questOwned.get(r.setNo).add(parseInt(r.cardNo, 10));
    } else {
      if (!r.hasFr) { nonFrIgnoredSetRows++; continue; }
      if (!bySet.has(r.setNo)) bySet.set(r.setNo, []);
      bySet.get(r.setNo).push(r);
    }
  }

  const sets = [];
  const overMax = [];
  const overMaxMissing = [];
  let nfP14 = 0, nfM14 = 0, fP14 = 0, fM14 = 0, sP14 = 0, sM14 = 0, base14 = 0, sec14 = 0;

  for (const sc of CATALOG.sets) {
    const list = bySet.get(sc.code) || [];
    const hasAny = list.length > 0;
    const upcoming = sc.upcoming && !hasAny;
    const bMin = sc.baseMin ?? 1;
    const splits = sc.splitCards || {};
    const baseTokens = expectedBaseTokens(sc);
    const baseCount = baseTokens.length;
    const overOwnedByNum = new Map();

    const nfSet = new Set(), fSet = new Set(), secSet = new Set();
    const qtyMap = {};
    let nfEur = 0, fEur = 0, sEur = 0, specialEur = 0;
    for (const r of list) {
      const cnt = r.frCount || r.count || 1;
      const unitP = getCardPrice(sc.code, r.cardNo, r.variant === "foil") || 0;
      const rowEur = unitP * cnt;
      if (/^\d+$/.test(r.cardNo)) {
        const num = parseInt(r.cardNo, 10);
        if (splits[String(num)]) {
          const fallbackTok = splits[String(num)][0];
          if (r.variant === "normal") { nfSet.add(fallbackTok); qtyMap[`NF|${fallbackTok}`] = (qtyMap[`NF|${fallbackTok}`] || 0) + cnt; nfEur += rowEur; }
          else if (r.variant === "foil") { fSet.add(fallbackTok); qtyMap[`Foil|${fallbackTok}`] = (qtyMap[`Foil|${fallbackTok}`] || 0) + cnt; fEur += rowEur; }
        } else if (num >= bMin && num <= sc.baseMax) {
          if (r.variant === "normal") { nfSet.add(num); qtyMap[`NF|${num}`] = (qtyMap[`NF|${num}`] || 0) + cnt; nfEur += rowEur; }
          else if (r.variant === "foil") { fSet.add(num); qtyMap[`Foil|${num}`] = (qtyMap[`Foil|${num}`] || 0) + cnt; fEur += rowEur; }
        } else if (num > sc.baseMax && num <= sc.baseMax + sc.secCount) {
          secSet.add(num); qtyMap[`SEC|${num}`] = (qtyMap[`SEC|${num}`] || 0) + cnt; sEur += rowEur;
        } else if (num > sc.baseMax + sc.secCount) {
          overOwnedByNum.set(num, r);
          specialEur += rowEur;
          overMax.push({ set: `Set ${sc.num}`, setNum: sc.num, num, cardNo: r.cardNo, variant: r.variant, count: cnt, name: getCardName(sc.code, r.cardNo) || r.name });
        }
      } else {
        const mSplit = r.cardNo.match(/^(\d+)([a-z])$/i);
        if (mSplit && splits[mSplit[1]]) {
          const tok = r.cardNo.toLowerCase();
          if (splits[mSplit[1]].includes(tok)) {
            if (r.variant === "normal") { nfSet.add(tok); qtyMap[`NF|${tok}`] = (qtyMap[`NF|${tok}`] || 0) + cnt; nfEur += rowEur; }
            else if (r.variant === "foil") { fSet.add(tok); qtyMap[`Foil|${tok}`] = (qtyMap[`Foil|${tok}`] || 0) + cnt; fEur += rowEur; }
          }
        }
      }
    }

    const specialOwned = [];
    for (const sp of (sc.specialCards || [])) {
      if (overOwnedByNum.has(sp.num)) {
        const r = overOwnedByNum.get(sp.num);
        specialOwned.push({ ...sp, count: r.frCount || r.count || 1 });
      } else if ((sp.langs || ["FR"]).includes("FR")) {
        overMaxMissing.push({ set: `Set ${sc.num}`, setNum: sc.num, num: sp.num, variant: sp.variant, name: sp.name });
      }
    }

    const nfMiss = [], fMiss = [], sMiss = [];
    const nfOwned = [], fOwned = [], sOwned = [];
    for (const tok of baseTokens) {
      if (nfSet.has(tok)) nfOwned.push(tok); else nfMiss.push(tok);
      if (fSet.has(tok)) fOwned.push(tok); else fMiss.push(tok);
    }
    for (let n = sc.baseMax + 1; n <= sc.baseMax + sc.secCount; n++) {
      if (secSet.has(n)) sOwned.push(n); else sMiss.push(n);
    }

    const st = {
      ...sc, baseCount, upcoming,
      nfPoss: nfSet.size, nfMiss, nfOwned,
      fPoss: fSet.size, fMiss, fOwned,
      sPoss: secSet.size, sMiss, sOwned,
      specialOwned, qtyMap,
      nfEur, fEur, sEur, specialEur,
      totalEur: nfEur + fEur + sEur + specialEur
    };
    sets.push(st);

    if (!upcoming) {
      base14 += baseCount;
      sec14 += sc.secCount;
      nfP14 += st.nfPoss; nfM14 += st.nfMiss.length;
      fP14 += st.fPoss; fM14 += st.fMiss.length;
      sP14 += st.sPoss; sM14 += st.sMiss.length;
    }
  }
  overMax.sort((a, b) => a.setNum - b.setNum || a.num - b.num);

  const quests = CATALOG.quests.map(q => {
    const s = questOwned.get(q.code) || new Set();
    const missing = [], owned = [];
    for (let n = q.min; n <= q.max; n++) {
      if (s.has(n)) owned.push(n);
      else missing.push(n);
    }
    return { ...q, poss: q.total - missing.length, missing, owned };
  });
  const qTot = quests.reduce((a, q) => a + q.total, 0);
  const qPoss = quests.reduce((a, q) => a + q.poss, 0);

  let prNfP = 0, prNfT = 0, prFP = 0, prFT = 0;
  let prFrPoss = 0, prFrTot = 0, prNonFrPoss = 0, prNonFrTot = 0;
  const autoCorrectedEnStock = [];

  const promoTargetMap = new Map();
  const promoMetaMap = new Map();
  const promos = CATALOG.promos.map(cat => {
    const tQty = Math.max(1, Number(cat.targetQty) || 1);
    let nfP = 0, nfT = 0, fP = 0, fT = 0, frP = 0, frT = 0, nonFrP = 0, nonFrT = 0;
    let totalEur = 0;
    const missing = [], owned = [];
    for (const e of cat.entries) {
      promoTargetMap.set(`${e.ref}|${e.variant}`, tQty);
      promoMetaMap.set(`${e.ref}|${e.variant}`, { ...e, catCode: cat.code, catName: cat.name, targetQty: tQty });
      const cardLang = e.lang || "FR";
      const ownedRow = promoOwnedMap.get(`${e.ref}|${e.variant}`);
      let ownedQty = e.owned ? tQty : 0;
      let totalStock = ownedQty;
      if (ownedRow) {
        totalStock = Math.max(totalStock, ownedRow.count || 0);
        if (cardLang === "FR") {
          const frCnt = ownedRow.frCount != null ? ownedRow.frCount : (ownedRow.hasFr ? ownedRow.count : 0);
          ownedQty = Math.min(tQty, Math.max(ownedQty, frCnt));
        } else {
          ownedQty = Math.min(tQty, Math.max(ownedQty, ownedRow.count));
          if (ownedRow.hasFr && !ownedRow.langs.some(l => l !== "fr")) {
            autoCorrectedEnStock.push({ ref: e.ref, variant: e.variant, realLang: cardLang, name: e.name || ownedRow.name });
          }
        }
      }
      const missQty = tQty - ownedQty;
      const unitP = getCardPrice("", e.ref, e.variant === "foil") || 0;
      if (ownedQty > 0) {
        totalEur += unitP * totalStock;
        owned.push({ ...e, targetQty: tQty, ownedQty, missQty, totalStock, unitPrice: unitP });
      }
      if (cardLang === "FR") { frT += tQty; frP += ownedQty; }
      else { nonFrT += tQty; nonFrP += ownedQty; }

      if (e.variant === "normal") {
        nfT += tQty; nfP += ownedQty;
        if (missQty > 0) missing.push({ ...e, targetQty: tQty, ownedQty, missQty });
      } else {
        fT += tQty; fP += ownedQty;
        if (missQty > 0) missing.push({ ...e, targetQty: tQty, ownedQty, missQty });
      }
    }
    prNfP += nfP; prNfT += nfT; prFP += fP; prFT += fT;
    prFrPoss += frP; prFrTot += frT; prNonFrPoss += nonFrP; prNonFrTot += nonFrT;
    return {
      ...cat,
      targetQty: tQty,
      nfPoss: nfP, nfTotal: nfT, fPoss: fP, fTotal: fT,
      frPoss: frP, frTotal: frT, nonFrPoss: nonFrP, nonFrTotal: nonFrT,
      total: nfT + fT, poss: nfP + fP, missing, owned, totalEur
    };
  });

  const prPoss = prNfP + prFP;
  const prTot = prNfT + prFT;
  const allPubPoss = nfP14 + fP14 + sP14 + qPoss + prPoss;
  const allPubTot = base14 * 2 + sec14 + qTot + prTot;

  const upcomingSet = sets.find(s => s.upcoming);
  const upBase = upcomingSet ? upcomingSet.baseCount : 204;
  const upSec = upcomingSet ? upcomingSet.secCount : 38;

  const duplicates = ownedRows
    .map(r => {
      const keepQty = promoTargetMap.get(`${r.cardNo}|${r.variant}`) || 1;
      const frName = getCardName(r.setNo, r.cardNo);
      return { ...r, keepQty, extra: r.count - keepQty, frName: frName || r.name || "" };
    })
    .filter(r => r.extra > 0)
    .sort((a, b) => {
      const sa = a.setNo.localeCompare(b.setNo, "fr", { numeric: true });
      if (sa !== 0) return sa;
      return tokenSortVal(a.cardNo) - tokenSortVal(b.cardNo) || a.variant.localeCompare(b.variant);
    });

  // Vitrine Pépites & Répartition de valeur Cardmarket
  const setByCode = new Map(CATALOG.sets.map(sc => [sc.code, sc]));
  const valueSummary = { nfVal: 0, foilVal: 0, secVal: 0, promoVal: 0, questVal: 0, totalVal: 0, pricedCount: 0, over5Count: 0, over10Count: 0 };
  const gems = [];
  const seenCatalogOwnedPromos = new Set();

  for (const r of ownedRows) {
    const isFoil = r.variant === "foil";
    const cnt = r.count || 1;
    const unitPrice = getCardPrice(r.setNo, r.cardNo, isFoil) || 0;
    const totalPrice = unitPrice * cnt;
    let cat = "nf", setLabel = r.setNo, frName = "", rarity = "", previewSet = "", previewNum = "", promoRef = "", langTag = (r.lang && r.lang !== "fr") ? r.lang.toUpperCase() : "";
    if (r.cardNo.includes("/")) {
      cat = "promo";
      promoRef = r.cardNo;
      seenCatalogOwnedPromos.add(`${r.cardNo}|${r.variant}`);
      const pm = promoMetaMap.get(`${r.cardNo}|${r.variant}`);
      setLabel = pm ? `Promo ${pm.catCode}` : `Promo ${r.cardNo.split("/")[1]}`;
      frName = (pm && pm.name) || r.name || r.cardNo;
      rarity = pm && pm.finish && pm.finish !== "Unique" ? pm.finish : (isFoil ? "Promo Foil" : "Promo NF");
      previewSet = pm && pm.setCode ? String(parseInt(pm.setCode, 10)) : (pm ? pm.catCode : "");
      previewNum = pm && pm.baseNum ? String(pm.baseNum) : r.cardNo.split("/")[0];
      if (!langTag && pm && pm.lang && pm.lang !== "FR") langTag = pm.lang;
      valueSummary.promoVal += totalPrice;
    } else if (r.setNo.startsWith("Q")) {
      cat = "quest";
      setLabel = `Quête ${r.setNo}`;
      frName = r.name || `${r.setNo} #${r.cardNo}`;
      rarity = "Quête";
      previewSet = r.setNo;
      previewNum = r.cardNo;
      valueSummary.questVal += totalPrice;
    } else {
      const sc = setByCode.get(r.setNo);
      const setNum = sc ? sc.num : parseInt(r.setNo, 10);
      setLabel = sc ? `S${sc.num} ${sc.name}` : `Set ${r.setNo}`;
      frName = getCardName(r.setNo, r.cardNo) || r.name || `#${r.cardNo}`;
      rarity = getCardRarity(r.setNo, r.cardNo) || "";
      previewSet = String(setNum || r.setNo);
      previewNum = String(r.cardNo);
      const numVal = /^\d+$/.test(r.cardNo) ? parseInt(r.cardNo, 10) : 0;
      if (sc && numVal > sc.baseMax) {
        cat = "sec";
        valueSummary.secVal += totalPrice;
      } else if (isFoil) {
        cat = "foil";
        valueSummary.foilVal += totalPrice;
      } else {
        cat = "nf";
        valueSummary.nfVal += totalPrice;
      }
    }
    if (unitPrice > 0) valueSummary.pricedCount++;
    if (unitPrice >= 5) valueSummary.over5Count++;
    if (unitPrice >= 10) valueSummary.over10Count++;
    valueSummary.totalVal += totalPrice;
    gems.push({
      key: `OWN|${r.setNo}|${r.cardNo}|${r.variant}`,
      cat, setNo: r.setNo, setLabel, cardNo: r.cardNo, frName, rarity,
      variant: r.variant, isFoil, count: cnt, langTag,
      unitPrice, totalPrice, previewSet, previewNum, promoRef
    });
  }

  for (const pr of promos) {
    for (const e of pr.owned) {
      const pk = `${e.ref}|${e.variant}`;
      if (seenCatalogOwnedPromos.has(pk)) continue;
      const unitPrice = e.unitPrice || 0;
      const totalPrice = unitPrice * (e.ownedQty || 1);
      if (unitPrice > 0) valueSummary.pricedCount++;
      if (unitPrice >= 5) valueSummary.over5Count++;
      if (unitPrice >= 10) valueSummary.over10Count++;
      valueSummary.promoVal += totalPrice;
      valueSummary.totalVal += totalPrice;
      gems.push({
        key: `OWN|PR|${e.ref}|${e.variant}`,
        cat: "promo", setNo: pr.code, setLabel: `Promo ${pr.code}`, cardNo: e.ref,
        frName: e.name || e.ref, rarity: e.finish || "Promo",
        variant: e.variant, isFoil: e.variant === "foil", count: e.ownedQty || 1,
        langTag: e.lang && e.lang !== "FR" ? e.lang : "",
        unitPrice, totalPrice,
        previewSet: e.setCode ? String(parseInt(e.setCode, 10)) : pr.code,
        previewNum: e.baseNum ? String(e.baseNum) : e.ref.split("/")[0],
        promoRef: e.ref
      });
    }
  }

  gems.sort((a, b) => (b.unitPrice - a.unitPrice) || (b.totalPrice - a.totalPrice) || (a.cat === "sec" ? -1 : 1));

  return {
    rowKeys: rowKeySet,
    uniqueRows: ownedRows.length,
    physicalCopies,
    sets, quests, promos, overMax, overMaxMissing, duplicates,
    gems, valueSummary,
    autoCorrectedEnStock,
    nonFrIgnoredSetRows,
    totals: {
      base14, sec14, nfP14, nfM14, fP14, fM14, sP14, sM14,
      qPoss, qTot, prNfP, prNfT, prFP, prFT, prPoss, prTot,
      prFrPoss, prFrTot, prNonFrPoss, prNonFrTot,
      allPubPoss, allPubTot, allPubMiss: allPubTot - allPubPoss,
      allPubNfP: nfP14 + qPoss + prNfP, allPubNfT: base14 + qTot + prNfT,
      allPubFP: fP14 + prFP, allPubFT: base14 + prFT,
      upBase, upSec
    }
  };
}

// Construction des puces cliquables & panier
function toggleCartItem(item) {
  if (cart.has(item.key)) cart.delete(item.key);
  else cart.set(item.key, item);
  saveCart();
  document.querySelectorAll(`[data-key="${CSS.escape(item.key)}"]`).forEach(el => {
    el.classList.toggle("selected", cart.has(item.key));
  });
}

function cardChipHtml({ key, label, cardName = "", finish, langTag = "", title = "", cls = "", group, sortNum, display, showNameInline = false, previewSet = "", previewNum = "", promoRef = "", isOwned = false, stockQty = 0, qtyBadge = "", qtyPartial = false, priceVal = null }) {
  const sel = (!isOwned && cart.has(key)) ? " selected" : "";
  const ownedCls = isOwned ? " owned-chip" : "";
  const nameHtml = (showNameInline && cardName) ? `<span class="chip-name">${esc(cardName)}</span>` : "";
  const finBadge = finish ? `<span class="fin">${esc(finish)}</span>` : "";
  const qtyHtml = qtyBadge ? `<span class="qty-tag${qtyPartial ? " partial" : ""}">${esc(qtyBadge)}</span>` : "";
  const priceHtml = (isOwned && priceVal != null && priceVal >= 2) ? `<span class="price-tag">${esc(fmtEur(priceVal))}</span>` : "";
  const langBadge = langTag ? `<span class="lang-tag">[${esc(langTag)}]</span>` : "";
  const priceTip = (isOwned && priceVal != null && priceVal > 0) ? ` · ~${fmtEur(priceVal)}` : "";
  const stockTip = (isOwned && stockQty > 1) ? ` · Stock ×${stockQty}` : "";
  const tip = (title || (cardName ? `${label} — ${cardName}` : label)) + stockTip + priceTip;
  const itemObj = { key, label, cardName, finish, langTag, group, sortNum, display, previewSet, previewNum, promoRef, isOwned, stockQty };
  CHIP_REGISTRY.set(key, itemObj);
  return `<button type="button" class="card-chip ${cls}${ownedCls}${langTag ? " nonfr-chip" : ""}${sel}" data-key="${esc(key)}" title="${esc(tip)}"><span>${esc(label)}</span>${nameHtml}${finBadge}${qtyHtml}${priceHtml}${langBadge}</button>`;
}

function promoFinishBadge(e) {
  const baseFin = e.finish === "Unique" ? "" : (e.variant === "foil" ? `✦ ${e.finish}` : e.finish);
  if ((e.targetQty || 1) > 1) {
    const qtyTag = e.ownedQty > 0 ? `${e.ownedQty}/${e.targetQty} · reste ${e.missQty}` : `×${e.missQty}`;
    return baseFin ? `${baseFin} · ${qtyTag}` : qtyTag;
  }
  return baseFin;
}

function promoDisplayStr(e) {
  const fin = e.finish && e.finish !== "Unique" ? ` (${e.finish})` : "";
  const lg = e.lang && e.lang !== "FR" ? ` [${e.lang}]` : "";
  const qty = (e.targetQty || 1) > 1 ? ` ×${e.missQty || e.targetQty}` : "";
  return `${e.ref}${fin}${lg}${qty}`;
}

function promoTitleStr(e) {
  const parts = [];
  if (e.name) parts.push(e.name);
  if ((e.targetQty || 1) > 1) parts.push(`Objectif : ${e.ownedQty || 0}/${e.targetQty} ex. (manque ${e.missQty || e.targetQty})`);
  const ls = Array.isArray(e.langs) && e.langs.length ? e.langs.join(", ") : (e.lang || "FR");
  if (e.lang && e.lang !== "FR") parts.push(`Jamais éditée en FR · Existe uniquement en : ${ls}`);
  else parts.push(`Éditée en FR (langues existantes : ${ls})`);
  return parts.join(" · ");
}

function bindChips(root) {
  if (!root || !root.addEventListener) return;
  if (root._chipsBound) return;
  root._chipsBound = true;
  root.addEventListener("click", e => {
    const t = e.target;
    if (!t || !t.closest) return;
    const chip = t.closest("[data-key]");
    if (chip && (chip.classList.contains("card-chip") || chip.classList.contains("binder-slot") || chip.classList.contains("gem-row-click"))) {
      const item = CHIP_REGISTRY.get(chip.dataset.key);
      if (!item) return;
      if (item.previewSet || item.cardName || item.isOwned || ownedMode) openCardPreview(item);
      else toggleCartItem(item);
    }
  });
}

function buildShareUrl() {
  const url = new URL(window.location.href);
  url.search = "";
  const params = new URLSearchParams();
  if (multiLangMode) {
    params.set("mode", "multi");
    if (mlSelectedLang !== "all") params.set("lang", mlSelectedLang);
    const qs = params.toString();
    if (qs) url.search = qs;
    return url.toString();
  }
  if (ownedMode) params.set("mode", "owned");
  if (activeTab !== "chapters") params.set("tab", activeTab);
  if (activeTab === "chapters") {
    if (chapterFilter !== "all") params.set("filter", chapterFilter);
    if (ownedMode && chapterView === "binder") params.set("view", "binder");
    if (inkFilter !== "all") params.set("ink", inkFilter);
    if (rarityFilter !== "all") params.set("rarity", rarityFilter);
    if (openChapters.size === 1) params.set("set", String([...openChapters][0]));
  } else if (activeTab === "promos") {
    if (promoLangFilter !== "all") params.set("lang", promoLangFilter);
  } else if (activeTab === "gems" && gemsFilter !== "all") {
    params.set("gfilter", gemsFilter);
  }
  const q = document.getElementById("searchInput").value.trim();
  if (q) params.set("q", q);
  const qs = params.toString();
  if (qs) url.search = qs;
  return url.toString();
}

function syncUrlState() {
  try {
    if (typeof window !== "undefined" && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", buildShareUrl());
    }
  } catch (_) {}
}

function copyNearCompleteMessage() {
  const targets = STATE.sets
    .filter(s => !s.upcoming && s.nfMiss.length > 0 && s.nfMiss.length <= 25)
    .sort((a, b) => a.nfMiss.length - b.nfMiss.length);
  if (!targets.length) {
    toast("Aucun chapitre à moins de 25 Non-Foils manquantes !");
    return;
  }
  const sep = "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━";
  const thinSep = "────────────────────────────────";
  const sum = targets.reduce((a, s) => a + s.nfMiss.length, 0);
  const lines = [
    `FINS DE SETS DISNEY LORCANA (FR · Near Mint / Mint)`,
    `Mise à jour : ${formatDateFR(META.updatedAt)} · ${META.exportLabel || "Lorcery"}`,
    `Liste complète : https://tinyurl.com/lorcana-silver`,
    "",
    sep,
    `STANDARDS (NON-FOIL) — ${sum} cartes sur ${targets.length} sets`,
    sep,
    ""
  ];
  targets.forEach((s, idx) => {
    lines.push(`▸ Set ${s.num} — ${s.name} (${s.nfMiss.length})`);
    lines.push(`  ${compactRanges(s.nfMiss)}`);
    if (idx < targets.length - 1) {
      lines.push("");
      lines.push(thinSep);
    }
    lines.push("");
  });
  lines.push(sep);
  lines.push(`TOTAL : ${sum} cartes manquantes (hors prix).`);
  copyText(lines.join("\n").trim(), `Fins de sets (${targets.length} chapitres) copiées !`);
}

async function fetchLorcastCard(item) {
  const cacheKey = item.key;
  if (LORCAST_CACHE.has(cacheKey)) return LORCAST_CACHE.get(cacheKey);
  let data = null;
  try {
    if (item.previewSet && item.previewNum) {
      const url = `https://api.lorcast.com/v0/cards/${encodeURIComponent(item.previewSet)}/${encodeURIComponent(item.previewNum)}`;
      const res = await fetch(url);
      if (res.ok) data = await res.json();
    }
    if (!data && item.cardName) {
      const cleanName = item.cardName.split(" - ")[0].trim();
      const q = encodeURIComponent(`"${cleanName}"`);
      const res = await fetch(`https://api.lorcast.com/v0/cards/search?q=${q}`);
      if (res.ok) {
        const j = await res.json();
        if (j && Array.isArray(j.results) && j.results.length) data = j.results[0];
      }
    }
  } catch (_) {}
  LORCAST_CACHE.set(cacheKey, data);
  return data;
}

function updatePreviewToggleBtn() {
  const btn = document.getElementById("previewCartBtn");
  if (!btn || !previewCurrentItem) return;
  if (ownedMode || previewCurrentItem.isOwned) {
    if (btn.style) btn.style.display = "none";
    return;
  }
  if (btn.style) btn.style.display = "";
  const inCart = cart.has(previewCurrentItem.key);
  btn.textContent = inCart ? "✕ Retirer de Ma sélection" : "✦ Ajouter à Ma sélection";
}

async function openCardPreview(item) {
  previewCurrentItem = item;
  const bd = document.getElementById("previewBackdrop");
  const titleEl = document.getElementById("previewTitle");
  const imgBox = document.getElementById("previewImgBox");
  const metaEl = document.getElementById("previewMeta");

  titleEl.textContent = item.cardName ? `${item.label} — ${item.cardName}` : item.label;
  const pe = (item.promoRef || (item.previewSet && item.previewNum))
    ? getCardPriceEntry(item.promoRef ? "" : item.previewSet, item.promoRef || item.previewNum)
    : null;
  const priceParts = [];
  if (pe) {
    if (pe[0] != null) priceParts.push(`NF ${fmtEur(pe[0])}`);
    if (pe[1] != null) priceParts.push(`Foil ${fmtEur(pe[1])}`);
  }
  const priceStr = priceParts.length ? ` · Cardmarket : ${priceParts.join(" / ")}` : "";
  const stockStr = item.isOwned
    ? ` · ✓ En collection${item.stockQty > 1 ? ` (×${item.stockQty})` : ""}`
    : (item.binderMissing ? " · Case vide (manquante)" : "");
  metaEl.textContent = `${item.group || ""}${item.langTag ? ` · [${item.langTag}]` : " · FR"}${stockStr}${priceStr}`;
  const cmLink = document.getElementById("previewCardmarketLink");
  if (cmLink && cmLink.setAttribute) {
    cmLink.setAttribute("href", buildCardmarketUrl(item));
  }
  imgBox.innerHTML = "<span>Chargement du visuel Lorcast…</span>";
  updatePreviewToggleBtn();
  bd.classList.add("open");

  const card = await fetchLorcastCard(item);
  if (previewCurrentItem !== item) return;
  const imgUrl = card && card.image_uris && (card.image_uris.digital?.normal || card.image_uris.digital?.large || card.image_uris.digital?.small);
  if (imgUrl) {
    imgBox.innerHTML = `<img src="${esc(imgUrl)}" alt="${esc(titleEl.textContent)}" loading="lazy" />`;
    if (card.rarity) {
      metaEl.textContent += ` · Rareté : ${card.rarity}`;
    }
  } else {
    imgBox.innerHTML = "<span>Visuel non disponible via Lorcast pour cette référence.</span>";
  }
}

function closeCardPreview() {
  previewCurrentItem = null;
  document.getElementById("previewBackdrop").classList.remove("open");
}

function formatInkLines(nums, baseMax, zeroInk = "") {
  return groupByInk(nums, baseMax, zeroInk).map(g => `${displayInkName(g.ink.name)} : ${compactRanges(g.nums)}`).join(" | ");
}

function formatDateFR(iso) {
  if (!iso) return "21/12/2026";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return iso;
}

// Rendu En-tête & Cartes de Synthèse (KPIs orientés "Cartes manquantes" + progression)
function renderHeaderAndKpis() {
  const t = STATE.totals;
  const dot = document.getElementById("statusDot");
  const stTxt = document.getElementById("statusText");
  if (dot && stTxt) {
    dot.className = "dot " + (SOURCE_MODE === "live" ? "live" : "local");
    if (SOURCE_MODE === "live") {
      stTxt.textContent = `Inventaire à jour · ${META.exportLabel || "Lorcery"}`;
    } else if (SOURCE_MODE === "custom") {
      stTxt.textContent = `Aperçu CSV importé (${fmtInt(STATE.uniqueRows)} réf.)`;
    } else {
      stTxt.textContent = `Inventaire intégré · ${META.exportLabel || "Export #27"}`;
    }
  }
  const dateBadge = document.getElementById("heroDateBadge");
  if (dateBadge) dateBadge.textContent = `📅 Mis à jour le ${formatDateFR(META.updatedAt)}`;

  const pct = (a, b) => b ? Math.min(100, (a / b) * 100).toFixed(1) : 0;
  const v = STATE.valueSummary || { nfVal: 0, foilVal: 0, secVal: 0, promoVal: 0, questVal: 0, totalVal: 0, over5Count: 0 };
  const kpis = ownedMode ? [
    {
      lbl: "Standards (Non-Foil)",
      val: `${fmtInt(t.nfP14)} possédées`,
      meta: `sur ${fmtInt(t.base14)} (${fmtPct(t.nfP14, t.base14)}) · ~${fmtEurCompact(v.nfVal)}`,
      bar: pct(t.nfP14, t.base14),
      accent: "#2563eb",
      complete: t.nfM14 === 0,
      action: "nf"
    },
    {
      lbl: "✦ Brillantes (Foil)",
      val: `${fmtInt(t.fP14)} possédées`,
      meta: `sur ${fmtInt(t.base14)} (${fmtPct(t.fP14, t.base14)}) · ~${fmtEurCompact(v.foilVal)}`,
      bar: pct(t.fP14, t.base14),
      accent: "#c99b2e",
      complete: t.fM14 === 0,
      action: "foil"
    },
    {
      lbl: "❖ Secrètes (Chap. 1–14)",
      val: `${fmtInt(t.sP14)} possédées`,
      meta: `sur ${fmtInt(t.sec14)} (${fmtPct(t.sP14, t.sec14)}) · ~${fmtEurCompact(v.secVal)}`,
      bar: pct(t.sP14, t.sec14),
      accent: "#7c3aed",
      complete: t.sM14 === 0,
      action: "sec"
    },
    {
      lbl: `Promos & Quêtes`,
      val: `${fmtInt(t.prPoss + t.qPoss)} possédées`,
      meta: `Promos ${t.prPoss}/${t.prTot} · Quêtes ${t.qPoss}/${t.qTot} · ~${fmtEurCompact(v.promoVal + v.questVal)}`,
      bar: pct(t.prPoss + t.qPoss, t.prTot + t.qTot),
      accent: "#d97706",
      complete: (t.prPoss + t.qPoss) === (t.prTot + t.qTot),
      action: "promos"
    },
    {
      lbl: "💎 Pépites & Valeur",
      val: `~${fmtEurCompact(v.totalVal)}`,
      meta: `${fmtInt(t.allPubPoss)} / ${fmtInt(t.allPubTot)} (${fmtPct(t.allPubPoss, t.allPubTot)}) · ${fmtInt(STATE.physicalCopies)} ex.`,
      bar: pct(t.allPubPoss, t.allPubTot),
      accent: "#16a34a",
      complete: t.allPubPoss === t.allPubTot,
      action: "gems"
    },
  ] : [
    {
      lbl: "Standards (Non-Foil)",
      val: `${fmtInt(t.nfM14)} manquantes`,
      meta: `${fmtInt(t.nfP14)} / ${fmtInt(t.base14)} possédées (${fmtPct(t.nfP14, t.base14)})`,
      bar: pct(t.nfP14, t.base14),
      accent: "#2563eb",
      action: "nf"
    },
    {
      lbl: "✦ Brillantes (Foil)",
      val: `${fmtInt(t.fM14)} manquantes`,
      meta: `${fmtInt(t.fP14)} / ${fmtInt(t.base14)} possédées (${fmtPct(t.fP14, t.base14)})`,
      bar: pct(t.fP14, t.base14),
      accent: "#c99b2e",
      action: "foil"
    },
    {
      lbl: "❖ Secrètes (Chap. 1–14)",
      val: `${fmtInt(t.sM14)} manquantes`,
      meta: `${fmtInt(t.sP14)} / ${fmtInt(t.sec14)} possédées (${fmtPct(t.sP14, t.sec14)})`,
      bar: pct(t.sP14, t.sec14),
      accent: "#7c3aed",
      action: "sec"
    },
    {
      lbl: `Promos (${CATALOG.promos.length} séries)`,
      val: `${fmtInt(t.prTot - t.prPoss)} manquantes`,
      meta: `${t.prPoss} / ${t.prTot} poss. (${t.prFrTot - t.prFrPoss} FR · ${t.prNonFrTot - t.prNonFrPoss} hors-FR)`,
      bar: pct(t.prPoss, t.prTot),
      accent: "#d97706",
      action: "promos"
    },
    {
      lbl: "Collection totale",
      val: `${fmtInt(t.allPubPoss)} / ${fmtInt(t.allPubTot)}`,
      meta: `${fmtInt(t.allPubTot - t.allPubPoss)} manquantes (${fmtPct(t.allPubPoss, t.allPubTot)})`,
      bar: pct(t.allPubPoss, t.allPubTot),
      accent: "#137333",
      complete: t.allPubPoss === t.allPubTot,
      action: "summary"
    },
  ];

  const grid = document.getElementById("kpiGrid");
  const isKpiActive = action => {
    if (action === "promos") return activeTab === "promos";
    if (action === "summary") return activeTab === "summary";
    if (action === "gems") return activeTab === "gems";
    return activeTab === "chapters" && chapterFilter === action;
  };
  grid.innerHTML = kpis.map(k => `
    <div class="kpi${k.complete ? " complete" : ""}${isKpiActive(k.action) ? " kpi-active" : ""}" style="--kpi-accent:${k.accent}" data-kpi-action="${k.action}" title="Cliquer pour filtrer cette catégorie">
      <div>
        <div class="kpi-label"><span>${esc(k.lbl)}</span></div>
        <div class="kpi-val">${esc(k.val)}</div>
        <div class="kpi-meta">${esc(k.meta)}</div>
      </div>
      <div class="kpi-bar"><span style="width:${k.bar}%"></span></div>
    </div>
  `).join("");

  grid.querySelectorAll("[data-kpi-action]").forEach(el => {
    el.addEventListener("click", () => {
      const act = el.dataset.kpiAction;
      if (act === "promos" || act === "summary" || act === "gems") {
        switchTab(act);
      } else {
        chapterFilter = (activeTab === "chapters" && chapterFilter === act) ? "all" : act;
        switchTab("chapters");
      }
      renderHeaderAndKpis();
    });
  });

  document.getElementById("badgePromos").textContent = CATALOG.promos.length;
  const gemsBadge = document.getElementById("badgeGems");
  if (gemsBadge) {
    gemsBadge.textContent = v.over5Count || t.sP14;
  }
  const dupBadge = document.getElementById("badgeDoubles");
  if (dupBadge) {
    dupBadge.textContent = (STATE.duplicates || []).reduce((a, r) => a + r.extra, 0);
  }

  const links = META.links || {};
  const footLinks = [
    links.shortUrl ? `<a href="${esc(links.shortUrl)}" target="_blank" rel="noopener noreferrer">🔗 tinyurl.com/lorcana-silver</a>` : "",
    links.githubUrl ? `<a href="${esc(links.githubUrl)}" target="_blank" rel="noopener noreferrer">💻 GitHub</a>` : "",
    (ownedMode && links.driveFolderUrl) ? `<a href="${esc(links.driveFolderUrl)}" target="_blank" rel="noopener noreferrer">📁 Google Drive</a>` : "",
    (ownedMode && links.driveGuideUrl) ? `<a href="${esc(links.driveGuideUrl)}" target="_blank" rel="noopener noreferrer">📄 Guide Drive</a>` : ""
  ].filter(Boolean).join(" · ");
  document.getElementById("footerNote").innerHTML =
    `Collection synchronisée : <strong>${fmtInt(STATE.uniqueRows)}</strong> références en stock (${fmtInt(STATE.physicalCopies)} cartes physiques, ` +
    `dont ${STATE.totals.prNonFrPoss} promos exclusives anglaises et ${STATE.overMax.length} cartes spéciales hors-grille) · ` +
    `Global toutes séries parues : <strong>${fmtInt(t.allPubPoss)} / ${fmtInt(t.allPubTot)}</strong> (${fmtPct(t.allPubPoss, t.allPubTot)}).` +
    (footLinks ? `<div style="margin-top:6px;opacity:.82;">${footLinks}</div>` : "");
  updateHeroStats(fmtPct(t.allPubPoss, t.allPubTot));
}

function switchTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tabName));
  renderHeaderAndKpis();
  renderActiveTab();
  syncUrlState();
}

// Rendu Onglet 1 : Chapitres (Sets 1–14 parus + Set 15 à paraître)
function renderChapters() {
  const container = document.getElementById("tabContent");
  const releasedSets = STATE.sets.filter(s => !s.upcoming);
  const upcomingSets = STATE.sets.filter(s => s.upcoming);

  const orderedReleased = [...releasedSets];
  if (chapterSort === "closest") {
    if (ownedMode) {
      orderedReleased.sort((a, b) => (b.totalEur - a.totalEur) || ((b.nfPoss + b.fPoss) - (a.nfPoss + a.fPoss)) || (a.num - b.num));
    } else {
      orderedReleased.sort((a, b) => a.nfMiss.length - b.nfMiss.length || a.num - b.num);
    }
  }

  const inkButtons = [
    `<button class="chip-filter${inkFilter==="all"?" active":""}" data-ink="all" type="button">Toutes couleurs</button>`,
    ...CATALOG.inks.filter(i => i.name !== "Base sup.").map(i =>
      `<button class="chip-filter${inkFilter===i.name?" active":""}" data-ink="${esc(i.name)}" type="button">` +
      `<span class="ink-dot" style="background:${i.color};width:8px;height:8px;"></span>${esc(i.name)}</button>`
    )
  ].join("");

  const jumpPills = STATE.sets.map(s => {
    const bCnt = s.baseCount || s.baseMax;
    const nfPctVal = Math.round((s.nfPoss / bCnt) * 100);
    const near = !s.upcoming && s.nfMiss.length <= 20 ? " near-done" : "";
    const up = s.upcoming ? " upcoming" : "";
    const cntLbl = s.upcoming ? "À venir" : (ownedMode ? `${nfPctVal}% NF` : `${s.nfMiss.length} NF`);
    return `<button type="button" class="jump-pill${near}${up}" data-jump-set="${s.num}" title="Aller au Chapitre ${s.num} — ${esc(s.name)}">S${s.num} <span class="jp-cnt">· ${cntLbl}</span></button>`;
  }).join("");

  const raritiesList = ["Commune", "Inhabituelle", "Rare", "Très Rare", "Légendaire", "Épique", "Enchantée", "Iconique"];
  const rarityButtons = [
    `<button class="chip-filter${rarityFilter==="all"?" active":""}" data-rar="all" type="button">Toutes</button>`,
    ...raritiesList.map(r => `<button class="chip-filter${rarityFilter===r?" active":""}" data-rar="${esc(r)}" type="button">${esc(r)}</button>`)
  ].join("");

  const advActiveCount = (inkFilter !== "all" ? 1 : 0) + (rarityFilter !== "all" ? 1 : 0) + (showCardNames ? 1 : 0) + (chapterSort !== "num" ? 1 : 0);
  const sortLabel = ownedMode
    ? (chapterSort === "closest" ? "★ Valeur / complétion d'abord" : "↕ Trier : valeur & complétion d'abord")
    : (chapterSort === "closest" ? "★ Presque complets d'abord" : "↕ Trier : presque complets d'abord");

  const controls = `
    <div class="control-panel">
      <div class="filter-line">
        <div class="seg-group" role="group" aria-label="Filtrer par finition">
          <button class="chip-filter${chapterFilter==="all"?" active":""}" data-cf="all" type="button">Tout</button>
          <button class="chip-filter${chapterFilter==="nf"?" active":""}" data-cf="nf" type="button">Non-Foil</button>
          <button class="chip-filter${chapterFilter==="foil"?" active":""}" data-cf="foil" type="button">✦ Foil</button>
          <button class="chip-filter${chapterFilter==="sec"?" active":""}" data-cf="sec" type="button">❖ Secrètes</button>
        </div>
        <div class="seg-group" role="group" aria-label="Mode d'affichage">
          <button class="chip-filter${chapterView==="chips"?" active":""}" data-cv="chips" type="button">Puces</button>
          ${ownedMode ? `<button class="chip-filter${chapterView==="binder"?" active":""}" data-cv="binder" type="button" title="Grille ordonnée 1 → 204 façon pochettes de classeur (allumées = possédées, grisées = vides)">📖 Classeur</button>` : ""}
          <button class="chip-filter${chapterView==="compact"?" active":""}" data-cv="compact" type="button">Plages</button>
        </div>
        <button class="chip-filter${filtersOpen || advActiveCount ? " active" : ""}" id="toggleAdvFiltersBtn" type="button">
          ⚙ Filtres${advActiveCount ? ` <span class="filter-badge">${advActiveCount}</span>` : ""} ${filtersOpen ? "▴" : "▾"}
        </button>
        <span class="spacer"></span>
        <button class="btn-sm" id="expandAllBtn" type="button">Tout ouvrir</button>
        <button class="btn-sm" id="collapseAllBtn" type="button">Replier</button>
      </div>
      ${filtersOpen ? `
        <div class="adv-filters">
          <div class="filter-line">
            <span class="filter-label">Encre</span>
            ${inkButtons}
          </div>
          <div class="filter-line">
            <span class="filter-label">Rareté</span>
            ${rarityButtons}
          </div>
          <div class="filter-line">
            <span class="filter-label">Options</span>
            <button class="chip-filter${chapterSort==="closest"?" active":""}" id="toggleSortBtn" type="button">
              ${sortLabel}
            </button>
            ${chapterView !== "compact" ? `
              <button class="chip-filter${showCardNames?" active":""}" id="toggleNamesBtn" type="button">
                ${showCardNames ? "👁 Noms FR affichés" : "👁 Afficher les noms FR"}
              </button>
            ` : ""}
          </div>
        </div>
      ` : ""}
      <div class="jump-bar" aria-label="Accès rapide aux chapitres">${jumpPills}</div>
    </div>
  `;

  const findInkColor = (tok, baseMax, zeroInk) => {
    const n = tokenBaseNum(tok);
    for (const ink of CATALOG.inks) {
      if (ink.name === "Base sup." && baseMax <= 204) continue;
      const hi = ink.name === "Base sup." ? baseMax : ink.max;
      if (n === 0 && (zeroInk ? ink.name === zeroInk : ink.min === 1)) return ink.color;
      if (n >= ink.min && n <= hi) return ink.color;
    }
    return "#7c3aed";
  };

  const renderBinderGrid = (s, allTokens, ownedSet, fin, slotCls, isSecret = false) => {
    const filtered = allTokens.filter(t => {
      if (rarityFilter !== "all" && !matchesRarity(s.code, t)) return false;
      if (!isSecret && inkFilter !== "all") {
        const inkObj = CATALOG.inks.find(i => i.name === inkFilter);
        if (inkObj) {
          const n = tokenBaseNum(t);
          const hi = inkObj.name === "Base sup." ? s.baseMax : inkObj.max;
          const ok = n === 0 ? (s.zeroInk ? inkObj.name === s.zeroInk : inkObj.min === 1) : (n >= inkObj.min && n <= hi);
          if (!ok) return false;
        }
      }
      return true;
    });
    if (!filtered.length) return `<div class="compact-text" style="color:var(--muted);">Aucune case dans ce filtre.</div>`;
    return `<div class="binder-grid${showCardNames ? " with-names" : ""}">${filtered.map(t => {
      const hasIt = ownedSet.has(String(t));
      const cName = getCardName(s.code, t);
      const qty = s.qtyMap ? (s.qtyMap[`${fin}|${t}`] || 0) : (hasIt ? 1 : 0);
      const unitP = getCardPrice(s.code, t, fin !== "NF");
      const key = `BND|S${s.num}|${t}|${fin}`;
      const dotColor = isSecret ? "#a855f7" : findInkColor(t, s.baseMax, s.zeroInk);
      const finGroup = isSecret ? "Secrètes" : (fin === "Foil" ? "Brillante Foil" : "Standard Non-Foil");
      CHIP_REGISTRY.set(key, {
        key, label: `#${t}`, cardName: cName, finish: isSecret ? "❖ Secrète" : (fin === "Foil" ? "✦ Foil" : "NF"),
        group: `Chapitre ${s.num} — ${s.name} (${finGroup})`, sortNum: tokenSortVal(t),
        previewSet: String(s.num), previewNum: String(t), isOwned: hasIt, binderMissing: !hasIt, stockQty: qty
      });
      const tip = `#${t}${cName ? ` — ${cName}` : ""} · ${hasIt ? `Possédée${qty > 1 ? ` (×${qty})` : ""}${unitP ? ` (~${fmtEur(unitP)})` : ""}` : "Case vide (manquante)"}`;
      return `
        <button type="button" class="binder-slot${hasIt ? ` is-owned ${slotCls}` : ""}" data-key="${esc(key)}" title="${esc(tip)}">
          <div class="binder-slot-top">
            <span style="display:inline-flex;align-items:center;gap:5px;"><span class="binder-ink-bar" style="background:${dotColor}"></span>#${esc(t)}</span>
            <span class="binder-check">${hasIt ? (qty > 1 ? `✓ ×${qty}` : "✓") : "·"}</span>
          </div>
          ${showCardNames && cName ? `<div class="binder-name">${esc(cName)}</div>` : ""}
        </button>
      `;
    }).join("")}</div>`;
  };

  const renderSetCard = s => {
    const isOpen = openChapters.has(s.num);
    const bCount = s.baseCount || s.baseMax;
    const nfPct = Math.round((s.nfPoss / bCount) * 100);
    const fPct = Math.round((s.fPoss / bCount) * 100);
    const sPct = Math.round((s.sPoss / s.secCount) * 100);
    const showNF = chapterFilter === "all" || chapterFilter === "nf";
    const showF = chapterFilter === "all" || chapterFilter === "foil";
    const showS = (chapterFilter === "all" || chapterFilter === "sec") && inkFilter === "all";

    const finishSection = (title, nums, fin, cls, blockCls, show, isSecret = false) => {
      if (!show) return "";
      const copyBtn = `<button class="btn-sm" type="button" data-copy-fin="${s.num}|${fin}">📋 Copier cette liste</button>`;

      // Mode Classeur (1 -> 204 ordonné) en mode Ma Collection
      if (ownedMode && chapterView === "binder") {
        const allToks = isSecret
          ? Array.from({ length: s.secCount }, (_, i) => s.baseMax + 1 + i)
          : expectedBaseTokens(s);
        const ownedSet = new Set(nums.map(x => String(x)));
        const slotCls = isSecret ? "sec-slot" : (fin === "Foil" ? "foil-slot" : "");
        const gridHtml = renderBinderGrid(s, allToks, ownedSet, fin, slotCls, isSecret);
        return `<div class="finish-block ${blockCls}"><div class="finish-hdr"><span>📖 ${esc(title)} (${nums.length} / ${allToks.length} pochettes remplies)</span><div class="finish-actions">${copyBtn}</div></div>${gridHtml}</div>`;
      }

      if (!nums.length) {
        if (ownedMode) {
          return `<div class="finish-block ${blockCls}"><div class="finish-hdr"><span>${esc(title)}</span><span class="count-pill">0 carte possédée</span></div></div>`;
        }
        return `<div class="finish-block ${blockCls}"><div class="finish-hdr"><span>${esc(title)}</span><span class="count-pill ok">✓ Série complète</span></div></div>`;
      }

      if (!isSecret) {
        const filteredNums = rarityFilter === "all" ? nums : nums.filter(n => matchesRarity(s.code, n));
        const groups = groupByInk(filteredNums, s.baseMax, s.zeroInk);
        if (!groups.length) {
          const reason = rarityFilter !== "all" ? `en ${rarityFilter}` : `dans cette encre`;
          const msg = ownedMode ? `0 possédée ${reason}` : `✓ Aucune manquante ${reason}`;
          return `<div class="finish-block ${blockCls}"><div class="finish-hdr"><span>${esc(title)}</span><span class="count-pill${ownedMode ? "" : " ok"}">${esc(msg)}</span></div></div>`;
        }
        const visibleCount = groups.reduce((acc, g) => acc + g.nums.length, 0);
        const countNoun = ownedMode ? "possédée" : "manquante";
        let body = "";
        if (chapterView === "compact") {
          body = `<div class="compact-text">${groups.map(g =>
            `<div class="compact-ink-row"><span style="display:inline-flex;align-items:center;gap:6px;min-width:118px;font-weight:800;"><span class="ink-dot" style="background:${g.ink.color}"></span>${esc(displayInkName(g.ink.name))} (${g.nums.length})</span><span>${esc(compactRanges(g.nums))}</span></div>`
          ).join("")}</div>`;
        } else {
          body = `<div class="ink-grid">${groups.map(g => `
            <div class="ink-group">
              <div class="ink-title">
                <span class="ink-dot" style="background:${g.ink.color}"></span>
                <span>${esc(displayInkName(g.ink.name))}</span>
                <span class="ink-range-hint">· ${g.nums.length} ${countNoun}${g.nums.length>1?"s":""}</span>
              </div>
              <div class="chips-wrap">${g.nums.map(n => {
                const cName = getCardName(s.code, n);
                const finLabel = fin === "NF" ? "NF" : "✦ Foil";
                const disp = cName ? `#${n} ${fin === "NF" ? "Non-Foil" : "Foil"} (${cName})` : `#${n} ${fin === "NF" ? "Non-Foil" : "Foil"}`;
                const qty = ownedMode && s.qtyMap ? (s.qtyMap[`${fin}|${n}`] || 1) : 0;
                const priceV = ownedMode ? getCardPrice(s.code, n, fin === "Foil") : null;
                return cardChipHtml({
                  key: `${ownedMode ? "OWN|" : ""}S${s.num}|${n}|${fin}`,
                  label: `#${n}`,
                  previewSet: String(s.num),
                  previewNum: String(n),
                  cardName: cName,
                  finish: finLabel,
                  cls,
                  group: `Chapitre ${s.num} — ${s.name} (${fin === "NF" ? "Standard Non-Foil" : "Brillante Foil"})`,
                  sortNum: tokenSortVal(n),
                  display: disp,
                  showNameInline: showCardNames,
                  isOwned: ownedMode,
                  stockQty: qty,
                  qtyBadge: ownedMode && qty > 1 ? `×${qty}` : "",
                  priceVal: priceV
                });
              }).join("")}</div>
            </div>
          `).join("")}</div>`;
        }
        const hdrCount = inkFilter === "all" ? `${nums.length}` : `${visibleCount} en ${inkFilter}`;
        return `<div class="finish-block ${blockCls}"><div class="finish-hdr"><span>${esc(title)} (${esc(hdrCount)})</span><div class="finish-actions">${copyBtn}</div></div>${body}</div>`;
      }

      // Secrètes
      const secNums = rarityFilter === "all" ? nums : nums.filter(n => matchesRarity(s.code, n));
      if (!secNums.length) {
        const msg = ownedMode ? `0 secrète ${rarityFilter} possédée` : `✓ Aucune secrète ${rarityFilter} manquante`;
        return `<div class="finish-block ${blockCls}"><div class="finish-hdr"><span>${esc(title)}</span><span class="count-pill${ownedMode ? "" : " ok"}">${esc(msg)}</span></div></div>`;
      }
      let secBody = "";
      if (chapterView === "compact") {
        secBody = `<div class="compact-text">${esc(compactRanges(secNums))}</div>`;
      } else {
        secBody = `<div class="chips-wrap">${secNums.map(n => {
          const cName = getCardName(s.code, n);
          const disp = cName ? `#${n} Secrète (${cName})` : `#${n} Secrète`;
          const qty = ownedMode && s.qtyMap ? (s.qtyMap[`SEC|${n}`] || 1) : 0;
          const priceV = ownedMode ? getCardPrice(s.code, n, true) : null;
          return cardChipHtml({
            key: `${ownedMode ? "OWN|" : ""}S${s.num}|${n}|SEC`,
            label: `#${n}`,
            previewSet: String(s.num),
            previewNum: String(n),
            cardName: cName,
            finish: "❖ Secrète",
            cls: "sec-chip",
            group: `Chapitre ${s.num} — ${s.name} (Secrètes)`,
            sortNum: tokenSortVal(n),
            display: disp,
            showNameInline: showCardNames || ownedMode,
            isOwned: ownedMode,
            stockQty: qty,
            qtyBadge: ownedMode && qty > 1 ? `×${qty}` : "",
            priceVal: priceV
          });
        }).join("")}</div>`;
      }
      return `<div class="finish-block ${blockCls}"><div class="finish-hdr"><span>${esc(title)} (${secNums.length} / ${s.secCount})</span><div class="finish-actions">${copyBtn}</div></div>${secBody}</div>`;
    };

    const specialOwnedHtml = () => {
      if (!ownedMode || !s.specialOwned || !s.specialOwned.length || (chapterFilter !== "all" && chapterFilter !== "sec")) return "";
      return `
        <div class="finish-block sec-block">
          <div class="finish-hdr"><span>✦ Cartes Spéciales hors-grille possédées (${s.specialOwned.length})</span></div>
          <div class="chips-wrap">${s.specialOwned.map(sp => {
            const pVal = getCardPrice(s.code, sp.num, sp.variant === "foil");
            return cardChipHtml({
              key: `OWN|S${s.num}|${sp.num}|SPEC`,
              label: `#${sp.num}`,
              previewSet: String(s.num),
              previewNum: String(sp.num),
              cardName: sp.name,
              finish: `✦ ${sp.finish || "Spéciale"}`,
              cls: "sec-chip",
              group: `Chapitre ${s.num} — ${s.name} (Hors-grille)`,
              sortNum: sp.num,
              display: `#${sp.num} (${sp.name})`,
              showNameInline: true,
              isOwned: true,
              stockQty: sp.count || 1,
              qtyBadge: sp.count > 1 ? `×${sp.count}` : "",
              priceVal: pVal
            });
          }).join("")}</div>
        </div>
      `;
    };

    const buildSetBodyHtml = () => ownedMode ? (
      finishSection("Cartes Standards (Non-Foil) possédées", s.nfOwned, "NF", "", "nf-block", showNF) +
      finishSection("✦ Cartes Brillantes (Foil) possédées", s.fOwned, "Foil", "foil-chip", "foil-block", showF) +
      finishSection("❖ Cartes Secrètes possédées (Enchantées / Épiques / Iconiques)", s.sOwned, "SEC", "sec-chip", "sec-block", showS, true) +
      specialOwnedHtml()
    ) : (
      finishSection("Cartes Standards (Non-Foil) manquantes", s.nfMiss, "NF", "", "nf-block", showNF) +
      finishSection("✦ Cartes Brillantes (Foil) manquantes", s.fMiss, "Foil", "foil-chip", "foil-block", showF) +
      finishSection("❖ Cartes Secrètes manquantes (Enchantées / Épiques / Iconiques)", s.sMiss, "SEC", "sec-chip", "sec-block", showS, true)
    );
    s._buildBodyHtml = buildSetBodyHtml;

    const subText = ownedMode
      ? `${s.nfPoss}/${bCount} NF · ${s.fPoss}/${bCount} Foil · ${s.sPoss}/${s.secCount} Secrètes${s.specialOwned && s.specialOwned.length ? ` · +${s.specialOwned.length} hors-grille` : ""}${s.totalEur > 0 ? ` · ~${fmtEur(s.totalEur)}` : ""}`
      : `${s.nfMiss.length === 0 ? "✓ Non-Foil complet" : `${s.nfMiss.length} NF`} · ${s.fMiss.length === 0 ? "✓ Foil complet" : `${s.fMiss.length} Foil`} · ${s.sMiss.length} Secrètes manq.`;

    return `
      <article class="set-item${isOpen ? " open" : ""}" id="chapter-${s.num}" data-set-card="${s.num}">
        <div class="set-head" data-toggle-set="${s.num}">
          <span class="set-num${s.upcoming ? " upcoming" : ""}">S${s.num}</span>
          <div class="set-title-col">
            <div class="set-name">
              <span>${esc(s.name)}</span>
              ${s.upcoming ? '<span class="count-pill upcoming">12/02/2027</span>' : ""}
            </div>
            <div class="set-sub">
              <span>${esc(subText)}</span>
              ${s.note ? `<span>· ${esc(s.note)}</span>` : ""}
            </div>
          </div>
          <div class="mini-bars">
            <div class="mini-stat">
              <div class="lbl"><span>NF</span><span>${nfPct}%</span></div>
              <div class="bar-bg"><div class="bar-fill nf${nfPct>=85?" high":""}" style="width:${nfPct}%"></div></div>
            </div>
            <div class="mini-stat">
              <div class="lbl"><span>Foil</span><span>${fPct}%</span></div>
              <div class="bar-bg"><div class="bar-fill foil" style="width:${fPct}%"></div></div>
            </div>
            <div class="mini-stat">
              <div class="lbl"><span>Sec.</span><span>${s.sPoss}/${s.secCount}</span></div>
              <div class="bar-bg"><div class="bar-fill sec" style="width:${sPct}%"></div></div>
            </div>
          </div>
          <span class="chev">▶</span>
        </div>
        <div class="set-body">${isOpen ? buildSetBodyHtml() : ""}</div>
      </article>
    `;
  };

  const releasedHtml = orderedReleased.map(renderSetCard).join("");
  const upcomingHtml = upcomingSets.length
    ? `<div class="section-divider">⏳ Prochain Chapitre annoncé (pré-suivi)</div>${upcomingSets.map(renderSetCard).join("")}`
    : "";

  container.innerHTML = controls + releasedHtml + upcomingHtml;

  container.querySelectorAll("[data-jump-set]").forEach(b => b.addEventListener("click", () => {
    const num = Number(b.dataset.jumpSet);
    openChapters.add(num);
    renderChapters();
    const el = document.getElementById(`chapter-${num}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  container.querySelectorAll("[data-cf]").forEach(b => b.addEventListener("click", () => {
    chapterFilter = b.dataset.cf; renderHeaderAndKpis(); renderChapters(); syncUrlState();
  }));
  container.querySelectorAll("[data-ink]").forEach(b => b.addEventListener("click", () => {
    inkFilter = b.dataset.ink; renderChapters(); syncUrlState();
  }));
  container.querySelectorAll("[data-rar]").forEach(b => b.addEventListener("click", () => {
    rarityFilter = b.dataset.rar; renderChapters(); syncUrlState();
  }));
  container.querySelectorAll("[data-cv]").forEach(b => b.addEventListener("click", () => {
    chapterView = b.dataset.cv; renderChapters(); syncUrlState();
  }));
  const advBtn = container.querySelector("#toggleAdvFiltersBtn");
  if (advBtn) advBtn.addEventListener("click", () => {
    filtersOpen = !filtersOpen; renderChapters();
  });
  const sortBtn = container.querySelector("#toggleSortBtn");
  if (sortBtn) sortBtn.addEventListener("click", () => {
    chapterSort = chapterSort === "num" ? "closest" : "num"; renderChapters();
  });
  const namesBtn = container.querySelector("#toggleNamesBtn");
  if (namesBtn) namesBtn.addEventListener("click", () => {
    showCardNames = !showCardNames; renderChapters();
  });
  container.querySelector("#expandAllBtn").addEventListener("click", () => {
    releasedSets.forEach(s => openChapters.add(s.num)); renderChapters();
  });
  container.querySelector("#collapseAllBtn").addEventListener("click", () => {
    openChapters.clear(); renderChapters();
  });
  const bindCopyFin = root => {
    root.querySelectorAll("[data-copy-fin]").forEach(btn => btn.addEventListener("click", e => {
      e.stopPropagation();
      const [numStr, fin] = btn.dataset.copyFin.split("|");
      const s = STATE.sets.find(x => x.num === Number(numStr));
      if (!s) return;
      const lbl = ownedMode ? "poss." : "manq.";
      const nfArr = ownedMode ? s.nfOwned : s.nfMiss;
      const fArr = ownedMode ? s.fOwned : s.fMiss;
      const sArr = ownedMode ? s.sOwned : s.sMiss;
      if (fin === "NF") copyText(`Chapitre ${s.num} — ${s.name} (Standards Non-Foil, ${nfArr.length} ${lbl}, FR NM) :\n${formatInkLines(nfArr, s.baseMax, s.zeroInk)}`);
      else if (fin === "Foil") copyText(`Chapitre ${s.num} — ${s.name} (Brillantes Foil, ${fArr.length} ${lbl}, FR NM) :\n${formatInkLines(fArr, s.baseMax, s.zeroInk)}`);
      else copyText(`Chapitre ${s.num} — ${s.name} (Secrètes, ${sArr.length}/${s.secCount} ${lbl}, FR NM) :\n${compactRanges(sArr)}`);
    }));
  };
  container.querySelectorAll("[data-toggle-set]").forEach(h => h.addEventListener("click", () => {
    const n = Number(h.dataset.toggleSet);
    const article = h.parentElement;
    if (openChapters.has(n)) {
      openChapters.delete(n);
      article.classList.remove("open");
    } else {
      openChapters.add(n);
      const body = article.querySelector(".set-body");
      if (body && !body.innerHTML.trim()) {
        const s = STATE.sets.find(x => x.num === n);
        if (s && s._buildBodyHtml) {
          body.innerHTML = s._buildBodyHtml();
          bindCopyFin(body);
        }
      }
      article.classList.add("open");
    }
  }));
  bindCopyFin(container);
  bindChips(container);
}

// Rendu Onglet 2 : Quêtes & Promos
function renderPromos() {
  const container = document.getElementById("tabContent");
  const t = STATE.totals;
  const questsHtml = `
    <div class="section-divider">🗺️ Coffrets Quêtes des Illumineurs (${t.qPoss} / ${t.qTot} possédées)</div>
    <div class="prio-grid" style="margin-bottom:18px;">
      ${STATE.quests.map(q => {
        const isQOpen = openQuests.has(q.code);
        const qItems = ownedMode ? q.owned : q.missing;
        return `
        <div class="card">
          <div class="card-hdr" ${qItems.length ? `data-toggle-quest="${esc(q.code)}" style="cursor:pointer;"` : ""}>
            <strong>${esc(q.code)} — ${esc(q.name)}</strong>
            <span class="count-pill${q.missing.length===0?" ok":""}">${ownedMode ? `${q.poss}/${q.total} poss. ${isQOpen ? "▴" : "▾"}` : (q.missing.length===0?"✓ COMPLET":q.missing.length+" manq.")}</span>
          </div>
          <div style="font-size:.79rem;color:var(--muted);">${q.poss} / ${q.total} cartes possédées (${esc(q.note)})</div>
          ${isQOpen && qItems.length ? `<div class="chips-wrap" style="margin-top:10px;">${qItems.map(n => cardChipHtml({
            key: `${ownedMode ? "OWN|" : ""}Q|${q.code}|${n}`,
            label: `#${n}`,
            previewSet: q.code,
            previewNum: String(n),
            cardName: `${q.name} #${n}`,
            finish: "Quête",
            group: `Quête ${q.code} — ${q.name}`,
            sortNum: n,
            display: `${q.code} #${n}`,
            isOwned: ownedMode,
            stockQty: ownedMode ? 1 : 0,
            priceVal: ownedMode ? getCardPrice(q.code, String(n), false) : null
          })).join("")}</div>` : ""}
        </div>
      `;}).join("")}
    </div>
  `;

  const filteredPromos = STATE.promos.map(pr => {
    const srcList = ownedMode ? pr.owned : pr.missing;
    const filteredList = srcList.filter(e => {
      const lg = e.lang || "FR";
      if (promoLangFilter === "fr") return lg === "FR";
      if (promoLangFilter === "nonfr") return lg !== "FR";
      return true;
    });
    const subPoss = promoLangFilter === "fr" ? pr.frPoss : (promoLangFilter === "nonfr" ? pr.nonFrPoss : pr.poss);
    const subTot = promoLangFilter === "fr" ? pr.frTotal : (promoLangFilter === "nonfr" ? pr.nonFrTotal : pr.total);
    return { ...pr, filteredList, subPoss, subTot };
  }).filter(pr => pr.subTot > 0);

  const countAll = ownedMode ? t.prPoss : (t.prTot - t.prPoss);
  const countFr = ownedMode ? t.prFrPoss : (t.prFrTot - t.prFrPoss);
  const countNonFr = ownedMode ? t.prNonFrPoss : (t.prNonFrTot - t.prNonFrPoss);
  const secHeader = ownedMode
    ? `✨ Séries Promotionnelles possédées (${t.prPoss} / ${t.prTot})`
    : `✨ Séries Promotionnelles (${t.prTot - t.prPoss} manquantes sur ${t.prTot})`;

  const promosHtml = `
    <div class="section-divider" style="margin-top:2px;">${secHeader}</div>
    <div class="control-panel">
      <div class="filter-line">
        <div class="seg-group" role="group" aria-label="Filtrer les promos par langue">
          <button class="chip-filter${promoLangFilter==="all"?" active":""}" data-plf="all" type="button">Toutes (${countAll})</button>
          <button class="chip-filter${promoLangFilter==="fr"?" active":""}" data-plf="fr" type="button">🇫🇷 FR (${countFr})</button>
          <button class="chip-filter${promoLangFilter==="nonfr"?" active":""}" data-plf="nonfr" type="button">🌍 Hors-FR (${countNonFr})</button>
        </div>
        <button class="chip-filter${showCardNames?" active":""}" id="togglePromoNamesBtn" type="button">
          ${showCardNames ? "👁 Noms" : "👁 Afficher noms"}
        </button>
        <span class="spacer"></span>
        <button class="btn-sm" id="expandPromosBtn" type="button">Tout ouvrir</button>
        <button class="btn-sm" id="collapsePromosBtn" type="button">Replier</button>
      </div>
    </div>
    ${filteredPromos.map(pr => {
      const isOpen = openPromos.has(pr.code);
      const pct = pr.subTot ? Math.round((pr.subPoss / pr.subTot) * 100) : 0;
      const finInfo = pr.nfTotal > 0 ? `Standard NF ${pr.nfPoss}/${pr.nfTotal} · Foil ${pr.fPoss}/${pr.fTotal}` : `Foil ${pr.fPoss}/${pr.fTotal}`;
      const langSplit = pr.frTotal > 0 && pr.nonFrTotal > 0 ? ` · ${pr.frTotal} FR + ${pr.nonFrTotal} hors-FR` : (pr.frTotal === 0 ? " · Exclusivité hors-FR" : " · 100 % FR");
      const eurInfo = (ownedMode && pr.totalEur > 0) ? ` · ~${fmtEur(pr.totalEur)}` : "";
      const pillText = ownedMode
        ? (pr.subPoss === pr.subTot ? `✓ ${pr.subPoss}/${pr.subTot} COMPLET` : `${pr.subPoss}/${pr.subTot} poss.`)
        : (pr.filteredList.length === 0 ? "✓ COMPLET" : (pr.subTot - pr.subPoss) + (pr.targetQty > 1 ? " ex. manq." : " manq."));
      const pillOk = ownedMode ? (pr.subPoss === pr.subTot && pr.subTot > 0) : (pr.filteredList.length === 0);

      const buildPromoBodyHtml = () => (
        pr.filteredList.length === 0
          ? `<div class="compact-text" style="color:${ownedMode ? "var(--muted)" : "var(--green)"};font-weight:700;">${ownedMode ? "Aucune carte possédée dans cette série pour ce filtre." : "✓ Série complète dans ce filtre !"}</div>`
          : `
            <div style="display:flex;justify-content:flex-end;margin-bottom:8px;">
              <button class="btn-sm" type="button" data-copy-promo="${esc(pr.code)}">📋 Copier ${ownedMode ? "les possédées" : "les manquantes"} (${esc(pr.code)})</button>
            </div>
            <div class="chips-wrap">
              ${pr.filteredList.map((e, i) => {
                const ownedFin = e.finish === "Unique" ? "" : (e.variant === "foil" ? `✦ ${e.finish}` : e.finish);
                const qtyBadge = ownedMode
                  ? ((e.targetQty || 1) > 1 ? `${e.ownedQty}/${e.targetQty}` : (e.totalStock > 1 ? `×${e.totalStock}` : ""))
                  : "";
                return cardChipHtml({
                  key: `${ownedMode ? "OWN|" : ""}PR|${e.ref}|${e.variant}`,
                  label: e.ref,
                  promoRef: e.ref,
                  previewSet: e.setCode ? String(parseInt(e.setCode, 10)) : pr.code,
                  previewNum: e.baseNum ? String(e.baseNum) : e.ref.split("/")[0],
                  cardName: e.name || "",
                  finish: ownedMode ? ownedFin : promoFinishBadge(e),
                  langTag: e.lang && e.lang !== "FR" ? e.lang : "",
                  title: promoTitleStr(e),
                  cls: e.variant === "foil" ? "foil-chip" : "",
                  group: `Promo ${pr.code} — ${pr.name}`,
                  sortNum: (parseInt(e.ref, 10) || 0) * 10 + i,
                  display: e.name ? `${promoDisplayStr(e)} (${e.name})` : promoDisplayStr(e),
                  showNameInline: showCardNames || ownedMode,
                  isOwned: ownedMode,
                  stockQty: ownedMode ? (e.totalStock || e.ownedQty || 1) : 0,
                  qtyBadge,
                  qtyPartial: ownedMode && (e.targetQty || 1) > 1 && e.ownedQty < e.targetQty,
                  priceVal: ownedMode ? e.unitPrice : null
                });
              }).join("")}
            </div>
          `
      );
      pr._buildBodyHtml = buildPromoBodyHtml;
      return `
        <article class="set-item${isOpen?" open":""}">
          <div class="set-head" data-toggle-promo="${esc(pr.code)}">
            <span class="set-num">${esc(pr.code)}</span>
            <div class="set-title-col">
              <div class="set-name">${esc(pr.name)}</div>
              <div class="set-sub">${finInfo}${langSplit}${eurInfo}${pr.note ? " · " + esc(pr.note) : ""}</div>
            </div>
            <span class="count-pill${pillOk?" ok":" foil-pill"}">${esc(pillText)}</span>
            <div class="mini-stat" style="min-width:92px;">
              <div class="lbl"><span>${pr.subPoss}/${pr.subTot}</span><span>${pct}%</span></div>
              <div class="bar-bg"><div class="bar-fill${pct===100?" nf high":" foil"}" style="width:${pct}%"></div></div>
            </div>
            <span class="chev">▶</span>
          </div>
          <div class="set-body">${isOpen ? buildPromoBodyHtml() : ""}</div>
        </article>
      `;
    }).join("")}
  `;

  container.innerHTML = promosHtml + questsHtml;
  container.querySelectorAll("[data-plf]").forEach(b => b.addEventListener("click", () => {
    promoLangFilter = b.dataset.plf; renderPromos(); syncUrlState();
  }));
  container.querySelectorAll("[data-toggle-quest]").forEach(h => h.addEventListener("click", () => {
    const qc = h.dataset.toggleQuest;
    if (openQuests.has(qc)) openQuests.delete(qc); else openQuests.add(qc);
    renderPromos();
  }));
  const pNamesBtn = container.querySelector("#togglePromoNamesBtn");
  if (pNamesBtn) pNamesBtn.addEventListener("click", () => {
    showCardNames = !showCardNames; renderPromos();
  });
  container.querySelector("#expandPromosBtn").addEventListener("click", () => {
    filteredPromos.forEach(p => openPromos.add(p.code)); renderPromos();
  });
  container.querySelector("#collapsePromosBtn").addEventListener("click", () => {
    openPromos.clear(); renderPromos();
  });
  const bindCopyPromo = root => {
    root.querySelectorAll("[data-copy-promo]").forEach(btn => btn.addEventListener("click", e => {
      e.stopPropagation();
      const pr = filteredPromos.find(x => x.code === btn.dataset.copyPromo);
      if (!pr) return;
      const list = pr.filteredList.map(m => ownedMode ? `${m.ref}${m.name ? ` (${m.name})` : ""}` : promoDisplayStr(m)).join(", ");
      const head = ownedMode
        ? `Promo ${pr.code} — ${pr.name} (${pr.subPoss}/${pr.subTot} possédées) :\n${list}`
        : `Promo ${pr.code} — ${pr.name} (${pr.subTot - pr.subPoss}${pr.targetQty>1?" ex.":""} manq., NM) :\n${list}`;
      copyText(head);
    }));
  };
  container.querySelectorAll("[data-toggle-promo]").forEach(h => h.addEventListener("click", () => {
    const c = h.dataset.togglePromo;
    const article = h.parentElement;
    if (openPromos.has(c)) {
      openPromos.delete(c);
      article.classList.remove("open");
    } else {
      openPromos.add(c);
      const body = article.querySelector(".set-body");
      if (body && !body.innerHTML.trim()) {
        const pr = filteredPromos.find(x => x.code === c);
        if (pr && pr._buildBodyHtml) {
          body.innerHTML = pr._buildBodyHtml();
          bindCopyPromo(body);
        }
      }
      article.classList.add("open");
    }
  }));
  bindCopyPromo(container);
  bindChips(container);
}

function renderHistoryChartHtml() {
  if (!Array.isArray(HISTORY) || !HISTORY.length) return "";
  const pts = HISTORY.slice(-12);
  const w = 680, h = 116, padX = 28, padY = 18;
  const nfVals = pts.map(p => Number(p.nfPoss || 0));
  const fVals = pts.map(p => Number(p.foilPoss || 0));
  const allVals = [...nfVals, ...fVals];
  const minV = Math.max(0, Math.min(...allVals) - 20);
  const maxV = Math.max(minV + 40, Math.max(...allVals) + 20);
  const xAt = i => pts.length === 1 ? w / 2 : padX + (i * (w - padX * 2)) / (pts.length - 1);
  const yAt = v => h - padY - ((v - minV) / (maxV - minV)) * (h - padY * 2);
  const poly = vals => vals.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const first = pts[0];
  const diffNf = Number(last.nfPoss || 0) - Number(first.nfPoss || 0);
  const diffFoil = Number(last.foilPoss || 0) - Number(first.foilPoss || 0);

  return `
    <div class="history-card">
      <div class="history-hdr">
        <h3>📈 Évolution de la collection (${pts.length} export${pts.length > 1 ? "s" : ""})</h3>
        <span style="font-size:.76rem;color:var(--muted);">
          ${esc(first.exportLabel)} → <strong>${esc(last.exportLabel)}</strong>
          (${diffNf >= 0 ? "+" : ""}${diffNf} NF · ${diffFoil >= 0 ? "+" : ""}${diffFoil} Foil)
        </span>
      </div>
      <svg class="history-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Courbe de progression des cartes possédées">
        <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" stroke="var(--border)" stroke-width="1"/>
        ${pts.length > 1 ? `<polyline fill="none" stroke="#2563eb" stroke-width="2.5" points="${poly(nfVals)}"/>` : ""}
        ${pts.length > 1 ? `<polyline fill="none" stroke="#c99b2e" stroke-width="2.5" points="${poly(fVals)}"/>` : ""}
        ${pts.map((p, i) => `
          <circle cx="${xAt(i).toFixed(1)}" cy="${yAt(nfVals[i]).toFixed(1)}" r="3.6" fill="#2563eb"><title>${esc(p.exportLabel)} (${esc(p.date)}) : ${nfVals[i]} NF</title></circle>
          <circle cx="${xAt(i).toFixed(1)}" cy="${yAt(fVals[i]).toFixed(1)}" r="3.6" fill="#c99b2e"><title>${esc(p.exportLabel)} (${esc(p.date)}) : ${fVals[i]} Foil</title></circle>
          <text x="${xAt(i).toFixed(1)}" y="${h - 4}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc((p.exportLabel || "").replace("Export Lorcery ", ""))}</text>
        `).join("")}
      </svg>
      <div class="history-legend">
        <span><span class="history-dot" style="background:#2563eb;"></span>Standards NF (${last.nfPoss})</span>
        <span><span class="history-dot" style="background:#c99b2e;"></span>Brillantes Foil (${last.foilPoss})</span>
        <span>Dernier relevé : ${esc(formatDateFR(last.date))} · ${fmtInt(last.physicalCopies || 0)} cartes physiques</span>
      </div>
    </div>
  `;
}

function renderHistoryJournalHtml() {
  if (!Array.isArray(HISTORY) || !HISTORY.length) return "";
  const entries = HISTORY.map((h, i) => {
    const prev = i > 0 ? HISTORY[i - 1] : null;
    const dCopies = prev ? (Number(h.physicalCopies || 0) - Number(prev.physicalCopies || 0)) : 0;
    const dNf = prev ? (Number(h.nfPoss || 0) - Number(prev.nfPoss || 0)) : 0;
    const dFoil = prev ? (Number(h.foilPoss || 0) - Number(prev.foilPoss || 0)) : 0;
    const dSec = prev ? (Number(h.secPoss || 0) - Number(prev.secPoss || 0)) : 0;
    const dPr = prev ? (Number(h.promosPoss || 0) - Number(prev.promosPoss || 0)) : 0;
    return { ...h, hasPrev: Boolean(prev), dCopies, dNf, dFoil, dSec, dPr };
  }).reverse();

  const fmtD = n => n > 0 ? `+${n}` : (n < 0 ? `${n}` : "—");
  return `
    <div class="card" style="margin-top:14px;">
      <h3 style="margin:0 0 4px;font-family:var(--font-display);">🗓️ Journal de progression des exports (${entries.length} relevés)</h3>
      <p style="margin:0 0 12px;color:var(--muted);font-size:.81rem;">Historique automatique de tes synchronisations Google Drive / Lorcery.</p>
      <div style="overflow-x:auto;">
        <table class="summary-table">
          <thead>
            <tr>
              <th>Export</th><th>Date</th><th>Évolution</th>
              <th>Standards NF</th><th>✦ Foils</th><th>❖ Secrètes</th><th>✨ Promos</th>
              <th style="text-align:left;">Détail</th>
            </tr>
          </thead>
          <tbody>
            ${entries.map(e => `
              <tr>
                <td><strong>${esc(e.exportLabel)}</strong></td>
                <td>${esc(formatDateFR(e.date))}</td>
                <td>${e.hasPrev ? `<span class="journal-delta${e.dCopies <= 0 ? " neutral" : ""}">${e.dCopies > 0 ? "+" : ""}${e.dCopies} ex.</span>` : '<span class="journal-delta neutral">Base</span>'}</td>
                <td>${fmtInt(e.nfPoss)} ${e.dNf ? `<span style="color:#4ade80;font-weight:700;font-size:.73rem;">(${fmtD(e.dNf)})</span>` : ""}</td>
                <td>${fmtInt(e.foilPoss)} ${e.dFoil ? `<span style="color:var(--gold-bright);font-weight:700;font-size:.73rem;">(${fmtD(e.dFoil)})</span>` : ""}</td>
                <td>${fmtInt(e.secPoss)} ${e.dSec ? `<span style="color:#c4b5fd;font-weight:700;font-size:.73rem;">(${fmtD(e.dSec)})</span>` : ""}</td>
                <td>${fmtInt(e.promosPoss)} ${e.dPr ? `<span style="color:#fbbf24;font-weight:700;font-size:.73rem;">(${fmtD(e.dPr)})</span>` : ""}</td>
                <td style="text-align:left;color:var(--muted);font-size:.77rem;">${esc(e.note || "—")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// Rendu Onglet "💎 Pépites & Valeur" (Mode Ma Collection — Options B + C)
function renderGems() {
  const container = document.getElementById("tabContent");
  const t = STATE.totals;
  const v = STATE.valueSummary || { nfVal: 0, foilVal: 0, secVal: 0, promoVal: 0, questVal: 0, totalVal: 0, pricedCount: 0, over10Count: 0 };
  const allGems = STATE.gems || [];
  const q = normSearch(gemsQuery);

  const filtered = allGems.filter(g => {
    if (gemsFilter === "sec" && g.cat !== "sec") return false;
    if (gemsFilter === "promo" && g.cat !== "promo") return false;
    if (gemsFilter === "foil" && g.cat !== "foil") return false;
    if (gemsFilter === "nf" && g.cat !== "nf") return false;
    if (gemsFilter === "over10" && g.unitPrice < 10) return false;
    if (q) {
      const hay = normSearch(`${g.setLabel} ${g.cardNo} ${g.frName} ${g.rarity} ${g.langTag}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const shown = filtered.slice(0, 120);
  const gemRows = shown.length ? shown.map((g, idx) => {
    CHIP_REGISTRY.set(g.key, {
      key: g.key, label: `${g.setLabel} #${g.cardNo}`, cardName: g.frName,
      finish: g.cat === "sec" ? "❖ Secrète" : (g.isFoil ? "✦ Foil" : "NF"),
      langTag: g.langTag, group: g.setLabel, sortNum: idx,
      previewSet: g.previewSet, previewNum: g.previewNum, promoRef: g.promoRef,
      isOwned: true, stockQty: g.count
    });
    const finPill = g.cat === "sec"
      ? `<span class="count-pill sec-pill">❖ ${esc(g.rarity || "Secrète")}</span>`
      : (g.cat === "promo"
        ? `<span class="count-pill foil-pill">✨ ${esc(g.rarity)}</span>`
        : (g.isFoil ? `<span class="count-pill foil-pill">✦ Foil</span>` : `<span class="count-pill nf-pill">NF</span>`));
    return `
      <tr class="gem-row-click" data-key="${esc(g.key)}" title="Cliquer pour ouvrir le visuel HD de la carte">
        <td style="text-align:center;color:var(--muted);font-weight:700;">#${idx + 1}</td>
        <td><span class="code-inline">${esc(g.setLabel)}</span></td>
        <td><strong>${esc(g.cardNo)}</strong>${g.langTag ? ` <span class="code-inline">${esc(g.langTag)}</span>` : ""}</td>
        <td><strong>${esc(g.frName)}</strong>${g.rarity && g.cat !== "sec" && g.cat !== "promo" ? ` <span style="font-size:.73rem;color:var(--muted);">(${esc(g.rarity)})</span>` : ""}</td>
        <td>${finPill}</td>
        <td style="text-align:center;">${g.count > 1 ? `<strong>×${g.count}</strong>` : "1"}</td>
        <td style="text-align:right;font-weight:800;color:var(--gold-bright);">${g.unitPrice > 0 ? fmtEur(g.unitPrice) : "—"}</td>
        <td style="text-align:right;color:var(--muted);">${g.count > 1 && g.totalPrice > 0 ? fmtEur(g.totalPrice) : (g.unitPrice > 0 ? fmtEur(g.unitPrice) : "—")}</td>
      </tr>
    `;
  }).join("") : `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:18px;">Aucune carte ne correspond à ce filtre.</td></tr>`;

  const releasedSets = STATE.sets.filter(s => !s.upcoming);
  const maxSetEur = Math.max(1, ...releasedSets.map(s => s.totalEur || 0));
  const setValRows = [...releasedSets]
    .sort((a, b) => (b.totalEur - a.totalEur) || (a.num - b.num))
    .map(s => {
      const wPct = Math.min(100, Math.round(((s.totalEur || 0) / maxSetEur) * 100));
      return `
        <tr>
          <td><strong>S${s.num}</strong> — ${esc(s.name)}</td>
          <td>${s.nfPoss}/${s.baseCount} <span style="color:var(--muted);font-size:.74rem;">(${fmtEur(s.nfEur)})</span></td>
          <td>${s.fPoss}/${s.baseCount} <span style="color:var(--muted);font-size:.74rem;">(${fmtEur(s.fEur)})</span></td>
          <td>${s.sPoss}/${s.secCount} <span style="color:var(--muted);font-size:.74rem;">(${fmtEur(s.sEur + s.specialEur)})</span></td>
          <td style="min-width:120px;"><div class="set-val-bar"><span style="width:${wPct}%"></span></div></td>
          <td style="text-align:right;font-weight:800;color:var(--gold-bright);">${fmtEur(s.totalEur)}</td>
        </tr>
      `;
    }).join("");

  container.innerHTML = `
    <div class="val-breakdown-grid">
      <div class="val-tile">
        <div class="val-tile-lbl">💎 Valeur Totale Cardmarket</div>
        <div class="val-tile-eur">${fmtEur(v.totalVal)}</div>
        <div class="val-tile-sub">${fmtInt(STATE.physicalCopies)} cartes physiques · ${fmtInt(v.pricedCount)} réf. cotées</div>
      </div>
      <div class="val-tile">
        <div class="val-tile-lbl">❖ Secrètes (${t.sP14})</div>
        <div class="val-tile-eur">${fmtEur(v.secVal)}</div>
        <div class="val-tile-sub">${v.totalVal ? fmtPct(v.secVal, v.totalVal) : "0 %"} de la collection</div>
      </div>
      <div class="val-tile">
        <div class="val-tile-lbl">✦ Brillantes Foil (${fmtInt(t.fP14)})</div>
        <div class="val-tile-eur">${fmtEur(v.foilVal)}</div>
        <div class="val-tile-sub">${v.totalVal ? fmtPct(v.foilVal, v.totalVal) : "0 %"} de la collection</div>
      </div>
      <div class="val-tile">
        <div class="val-tile-lbl">Standards NF (${fmtInt(t.nfP14)})</div>
        <div class="val-tile-eur">${fmtEur(v.nfVal)}</div>
        <div class="val-tile-sub">${v.totalVal ? fmtPct(v.nfVal, v.totalVal) : "0 %"} de la collection</div>
      </div>
      <div class="val-tile">
        <div class="val-tile-lbl">✨ Promos &amp; Quêtes (${t.prPoss + t.qPoss})</div>
        <div class="val-tile-eur">${fmtEur(v.promoVal + v.questVal)}</div>
        <div class="val-tile-sub">${v.totalVal ? fmtPct(v.promoVal + v.questVal, v.totalVal) : "0 %"} de la collection</div>
      </div>
    </div>

    <div class="control-panel">
      <div class="filter-line">
        <div class="seg-group" role="group" aria-label="Filtrer mes pépites">
          <button class="chip-filter${gemsFilter==="all"?" active":""}" data-gf="all" type="button">Top global</button>
          <button class="chip-filter${gemsFilter==="over10"?" active":""}" data-gf="over10" type="button">💰 ≥ 10 € (${v.over10Count})</button>
          <button class="chip-filter${gemsFilter==="sec"?" active":""}" data-gf="sec" type="button">❖ Secrètes (${t.sP14})</button>
          <button class="chip-filter${gemsFilter==="promo"?" active":""}" data-gf="promo" type="button">✨ Promos</button>
          <button class="chip-filter${gemsFilter==="foil"?" active":""}" data-gf="foil" type="button">✦ Foils</button>
          <button class="chip-filter${gemsFilter==="nf"?" active":""}" data-gf="nf" type="button">Standards NF</button>
        </div>
        <input type="text" id="gemsSearch" value="${esc(gemsQuery)}" placeholder="Filtrer mes pépites (nom, set, rareté…)" style="padding:7px 12px;border:1px solid var(--border);border-radius:999px;background:var(--surface);color:var(--ink);font-size:.82rem;min-width:210px;" />
      </div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <h3 style="margin:0;font-family:var(--font-display);">👑 Vitrine de mes plus belles cartes (${filtered.length}${filtered.length > 120 ? " — Top 120 affichées" : ""})</h3>
        <span style="font-size:.77rem;color:var(--muted);">Clique sur une ligne pour afficher le visuel HD · Côtes Cardmarket au ${esc(formatDateFR(CARD_PRICES.updatedAt))}</span>
      </div>
      <div style="overflow-x:auto;">
        <table class="summary-table">
          <thead>
            <tr>
              <th style="width:52px;">Rang</th><th>Set / Série</th><th>N°</th><th>Carte (FR)</th>
              <th>Finition</th><th>Qté</th><th style="text-align:right;">Côte unit.</th><th style="text-align:right;">Total</th>
            </tr>
          </thead>
          <tbody>${gemRows}</tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <h3 style="margin:0 0 10px;font-family:var(--font-display);">📊 Valeur Cardmarket par Chapitre</h3>
      <div style="overflow-x:auto;">
        <table class="summary-table">
          <thead>
            <tr><th>Chapitre</th><th>Standards NF</th><th>✦ Foils</th><th>❖ Secrètes</th><th>Poids</th><th style="text-align:right;">Valeur</th></tr>
          </thead>
          <tbody>${setValRows}</tbody>
        </table>
      </div>
    </div>

    ${renderHistoryChartHtml()}
    ${renderHistoryJournalHtml()}
  `;

  container.querySelectorAll("[data-gf]").forEach(b => b.addEventListener("click", () => {
    gemsFilter = b.dataset.gf; renderGems(); syncUrlState();
  }));
  const gsi = container.querySelector("#gemsSearch");
  if (gsi) gsi.addEventListener("input", () => {
    gemsQuery = gsi.value; renderGems();
    const el = document.getElementById("gemsSearch");
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  bindChips(container);
}

// Rendu Onglet 3 : Tableau récapitulatif
function renderSummary() {
  const t = STATE.totals;
  const rows = STATE.sets.map(s => {
    const bCount = s.baseCount || s.baseMax;
    const extraTag = s.num === 3 ? " (208 cartes av. 4a–4e)" : (s.num === 9 ? " (205 cartes av. n°0)" : (s.baseMax === 207 ? " (207 cartes)" : ""));
    return `
    <tr class="${s.upcoming?"row-upcoming":""}">
      <td><strong>Chapitre ${s.num}</strong> — ${esc(s.name)}${extraTag}${s.upcoming?" · Sortie 12/02/2027":""}</td>
      <td>${s.nfPoss} / ${bCount}</td><td><strong>${s.nfMiss.length}</strong></td><td>${fmtPct(s.nfPoss, bCount)}</td>
      <td>${s.fPoss} / ${bCount}</td><td><strong>${s.fMiss.length}</strong></td><td>${fmtPct(s.fPoss, bCount)}</td>
      <td>${s.sPoss} / ${s.secCount}</td><td><strong>${s.sMiss.length}</strong></td>
    </tr>
  `;
  }).join("");

  const qRows = STATE.quests.map(q => `
    <tr class="${q.missing.length===0?"row-complete":""}">
      <td><strong>Quête ${esc(q.code)}</strong> — ${esc(q.name)}</td>
      <td>${q.poss} / ${q.total}</td><td><strong>${q.missing.length}</strong></td><td>${fmtPct(q.poss, q.total)}</td>
      <td>—</td><td>—</td><td>—</td><td>—</td><td>—</td>
    </tr>
  `).join("");

  const prRow = `
    <tr>
      <td><strong>Cartes Promotionnelles</strong> (${CATALOG.promos.length} séries · ${t.prFrTot} FR + ${t.prNonFrTot} hors-FR)</td>
      <td>${t.prNfP} / ${t.prNfT}</td><td><strong>${t.prNfT - t.prNfP}</strong></td><td>${fmtPct(t.prNfP, t.prNfT)}</td>
      <td>${t.prFP} / ${t.prFT}</td><td><strong>${t.prFT - t.prFP}</strong></td><td>${fmtPct(t.prFP, t.prFT)}</td>
      <td>Total ${t.prPoss} / ${t.prTot}</td><td><strong>${t.prTot - t.prPoss}</strong></td>
    </tr>
  `;

  const totalsRows = `
    <tr class="row-total">
      <td>SOUS-TOTAL CHAPITRES PARUS (Chapitres 1 à 14)</td>
      <td>${fmtInt(t.nfP14)} / ${fmtInt(t.base14)}</td><td>${fmtInt(t.nfM14)}</td><td>${fmtPct(t.nfP14, t.base14)}</td>
      <td>${fmtInt(t.fP14)} / ${fmtInt(t.base14)}</td><td>${fmtInt(t.fM14)}</td><td>${fmtPct(t.fP14, t.base14)}</td>
      <td>${t.sP14} / ${t.sec14}</td><td>${fmtInt(t.sM14)}</td>
    </tr>
    <tr class="row-total">
      <td>TOTAL GÉNÉRAL PARU (${fmtInt(t.allPubPoss)} / ${fmtInt(t.allPubTot)} possédées · ${fmtInt(t.allPubMiss)} manquantes)</td>
      <td>${fmtInt(t.allPubNfP)} / ${fmtInt(t.allPubNfT)}</td><td>${fmtInt(t.allPubNfT - t.allPubNfP)}</td><td>${fmtPct(t.allPubNfP, t.allPubNfT)}</td>
      <td>${fmtInt(t.allPubFP)} / ${fmtInt(t.allPubFT)}</td><td>${fmtInt(t.allPubFT - t.allPubFP)}</td><td>${fmtPct(t.allPubFP, t.allPubFT)}</td>
      <td>${t.sP14} / ${t.sec14}</td><td>${fmtInt(t.sM14)}</td>
    </tr>
    <tr class="row-total">
      <td>PROJECTION AVEC CHAPITRE 15 (12/02/2027)</td>
      <td>${fmtInt(t.nfP14)} / ${fmtInt(t.base14 + t.upBase)}</td><td>${fmtInt(t.nfM14 + t.upBase)}</td><td>${fmtPct(t.nfP14, t.base14 + t.upBase)}</td>
      <td>${fmtInt(t.fP14)} / ${fmtInt(t.base14 + t.upBase)}</td><td>${fmtInt(t.fM14 + t.upBase)}</td><td>${fmtPct(t.fP14, t.base14 + t.upBase)}</td>
      <td>${t.sP14} / ${t.sec14 + t.upSec}</td><td>${fmtInt(t.sM14 + t.upSec)}</td>
    </tr>
  `;

  const overStr = STATE.overMax.length
    ? STATE.overMax.map(x => `${x.set} #${x.cardNo}`).join(", ")
    : "Aucune";

  const historyHtml = renderHistoryChartHtml();
  const journalHtml = ownedMode ? renderHistoryJournalHtml() : "";
  document.getElementById("tabContent").innerHTML = `
    ${historyHtml}
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Chapitre ou Catégorie</th>
            <th>Standards Poss.</th><th>Standards Manq.</th><th>% Standard</th>
            <th>✦ Foils Poss.</th><th>✦ Foils Manq.</th><th>% Foil</th>
            <th>❖ Secrètes Poss.</th><th>❖ Secrètes Manq.</th>
          </tr>
        </thead>
        <tbody>${rows}${qRows}${prRow}${totalsRows}</tbody>
      </table>
    </div>
    ${journalHtml}
    <div class="card" style="margin-top:12px;font-size:.79rem;color:var(--muted);line-height:1.6;">
      <div><strong>✦ Cartes spéciales hors-grille possédées (${STATE.overMax.length}) :</strong> cartes numérotées au-delà des secrètes standard (issues de coffrets Quêtes / produits spéciaux) : ${esc(overStr)}.</div>
      <div><strong>✦ Cas particuliers officiels inclus :</strong> Chapitre 3 inclut les 5 illustrations <em>Chiot dalmatien</em> (<code>4a</code> à <code>4e</code> en Standard &amp; Foil, soit 208 cartes) · Chapitre 9 inclut la carte secrète <code>0/204</code> <em>Bruno Madrigal - Oncle inaperçu</em> (Améthyste, Standard &amp; Foil, soit 205 cartes) · Chapitre 13 inclut la base étendue <code>1–207</code>.</div>
      <div><strong>✦ Conformité linguistique du stock :</strong> ${STATE.autoCorrectedEnStock.length
        ? `${STATE.autoCorrectedEnStock.length} promo(s) exclusivement anglaises (${esc(STATE.autoCorrectedEnStock.map(x => x.ref).join(", "))}) sont comptabilisées en <strong>EN</strong>.`
        : `Inventaire 100 % conforme (${t.prNonFrPoss} promos exclusives enregistrées en <code>en</code>, toutes les cartes éditées en français enregistrées en <code>fr</code>).`}</div>
    </div>
  `;
}

// Recherche instantanée globale (par nom FR, numéro, chapitre+numéro, encre, série promo ou langue)
function renderSearch(qRaw) {
  const box = document.getElementById("searchResultsBox");
  const clearBtn = document.getElementById("clearSearchBtn");
  const q = qRaw.trim().toLowerCase();
  clearBtn.style.display = q ? "grid" : "none";
  if (!q) { box.innerHTML = ""; return; }

  const qNorm = normSearch(qRaw.trim());
  const hits = [];
  const mSetNum = q.match(/^(?:chapitre\s*|chap\.?\s*|set\s*|s)?(\d{1,2})\s+#?(\d{1,3}[a-z]?)$/);
  const isCardTok = /^\d{1,3}[a-z]?$/.test(q);
  const inkMatch = CATALOG.inks.find(i => i.name !== "Base sup." && normSearch(i.name) === qNorm);

  const matchSetToken = (arr, tokStr) => {
    if (/^\d+$/.test(tokStr)) {
      const n = Number(tokStr);
      return arr.filter(x => x === n || (typeof x === "string" && tokenBaseNum(x) === n));
    }
    return arr.filter(x => String(x).toLowerCase() === tokStr);
  };

  const pushChapterHit = (s, t, fin) => {
    const cName = getCardName(s.code, t);
    const isFoil = fin === "Foil";
    const isSec = fin === "SEC";
    const finBadge = isSec ? "❖ Secrète" : (isFoil ? "✦ Foil" : "NF");
    const finGroup = isSec ? "Secrètes" : (isFoil ? "Brillante Foil" : "Standard Non-Foil");
    const disp = cName ? `#${t} ${isSec ? "Secrète" : (isFoil ? "Foil" : "Non-Foil")} (${cName})` : `#${t} ${isSec ? "Secrète" : (isFoil ? "Foil" : "Non-Foil")}`;
    const qty = ownedMode && s.qtyMap ? (s.qtyMap[`${fin}|${t}`] || 1) : 0;
    const priceV = ownedMode ? getCardPrice(s.code, t, isFoil || isSec) : null;
    hits.push({
      key: `${ownedMode ? "OWN|" : ""}S${s.num}|${t}|${fin}`,
      label: `Chap. ${s.num} #${t}`,
      previewSet: String(s.num),
      previewNum: String(t),
      cardName: cName,
      finish: finBadge,
      cls: isSec ? "sec-chip" : (isFoil ? "foil-chip" : ""),
      group: `Chapitre ${s.num} — ${s.name} (${finGroup})`,
      sortNum: tokenSortVal(t),
      display: disp,
      showNameInline: true,
      isOwned: ownedMode,
      stockQty: qty,
      qtyBadge: ownedMode && qty > 1 ? `×${qty}` : "",
      priceVal: priceV
    });
  };

  const nfList = s => ownedMode ? s.nfOwned : s.nfMiss;
  const fList = s => ownedMode ? s.fOwned : s.fMiss;
  const sList = s => ownedMode ? s.sOwned : s.sMiss;
  const prList = pr => ownedMode ? pr.owned : pr.missing;

  if (mSetNum) {
    const sn = Number(mSetNum[1]), tokStr = mSetNum[2];
    const s = STATE.sets.find(x => x.num === sn);
    if (s) {
      for (const t of matchSetToken(nfList(s), tokStr)) pushChapterHit(s, t, "NF");
      for (const t of matchSetToken(fList(s), tokStr)) pushChapterHit(s, t, "Foil");
      for (const t of matchSetToken(sList(s), tokStr)) pushChapterHit(s, t, "SEC");
    }
  } else if (isCardTok) {
    for (const s of STATE.sets) {
      if (s.upcoming) continue;
      for (const t of matchSetToken(nfList(s), q)) pushChapterHit(s, t, "NF");
      for (const t of matchSetToken(fList(s), q)) pushChapterHit(s, t, "Foil");
      for (const t of matchSetToken(sList(s), q)) pushChapterHit(s, t, "SEC");
    }
    for (const pr of STATE.promos) {
      for (const e of prList(pr)) {
        if (e.ref.toLowerCase().startsWith(q + "/") || e.ref.toLowerCase().startsWith(q + "a/") || e.ref.toLowerCase().startsWith(q + "b/")) {
          hits.push({
            key: `${ownedMode ? "OWN|" : ""}PR|${e.ref}|${e.variant}`,
            label: e.ref,
            promoRef: e.ref,
            previewSet: e.setCode ? String(parseInt(e.setCode, 10)) : pr.code,
            previewNum: e.baseNum ? String(e.baseNum) : e.ref.split("/")[0],
            cardName: e.name || "",
            finish: ownedMode ? (e.finish === "Unique" ? "" : (e.variant === "foil" ? `✦ ${e.finish}` : e.finish)) : promoFinishBadge(e),
            langTag: e.lang && e.lang !== "FR" ? e.lang : "",
            title: promoTitleStr(e),
            cls: e.variant === "foil" ? "foil-chip" : "",
            group: `Promo ${pr.code} — ${pr.name}`,
            sortNum: parseInt(e.ref, 10) || 0,
            display: e.name ? `${promoDisplayStr(e)} (${e.name})` : promoDisplayStr(e),
            showNameInline: true,
            isOwned: ownedMode,
            stockQty: ownedMode ? (e.totalStock || e.ownedQty || 1) : 0,
            priceVal: ownedMode ? e.unitPrice : null
          });
        }
      }
    }
  } else {
    const qClean = qNorm.replace(/^\[|\]$/g, "");
    // 1. Recherche dans les noms FR des chapitres 1–14
    if (qClean.length >= 2 && !inkMatch) {
      for (const s of STATE.sets) {
        if (s.upcoming) continue;
        const setHit = normSearch(s.name).includes(qClean);
        const map = CARD_NAMES[s.code] || {};
        if (setHit || Object.keys(map).length) {
          for (const t of nfList(s)) {
            const nm = getCardName(s.code, t);
            if (setHit || (nm && normSearch(nm).includes(qClean))) pushChapterHit(s, t, "NF");
          }
          for (const t of fList(s)) {
            const nm = getCardName(s.code, t);
            if (setHit || (nm && normSearch(nm).includes(qClean))) pushChapterHit(s, t, "Foil");
          }
          for (const t of sList(s)) {
            const nm = getCardName(s.code, t);
            if (setHit || (nm && normSearch(nm).includes(qClean))) pushChapterHit(s, t, "SEC");
          }
        }
        if (hits.length >= 160) break;
      }
    }
    // 2. Recherche dans les séries Promos
    for (const pr of STATE.promos) {
      const catHit = normSearch(pr.code) === qClean || normSearch(pr.name).includes(qClean);
      for (const e of prList(pr)) {
        const nameHit = normSearch(e.name || "").includes(qClean);
        const langHit = Array.isArray(e.langs) ? e.langs.some(l => normSearch(l) === qClean) : normSearch(e.lang || "FR") === qClean;
        if (catHit || normSearch(e.ref).includes(qClean) || nameHit || langHit) {
          hits.push({
            key: `${ownedMode ? "OWN|" : ""}PR|${e.ref}|${e.variant}`,
            label: e.ref,
            promoRef: e.ref,
            previewSet: e.setCode ? String(parseInt(e.setCode, 10)) : pr.code,
            previewNum: e.baseNum ? String(e.baseNum) : e.ref.split("/")[0],
            cardName: e.name || "",
            finish: ownedMode ? (e.finish === "Unique" ? "" : (e.variant === "foil" ? `✦ ${e.finish}` : e.finish)) : promoFinishBadge(e),
            langTag: e.lang && e.lang !== "FR" ? e.lang : "",
            title: promoTitleStr(e),
            cls: e.variant === "foil" ? "foil-chip" : "",
            group: `Promo ${pr.code} — ${pr.name}`,
            sortNum: parseInt(e.ref, 10) || 0,
            display: e.name ? `${promoDisplayStr(e)} (${e.name})` : promoDisplayStr(e),
            showNameInline: true,
            isOwned: ownedMode,
            stockQty: ownedMode ? (e.totalStock || e.ownedQty || 1) : 0,
            priceVal: ownedMode ? e.unitPrice : null
          });
        }
      }
    }
    // 3. Recherche exacte d'une couleur d'encre
    if (inkMatch) {
      for (const s of STATE.sets.filter(x => !x.upcoming)) {
        for (const n of nfList(s)) {
          const bn = tokenBaseNum(n);
          const inInk = bn === 0 ? (s.zeroInk === inkMatch.name) : (bn >= inkMatch.min && bn <= inkMatch.max);
          if (inInk) pushChapterHit(s, n, "NF");
        }
      }
    }
  }

  const limited = hits.slice(0, 90);
  const scopeTitle = ownedMode ? "dans ma collection" : "parmi mes cartes manquantes";
  const emptyMsg = ownedMode
    ? "Aucune carte possédée ne correspond à cette recherche."
    : "✓ Aucune carte manquante ne correspond (carte déjà dans ma collection ou terme introuvable).";
  box.innerHTML = `
    <div class="search-results">
      <div class="sr-title">
        <span>🔎 Résultats ${scopeTitle} pour « ${esc(qRaw)} » (${hits.length}${hits.length>90?" — 90 premiers affichés":""})</span>
        <button class="btn-sm" type="button" id="closeSrBtn">Fermer ✕</button>
      </div>
      ${limited.length === 0
        ? `<div style="font-size:.84rem;color:${ownedMode ? "var(--muted)" : "var(--green)"};font-weight:700;">${emptyMsg}</div>`
        : `<div class="chips-wrap">${limited.map(h => cardChipHtml(h)).join("")}</div>`
      }
    </div>
  `;
  box.querySelector("#closeSrBtn").addEventListener("click", () => {
    document.getElementById("searchInput").value = ""; renderSearch("");
  });
  bindChips(box);
}

// Panier de sélection
function updateCartUI() {
  const n = cart.size;
  document.getElementById("fabCount").textContent = n;
  document.getElementById("cartSub").textContent = `${n} carte${n>1?"s":""} sélectionnée${n>1?"s":""}`;
  const wrap = document.getElementById("cartItems");
  if (!n) {
    wrap.innerHTML = `<div style="font-size:.83rem;color:var(--muted);text-align:center;padding:28px 10px;">Cliquez sur n'importe quelle puce de carte manquante pour préparer votre liste d'échange ou de vente.</div>`;
    return;
  }
  const groups = new Map();
  for (const item of cart.values()) {
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group).push(item);
  }
  wrap.innerHTML = [...groups.entries()].map(([g, items]) => {
    items.sort((a, b) => (a.sortNum || 0) - (b.sortNum || 0));
    return `
      <div class="cart-group">
        <div class="cart-group-title">${esc(g)} (${items.length})</div>
        ${items.map(it => `
          <div class="cart-item">
            <span>${esc(it.display || it.label)}</span>
            <button class="cart-remove" type="button" data-rm="${esc(it.key)}" title="Retirer de la sélection">✕</button>
          </div>
        `).join("")}
      </div>
    `;
  }).join("");
  wrap.querySelectorAll("[data-rm]").forEach(btn => btn.addEventListener("click", () => {
    const k = btn.dataset.rm;
    cart.delete(k);
    saveCart();
    document.querySelectorAll(`[data-key="${CSS.escape(k)}"]`).forEach(el => el.classList.remove("selected"));
  }));
}

function buildCartText() {
  if (!cart.size) return "";
  const seller = document.getElementById("sellerName").value.trim();
  const offer = document.getElementById("sellerOffer").value.trim();
  const note = document.getElementById("sellerNote").value.trim();
  const groups = new Map();
  for (const item of cart.values()) {
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group).push(item);
  }
  const hasNonFr = [...cart.values()].some(it => it.langTag);
  const langHeader = hasNonFr ? "FR (+ promos exclusives [EN/JP/ZH] indiquées)" : "FR, Near Mint";
  const lines = [
    `Bonjour, j'ai ${cart.size} carte${cart.size>1?"s":""} Disney Lorcana (${langHeader}) de ta liste de manquantes :`
  ];
  if (seller) lines.push(`Contact / Pseudo : ${seller}`);
  lines.push("");
  for (const [g, items] of groups.entries()) {
    items.sort((a, b) => (a.sortNum || 0) - (b.sortNum || 0));
    lines.push(`• ${g} : ${items.map(it => it.display || it.label).join(", ")}`);
  }
  if (offer) { lines.push(""); lines.push(`Proposition : ${offer}`); }
  if (note) { lines.push(`Précisions : ${note}`); }
  return lines.join("\n");
}

function renderDoubles() {
  const container = document.getElementById("tabContent");
  const allDups = STATE.duplicates || [];
  const totalExtra = allDups.reduce((a, r) => a + r.extra, 0);
  const q = normSearch(doublesQuery);
  const filtered = allDups.filter(r => {
    if (doublesFilter === "normal" && (r.variant !== "normal" || r.cardNo.includes("/"))) return false;
    if (doublesFilter === "foil" && (r.variant !== "foil" || r.cardNo.includes("/"))) return false;
    if (doublesFilter === "promo" && !r.cardNo.includes("/")) return false;
    if (q) {
      const hay = normSearch(`${r.setNo} ${r.cardNo} ${r.frName} ${r.name} ${r.lang} ${r.variant}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const rowsHtml = filtered.length ? filtered.map(r => {
    const isFoil = r.variant === "foil";
    const rarity = getCardRarity(r.setNo, r.cardNo);
    const unitPrice = getCardPrice(r.setNo, r.cardNo, isFoil);
    const cmUrl = buildCardmarketUrl({ cardName: r.frName || r.name, label: r.cardNo, previewSet: r.setNo, previewNum: r.cardNo });
    return `
      <tr>
        <td><span class="code-inline">${esc(r.setNo)}</span></td>
        <td><strong>${esc(r.cardNo)}</strong></td>
        <td>${esc(r.frName || r.name || "—")}${rarity ? ` <span style="font-size:.72rem;color:var(--muted);">(${esc(rarity)})</span>` : ""}</td>
        <td>${isFoil ? '<span class="count-pill" style="background:rgba(201,155,46,.16);color:var(--gold-dark,#9a6f14);">✦ Foil</span>' : 'NF'}</td>
        <td>${esc(r.lang.toUpperCase())}</td>
        <td style="text-align:center;"><strong>+${r.extra}</strong> <span style="color:var(--muted);font-size:.75rem;">(stock ${r.count})</span></td>
        <td style="text-align:right;white-space:nowrap;">${unitPrice ? `<span style="margin-right:6px;font-weight:700;font-size:.8rem;">${fmtEur(unitPrice * r.extra)}</span>` : ""}<a class="btn-sm" href="${esc(cmUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">💶 Prix</a></td>
      </tr>
    `;
  }).join("") : `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">Aucun doublon correspondant aux filtres.</td></tr>`;
  const totalValue = filtered.reduce((acc, r) => {
    const p = getCardPrice(r.setNo, r.cardNo, r.variant === "foil");
    return acc + (p ? p * r.extra : 0);
  }, 0);

  container.innerHTML = `
    <div class="control-panel">
      <div class="filter-line">
        <div class="seg-group" role="group" aria-label="Filtrer les doubles">
          <button class="chip-filter${doublesFilter==="all"?" active":""}" data-df="all" type="button">Tous (${allDups.length})</button>
          <button class="chip-filter${doublesFilter==="normal"?" active":""}" data-df="normal" type="button">Non-Foil</button>
          <button class="chip-filter${doublesFilter==="foil"?" active":""}" data-df="foil" type="button">✦ Foil</button>
          <button class="chip-filter${doublesFilter==="promo"?" active":""}" data-df="promo" type="button">Promos</button>
        </div>
        <input type="text" id="doublesSearch" value="${esc(doublesQuery)}" placeholder="Filtrer par nom, set, n°…" style="padding:7px 12px;border:1px solid var(--border);border-radius:999px;background:var(--surface);color:var(--ink);font-size:.82rem;min-width:200px;" />
        <span class="spacer"></span>
        <button class="btn-sm" id="copyDoublesBtn" type="button">📋 Copier pour échange / Vinted</button>
      </div>
    </div>
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
        <div>
          <h3 style="margin:0;font-family:var(--font-display);">Mes doubles disponibles (${totalExtra} exemplaire${totalExtra>1?"s":""} en surplus${totalValue > 0 ? ` · ~${fmtEur(totalValue)}` : ""})</h3>
          <p style="margin:2px 0 0;color:var(--muted);font-size:.82rem;">Cartes avec <span class="code-inline">Count &gt; 1</span> dans ${esc(META.exportLabel || "Lorcery")} — prix estimés Cardmarket${CARD_PRICES.updatedAt ? ` (${esc(formatDateFR(CARD_PRICES.updatedAt))})` : ""}.</p>
        </div>
      </div>
      <div style="overflow-x:auto;">
        <table class="summary-table">
          <thead>
            <tr><th>Set</th><th>N°</th><th>Carte (FR)</th><th>Finition</th><th>Langue</th><th style="text-align:center;">En trop</th><th></th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-df]").forEach(b => b.addEventListener("click", () => {
    doublesFilter = b.dataset.df; renderDoubles();
  }));
  const dsi = container.querySelector("#doublesSearch");
  if (dsi) dsi.addEventListener("input", () => {
    doublesQuery = dsi.value; renderDoubles();
    const el = document.getElementById("doublesSearch");
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  const cdb = container.querySelector("#copyDoublesBtn");
  if (cdb) cdb.addEventListener("click", () => {
    if (!filtered.length) { toast("Aucun doublon à copier."); return; }
    const lines = [
      `Doubles Disney Lorcana disponibles à l'échange / vente (${META.exportLabel || "Live"}) :`,
      ""
    ];
    for (const r of filtered) {
      const fin = r.variant === "foil" ? "Foil" : "NF";
      lines.push(`• x${r.extra} — Set ${r.setNo} #${r.cardNo} (${fin}, ${r.lang.toUpperCase()}) ${r.frName || r.name || ""}`.trim());
    }
    copyText(lines.join("\n"), `${filtered.length} références en double copiées !`);
  });
}

function computeMultiLangStats() {
  const ownedSetCards = new Map();   // `${setNo}|${csvLang}|${variant}` -> Set(cardNo)
  const ownedQuestCards = new Map(); // `${qCode}|${csvLang}` -> Set(cardNo)
  const ownedPromoCards = new Map(); // `${ref}|${variant}` -> { [csvLang]: count }

  for (const r of RAW_OWNED_ROWS) {
    const rLangs = Array.isArray(r.langs) && r.langs.length ? r.langs : [r.lang || "fr"];
    if (r.cardNo.includes("/")) {
      const pk = `${r.cardNo}|${r.variant}`;
      if (!ownedPromoCards.has(pk)) ownedPromoCards.set(pk, {});
      const lcObj = ownedPromoCards.get(pk);
      if (r.langCounts) {
        for (const [lg, c] of Object.entries(r.langCounts)) lcObj[lg] = (lcObj[lg] || 0) + c;
      } else {
        rLangs.forEach(l => { lcObj[l] = (lcObj[l] || 0) + r.count; });
      }
    } else if (r.setNo.startsWith("Q")) {
      rLangs.forEach(l => {
        const qk = `${r.setNo}|${l}`;
        if (!ownedQuestCards.has(qk)) ownedQuestCards.set(qk, new Set());
        ownedQuestCards.get(qk).add(String(parseInt(r.cardNo, 10)));
      });
    } else {
      rLangs.forEach(l => {
        const sk = `${r.setNo}|${l}|${r.variant}`;
        if (!ownedSetCards.has(sk)) ownedSetCards.set(sk, new Set());
        ownedSetCards.get(sk).add(String(r.cardNo).toLowerCase());
      });
    }
  }

  const byLang = {};
  ALL_LANGS.forEach(l => { byLang[l.code] = { poss: 0, total: 0 }; });

  const setRows = STATE.sets.map(sc => {
    const partial = sc.langsPartial || {};
    const specs = sc.specialCards || [];
    const cells = {};
    for (const l of ALL_LANGS) {
      const isFull = Array.isArray(sc.langs) && sc.langs.includes(l.code);
      const partialNote = partial[l.code] || "";
      if (!isFull && !partialNote) {
        cells[l.code] = { na: true };
        continue;
      }
      const specCount = specs.filter(sp => (sp.langs || ["FR"]).includes(l.code)).length;
      const fullTotal = sc.baseCount * 2 + sc.secCount + specCount;
      const nfOwned = ownedSetCards.get(`${sc.code}|${l.csv}|normal`)?.size || 0;
      const fOwned = ownedSetCards.get(`${sc.code}|${l.csv}|foil`)?.size || 0;
      const poss = Math.min(fullTotal, nfOwned + fOwned);
      if (isFull && !sc.upcoming) {
        byLang[l.code].poss += poss;
        byLang[l.code].total += fullTotal;
      }
      cells[l.code] = { na: false, partialNote, poss, total: isFull ? fullTotal : null, upcoming: sc.upcoming };
    }
    return { set: sc, cells };
  });

  const questRows = STATE.quests.map(q => {
    const cells = {};
    for (const l of ALL_LANGS) {
      if (!Array.isArray(q.langs) || !q.langs.includes(l.code)) {
        cells[l.code] = { na: true };
        continue;
      }
      const poss = Math.min(q.total, ownedQuestCards.get(`${q.code}|${l.csv}`)?.size || 0);
      byLang[l.code].poss += poss;
      byLang[l.code].total += q.total;
      cells[l.code] = { na: false, poss, total: q.total };
    }
    return { quest: q, cells };
  });

  const promoRows = STATE.promos.map(pr => {
    const cells = {};
    for (const l of ALL_LANGS) {
      const matching = (pr.entries || []).filter(e => (Array.isArray(e.langs) && e.langs.length ? e.langs : [e.lang || "FR"]).includes(l.code));
      if (!matching.length) {
        cells[l.code] = { na: true };
        continue;
      }
      const tQty = (l.code === "FR" && pr.targetQty) ? pr.targetQty : 1;
      let poss = 0;
      const tot = matching.length * tQty;
      for (const e of matching) {
        const lcObj = ownedPromoCards.get(`${e.ref}|${e.variant}`);
        if (lcObj) {
          let c = lcObj[l.csv] || 0;
          if (!c && l.code !== "FR" && lcObj.fr && !(Array.isArray(e.langs) && e.langs.includes("FR"))) {
            c = lcObj.fr;
          }
          poss += Math.min(tQty, Math.max(e.owned && l.code === (e.lang || "FR") ? tQty : 0, c));
        } else if (e.owned && l.code === (e.lang || "FR")) {
          poss += tQty;
        }
      }
      byLang[l.code].poss += poss;
      byLang[l.code].total += tot;
      cells[l.code] = { na: false, poss, total: tot };
    }
    return { promo: pr, cells };
  });

  const grandPoss = ALL_LANGS.reduce((a, l) => a + byLang[l.code].poss, 0);
  const grandTotal = ALL_LANGS.reduce((a, l) => a + byLang[l.code].total, 0);
  return { byLang, setRows, questRows, promoRows, grandPoss, grandTotal };
}

function renderMultiLangView() {
  const ml = computeMultiLangStats();
  updateHeroStats(fmtPct(ml.grandPoss, ml.grandTotal));
  const grid = document.getElementById("kpiGrid");
  const visibleLangs = mlSelectedLang === "all" ? ALL_LANGS : ALL_LANGS.filter(l => l.code === mlSelectedLang);

  // KPIs par langue
  grid.innerHTML = ALL_LANGS.map(l => {
    const st = ml.byLang[l.code];
    const pct = st.total ? Math.min(100, (st.poss / st.total) * 100).toFixed(1) : 0;
    const isActive = mlSelectedLang === l.code;
    return `
      <div class="kpi${isActive ? " kpi-active" : ""}" style="--kpi-accent:#c99b2e" data-ml-lang="${l.code}" title="Filtrer sur ${esc(l.name)}">
        <div>
          <div class="kpi-label"><span>${l.flag} ${esc(l.name)} (${l.code})</span></div>
          <div class="kpi-val">${fmtInt(st.total - st.poss)} manquantes</div>
          <div class="kpi-meta">${fmtInt(st.poss)} / ${fmtInt(st.total)} poss. (${fmtPct(st.poss, st.total)})</div>
        </div>
        <div class="kpi-bar"><span style="width:${pct}%"></span></div>
      </div>
    `;
  }).join("");
  grid.querySelectorAll("[data-ml-lang]").forEach(el => el.addEventListener("click", () => {
    mlSelectedLang = mlSelectedLang === el.dataset.mlLang ? "all" : el.dataset.mlLang;
    renderMultiLangView();
    syncUrlState();
  }));

  const cellHtml = c => {
    if (c.na) return `<td class="ml-cell na">—</td>`;
    if (c.partialNote) {
      return `<td class="ml-cell partial" title="${esc(c.partialNote)}">${c.poss} <span style="font-size:.68rem;">*</span></td>`;
    }
    if (c.upcoming) return `<td class="ml-cell na" title="Sortie prévue 12/02/2027">À venir</td>`;
    const pct = c.total ? Math.round((c.poss / c.total) * 100) : 0;
    const done = c.total > 0 && c.poss >= c.total;
    return `<td class="ml-cell${done ? " done" : ""}">${fmtInt(c.poss)}/${fmtInt(c.total)}<div class="ml-mini-bar"><span class="${done ? "done" : ""}" style="width:${pct}%"></span></div></td>`;
  };

  const langHeaders = visibleLangs.map(l => `<th style="text-align:center;">${l.flag} ${l.code}</th>`).join("");
  const container = document.getElementById("tabContent");
  container.innerHTML = `
    <div class="control-panel">
      <div class="filter-line">
        <div class="seg-group" role="group" aria-label="Filtrer par langue">
          <button class="chip-filter${mlSelectedLang==="all"?" active":""}" data-mlf="all" type="button">Toutes (${fmtPct(ml.grandPoss, ml.grandTotal)})</button>
          ${ALL_LANGS.map(l => `<button class="chip-filter${mlSelectedLang===l.code?" active":""}" data-mlf="${l.code}" type="button">${l.flag} ${l.code}</button>`).join("")}
        </div>
        <span class="spacer"></span>
        <button class="btn-sm" id="backToFrBtn" type="button">← Retour Master Set FR</button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <h3 style="margin:0 0 4px;font-family:var(--font-display);">🌍 Master Set Mondial — ${fmtInt(ml.grandPoss)} / ${fmtInt(ml.grandTotal)} (${fmtPct(ml.grandPoss, ml.grandTotal)})</h3>
      <p style="margin:0 0 12px;color:var(--muted);font-size:.82rem;">Uniquement les cartes qui existent officiellement dans chaque langue (<span class="code-inline">—</span> = non édité dans cette langue · <span class="code-inline">*</span> = sortie partielle, survoler pour le détail).</p>
      <div style="overflow-x:auto;">
        <table class="summary-table">
          <thead><tr><th>Chapitre</th>${langHeaders}</tr></thead>
          <tbody>
            ${ml.setRows.map(r => `<tr><td><strong>S${r.set.num}</strong> — ${esc(r.set.name)}</td>${visibleLangs.map(l => cellHtml(r.cells[l.code])).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <h3 style="margin:0 0 10px;font-family:var(--font-display);">🗺️ Quêtes des Illumineurs (par langue)</h3>
      <div style="overflow-x:auto;">
        <table class="summary-table">
          <thead><tr><th>Quête</th>${langHeaders}</tr></thead>
          <tbody>
            ${ml.questRows.map(r => `<tr><td><strong>${esc(r.quest.code)}</strong> — ${esc(r.quest.name)}</td>${visibleLangs.map(l => cellHtml(r.cells[l.code])).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h3 style="margin:0 0 10px;font-family:var(--font-display);">✨ Séries Promotionnelles (par langue)</h3>
      <div style="overflow-x:auto;">
        <table class="summary-table">
          <thead><tr><th>Série</th>${langHeaders}</tr></thead>
          <tbody>
            ${ml.promoRows.map(r => `<tr><td><strong>${esc(r.promo.code)}</strong> — ${esc(r.promo.name)}</td>${visibleLangs.map(l => cellHtml(r.cells[l.code])).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-mlf]").forEach(b => b.addEventListener("click", () => {
    mlSelectedLang = b.dataset.mlf; renderMultiLangView(); syncUrlState();
  }));
  const backBtn = container.querySelector("#backToFrBtn");
  if (backBtn) backBtn.addEventListener("click", () => setMultiLangMode(false));
}

let sellerExportOpts = { nf: true, foil: true, sec: true, promo: true };

function buildSellerExportText(opts = sellerExportOpts) {
  if (!STATE) return "";
  const released = STATE.sets.filter(s => !s.upcoming);
  const sep = "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━";
  const thinSep = "────────────────────────────────";
  const lines = [
    `WANTLIST DISNEY LORCANA (FR · Near Mint / Mint)`,
    `Mise à jour : ${formatDateFR(META.updatedAt)} · ${META.exportLabel || "Lorcery"}`,
    `Lien complet : https://tinyurl.com/lorcana-silver`,
    ""
  ];
  let totalCount = 0;

  const pushSetSection = (title, rows, getter) => {
    if (!rows.length) return;
    const sum = rows.reduce((a, s) => a + getter(s).length, 0);
    totalCount += sum;
    lines.push(sep);
    lines.push(`${title} — ${sum} cartes`);
    lines.push(sep);
    lines.push("");
    rows.forEach((s, idx) => {
      const arr = getter(s);
      lines.push(`▸ Set ${s.num} — ${s.name} (${arr.length})`);
      lines.push(`  ${compactRanges(arr)}`);
      if (idx < rows.length - 1) {
        lines.push("");
        lines.push(thinSep);
      }
      lines.push("");
    });
  };

  if (opts.nf) {
    pushSetSection("STANDARDS (NON-FOIL)", released.filter(s => s.nfMiss.length > 0), s => s.nfMiss);
  }
  if (opts.foil) {
    pushSetSection("✦ BRILLANTES (FOIL)", released.filter(s => s.fMiss.length > 0), s => s.fMiss);
  }
  if (opts.sec) {
    pushSetSection("❖ SECRÈTES (Épiques / Enchantées / Iconiques)", released.filter(s => s.sMiss.length > 0), s => s.sMiss);
  }

  if (opts.promo) {
    const pRows = STATE.promos.filter(pr => pr.missing.length > 0);
    if (pRows.length) {
      const sum = pRows.reduce((a, pr) => a + (pr.total - pr.poss), 0);
      totalCount += sum;
      lines.push(sep);
      lines.push(`✨ PROMOS — ${sum} cartes`);
      lines.push(sep);
      lines.push("");
      pRows.forEach((pr, idx) => {
        const items = pr.missing.map(e => {
          const fin = e.variant === "foil" ? "F" : "NF";
          const lg = e.lang && e.lang !== "FR" ? ` [${e.lang}]` : "";
          const qty = (e.targetQty || 1) > 1 ? ` x${e.missQty}` : "";
          return `${e.ref} (${fin}${lg})${qty}`;
        });
        lines.push(`▸ ${pr.code} — ${pr.name} (${pr.total - pr.poss})`);
        lines.push(`  ${items.join(", ")}`);
        if (idx < pRows.length - 1) {
          lines.push("");
          lines.push(thinSep);
        }
        lines.push("");
      });
    }
  }

  if (totalCount === 0) {
    lines.push("Aucune carte manquante dans les catégories sélectionnées.");
  } else {
    lines.push(sep);
    lines.push(`TOTAL : ${totalCount} cartes manquantes (hors prix).`);
  }
  return lines.join("\n").trim();
}

function openSellerExportModal() {
  const bd = document.getElementById("sellerExportBackdrop");
  const ta = document.getElementById("sellerExportText");
  if (!bd || !ta) return;
  ta.value = buildSellerExportText(sellerExportOpts);
  bd.classList.add("open");
}

function closeSellerExportModal() {
  const bd = document.getElementById("sellerExportBackdrop");
  if (bd) bd.classList.remove("open");
}

function syncModeChrome() {
  if (document.documentElement && document.documentElement.setAttribute) {
    if (ownedMode) document.documentElement.setAttribute("data-owned-mode", "true");
    else if (document.documentElement.removeAttribute) document.documentElement.removeAttribute("data-owned-mode");
  }
  const ownBtn = document.getElementById("ownedModeBtn");
  if (ownBtn) {
    ownBtn.classList.toggle("active", ownedMode);
    ownBtn.textContent = ownedMode ? "🔍 Voir Manquantes" : "📚 Ma Collection";
  }
  const mlBtn = document.getElementById("multiLangBtn");
  if (mlBtn) {
    mlBtn.classList.toggle("active", multiLangMode);
    mlBtn.textContent = multiLangMode ? "🇫🇷 Mode FR" : "🌍 Multi-Langues";
  }
  const hTitle = document.getElementById("heroMainTitle");
  if (hTitle) {
    hTitle.textContent = multiLangMode
      ? "Master Set Mondial — Toutes Langues"
      : (ownedMode ? "Ma Collection — Cartes Possédées" : "Cartes Manquantes à ma Collection");
  }
  const hEye = document.getElementById("heroEyebrow");
  if (hEye) {
    hEye.textContent = ownedMode
      ? "✦ Mon Classeur Personnel · Disney Lorcana"
      : "✦ Grimoire de Collection · Disney Lorcana";
  }
  if (typeof document !== "undefined" && "title" in document) {
    document.title = ownedMode
      ? "Ma Collection — Disney Lorcana (FR)"
      : "Cartes Manquantes — Disney Lorcana (FR)";
  }
  const gemsTab = document.getElementById("tabGemsBtn");
  if (gemsTab && gemsTab.style) gemsTab.style.display = ownedMode ? "" : "none";
  const nearBtn = document.getElementById("copyNearBtn");
  if (nearBtn && nearBtn.style) nearBtn.style.display = ownedMode ? "none" : "";
  const exportBtn = document.getElementById("exportSellerBtn");
  if (exportBtn && exportBtn.style) exportBtn.style.display = ownedMode ? "none" : "";
  const fabBtn = document.getElementById("openCartBtn");
  if (fabBtn && fabBtn.style) fabBtn.style.display = (ownedMode || multiLangMode) ? "none" : "";
  const tabsRow = document.querySelector ? document.querySelector(".tabs-row") : null;
  if (tabsRow && tabsRow.style) tabsRow.style.display = multiLangMode ? "none" : "";
  const tb = document.querySelector ? document.querySelector(".toolbar") : null;
  if (tb && tb.style) tb.style.display = multiLangMode ? "none" : "";
  const si = document.getElementById("searchInput");
  if (si) {
    si.placeholder = ownedMode
      ? "Rechercher dans ma collection : nom (Elsa, Bruno), n° (S10 222, 4a), encre ou promo (RF, FA)…"
      : "Rechercher un nom (Elsa, Bruno), un n° (14, S5 14, 4a), une encre ou une promo (PD2, C3, EN)…";
  }
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === activeTab));
}

function setOwnedMode(enabled) {
  ownedMode = Boolean(enabled);
  if (ownedMode && multiLangMode) multiLangMode = false;
  if (!ownedMode) {
    if (activeTab === "gems") activeTab = "chapters";
    if (chapterView === "binder") chapterView = "chips";
  }
  syncModeChrome();
  renderAll();
  syncUrlState();
}

function setMultiLangMode(enabled) {
  multiLangMode = Boolean(enabled);
  if (multiLangMode && ownedMode) {
    ownedMode = false;
    if (activeTab === "gems") activeTab = "chapters";
    if (chapterView === "binder") chapterView = "chips";
  }
  const sr = document.getElementById("searchResultsBox");
  if (sr && multiLangMode) sr.innerHTML = "";
  syncModeChrome();
  renderAll();
  syncUrlState();
}

function renderActiveTab() {
  if (multiLangMode) { renderMultiLangView(); return; }
  if (activeTab === "chapters") renderChapters();
  else if (activeTab === "promos") renderPromos();
  else if (activeTab === "gems" && ownedMode) renderGems();
  else if (activeTab === "doubles") renderDoubles();
  else if (activeTab === "summary") renderSummary();
}

function renderAll() {
  if (multiLangMode) {
    renderMultiLangView();
    updateCartUI();
    return;
  }
  renderHeaderAndKpis();
  renderActiveTab();
  updateCartUI();
  const q = document.getElementById("searchInput").value;
  if (q.trim()) renderSearch(q);
}

async function init() {
  // Thème Nuit d'Encre permanent
  document.documentElement.setAttribute("data-theme", "dark");

  // Boutons discrets Ma Collection & Multi-Langues
  const ownBtn = document.getElementById("ownedModeBtn");
  if (ownBtn) ownBtn.addEventListener("click", () => setOwnedMode(!ownedMode));
  const mlBtn = document.getElementById("multiLangBtn");
  if (mlBtn) mlBtn.addEventListener("click", () => setMultiLangMode(!multiLangMode));

  // Logo accueil : réinitialise tous les filtres et nettoie l'URL
  const homeLink = document.getElementById("brandHomeLink");
  if (homeLink) homeLink.addEventListener("click", e => {
    e.preventDefault();
    multiLangMode = false;
    ownedMode = false;
    mlSelectedLang = "all";
    activeTab = "chapters";
    chapterFilter = "all";
    chapterView = "chips";
    inkFilter = "all";
    rarityFilter = "all";
    promoLangFilter = "all";
    doublesFilter = "all";
    doublesQuery = "";
    gemsFilter = "all";
    gemsQuery = "";
    chapterSort = "num";
    filtersOpen = false;
    const searchEl = document.getElementById("searchInput");
    if (searchEl) searchEl.value = "";
    renderSearch("");
    syncModeChrome();
    renderAll();
    syncUrlState();
    if (typeof window !== "undefined" && window.scrollTo) window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Navigation onglets
  document.querySelectorAll(".tab-btn").forEach(btn => btn.addEventListener("click", () => {
    switchTab(btn.dataset.tab);
  }));

  // Recherche
  const si = document.getElementById("searchInput");
  si.addEventListener("input", () => renderSearch(si.value));
  document.getElementById("clearSearchBtn").addEventListener("click", () => { si.value = ""; renderSearch(""); si.focus(); });

  // Panier
  const bd = document.getElementById("cartBackdrop");
  document.getElementById("openCartBtn").addEventListener("click", () => bd.classList.add("open"));
  document.getElementById("closeCartBtn").addEventListener("click", () => bd.classList.remove("open"));
  bd.addEventListener("click", e => { if (e.target === bd) bd.classList.remove("open"); });
  document.getElementById("copyCartBtn").addEventListener("click", () => {
    if (!cart.size) { toast("Cliquez d'abord sur au moins une carte manquante."); return; }
    copyText(buildCartText(), "Message copié dans le presse-papiers !");
  });
  document.getElementById("clearCartBtn").addEventListener("click", () => {
    cart.clear(); saveCart();
    document.querySelectorAll(".card-chip.selected").forEach(el => el.classList.remove("selected"));
    toast("Sélection vidée.");
  });

  const ts = Date.now();
  // Boutons Export vendeur & Fins de sets
  const exportBtn = document.getElementById("exportSellerBtn");
  if (exportBtn) exportBtn.addEventListener("click", openSellerExportModal);
  const nearBtn = document.getElementById("copyNearBtn");
  if (nearBtn) nearBtn.addEventListener("click", copyNearCompleteMessage);

  // Modale Export vendeur simplifié
  const seBd = document.getElementById("sellerExportBackdrop");
  if (seBd) {
    const closeSe = document.getElementById("closeSellerExportBtn");
    if (closeSe) closeSe.addEventListener("click", closeSellerExportModal);
    seBd.addEventListener("click", e => { if (e.target === seBd) closeSellerExportModal(); });
    seBd.querySelectorAll("[data-se]").forEach(btn => btn.addEventListener("click", () => {
      const k = btn.dataset.se;
      sellerExportOpts[k] = !sellerExportOpts[k];
      btn.classList.toggle("active", sellerExportOpts[k]);
      const ta = document.getElementById("sellerExportText");
      if (ta) ta.value = buildSellerExportText(sellerExportOpts);
    }));
    const copySe = document.getElementById("copySellerExportBtn");
    if (copySe) copySe.addEventListener("click", () => {
      const txt = buildSellerExportText(sellerExportOpts);
      copyText(txt, "Liste vendeur copiée !");
    });
    const dlSe = document.getElementById("downloadSellerExportBtn");
    if (dlSe) dlSe.addEventListener("click", () => {
      const txt = buildSellerExportText(sellerExportOpts);
      const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lorcana-manquantes-fr.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast("Fichier .txt téléchargé !");
    });
  }

  // Modale d'aperçu visuel
  const pbd = document.getElementById("previewBackdrop");
  if (pbd) {
    document.getElementById("closePreviewBtn").addEventListener("click", closeCardPreview);
    pbd.addEventListener("click", e => { if (e.target === pbd) closeCardPreview(); });
    document.getElementById("previewCartBtn").addEventListener("click", () => {
      if (!previewCurrentItem) return;
      toggleCartItem(previewCurrentItem);
      updatePreviewToggleBtn();
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape") { closeCardPreview(); closeSellerExportModal(); } });
  }

  // Enregistrement Service Worker (mode PWA / bourse d'échange hors-ligne)
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  // Lecture des paramètres d'URL pour liens partagés
  const params = new URLSearchParams(window.location.search);
  const pTab = params.get("tab");
  const pFilter = params.get("filter");
  const pInk = params.get("ink");
  const pRar = params.get("rarity");
  const pSet = params.get("set");
  const pLang = params.get("lang");
  const pMode = params.get("mode");
  const pView = params.get("view");
  const pGFilter = params.get("gfilter");
  const pQ = params.get("q");
  if (pMode === "multi") {
    multiLangMode = true;
    if (pLang && LANG_BY_CODE[pLang.toUpperCase()]) mlSelectedLang = pLang.toUpperCase();
  } else if (pMode === "owned") {
    ownedMode = true;
    if (pView === "binder") chapterView = "binder";
  }
  if (pGFilter && ["all", "sec", "promo", "foil", "nf", "over10"].includes(pGFilter)) gemsFilter = pGFilter;
  if (pFilter && ["all", "nf", "foil", "sec"].includes(pFilter)) chapterFilter = pFilter;
  if (pInk) { inkFilter = pInk; filtersOpen = true; }
  if (pRar) { rarityFilter = pRar; filtersOpen = true; }
  if (pSet && /^\d+$/.test(pSet)) openChapters = new Set([Number(pSet)]);
  if (pLang && ["all", "fr", "nonfr"].includes(pLang)) promoLangFilter = pLang;
  if (pTab && ["chapters", "promos", "doubles", "summary", "gems"].includes(pTab)) {
    if (pTab !== "gems" || ownedMode) activeTab = pTab;
  }
  syncModeChrome();

  // Chargement parallèle du catalogue, des noms officiels FR, des raretés, des prix Cardmarket, des métadonnées, de l'historique et du CSV
  const [catRes, namesRes, rarRes, priceRes, metaRes, histRes, csvRes] = await Promise.allSettled([
    fetch(`./promos_catalog.json?t=${ts}`, { cache: "no-store" }),
    fetch(`./cards_names_fr.json?t=${ts}`, { cache: "no-store" }),
    fetch(`./cards_rarities.json?t=${ts}`, { cache: "no-store" }),
    fetch(`./prices_cardmarket.json?t=${ts}`, { cache: "no-store" }),
    fetch(`./meta.json?t=${ts}`, { cache: "no-store" }),
    fetch(`./history.json?t=${ts}`, { cache: "no-store" }),
    fetch(`./lorcery_collection.csv?t=${ts}`, { cache: "no-store" })
  ]);

  try {
    if (catRes.status === "fulfilled" && catRes.value.ok) CATALOG = await catRes.value.json();
  } catch (_) {}
  try {
    if (namesRes.status === "fulfilled" && namesRes.value.ok) CARD_NAMES = await namesRes.value.json();
  } catch (_) {}
  try {
    if (rarRes.status === "fulfilled" && rarRes.value.ok) CARD_RARITIES = await rarRes.value.json();
  } catch (_) {}
  try {
    if (priceRes.status === "fulfilled" && priceRes.value.ok) CARD_PRICES = await priceRes.value.json();
  } catch (_) {}
  try {
    if (metaRes.status === "fulfilled" && metaRes.value.ok) META = { ...META, ...(await metaRes.value.json()) };
  } catch (_) {}
  try {
    if (histRes.status === "fulfilled" && histRes.value.ok) HISTORY = await histRes.value.json();
  } catch (_) {}

  try {
    if (csvRes.status === "fulfilled" && csvRes.value.ok) {
      const parsed = parseCSV(await csvRes.value.text());
      if (parsed.rows.length > 0 && CATALOG.sets.length > 0) {
        STATE = computeState(parsed.rows, parsed.physical);
        SOURCE_MODE = "live";
        if (pQ) {
          document.getElementById("searchInput").value = pQ;
        }
        renderAll();
        if (pSet && /^\d+$/.test(pSet) && activeTab === "chapters") {
          const el = document.getElementById(`chapter-${Number(pSet)}`);
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
      }
    }
  } catch (_) {}

  const stEl = document.getElementById("statusText");
  if (stEl) stEl.textContent = "Serveur HTTP requis";
  document.getElementById("tabContent").innerHTML = `
    <div class="card">
      <h3 style="margin:0 0 8px;font-family:var(--font-display);">Chargement impossible en mode fichier local</h3>
      <p style="margin:0;color:var(--muted);font-size:.86rem;">
        Ce site charge dynamiquement <span class="code-inline">lorcery_collection.csv</span> et <span class="code-inline">promos_catalog.json</span>.
        Ouvrez la version en ligne sur GitHub Pages ou lancez un serveur local avec <span class="code-inline">python3 -m http.server</span>.
      </p>
    </div>
  `;
}

init();
