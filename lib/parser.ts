import { cents, date as iso, scale } from "./contract";
import type { DB, Receipt, ReceiptLine } from "./model";
import { fold } from "./receipts";

export function blankLine(): ReceiptLine {
  return {
    id: crypto.randomUUID(),
    description: "",
    barcode: "",
    packages: 1,
    size: 1,
    unit: "unit",
    unitPrice: null,
    amount: 0,
    discount: 0,
    productId: null,
    shoppingId: null,
    alias: false,
    create: false,
    category: "groceries",
    confidence: "unmatched",
    reviewed: false,
  };
}
const number = (s: string) => Number(s.replace(",", "."));
export function parseReceipt(text: string) {
  const lines: ReceiptLine[] = [];
  let store = "",
    date = "",
    receiptNo = "",
    discount = 0,
    fees = 0,
    total: number | null = null,
    previous = "";
  for (const raw of text.split(/\r?\n/)) {
    const s = raw
      .replace(/\s+/g, " ")
      .trim()
      .replace(/(?:\s*(?:MAD|DHS?|EUR|[A-D]))$/i, (v) =>
        v.length === 1 && /[A-D]/i.test(v) && !/\d[.,]\d\d[A-D]$/i.test(raw) ? v : "",
      )
      .trim();
    const norm = fold(s);
    if (!s) continue;
    if (
      /^(?:marjane|carrefour|aswak|bim\b|acima|hypermarche|supermarche|label vie|atacadao)/.test(
        norm,
      ) &&
      !/\d[.,]\d\d$/.test(s)
    ) {
      store = s.slice(0, 180);
      continue;
    }
    const when = s.match(/\b(\d{1,4})[./-](\d{1,2})[./-](\d{2,4})\b/);
    if (when) {
      const [, a, b, c] = when;
      const day = a.length === 4 ? c : a,
        year = a.length === 4 ? a : c;
      const value =
        (year.length === 2 ? "20" : "") +
        year +
        "-" +
        b.padStart(2, "0") +
        "-" +
        day.padStart(2, "0");
      if (iso.safeParse(value).success) date = value;
    }
    const ref = s.match(
      /(?:ticket|re[cç]u|facture|receipt|transaction)\s*(?:n[°oº.]*)?\s*[:#-]?\s*([a-z0-9/-]*\d[a-z0-9/-]*)/i,
    );
    if (ref) receiptNo = ref[1].slice(0, 100);
    if (
      when ||
      ref ||
      /^(?:tva|tax|taux|montant ht|ht |total ht|total tva|sous total|subtotal|rendu|monnaie|cash|especes|cb\b|carte|reglement|paiement|visa|mastercard|credit|debit|merci|fidelite|points|solde|cashback|tel|adresse|ice\b|rc\b|caiss|ticket|articles|designation|libelle|qte|prix|page|date|heure|ouvert|www|http|client|magasin|votre|vous|cumule|economie|total remise|dont tva|mode de|remboursement|total articles)/.test(
        norm,
      )
    ) {
      previous = "";
      continue;
    }
    const end = s.match(/(?:^|\s)([-−]?\s*\d{1,9}[.,]\d{2})\s*(-?)$/);
    if (!end) {
      previous = /\p{L}/u.test(s) || /^\d{6,14}$/.test(s) ? s : "";
      continue;
    }
    const amount = cents(end[1].replace(/[^\d.,]/g, "").replace(",", "."));
    if (
      /^(?:total|net a payer|a payer|montant ttc|grand total|ttc|montant a payer|net ttc)/.test(
        norm,
      )
    ) {
      total = amount;
      previous = "";
      continue;
    }
    if (total !== null) continue;
    if (
      /^(?:promo|remise|rabais|reduction|discount|avo[i1]r|bon de reduction)/.test(norm) ||
      end[1].match(/[-−]/) ||
      end[2]
    ) {
      const last = lines.at(-1);
      if (
        last &&
        !/\b(?:global|globale|ticket|panier)\b/.test(norm) &&
        amount <= last.amount - last.discount
      )
        last.discount += amount;
      else discount += amount;
      previous = "";
      continue;
    }
    if (/^(?:frais|fee|livraison)/.test(norm)) {
      fees += amount;
      previous = "";
      continue;
    }
    let label = s.slice(0, end.index).trim();
    if (
      previous &&
      (!label || /^\d+(?:[.,]\d+)?\s*(?:kg|x|×|@)/i.test(label) || /^\d{6,14}$/.test(previous))
    )
      label = previous + " " + label;
    previous = "";
    const l = blankLine();
    l.amount = amount;
    label = label.replace(/(?:^|\s)(?:ref\s*[:.]?\s*)?(\d{5,14})(?=\s|$)/i, (_, code) => {
      l.barcode = code;
      return " ";
    });
    label = label.replace(
      /(?:^|\s)(\d{1,4})\s*(?:x|×|@)\s*(\d+[.,]\d{2})(?!\d|\s*(?:kg|g|ml|l)\b)/i,
      (_, n, price) => {
        l.packages = +n;
        l.unitPrice = cents(price.replace(",", "."));
        return " ";
      },
    );
    label = label.replace(
      /(?:^|\s)(?:(\d{1,4})\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l)\b(?:\s*(?:x|×|@)\s*(\d+[.,]\d{2})(?:\s*\/\s*kg)?)?/i,
      (_, n, q, u, price) => {
        if (n) l.packages = +n;
        l.size = number(q);
        l.unit = u.toLowerCase();
        if (price) l.unitPrice = cents(price.replace(",", "."));
        if (l.unit === "kg" && l.size < 1) {
          l.size = Number((l.size * 1000).toFixed(6));
          l.unit = "g";
        }
        return " ";
      },
    );
    label = label.replace(/\s+(\d{1,3})\s+(\d+[.,]\d{2})$/, (_, n, p) => {
      l.packages = +n;
      l.unitPrice = cents(p.replace(",", "."));
      return "";
    });
    l.description = label.trim().replace(/\s+/g, " ").slice(0, 180);
    if (!l.description && l.barcode) l.description = l.barcode;
    if ((/\p{L}/u.test(l.description) || l.barcode) && l.size > 0 && l.packages > 0) lines.push(l);
  }
  return { store, date, number: receiptNo, lines, fees, discount, total };
}

const translations: Record<string, string> = {
  poulet: "chicken",
  pou: "chicken",
  filet: "breast",
  blanc: "breast",
  poitrine: "breast",
  lait: "milk",
  riz: "rice",
  tomates: "tomato",
  tomate: "tomato",
  oeufs: "egg",
  oeuf: "egg",
  huile: "oil",
  olive: "olive",
  boeuf: "beef",
  hache: "ground",
  bananes: "banana",
  banane: "banana",
  avoine: "oats",
  flocons: "rolled",
  carotte: "carrot",
  concombre: "cucumber",
  pomme: "apple",
  yaourt: "yogurt",
  citron: "lemon",
  pain: "bread",
  complet: "wholegrain",
  thon: "tuna",
  avocat: "avocado",
};
function tokens(s: string) {
  return fold(s)
    .split(" ")
    .filter((t) => t.length > 1 && !["de", "des", "du", "le", "la"].includes(t))
    .map((t) => translations[t] ?? t.replace(/s$/, ""));
}
export function propose(
  d: DB,
  week: string,
  line: ReceiptLine,
  confidence = 100,
  used = new Set<string>(),
): ReceiptLine {
  const unclearWeight = line.unit === "unit" && /\b(?:kg|ml|cl|g|litre)\b/i.test(line.description);
  if (unclearWeight) line = { ...line, size: 0 };
  const input = tokens(line.description);
  const ranked = d.products
    .map((p) => {
      const item = d.shopping.find(
        (i) =>
          i.week === week &&
          i.state !== "purchased" &&
          !used.has(i.id) &&
          (i.substitute ?? i.productId) === p.id,
      );
      const barcode = !!line.barcode && line.barcode === p.barcode;
      const exact = [p.name, ...p.aliases, p.id].some((n) => fold(n) === fold(line.description));
      let score = barcode ? 2 : exact ? 1 : 0;
      for (const phrase of [p.name, p.id, p.brand + " " + p.name, ...p.aliases]) {
        const words = tokens(phrase);
        if (!words.length) continue;
        const shared = words.filter((t) =>
          input.some((k) => t === k || (k.length >= 4 && t.startsWith(k))),
        ).length;
        score = Math.max(score, (2 * shared) / (input.length + words.length));
      }
      const [factor, u] = scale(line.unit),
        [pf, pu] = scale(p.packageUnit);
      const sized = line.unit !== "unit";
      if (score > 0)
        score +=
          (item?.id ? 0.09 : 0) +
          (sized && u === pu && line.size * factor === p.packageQuantity * pf ? 0.06 : 0);
      return {
        p,
        item,
        score,
        barcode,
        conflict: !!(line.barcode && p.barcode && !barcode) || (sized && u !== pu),
      };
    })
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score < 0.42) return line;
  const missingSize =
    line.unit === "unit" &&
    ["kg", "g", "ml", "L", "l", "cl"].includes(best.p.packageUnit) &&
    !best.barcode;
  const [unitScale, baseUnit] = scale(line.unit);
  const measured = baseUnit === "kg" || baseUnit === "L";
  const inconsistentRate =
    line.unitPrice !== null &&
    Math.abs(line.amount - line.packages * line.unitPrice) > 1 &&
    (!measured ||
      Math.abs(line.amount - line.packages * line.unitPrice * line.size * unitScale) > 1);
  const trusted =
    !inconsistentRate &&
    !missingSize &&
    !unclearWeight &&
    confidence >= 78 &&
    !best.conflict &&
    best.score >= 0.88 &&
    best.score - (ranked[1]?.score ?? 0) > 0.12;
  if (best.item) used.add(best.item.id);
  return {
    ...line,
    productId: best.p.id,
    shoppingId: best.item?.id ?? null,
    confidence: trusted ? "matched" : "review",
    ...(!unclearWeight && line.unit === "unit"
      ? { unit: best.p.packageUnit, size: best.p.packageQuantity }
      : {}),
  };
}
export function newReceipt(week: string, store: string, date: string): Receipt {
  return {
    week,
    store,
    date,
    id: crypto.randomUUID(),
    number: "",
    fees: 0,
    total: null,
    discount: 0,
    lines: [],
  };
}
