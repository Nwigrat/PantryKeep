import { test } from "node:test";
import assert from "node:assert/strict";
import { cycle, weekStart, shift } from "../lib/dates";
import { plan, cents, feedback } from "../lib/contract";
import { normalized, summary, weekly, dueList, empty, defaults } from "../lib/model";
import { demo, sample } from "../lib/sample";
import { run } from "../lib/actions";
import { report, csv } from "../lib/export";
import example from "../schemas/example-import.json";
import feedbackExample from "../schemas/example-export.json";
const day = "2027-03-06",
  base = demo(day);
const cart = run(base, {
  type: "cart",
  id: base.shopping[0].id,
  state: "checked",
  packages: 2,
  price: 2599,
  substitute: null,
});
const checkout = { type: "checkout", week: day, date: day, store: "Market" } as const;
const paid = run(cart, checkout);
test("cycle boundaries, leap years, short months and Saturdays", () => {
  assert.deepEqual(cycle("2026-01-24", 25), { start: "2025-12-25", end: "2026-01-24" });
  assert.deepEqual(cycle("2024-02-29", 31), { start: "2024-02-29", end: "2024-03-30" });
  assert.deepEqual(cycle("2025-02-25", 25), { start: "2025-02-25", end: "2025-03-24" });
  assert.equal(weekStart("2027-03-12"), day);
});
test("exact centimes, monthly and weekly budgets, excluded savings", () => {
  assert.equal(cents("0.1") + cents("0.20"), 30);
  assert.throws(() => cents("1.234"));
  assert.throws(() => cents(-1));
  const s = summary(base, day);
  assert.equal(s.remaining, s.opening - s.spent);
  assert.equal(summary(paid, day).remaining, s.remaining - 5198);
  assert.equal(weekly(paid, paid.weeks[0]).paid, 5198);
  const saved = run(paid, {
    type: "transfer",
    amount: 30,
    excluded: false,
    goal: paid.goals[0].id,
    date: day,
    withdraw: false,
  });
  assert.equal(summary(saved, day).remaining, s.remaining - 5228);
  assert.equal(summary(saved, day).spent, s.spent + 5198);
});
test("both shipped examples validate; invalid imports are rejected", () => {
  plan.parse(example);
  feedback.parse(feedbackExample);
  const p = sample(day),
    i = p.shoppingList[0];
  for (const change of [
    { schemaVersion: "2.0" },
    { startDate: "2027-02-29" },
    { endDate: "2027-03-05" },
    { recipes: [] },
    { meals: [{ ...p.meals[0], date: "2027-03-13" }] },
    ...[
      { packageUnit: "truck" },
      { packagesRequired: -1 },
      { estimatedTotal: 5 },
      { estimatedPricePerPackage: 0.001 },
    ].map((c) => ({ shoppingList: [{ ...i, ...c }] })),
  ])
    assert.equal(plan.safeParse({ ...p, ...change }).success, false);
});
test("import deduplication, atomic failure and preservation on update", () => {
  const p = sample(day);
  assert.throws(() => run(base, { type: "import", filename: "copy", plan: p }), /already imported/);
  assert.equal(base.purchases.length, 0);
  assert.ok(base.meals.every((m) => m.status === "planned"));
  const m = paid.meals[0];
  const cooked = run(paid, {
    type: "meal",
    id: m.id,
    date: day,
    recipeId: m.recipeId,
    notes: "Good",
    servings: 2,
    status: "completed",
    deduct: true,
  });
  const rated = run(cooked, {
    type: "review",
    recipeId: m.recipeId,
    rating: 4,
    notes: "Keep",
    favorite: true,
  });
  const updated = run(rated, {
    type: "import",
    filename: "revision.json",
    plan: { ...p, meals: [], shoppingList: [] },
  });
  assert.equal(updated.reviews[0].rating, 4);
  assert.equal(updated.meals[0].notes, "Good");
  assert.equal(updated.shopping[0].state, "purchased");
  assert.equal(updated.purchases.length, 1);
  assert.equal(updated.imports.length, 2);
});
test("actual price history and normalized price use confirmed package price", () => {
  assert.equal(weekly(cart, cart.weeks[0]).cartEstimate, 5200);
  assert.equal(weekly(cart, cart.weeks[0]).actual, 5198);
  assert.equal(paid.purchases[0].normalized, 5198);
  assert.deepEqual(normalized(123, 250, "ml"), { normalized: 492, baseUnit: "L" });
  assert.deepEqual(normalized(1000, 3, "piece"), { normalized: 333, baseUnit: "unit" });
  assert.equal(paid.purchases[0].total, 5198);
  assert.equal(paid.inventory[0].quantity, 1000);
  assert.equal(paid.movements.length, 1);
  assert.throws(() => run(paid, checkout));
  assert.equal(paid.trips.length, 1);
});
test("matching expense linked once without double counting", () => {
  const existing = run(cart, {
    type: "expense",
    category: "groceries",
    name: "Market",
    amount: 5198,
    date: day,
  });
  const linked = run(existing, { ...checkout, expense: existing.expenses.at(-1)!.id });
  assert.equal(linked.expenses.length, existing.expenses.length);
  assert.throws(() => run(existing, { ...checkout, expense: existing.expenses[0].id }));
});
test("pantry deducts once and export contains no internal record ids", () => {
  const m = paid.meals[0],
    action = {
      type: "meal",
      id: m.id,
      date: day,
      recipeId: m.recipeId,
      status: "completed",
      servings: 2,
      notes: "",
      deduct: true,
    } as const;
  const twice = run(run(paid, action), action);
  assert.equal(twice.inventory[0].quantity, 900);
  const result = report(twice, day);
  assert.equal(result.groceries.actual, 51.98);
  assert.equal(result.unpurchased.length, 11);
  assert.equal(result.purchases[0].estimatedTotal, 52);
  assert.equal(result.meals[0].status, "completed");
  assert.ok(!JSON.stringify(result).includes(paid.trips[0].id));
  assert.match(csv([["=formula"]]), /^"'=/);
});
test("recurring payments are unique and allowances roll over only when enabled", () => {
  const { rule, due } = dueList(base, day, shift(day, 10))[0];
  const action = { type: "pay", id: rule.id, due, date: due } as const;
  assert.throws(() => run(run(base, action), action));
  const next = run(base, { type: "import", plan: sample(shift(day, 7)), filename: "next.json" });
  assert.equal(weekly(next, next.weeks[1]).carry, 0);
  const on = run(next, { type: "settings", profile: { ...next.profiles[0], rollover: true } });
  assert.equal(weekly(on, on.weeks[1]).carry, 32000);
});
test("start-day changes preserve history and allow the next partial cycle", () => {
  const changed = run(base, { type: "settings", profile: { ...base.profiles[0], day: 1 } });
  const next = summary(changed, "2027-03-25");
  assert.equal(next.start, "2027-03-25");
  assert.equal(next.end, "2027-03-31");
  const saved = run(changed, {
    type: "budget",
    start: next.start,
    opening: 65000,
    allocations: [],
  });
  assert.equal(summary(saved, "2027-03-24").opening, 960000);
  assert.equal(summary(saved, "2027-03-25").opening, 65000);
});
test("later imports cannot change pending package sizes or confirmed prices", () => {
  const p = sample(shift(day, 7));
  p.shoppingList[0].packageQuantity = 750;
  const future = run(cart, { type: "import", filename: "new.json", plan: p });
  const result = run(future, checkout);
  assert.equal(result.purchases[0].packageQuantity, 500);
  assert.equal(result.inventory[0].quantity, 1000);
  assert.equal(result.purchases[0].normalized, 5198);
});
test("opening setup is editable, reserved savings not charged", () => {
  const d = run(empty(), {
    type: "settings",
    profile: { ...defaults, name: "Fixture" },
    budget: { start: "2027-02-25", opening: 10000, allocations: [] },
    reserved: 2000,
  });
  assert.equal(summary(d, day).remaining, 10000);
});
