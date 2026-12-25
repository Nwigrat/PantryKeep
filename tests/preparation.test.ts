import test from "node:test";
import assert from "node:assert/strict";
import { run } from "../lib/actions";
import { plan, feedback11 } from "../lib/contract";
import { demo } from "../lib/sample";
import { preparationFor, taskState } from "../lib/prep";
import { report11 } from "../lib/export";
import raw from "../schemas/example-import-1.1.json";
import sample10 from "../schemas/example-import.json";
import result11 from "../schemas/example-export-1.1.json";
const input = plan.parse(raw),
  week = input.weekId;
const old = demo(week);
const d = run(old, { type: "import", plan: input, filename: "new.json" });
const t = preparationFor(d, week)!.tasks[0];
test("both plan formats remain valid and store complete instructions", () => {
  plan.parse(sample10);
  feedback11.parse(result11);
  assert.equal(preparationFor(old, week), undefined);
  assert.deepEqual(preparationFor(d, week), raw.postShoppingPlan);
  assert.equal(d.prep_events.length, 0);
});
test("validate storage, cumulative mixed units, meal references and preparation dates", () => {
  for (const change of [
    (x: typeof raw) => (x.postShoppingPlan.storageGuidance[0].productId = "unknown"),
    (x: typeof raw) => (x.postShoppingPlan.storageGuidance[0].portions[1].quantity = 0.601),
    (x: typeof raw) => (x.postShoppingPlan.storageGuidance[0].portions[1].unit = "ml"),
    (x: typeof raw) => (x.postShoppingPlan.storageGuidance[0].portions[1].quantity = -1),
    (x: typeof raw) =>
      (x.postShoppingPlan.storageGuidance[0].portions[0].mealRef.mealType = "dinner"),
    (x: typeof raw) => (x.postShoppingPlan.tasks[0].mealRefs[0].recipeId = "bad"),
    (x: typeof raw) => (x.postShoppingPlan.tasks[0].scheduledDate = "2027-03-22"),
    (x: typeof raw) => (x.postShoppingPlan.tasks[0].productIds = ["missing"]),
    (x: typeof raw) => (x.postShoppingPlan.tasks[1].id = "portion"),
    (x: typeof raw) => (x.postShoppingPlan.shoppingDate = "2027-02-30"),
  ]) {
    const p = structuredClone(raw);
    change(p);
    assert.equal(plan.safeParse(p).success, false);
  }
});
test("task history is separate, idempotent and survives updated instructions", () => {
  const action = { type: "task" as const, task: t.id, week, done: true };
  let after = run(run(d, action), action);
  assert.equal(after.prep_events.length, 1);
  const edited = structuredClone(raw);
  edited.postShoppingPlan.tasks[0].title = "Revised";
  after = run(after, { type: "import", plan: plan.parse(edited), filename: "edited.json" });
  assert.ok(taskState(after, week, t).completed);
  assert.equal(report11(after, week).preparation![0].status, "completed");
  after = run(after, { ...action, done: false });
  assert.equal(taskState(after, week, t).completed, null);
  assert.equal(after.prep_events.length, 2);
  for (const k of ["inventory", "expenses", "purchases", "movements"] as const)
    assert.deepEqual(after[k], d[k]);
});
test("missing and substituted products flagged, substitution included in feedback", () => {
  assert.match(taskState(d, week, t).review[0], /not purchased/);
  const cart = run(d, {
    type: "cart",
    id: week + ":chicken",
    packages: 1,
    price: 800,
    substitute: d.products.find((p) => p.id === "rice")!,
    state: "checked",
  });
  const paid = run(cart, { type: "checkout", week, store: "Fixture", date: week });
  assert.match(taskState(paid, week, t).review[0], /substituted/);
  const x = report11(paid, week).actualPurchases![0];
  assert.equal(x.productId, "rice");
  assert.equal(x.plannedProductId, "chicken");
});

test("planned portions exceeding the actual purchase trigger review", () => {
  const cart = run(d, {
    type: "cart",
    id: week + ":chicken",
    packages: 1,
    price: 800,
    substitute: null,
    state: "checked",
  });
  const paid = run(cart, { type: "checkout", week, store: "Fixture", date: week });
  assert.match(taskState(paid, week, t).review[0], /needs 300 g/);
});
