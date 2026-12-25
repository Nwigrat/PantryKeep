import { z } from "zod";
export const label = z.string().trim().min(1).max(180);
export const id = label.regex(/^[a-zA-Z0-9_-]+$/, "Use letters, numbers, hyphens or underscores");
export const date = z.iso
  .date()
  .min(10)
  .refine((s) => s >= "1900-01-01" && s <= "2199-12-31", "Use a date between 1900 and 2199");
export const unit = z.enum([
  "g",
  "kg",
  "ml",
  "l",
  "L",
  "cl",
  "piece",
  "pieces",
  "unit",
  "pcs",
  "each",
  "pack",
  "can",
  "bunch",
  "tbsp",
  "tsp",
  "cup",
  "slice",
  "bottle",
  "box",
  "jar",
  "dozen",
]);
export const count = z.int().positive().max(10000);
export const qty = z.number().min(0.000001).max(1000000);
const url = z.url({ protocol: /^https$/ }).max(2048);
export function cents(value: string | number) {
  const s = String(value).trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s))
    throw Error("Enter a non-negative amount with up to two decimal places");
  const [whole, part = ""] = s.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}
export function decimal(n: number) {
  return Number((n / 100).toFixed(2));
}
export function sum(ns: number[]) {
  return ns.reduce((a, b) => {
    if (!Number.isSafeInteger(a + b)) throw Error("Amount exceeds supported range");
    return a + b;
  }, 0);
}
const money = z
  .number()
  .min(0)
  .max(999999999.99)
  .meta({ multipleOf: 0.01 })
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(String(v)), "Use at most two decimal places");
const meta = {
  brand: label.optional(),
  barcode: label.optional(),
  aliases: z.array(label).optional(),
};
export const ingredient = z.strictObject({
  productId: id,
  name: label,
  quantity: qty,
  unit,
  preparationNotes: label.optional(),
});
export const recipe = z.strictObject({
  id,
  name: label,
  description: z.string().max(3000).default(""),
  cuisine: label.optional(),
  prepMinutes: z.int().min(0),
  cookMinutes: z.int().min(0),
  servings: count,
  ingredients: z.array(ingredient).min(1),
  instructions: z.array(z.string().trim().min(1).max(3000)).min(1),
  dietaryTags: z.array(label).default([]),
  nutrition: z.record(label, z.union([label, z.number().nonnegative()])).optional(),
  imageUrl: url.optional(),
  preparationNotes: z.string().max(3000).optional(),
});
export const item = z.strictObject({
  productId: id,
  name: label,
  ...meta,
  category: label,
  requiredQuantity: qty.optional(),
  packageQuantity: qty,
  packageUnit: unit,
  packagesRequired: count,
  estimatedPricePerPackage: money,
  estimatedTotal: money,
  priceSourceUrl: url.optional(),
});
export const meal = z.strictObject({
  date,
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  recipeId: id,
  servings: count,
  entryId: id.optional(),
});
const header = {
  schemaVersion: z.literal("1.0", { error: "Unsupported schema version. Use 1.0" }),
  weekId: id,
  startDate: date,
  endDate: date,
  currency: z.literal("MAD"),
};
export function scale(u: string): [number, string] {
  if (u === "g") return [0.001, "kg"];
  if (u === "ml") return [0.001, "L"];
  if (u === "cl") return [0.01, "L"];
  if (u === "l") return [1, "L"];
  if (["pcs", "pieces", "piece", "each", "dozen"].includes(u))
    return [u === "dozen" ? 12 : 1, "unit"];
  return [1, u];
}

const priority = z.enum(["high", "normal"]);
const location = z.enum(["refrigerator", "freezer", "pantry", "room-temperature", "mixed"]);
const mealRef = meal.pick({ date: true, mealType: true, recipeId: true });
const instructions = recipe.shape.instructions;
const portion = z.strictObject({ id, quantity: qty, unit, location, mealRef });
const guide = z.strictObject({
  productId: id,
  priority,
  location,
  instructions,
  portions: z.array(portion).optional(),
});
const task = z.strictObject({
  id,
  title: label,
  phase: z.enum(["store", "prep", "thaw", "check"]),
  scheduledDate: date,
  timeOfDay: z.enum(["after-shopping", "morning", "evening", "before-meal"]),
  priority,
  estimatedMinutes: z.int().min(0).max(1440),
  productIds: z.array(id),
  mealRefs: z.array(mealRef),
  instructions,
});
export const preparation = z.strictObject({
  shoppingDate: date,
  summary: z.string().trim().min(1).max(5000),
  storageGuidance: z.array(guide).max(500),
  tasks: z.array(task).max(500),
  sourceUrls: z.array(url),
});
export type Preparation = z.infer<typeof preparation>;
export type Task = z.infer<typeof task>;
export const plan10 = z.strictObject({
  ...header,
  store: label,
  priceCheckedDate: date.optional(),
  budget: z.strictObject({ groceries: money, personalSpending: money }),
  meals: z.array(meal).max(200),
  recipes: z.array(recipe).max(200),
  shoppingList: z.array(item).max(500),
});
export const plan11 = plan10.extend({
  schemaVersion: z.literal("1.1"),
  postShoppingPlan: preparation,
});
export const plan = z
  .discriminatedUnion("schemaVersion", [plan10, plan11], {
    error: "Unsupported schema version. Use 1.0 or 1.1",
  })
  .superRefine((p, c) => {
    if (p.schemaVersion === "1.1") {
      const prep = p.postShoppingPlan;
      const error = (message: string, ...path: (string | number)[]) =>
        c.addIssue({ code: "custom", message, path: ["postShoppingPlan", ...path] });
      const from = prep.shoppingDate;
      if (from > p.endDate || Date.parse(p.startDate) - Date.parse(from) > 86400000)
        error("Shop during the plan or the day before", "shoppingDate");
      const products = new Map(p.shoppingList.map((s) => [s.productId, s]));
      const validMeal = (ref: z.infer<typeof mealRef>) =>
        p.meals.some(
          (m) => m.date === ref.date && m.mealType === ref.mealType && m.recipeId === ref.recipeId,
        );
      const ids = new Set<string>(),
        guides = new Set<string>(),
        portions = new Set<string>();
      prep.storageGuidance.forEach((g, i) => {
        const product = products.get(g.productId);
        if (!product || guides.has(g.productId)) {
          error("Missing or duplicate shopping product", "storageGuidance", i, "productId");
          return;
        }
        guides.add(g.productId);
        const [factor, base] = scale(product.packageUnit);
        let allocated = 0;
        g.portions?.forEach((v, j) => {
          const issue = (s: string) => error(s, "storageGuidance", i, "portions", j);
          if (portions.has(v.id)) issue("Duplicate portion ID");
          portions.add(v.id);
          if (!validMeal(v.mealRef) || v.mealRef.date < from) issue("Unknown planned meal");
          const [amount, u] = scale(v.unit);
          if (base !== u) issue("Incompatible portion unit");
          allocated += v.quantity * amount;
        });
        const available = product.packageQuantity * product.packagesRequired * factor;
        if (allocated > available + Number.EPSILON * available * 500)
          error("Portions exceed planned purchase", "storageGuidance", i, "portions");
      });
      prep.tasks.forEach((t, i) => {
        if (ids.has(t.id)) error("Duplicate task ID", "tasks", i, "id");
        ids.add(t.id);
        if (t.scheduledDate < from || t.scheduledDate > p.endDate)
          error("Task outside shopping and plan dates", "tasks", i, "scheduledDate");
        if (t.productIds.some((id) => !products.has(id)))
          error("Unknown shopping product", "tasks", i, "productIds");
        if (t.mealRefs.some((ref) => !validMeal(ref) || ref.date < t.scheduledDate))
          error("Unknown meal or task after meal", "tasks", i, "mealRefs");
      });
    }

    const fail = (message: string, path: (string | number)[]) =>
      c.addIssue({ code: "custom", message, path });
    if (p.endDate < p.startDate || Date.parse(p.endDate) - Date.parse(p.startDate) > 30 * 86400000)
      fail("Choose 1–31 consecutive days", ["endDate"]);
    const recipes = new Set(p.recipes.map((r) => r.id));
    if (recipes.size !== p.recipes.length) fail("Duplicate recipe id", ["recipes"]);
    const slots = new Set<string>();
    p.meals.forEach((m, i) => {
      if (m.date < p.startDate || m.date > p.endDate)
        fail("Meal outside plan dates", ["meals", i, "date"]);
      if (!recipes.has(m.recipeId)) fail("Unknown recipe reference", ["meals", i, "recipeId"]);
      const key = m.entryId ?? m.date + ":" + m.mealType;
      if (slots.has(key))
        fail("Duplicate meal slot. Give each meal a unique entryId", ["meals", i]);
      slots.add(key);
    });
    const products = new Set();
    p.shoppingList.forEach((s, i) => {
      if (products.has(s.productId)) fail("Duplicate product id", ["shoppingList", i]);
      products.add(s.productId);
      if (
        money.safeParse(s.estimatedPricePerPackage).success &&
        money.safeParse(s.estimatedTotal).success &&
        cents(s.estimatedTotal) !== s.packagesRequired * cents(s.estimatedPricePerPackage)
      )
        fail("Total must equal package price × package count", [
          "shoppingList",
          i,
          "estimatedTotal",
        ]);
    });
  });
export type Plan = z.infer<typeof plan>;
export type Item = z.infer<typeof item>;
const totalMoney = z.number().nonnegative();
export const feedback = z.strictObject({
  ...header,
  groceries: z.object({ budget: money, estimated: totalMoney, actual: totalMoney }),
  personalSpending: z.object({ allowance: totalMoney, spent: totalMoney, remaining: z.number() }),
  purchases: z.array(
    z.object({
      productId: id,
      name: label,
      store: label,
      date,
      packageQuantity: qty,
      packageUnit: unit,
      packages: count,
      pricePerPackage: money,
      total: money,
      estimatedTotal: totalMoney.nullable(),
    }),
  ),
  unpurchased: z.array(
    item.extend({
      estimatedPricePerPackage: money.nullable(),
      estimatedTotal: money.nullable(),
      skipped: z.boolean(),
    }),
  ),
  pantry: z.array(
    z.object({
      productId: id,
      name: label,
      quantity: z.number().nonnegative(),
      unit,
      location: label,
      expiry: date.nullable(),
      purchased: date,
    }),
  ),
  meals: z.array(
    meal.extend({
      status: z.enum(["planned", "completed", "skipped", "replaced"]),
      originalRecipeId: id,
      notes: z.string(),
    }),
  ),
  recipes: z.array(z.object({ recipeId: id, rating: z.number().nullable(), notes: z.string() })),
  financialSummary: z.array(
    z.object({
      startDate: date,
      endDate: date,
      opening: money,
      expenses: totalMoney,
      savingsImpact: z.number(),
      remaining: z.number(),
      categories: z.array(z.object({ name: label, budget: money, spent: totalMoney })),
    }),
  ),
});

export const feedback11 = feedback.extend({
  schemaVersion: z.literal("1.1"),
  preparation: z
    .array(
      z.object({
        id,
        title: label,
        scheduledDate: date,
        status: z.enum(["completed", "pending"]),
        completedAt: z.iso.datetime({ offset: true }).nullable(),
      }),
    )
    .optional(),
  storage: z
    .array(z.object({ productId: id, location, portions: z.array(portion).optional() }))
    .optional(),
  actualPurchases: z
    .array(
      z.object({
        productId: id,
        plannedProductId: id.nullable(),
        quantity: z.number().positive(),
        unit,
        effectivePackagePrice: money,
        normalizedPrice: totalMoney,
        per: label,
        total: money,
        discount: money,
        receiptBased: z.boolean(),
      }),
    )
    .optional(),
  receiptTotals: z
    .object({
      total: totalMoney,
      groceries: totalMoney,
      other: totalMoney,
      fees: totalMoney,
      discounts: totalMoney,
    })
    .optional(),
});
