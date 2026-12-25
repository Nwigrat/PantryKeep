import { preparationFor, taskState } from "./prep";
import { reconcile } from "./receipts";
import { decimal, feedback, feedback11, sum } from "./contract";
import { find, summary, weekly, type DB } from "./model";
import { shift } from "./dates";
export function lines(d: DB) {
  return d.purchases
    .map((p) => {
      const trip = find(d.trips, p.trip);
      return { ...p, date: trip.date, store: trip.store, week: trip.week };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
export function report(d: DB, week: string) {
  const w = find(d.weeks, week);
  const { paid, personal, allowance, estimated, items, estimate } = weekly(d, w);
  const meals = d.meals.filter((m) => m.week === week);
  const periods = [];
  for (let day = w.start; day <= w.end;) {
    const s = summary(d, day);
    periods.push({
      startDate: s.start,
      endDate: s.end,
      opening: decimal(s.opening),
      expenses: decimal(s.spent),
      savingsImpact: decimal(s.saved),
      remaining: decimal(s.remaining),
      categories: s.breakdown.map((c) => ({
        name: c.name,
        budget: decimal(c.budget),
        spent: decimal(c.used),
      })),
    });
    day = shift(s.end, 1);
  }
  return feedback.parse({
    schemaVersion: "1.0",
    weekId: week,
    startDate: w.start,
    endDate: w.end,
    currency: "MAD",
    groceries: {
      budget: decimal(w.groceries),
      estimated: decimal(estimated),
      actual: decimal(paid),
    },
    personalSpending: {
      allowance: decimal(allowance),
      spent: decimal(personal),
      remaining: decimal(allowance - personal),
    },
    purchases: lines(d)
      .filter((p) => p.week === week)
      .map((p) => ({
        productId: p.productId,
        name: p.name,
        store: p.store,
        date: p.date,
        packageQuantity: p.packageQuantity,
        packageUnit: p.packageUnit,
        packages: p.packages,
        pricePerPackage: decimal(p.price),
        total: decimal(p.total),
        estimatedTotal: p.estimate === null ? null : decimal(p.estimate),
      })),
    unpurchased: items
      .filter((i) => i.state !== "purchased")
      .map((i) => {
        const p = find(d.products, i.productId);
        return {
          ...(estimate(i) ?? {
            productId: p.id,
            name: p.name,
            category: p.category,
            packageQuantity: p.packageQuantity,
            packageUnit: p.packageUnit,
            packagesRequired: i.packages,
            estimatedPricePerPackage: null,
            estimatedTotal: null,
          }),
          skipped: i.state === "skipped",
        };
      }),
    pantry: d.inventory.map((i) => ({ ...i, name: find(d.products, i.productId).name })),
    meals: meals.map(({ date, mealType, recipeId, servings, status, originalRecipeId, notes }) => ({
      date,
      mealType,
      recipeId,
      servings,
      status,
      originalRecipeId,
      notes,
    })),
    recipes: d.reviews.filter((r) =>
      meals.some((m) => [m.recipeId, m.originalRecipeId].includes(r.recipeId)),
    ),
    financialSummary: periods,
  });
}
export function csv(rows: (number | string | null)[][]) {
  return rows
    .map((row) =>
      row
        .map((v) => {
          const s = String(v ?? "");
          return (
            '"' +
            (typeof v === "string" && /^\s*[=+@-]/.test(s) ? "'" : "") +
            s.replaceAll('"', '""') +
            '"'
          );
        })
        .join(","),
    )
    .join("\r\n");
}
export function expenseCSV(d: DB) {
  return csv([
    ["Date", "Expense", "Category", "Amount MAD"],
    ...d.expenses.map((e) => [
      e.date,
      e.name,
      find(d.categories, e.category).name,
      decimal(e.amount),
    ]),
  ]);
}
export function purchaseCSV(d: DB) {
  return csv([
    [
      "Date",
      "Store",
      "Product ID",
      "Product",
      "Size",
      "Unit",
      "Packages",
      "Price MAD",
      "Actual MAD",
      "Estimate MAD",
      "Unit price MAD",
      "Per",
    ],
    ...lines(d).map((p) => [
      p.date,
      p.store,
      p.productId,
      p.name,
      p.packageQuantity,
      p.packageUnit,
      p.packages,
      decimal(p.price),
      decimal(p.total),
      p.estimate === null ? null : decimal(p.estimate),
      decimal(p.normalized),
      p.baseUnit,
    ]),
  ]);
}

export function report11(d: DB, week: string) {
  const base = report(d, week),
    prep = preparationFor(d, week);
  const receipts = d.receipts.filter((r) => r.week === week && r.confirmed);
  const total = sum(receipts.map((r) => r.content.total!)),
    groceries = sum(receipts.map((r) => reconcile(r.content).groceries));
  return feedback11.parse({
    ...base,
    schemaVersion: "1.1",
    preparation: prep?.tasks.map((t) => {
      const completedAt = taskState(d, week, t).completed;
      return {
        id: t.id,
        title: t.title,
        scheduledDate: t.scheduledDate,
        status: completedAt ? "completed" : "pending",
        completedAt,
      };
    }),
    storage: prep?.storageGuidance,
    actualPurchases: lines(d)
      .filter((l) => l.week === week)
      .map((l) => {
        const s = find(d.shopping, l.shopping);
        const matched = receipts
          .find((r) => r.trip === l.trip)
          ?.content.lines.find((line) => line.shoppingId === l.shopping);
        return {
          productId: l.productId,
          plannedProductId: s.unplanned ? null : s.productId,
          quantity: Number((l.packageQuantity * l.packages).toFixed(9)),
          unit: l.packageUnit,
          effectivePackagePrice: decimal(l.price),
          normalizedPrice: decimal(l.normalized),
          per: l.baseUnit,
          total: decimal(l.total),
          discount: decimal(matched?.discount ?? 0),
          receiptBased: !!matched,
        };
      }),
    receiptTotals: {
      total: decimal(total),
      groceries: decimal(groceries),
      other: decimal(total - groceries),
      fees: decimal(sum(receipts.map((r) => r.content.fees))),
      discounts: decimal(
        sum(
          receipts.flatMap((r) => [r.content.discount, ...r.content.lines.map((l) => l.discount)]),
        ),
      ),
    },
  });
}
