import { scale } from "./contract";
export { scale };
import { z } from "zod";
import {
  label,
  unit,
  date,
  id,
  count,
  qty,
  plan,
  item,
  recipe,
  ingredient,
  sum,
  cents,
  type Plan,
} from "./contract";
import { between, cycle, shift } from "./dates";
const amount = z.int().nonnegative().max(99999999999);
const notes = z.string().max(3000);
export const profile = z.object({
  name: label,
  day: z.int().min(1).max(31),
  store: label,
  shoppingDay: z.int().min(0).max(6),
  servings: count,
  diet: notes,
  rollover: z.boolean(),
  timezone: z
    .string()
    .max(80)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }, "Invalid time zone")
    .default("Africa/Casablanca"),
  theme: z.enum(["light", "dark", "system"]),
});
export const product = z.object({
  id,
  name: label,
  brand: z.string().max(180),
  barcode: z.string().max(180),
  aliases: z.array(label),
  category: label,
  packageQuantity: qty,
  packageUnit: unit,
  store: label,
});
const recurring = z.object({
  name: label,
  amount: amount.positive(),
  day: z.int().min(1).max(31),
  start: date,
  category: id.nullable(),
  goal: id.nullable(),
  excluded: z.boolean(),
});
const stock = z.object({
  productId: id,
  quantity: z.number().min(0).max(1e10),
  unit,
  location: label,
  purchased: date,
  expiry: date.nullable(),
});
const goal = z.object({ name: label, target: amount.positive(), due: date });
const status = z.enum(["planned", "completed", "skipped", "replaced"]);
const budget = z.object({
  start: date,
  opening: amount,
  allocations: z.array(z.object({ category: id, amount })),
});

export const receiptLine = z.object({
  id,
  description: z.string().max(180),
  barcode: z.string().max(100),
  packages: count,
  size: qty.or(z.literal(0)),
  unit,
  amount,
  discount: amount,
  unitPrice: amount.nullable(),
  productId: id.nullable(),
  shoppingId: z.string().max(400).nullable(),
  create: z.boolean(),
  alias: z.boolean(),
  category: id,
  confidence: z.enum(["matched", "review", "unmatched"]),
  reviewed: z.boolean(),
});
export const receipt = z.object({
  id,
  week: id,
  store: label,
  date,
  number: z.string().max(100),
  total: amount.nullable(),
  fees: amount,
  discount: amount,
  lines: z.array(receiptLine).max(250),
});
export type Receipt = z.infer<typeof receipt>;
export type ReceiptLine = z.infer<typeof receiptLine>;
export const command = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("settings"),
    profile,
    budget: budget.optional(),
    reserved: amount.optional(),
  }),
  budget.extend({ type: z.literal("budget") }),
  z.object({ type: z.literal("category"), id: id.optional(), name: label, archived: z.boolean() }),
  z.object({
    type: z.literal("expense"),
    date,
    name: label,
    amount: amount.positive(),
    category: id,
  }),
  recurring.extend({ type: z.literal("recurring") }),
  z.object({ type: z.literal("stop"), id }),
  z.object({ type: z.literal("pay"), id, due: date, date }),
  goal.extend({ type: z.literal("goal") }),
  z.object({
    type: z.literal("transfer"),
    goal: id,
    amount: amount.positive(),
    withdraw: z.boolean(),
    excluded: z.boolean(),
    date,
  }),

  z.object({
    type: z.literal("moveStock"),
    id,
    quantity: z.number().positive().max(1e10),
    location: label,
  }),
  z.object({ type: z.literal("task"), week: id, task: id, done: z.boolean() }),
  z.object({ type: z.literal("draft"), receipt }),
  z.object({ type: z.literal("discard"), id }),
  z.object({
    type: z.literal("confirmReceipt"),
    receipt,
    distinct: z.boolean(),
    expense: id.optional(),
  }),
  z.object({ type: z.literal("import"), plan, filename: label }),
  z.object({ type: z.literal("removeImport"), id, scope: z.enum(["plan", "revision"]) }),
  z.object({
    type: z.literal("week"),
    start: date,
    end: date,
    store: label,
    groceries: amount,
    personal: amount,
  }),
  z.object({
    type: z.literal("meal"),
    id: z.string(),
    date,
    recipeId: id,
    servings: count,
    status,
    notes,
    deduct: z.boolean(),
  }),
  z.object({
    type: z.literal("review"),
    recipeId: id,
    rating: z.int().min(1).max(5).nullable(),
    notes,
    favorite: z.boolean(),
  }),
  z.object({ type: z.literal("product"), product }),
  z.object({ type: z.literal("add"), week: id, product, packages: count }),
  z.object({
    type: z.literal("cart"),
    id: z.string(),
    packages: count,
    price: amount.nullable(),
    state: z.enum(["open", "checked", "skipped"]),
    substitute: product.nullable(),
  }),
  z.object({ type: z.literal("checkout"), week: id, store: label, date, expense: id.optional() }),
  stock.extend({ type: z.literal("stock"), id: id.optional(), product: product.optional() }),
]);
export type Command = z.infer<typeof command>;
type Row = { id: string };
type Data = {
  profiles: z.infer<typeof profile>;
  categories: { name: string; archived: boolean };
  cycles: { start: string; end: string; opening: number };
  allocations: { cycle: string; category: string; amount: number };
  goals: z.infer<typeof goal>;
  recurring: z.infer<typeof recurring> & { active: boolean };
  expenses: {
    date: string;
    name: string;
    amount: number;
    category: string;
    occurrence: string | null;
  };
  transfers: {
    date: string;
    goal: string;
    amount: number;
    excluded: boolean;
    occurrence: string | null;
  };
  weeks: {
    start: string;
    end: string;
    store: string;
    groceries: number;
    personal: number;
    checked: string | null;
  };
  prep_events: { week: string; task: string; done: boolean; at: string };
  receipts: {
    week: string;
    content: Receipt;
    fingerprint: string | null;
    identifier: string | null;
    trip: string | null;
    expenses: string[];
    confirmed: string | null;
  };
  imports: { filename: string; at: string; week: string; content: Plan };
  products: z.infer<typeof product>;
  recipes: Omit<z.infer<typeof recipe>, "ingredients">;
  ingredients: z.infer<typeof ingredient> & { recipeId: string; position: number };
  reviews: { recipeId: string; notes: string; rating: number | null; favorite: boolean };
  meals: {
    week: string;
    recipeId: string;
    originalRecipeId: string;
    date: string;
    mealType: Plan["meals"][number]["mealType"];
    servings: number;
    status: z.infer<typeof status>;
    notes: string;
    modified: boolean;
    consumed: boolean;
  };
  shopping: {
    week: string;
    productId: string;
    state: "open" | "checked" | "skipped" | "purchased";
    packages: number;
    price: number | null;
    substitute: string | null;
    unplanned: boolean;
  };
  estimates: {
    week: string;
    productId: string;
    checked: string | null;
    estimate: z.infer<typeof item>;
  };
  trips: { week: string; date: string; store: string; expense: string };
  purchases: {
    trip: string;
    shopping: string;
    productId: string;
    name: string;
    packages: number;
    packageQuantity: number;
    packageUnit: z.infer<typeof unit>;
    price: number;
    total: number;
    estimate: number | null;
    normalized: number;
    baseUnit: string;
  };
  inventory: z.infer<typeof stock>;
  movements: {
    stock: string;
    meal: string | null;
    purchase: string | null;
    delta: number;
    date: string;
    reason: string;
  };
};
export type DB = { [K in keyof Data]: (Data[K] & Row)[] };
export type Entity<K extends keyof DB> = DB[K][number];
export const defaults: z.infer<typeof profile> = {
  name: "",
  day: 25,
  store: "Marjane Mohammedia",
  shoppingDay: 6,
  servings: 1,
  diet: "Lactose-friendly",
  rollover: false,
  timezone: "Africa/Casablanca",
  theme: "system",
};
export const categories = [
  "Rent",
  "Utilities",
  "Car loan",
  "Personal loan",
  "Internet and phone",
  "Gym",
  "Fuel",
  "Groceries",
  "Personal spending",
  "Emergency buffer",
  "Other",
].map((name) => ({ id: name.toLowerCase().replaceAll(" ", "-"), name, archived: false }));
export function empty(): DB {
  return {
    profiles: [],
    categories: [],
    cycles: [],
    allocations: [],
    goals: [],
    recurring: [],
    expenses: [],
    transfers: [],
    weeks: [],
    prep_events: [],
    receipts: [],
    imports: [],
    products: [],
    recipes: [],
    ingredients: [],
    reviews: [],
    meals: [],
    shopping: [],
    estimates: [],
    trips: [],
    purchases: [],
    inventory: [],
    movements: [],
  };
}
export function find<T extends Row>(rows: T[], id: string) {
  const row = rows.find((x) => x.id === id);
  if (!row) throw Error("Record no longer available. Refresh to continue.");
  return row;
}
export function replace<T extends Row>(rows: T[], row: T) {
  const i = rows.findIndex((x) => x.id === row.id);
  if (i === -1) rows.push(row);
  else rows[i] = row;
}
export function periodFor(d: DB, day: string) {
  const existing = d.cycles.find((c) => between(day, c.start, c.end));
  if (existing) return existing;
  // Clip new cycles at previously saved boundaries after a start-day change.
  const period = cycle(day, d.profiles[0]?.day ?? 25);
  for (const c of d.cycles) {
    if (c.end < day && c.end >= period.start) period.start = shift(c.end, 1);
    if (c.start > day && c.start <= period.end) period.end = shift(c.start, -1);
  }
  return { ...period, opening: 0, id: "" };
}
export function summary(d: DB, day: string) {
  const period = periodFor(d, day);
  const inside = (r: { date: string }) => between(r.date, period.start, period.end);
  const expenses = d.expenses.filter(inside);
  const spent = sum(expenses.map((e) => e.amount));
  const saved = sum(d.transfers.filter((t) => !t.excluded && inside(t)).map((t) => t.amount));
  const breakdown = d.categories.map((c) => {
    const budget =
      d.allocations.find((a) => a.cycle === period.id && a.category === c.id)?.amount ?? 0;
    const used = sum(expenses.filter((e) => e.category === c.id).map((e) => e.amount));
    return { ...c, budget, used, left: budget - used };
  });
  return {
    ...period,
    spent,
    saved,
    remaining: sum([period.opening, -spent, -saved]),
    breakdown,
    expenses,
  };
}
export function packageFor(d: DB, i: Entity<"shopping">) {
  const p = find(d.products, i.substitute ?? i.productId);
  const confirmed = d.purchases.find((row) => row.shopping === i.id);
  if (confirmed)
    return {
      ...p,
      packageQuantity: confirmed.packageQuantity,
      packageUnit: confirmed.packageUnit,
      name: confirmed.name,
    };
  const snapshot = !i.substitute && d.estimates.find((e) => e.id === i.id)?.estimate;
  return snapshot
    ? {
        ...p,
        packageQuantity: snapshot.packageQuantity,
        packageUnit: snapshot.packageUnit,
        name: snapshot.name,
        brand: snapshot.brand ?? p.brand,
      }
    : p;
}
export function weekly(d: DB, w: Entity<"weeks">) {
  const personal = (v: typeof w) =>
    sum(
      d.expenses
        .filter((e) => e.category === "personal-spending" && between(e.date, v.start, v.end))
        .map((e) => e.amount),
    );
  let carry = 0;
  if (d.profiles[0].rollover)
    for (const prev of d.weeks
      .filter((v) => v.end < w.start)
      .sort((a, b) => a.start.localeCompare(b.start)))
      carry = Math.max(0, sum([carry, prev.personal, -personal(prev)]));
  const items = d.shopping.filter((s) => s.week === w.id);
  const cart = items.filter((i) => i.state === "checked");
  const estimate = (i: Entity<"shopping">) => d.estimates.find((e) => e.id === i.id)?.estimate;
  const paid = sum(
    d.trips.filter((t) => t.week === w.id).map((t) => find(d.expenses, t.expense).amount),
  );
  return {
    items,
    cart,
    estimate,
    paid,
    carry,
    allowance: w.personal + carry,
    personal: personal(w),
    estimated: sum(items.map((i) => cents(estimate(i)?.estimatedTotal ?? 0))),
    cartEstimate: sum(
      cart.map((i) => cents(estimate(i)?.estimatedPricePerPackage ?? 0) * i.packages),
    ),
    actual: sum(cart.map((i) => (i.price ?? 0) * i.packages)),
  };
}
export function dueList(d: DB, start: string, end: string) {
  const result: { rule: Entity<"recurring">; due: string }[] = [];
  for (const rule of d.recurring.filter((r) => r.active)) {
    let due = cycle(start, rule.day).start;
    if (due < start) due = shift(cycle(start, rule.day).end, 1);
    while (due <= end) {
      if (
        due >= rule.start &&
        ![...d.expenses, ...d.transfers].some((e) => e.occurrence === rule.id + ":" + due)
      )
        result.push({ rule, due });
      due = shift(cycle(due, rule.day).end, 1);
    }
  }
  return result.sort((a, b) => a.due.localeCompare(b.due));
}
export function normalized(price: number, quantity: number, u: string, packages = 1) {
  const [factor, baseUnit] = scale(u);
  const [digits, places = ""] = String(quantity).split(".");
  if (digits.includes("e") || places.includes("e")) throw Error("Package quantity too small");
  const divisor = BigInt(packages) * BigInt(digits + places) * BigInt(Math.round(factor * 1000));
  const numerator = BigInt(price) * 1000n * 10n ** BigInt(places.length);
  const value = Number((numerator + divisor / 2n) / divisor);
  if (!Number.isSafeInteger(value)) throw Error("Unit price too high");
  return { normalized: value, baseUnit };
}
