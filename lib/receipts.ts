import {
  find,
  replace,
  type DB,
  type Receipt,
  type ReceiptLine,
  type Command,
  type Entity,
} from "./model";
import { sum } from "./contract";

export function fold(s: string) {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function reconcile(r: Receipt) {
  const amounts = r.lines.map((l) => l.amount - l.discount);
  const subtotal = sum(amounts);
  const total = sum([subtotal, r.fees, -r.discount]);
  const valid =
    amounts.every((n) => n >= 0) && subtotal >= r.discount && total >= 0 && total <= 99999999999;
  // Allocate basket discounts and fees proportionally, carrying remainders in integer centimes.
  let cumulative = 0,
    previous = 0;
  const effective = amounts.map((n, i) => {
    cumulative += n;
    const running =
      subtotal > 0
        ? Number((BigInt(cumulative) * BigInt(total)) / BigInt(subtotal))
        : i === amounts.length - 1
          ? total
          : 0;
    const value = running - previous;
    previous = running;
    return value;
  });
  const groceries = sum(effective.filter((_, i) => r.lines[i].category === "groceries"));
  return { total, valid, effective, groceries, balanced: valid && total === r.total };
}
function signature(store: string, date: string, total: number, lines: string[]) {
  return JSON.stringify([fold(store), date, total, lines.sort()]);
}
export function collision(d: DB, r: Receipt) {
  const { effective, total, groceries } = reconcile(r);
  const code = fold(r.number).replaceAll(" ", "");
  const identifier = code ? [fold(r.store), r.date, code].join("|") : null;
  const products = r.lines.map((l, i) => {
    const key = l.create ? fold(l.description) : (l.productId ?? fold(l.description));
    return l.category + ":" + key + ":" + effective[i];
  });
  const basket = products.filter((_, i) => r.lines[i].category === "groceries");
  const fingerprint = signature(r.store, r.date, total, products);
  const exact = d.receipts.some(
    (e) =>
      e.confirmed &&
      (e.id === r.id ||
        (identifier && e.identifier === identifier) ||
        (e.fingerprint === fingerprint && (!identifier || !e.identifier))),
  );
  const manual = d.trips.some((t) => {
    if (t.date !== r.date || d.receipts.some((e) => e.trip === t.id)) return false;
    const lines = d.purchases
      .filter((p) => p.trip === t.id)
      .map((p) => "groceries:" + p.productId + ":" + p.total);
    return (
      signature(t.store, t.date, find(d.expenses, t.expense).amount, lines) ===
      signature(r.store, r.date, groceries, basket)
    );
  });
  const possible =
    d.trips.some(
      (t) =>
        (t.date === r.date || t.week === r.week) &&
        find(d.expenses, t.expense).amount === groceries,
    ) ||
    d.receipts.some(
      (e) =>
        e.confirmed &&
        e.content.total === total &&
        (e.content.date === r.date || e.week === r.week),
    ) ||
    d.purchases.some(
      (p) =>
        basket.includes("groceries:" + p.productId + ":" + p.total) &&
        d.trips.some((t) => t.id === p.trip && t.date === r.date),
    ) ||
    d.expenses.some(
      (e) =>
        e.date === r.date &&
        e.category !== "groceries" &&
        r.lines.some((l) => l.category === e.category) &&
        e.amount === sum(effective.filter((_, i) => r.lines[i].category === e.category)),
    );
  return { identifier, fingerprint, exact: exact || manual, possible };
}
export function draft(d: DB, r: Receipt) {
  find(d.weeks, r.week);
  const old = d.receipts.find((x) => x.id === r.id);
  if (old && (old.confirmed || old.week !== r.week))
    throw Error("Receipt already finalized or week changed");
  replace(d.receipts, {
    id: r.id,
    week: r.week,
    content: r,
    fingerprint: null,
    identifier: null,
    trip: null,
    expenses: [],
    confirmed: null,
  });
}
export type Actual = { line: ReceiptLine; total: number };
type Checkout = (
  d: DB,
  a: Extract<Command, { type: "checkout" }>,
  actuals: Map<string, Actual>,
) => string;
export function confirmReceipt(
  d: DB,
  a: Extract<Command, { type: "confirmReceipt" }>,
  checkout: Checkout,
) {
  const r = a.receipt;
  const { valid, balanced, effective, groceries } = reconcile(r);
  if (!valid || !balanced || !r.lines.length)
    throw Error("Reconcile the receipt total before confirming");
  const { identifier, fingerprint, exact, possible } = collision(d, r);
  if (exact) throw Error("Already recorded. Check your purchase history.");
  if (possible && !a.distinct) throw Error("Review the possible duplicate first");
  draft(d, r);
  const actuals = new Map<string, Actual>(),
    others = new Map<string, number>();
  for (const [index, l] of r.lines.entries()) {
    if (!l.description.trim() || (!l.reviewed && l.confidence !== "matched"))
      throw Error("Review every uncertain receipt line");
    if (l.category !== "groceries") {
      if (find(d.categories, l.category).archived) throw Error("Select an active category");
      others.set(l.category, (others.get(l.category) ?? 0) + effective[index]);
      continue;
    }
    if (l.size <= 0) throw Error("Enter the actual size for each grocery product");
    let product: Entity<"products">;
    if (l.create) {
      product = {
        id: crypto.randomUUID(),
        name: l.description.trim(),
        category: "Other",
        barcode: l.barcode,
        brand: "",
        aliases: [],
        packageQuantity: l.size,
        packageUnit: l.unit,
        store: r.store,
      };
      d.products.push(product);
    } else {
      if (!l.productId) throw Error("Match or create a product for every grocery line");
      product = find(d.products, l.productId);
    }
    if (l.alias && !product.aliases.some((v) => fold(v) === fold(l.description)))
      product.aliases.push(l.description.trim());
    let item = l.shoppingId ? find(d.shopping, l.shoppingId) : undefined;
    if (item && (item.week !== r.week || item.state === "purchased" || actuals.has(item.id)))
      throw Error("Shopping item already used. Select a separate purchase or review the match.");
    if (!item) {
      item = {
        id: crypto.randomUUID(),
        week: r.week,
        productId: product.id,
        state: "open",
        packages: l.packages,
        price: null,
        substitute: null,
        unplanned: true,
      };
      d.shopping.push(item);
    }
    item.state = "checked";
    item.substitute = item.productId === product.id ? null : product.id;
    item.packages = l.packages;
    item.price = Number(
      (BigInt(effective[index]) + BigInt(Math.floor(l.packages / 2))) / BigInt(l.packages),
    );
    actuals.set(item.id, { line: l, total: effective[index] });
    l.shoppingId = item.id;
    l.productId = product.id;
  }
  const record = find(d.receipts, r.id);
  if (actuals.size) {
    const matching = d.expenses.filter(
      (e) =>
        e.category === "groceries" &&
        e.date === r.date &&
        e.amount === groceries &&
        !d.trips.some((t) => t.expense === e.id),
    );
    if (matching.length && !a.expense && !a.distinct)
      throw Error("Link the existing expense or confirm this is a separate purchase");
    record.trip = checkout(
      d,
      { type: "checkout", week: r.week, date: r.date, store: r.store, expense: a.expense },
      actuals,
    );
    record.expenses.push(find(d.trips, record.trip).expense);
  }
  for (const [category, amount] of others) {
    const id = crypto.randomUUID();
    d.expenses.push({ id, name: r.store, category, amount, date: r.date, occurrence: null });
    record.expenses.push(id);
  }
  Object.assign(record, { identifier, fingerprint, confirmed: new Date().toISOString() });
}
