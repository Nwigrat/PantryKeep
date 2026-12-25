import test from "node:test";
import assert from "node:assert/strict";
import { demo, sample } from "../lib/sample";
import { run } from "../lib/actions";
import { parseReceipt, propose, newReceipt, blankLine } from "../lib/parser";
import { reconcile, collision } from "../lib/receipts";
import { report11 } from "../lib/export";
import { shift } from "../lib/dates";
const day = "2027-03-06",
  d = demo(day);
const parsed = parseReceipt(`MARJANE EXEMPLE
Ticket N° 12345
06/03/2027
DESCRIPTION
6111234567890 FILET POULET 0,500 KG x 79,80 39,90
RIZ BASMATI 1 KG 2 X 14.50 29.00
PROMO -2,01
TVA 2,35
FRAIS 0,50
REMISE PANIER 0,01
TOTAL TTC 67,38
ESPECES 100,00
RENDU 32,62
POINTS FIDELITE 22,00`);
const receipt = {
  ...newReceipt(day, "Fixture", day),
  ...parsed,
  lines: parsed.lines.map((l) => ({ ...propose(d, day, l), alias: true, reviewed: true })),
};
const action = { type: "confirmReceipt" as const, receipt, distinct: false };
test("French mixed decimals, weighted item, barcode, multipack, promotion and fees", () => {
  assert.equal(receipt.date, day);
  assert.equal(receipt.store, "MARJANE EXEMPLE");
  assert.equal(receipt.number, "12345");
  assert.equal(receipt.lines.length, 2);
  const [first, last] = receipt.lines;
  assert.equal(first.barcode, "6111234567890");
  assert.equal(first.size, 500);
  assert.equal(first.unit, "g");
  assert.equal(first.productId, "chicken");
  assert.equal(first.unitPrice, 7980);
  assert.equal(first.amount, 3990);
  assert.equal(last.amount, 2900);
  assert.equal(last.discount, 201);
  assert.equal(last.packages, 2);
  assert.equal(receipt.total, 6738);
  assert.equal(reconcile(receipt).balanced, true);
  assert.equal(
    reconcile(receipt).effective.reduce((a, b) => a + b),
    6738,
  );
});
test("ambiguous products, weak OCR, barcode match, aliases and unmatched descriptions", () => {
  const source = structuredClone(d);
  const first = receipt.lines[0];
  const l = parsed.lines[0];
  assert.equal(first.confidence, "matched");
  assert.equal(propose(d, day, l, 20).confidence, "review");
  assert.equal(propose(d, day, { ...l, description: "XYZZY" }).confidence, "unmatched");
  const chicken = source.products.find((p) => p.id === "chicken")!;
  source.products.push({ ...chicken, id: "other-chicken" });
  assert.equal(propose(source, day, l).confidence, "review");
  chicken.barcode = l.barcode;
  assert.equal(propose(source, day, { ...l, description: "ABC" }).productId, "chicken");
  chicken.aliases = ["P BLANC ABR"];
  assert.equal(
    propose(source, day, { ...l, description: "p. blanc abr", barcode: "" }).productId,
    "chicken",
  );
});
test("draft creation/discard has no financial effects and discrepancies block confirmation", () => {
  const saved = run(d, { type: "draft", receipt });
  assert.deepEqual(saved.expenses, d.expenses);
  assert.deepEqual(saved.purchases, []);
  assert.deepEqual(saved.inventory, []);
  assert.deepEqual(run(saved, { type: "discard", id: receipt.id }), d);
  assert.throws(() => run(saved, { ...action, receipt: { ...receipt, total: 6000 } }), /Reconcile/);
  const broken = structuredClone(action);
  broken.receipt.lines[1].productId = null;
  assert.throws(() => run(saved, broken));
  assert.deepEqual(saved.products, d.products);
  assert.equal(saved.receipts[0].confirmed, null);
});
test("confirm once, normalized price, exact promo amounts and no raw data in feedback", () => {
  const r = { ...receipt, fees: 0, discount: 0, total: 6689 };
  const saved = run(d, { type: "draft", receipt: r });
  const paid = run(saved, { ...action, receipt: r });
  assert.equal(paid.purchases[0].normalized, 7980);
  assert.equal(paid.purchases[1].total, 2699);
  assert.equal(paid.expenses.at(-1)!.amount, 6689);
  assert.equal(paid.inventory[0].quantity, 500);
  assert.equal(paid.inventory[1].quantity, 2);
  assert.equal(paid.trips.length, 1);
  assert.ok(paid.shopping.filter((i) => i.state === "purchased").length === 2);
  const next = run(paid, { type: "import", plan: sample(shift(day, 7)), filename: "another.json" });
  assert.ok(next.products.find((p) => p.id === "chicken")?.aliases.includes("FILET POULET"));
  assert.throws(() => run(paid, { ...action, receipt: r }), /Already recorded/);
  assert.throws(
    () => run(paid, { ...action, receipt: { ...r, id: crypto.randomUUID(), number: "" } }),
    /Already recorded/,
  );
  assert.throws(() =>
    run(paid, {
      ...action,
      receipt: {
        ...r,
        id: crypto.randomUUID(),
        lines: r.lines.map((x) => ({ ...x, description: "OCR variant" })),
      },
    }),
  );
  const result = report11(paid, day);
  assert.equal(result.receiptTotals?.total, 66.89);
  assert.equal(result.receiptTotals?.discounts, 2.01);
  assert.ok(!JSON.stringify(result).includes("6111234567890"));
  assert.ok(!JSON.stringify(result).includes("12345"));
});
test("receipt after manual checkout is blocked, similar total requires review", () => {
  const cart = run(d, {
    type: "cart",
    id: day + ":chicken",
    packages: 2,
    price: 1995,
    state: "checked",
    substitute: null,
  });
  const manual = run(cart, { type: "checkout", week: day, store: receipt.store, date: day });
  const r = { ...receipt, lines: [receipt.lines[0]], fees: 0, discount: 0, total: 3990 };
  assert.ok(collision(manual, r).exact);
  assert.throws(() => run(manual, { ...action, receipt: r, distinct: true }));
  assert.throws(
    () => run(manual, { ...action, receipt: { ...r, store: "Different" } }),
    /duplicate/,
  );
});
test("split household expenses, new product and only reviewed purchases affect inventory", () => {
  const nonfood = {
    ...blankLine(),
    description: "Paper",
    amount: 450,
    category: "other",
    reviewed: true,
  };
  const newProduct = {
    ...blankLine(),
    description: "Fruit",
    amount: 1200,
    create: true,
    reviewed: true,
  };
  const r = { ...receipt, lines: [nonfood, newProduct], total: 1650, discount: 0, fees: 0 };
  const unpaid = run(d, {
    type: "cart",
    id: day + ":rice",
    price: 300,
    packages: 1,
    substitute: null,
    state: "checked",
  });
  const paid = run(unpaid, { ...action, receipt: r });
  assert.equal(paid.inventory.length, 1);
  assert.equal(paid.expenses.length, d.expenses.length + 2);
  assert.equal(paid.expenses.at(-1)?.category, "other");
  assert.equal(paid.shopping.find((i) => i.productId === "rice")?.state, "checked");
  assert.equal(report11(paid, day).receiptTotals?.groceries, 12);
});

test("corrupt weight requires entry and explicit stock moves conserve quantity", () => {
  const l = propose(d, day, parseReceipt("FILET POULET @,508 KG 39,90").lines[0]);
  assert.equal(l.confidence, "review");
  assert.equal(l.size, 0);
  const paid = run(d, action),
    lot = paid.inventory[0];
  const move = { type: "moveStock" as const, id: lot.id, quantity: 200, location: "Freezer" };
  const moved = run(paid, move);
  assert.equal(moved.inventory.find((i) => i.id === lot.id)?.quantity, 300);
  assert.equal(moved.inventory.find((i) => i.location === "Freezer")?.quantity, 200);
  assert.deepEqual(moved.purchases, paid.purchases);
  assert.throws(() => run(moved, { ...move, quantity: 301 }), /exceeds/);
});
test("same totals for different products need explicit review, not a hard block", () => {
  const single = {
    ...receipt,
    number: "",
    lines: [receipt.lines[0]],
    fees: 0,
    discount: 0,
    total: 3990,
  };
  const paid = run(d, { ...action, receipt: single });
  const other = {
    ...single,
    id: crypto.randomUUID(),
    lines: [{ ...receipt.lines[1], amount: 3990, discount: 0 }],
  };
  const match = collision(paid, other);
  assert.ok(match.possible && !match.exact);
  assert.throws(() => run(paid, { ...action, receipt: other }), /duplicate/);
  assert.equal(run(paid, { ...action, receipt: other, distinct: true }).purchases.length, 2);
});
test("draft survives plan removal, incomplete weights cannot be confirmed", () => {
  const saved = run(d, { type: "draft", receipt });
  const changed = run(saved, { type: "removeImport", id: d.imports[0].id, scope: "plan" });
  const item = changed.receipts[0].content.lines[0];
  assert.equal(item.shoppingId, null);
  assert.equal(item.reviewed, false);
  const invalid = structuredClone(receipt);
  invalid.lines[0].size = 0;
  assert.equal(run(d, { type: "draft", receipt: invalid }).receipts.length, 1);
  assert.throws(() => run(d, { ...action, receipt: invalid }), /size/);
});
test("price conflicts and unknown weights require review and loyalty summaries are ignored", () => {
  const [line] = parseReceipt("FILET POULET 0,900 KG X 79,80 39,90").lines;
  assert.equal(propose(d, day, line).confidence, "review");
  assert.equal(propose(d, day, parseReceipt("FILET POULET 39,90").lines[0]).confidence, "review");
  assert.equal(parseReceipt("RIZ 20,00\nTOTAL 20,00\nREMISE FIDELITE 4,00").lines[0].discount, 0);
});
