import {
  categories,
  command,
  periodFor,
  packageFor,
  find,
  replace,
  weekly,
  dueList,
  scale,
  normalized,
  type DB,
  type Entity,
  type Command,
} from "./model";
import { between, today } from "./dates";
import { cents, type Plan } from "./contract";
import { draft, confirmReceipt, type Actual } from "./receipts";
import { setTask } from "./prep";
import { sum } from "./contract";
const uid = () => crypto.randomUUID();
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
function saveBudget(d: DB, a: Extract<Command, { type: "budget" }>) {
  const period = periodFor(d, a.start);
  const existing = d.cycles.find((c) => c.start === a.start);
  check(existing || period.start === a.start, "Select the first day of the cycle");
  const end = existing?.end ?? period.end;
  check(
    !d.cycles.some((c) => c.start !== a.start && a.start <= c.end && end >= c.start),
    "This cycle overlaps a saved cycle",
  );
  replace(d.cycles, { id: a.start, start: a.start, end, opening: a.opening });
  for (const row of a.allocations) {
    find(d.categories, row.category);
    replace(d.allocations, { ...row, id: a.start + ":" + row.category, cycle: a.start });
  }
}
function saveWeek(d: DB, w: Entity<"weeks">) {
  check(
    w.end >= w.start && Date.parse(w.end) - Date.parse(w.start) <= 30 * 86400000,
    "Choose 1–31 consecutive days",
  );
  check(
    !d.weeks.some((v) => v.id !== w.id && w.start <= v.end && w.end >= v.start),
    "Dates overlap another plan. Reuse its weekId to update it.",
  );
  check(
    !d.meals.some((m) => m.week === w.id && m.modified && !between(m.date, w.start, w.end)),
    "Updated dates would exclude an edited meal",
  );
  replace(d.weeks, w);
}
export function importHistory(d: DB) {
  const groups = new Map<string, Entity<"imports">[]>();
  for (const entry of [...d.imports].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const group = groups.get(entry.week);
    if (group) group.push(entry);
    else groups.set(entry.week, [entry]);
  }
  return groups;
}
export function samePlan(d: DB, p: Plan) {
  const last = importHistory(d).get(p.weekId)?.[0];
  const canonical = (value: unknown) =>
    JSON.stringify(value, (_, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
        : v,
    );
  return !!last && canonical(last.content) === canonical(p);
}
// The confirmation dialog and the server use the same removal rules.
export function importRemoval(d: DB, id: string) {
  const entry = find(d.imports, id);
  const versions = importHistory(d).get(entry.week)!;
  if (versions[0].id !== id) return { scope: "revision" as const, entry };
  const week = find(d.weeks, entry.week);
  const meals = d.meals.filter((m) => m.week === week.id);
  const items = d.shopping.filter((i) => i.week === week.id);
  const mealIds = new Set(
    meals
      .filter((m) => !m.modified && m.status === "planned" && !m.consumed && !m.notes)
      .map((m) => m.id),
  );
  const itemIds = new Set(
    items
      .filter((i) => !i.unplanned && i.state === "open" && i.price === null && !i.substitute)
      .map((i) => i.id),
  );
  const p = entry.content;
  const keepWeek =
    d.receipts.some((r) => r.week === week.id) ||
    d.prep_events.some((e) => e.week === week.id) ||
    meals.length !== mealIds.size ||
    items.length !== itemIds.size ||
    d.trips.some((t) => t.week === week.id) ||
    week.groceries !== cents(p.budget.groceries) ||
    week.personal !== cents(p.budget.personalSpending) ||
    week.store !== p.store;
  return { scope: "plan" as const, entry, versions, mealIds, itemIds, keepWeek };
}
function removeImport(d: DB, action: Extract<Command, { type: "removeImport" }>) {
  const info = importRemoval(d, action.id);
  check(info.scope === action.scope, "The plan has changed. Review import history again.");
  if (info.scope === "revision") {
    d.imports = d.imports.filter((i) => i.id !== action.id);
    return;
  }
  const week = info.entry.week;
  d.imports = d.imports.filter((i) => i.week !== week);
  d.meals = d.meals.filter((m) => !info.mealIds.has(m.id));
  d.shopping = d.shopping.filter((i) => !info.itemIds.has(i.id));
  d.estimates = d.estimates.filter((e) => e.week !== week || !info.itemIds.has(e.id));
  if (!info.keepWeek) d.weeks = d.weeks.filter((w) => w.id !== week);
}
function loadPlan(d: DB, p: Plan, filename: string) {
  const week = p.weekId;
  check(!samePlan(d, p), "This exact plan is already imported");
  const checked = p.priceCheckedDate ?? null;
  saveWeek(d, {
    id: week,
    start: p.startDate,
    end: p.endDate,
    store: p.store,
    groceries: cents(p.budget.groceries),
    personal: cents(p.budget.personalSpending),
    checked,
  });
  for (const s of p.shoppingList) {
    const old = d.products.find((x) => x.id === s.productId);
    replace(d.products, {
      id: s.productId,
      store: p.store,
      name: s.name,
      category: s.category,
      barcode: s.barcode ?? old?.barcode ?? "",
      aliases: Array.from(new Set([...(old?.aliases ?? []), ...(s.aliases ?? [])])),
      brand: s.brand ?? old?.brand ?? "",
      packageQuantity: s.packageQuantity,
      packageUnit: s.packageUnit,
    });
  }
  for (const { ingredients, ...r } of p.recipes) {
    replace(d.recipes, r);
    d.ingredients = d.ingredients.filter((i) => i.recipeId !== r.id);
    ingredients.forEach((i, position) => {
      if (!d.products.some((x) => x.id === i.productId))
        d.products.push({
          id: i.productId,
          name: i.name,
          category: "Other",
          barcode: "",
          aliases: [],
          brand: "",
          packageQuantity: 1,
          packageUnit: i.unit,
          store: p.store,
        });
      d.ingredients.push({ ...i, id: r.id + ":" + position, recipeId: r.id, position });
    });
  }
  d.meals = d.meals.filter((m) => m.week !== week || m.modified);
  for (const m of p.meals) {
    const id = week + ":" + (m.entryId ?? m.date + ":" + m.mealType);
    if (!d.meals.some((row) => row.id === id))
      d.meals.push({
        id,
        week,
        date: m.date,
        recipeId: m.recipeId,
        mealType: m.mealType,
        servings: m.servings,
        originalRecipeId: m.recipeId,
        modified: false,
        status: "planned",
        consumed: false,
        notes: "",
      });
  }
  d.shopping = d.shopping.filter(
    (i) =>
      i.week !== week ||
      i.unplanned ||
      i.state !== "open" ||
      i.price !== null ||
      i.substitute ||
      p.shoppingList.some((s) => s.productId === i.productId),
  );
  d.estimates = d.estimates.filter((e) => d.shopping.some((i) => i.id === e.id));
  for (const s of p.shoppingList) {
    const id = week + ":" + s.productId;
    const prev = d.shopping.find((i) => i.id === id);
    if (prev?.state === "purchased" || prev?.state === "checked") continue;
    if (!prev || (prev.state === "open" && prev.price === null && !prev.substitute))
      replace(d.shopping, {
        id,
        week,
        productId: s.productId,
        state: "open",
        packages: s.packagesRequired,
        price: null,
        substitute: null,
        unplanned: false,
      });
    replace(d.estimates, { id, week, productId: s.productId, checked, estimate: s });
  }
  // Keep revision order stable even for two writes in the same millisecond.
  const previous = importHistory(d).get(week)?.[0];
  const at = new Date(
    Math.max(Date.now(), previous ? Date.parse(previous.at) + 1 : 0),
  ).toISOString();
  d.imports.push({ id: uid(), at, filename, week, content: p });
}
export function deductions(d: DB, recipeId: string, servings: number) {
  const r = find(d.recipes, recipeId);
  const lots = d.inventory
    .map((i) => ({ ...i }))
    .sort(
      (a, b) =>
        (a.expiry ?? "9999").localeCompare(b.expiry ?? "9999") ||
        a.purchased.localeCompare(b.purchased),
    );
  const out: { stock: string; quantity: number }[] = [];
  for (const i of d.ingredients.filter((i) => i.recipeId === r.id)) {
    const [factor, unit] = scale(i.unit);
    let need = ((i.quantity * servings) / r.servings) * factor;
    for (const lot of lots.filter(
      (l) => l.productId === i.productId && scale(l.unit)[1] === unit,
    )) {
      const multiplier = scale(lot.unit)[0];
      const quantity = Math.min(lot.quantity, need / multiplier);
      if (quantity > 1e-10) {
        out.push({ stock: lot.id, quantity });
        lot.quantity -= quantity;
        need -= quantity * multiplier;
      }
    }
  }
  return out;
}
function checkout(d: DB, a: Extract<Command, { type: "checkout" }>, actuals?: Map<string, Actual>) {
  const w = find(d.weeks, a.week);
  const info = weekly(d, w),
    estimate = info.estimate;
  const cart = actuals ? info.cart.filter((i) => actuals.has(i.id)) : info.cart;
  const actual = actuals ? sum(cart.map((i) => actuals.get(i.id)!.total)) : info.actual;
  check(
    cart.length && cart.every((i) => i.price !== null),
    "Check at least one item and enter each actual price",
  );
  check(actual <= 99999999999, "Trip total exceeds the supported range");
  const trip = { id: uid(), date: a.date, store: a.store, week: w.id, expense: a.expense ?? uid() };
  if (a.expense) {
    const e = find(d.expenses, a.expense);
    check(
      e.category === "groceries" &&
        e.amount === actual &&
        e.date === a.date &&
        !d.trips.some((t) => t.expense === e.id),
      "Choose an unlinked grocery expense matching this date and total",
    );
  } else
    d.expenses.push({
      id: trip.expense,
      category: "groceries",
      name: a.store,
      amount: actual,
      date: a.date,
      occurrence: null,
    });
  d.trips.push(trip);
  for (const s of cart) {
    const productId = s.substitute ?? s.productId;
    const receipt = actuals?.get(s.id);
    const p = receipt
      ? { ...packageFor(d, s), packageQuantity: receipt.line.size, packageUnit: receipt.line.unit }
      : packageFor(d, s);
    const line = uid(),
      price = s.price!,
      stock = uid(),
      quantity = s.packages * p.packageQuantity;
    const est = estimate(s);
    d.purchases.push({
      id: line,
      trip: trip.id,
      shopping: s.id,
      productId,
      name: p.name,
      packages: s.packages,
      packageQuantity: p.packageQuantity,
      packageUnit: p.packageUnit,
      price,
      total: receipt?.total ?? s.packages * price,
      estimate: est ? cents(est.estimatedPricePerPackage) * s.packages : null,
      ...normalized(
        receipt?.total ?? price,
        p.packageQuantity,
        p.packageUnit,
        receipt ? s.packages : 1,
      ),
    });
    d.inventory.push({
      id: stock,
      productId,
      unit: p.packageUnit,
      quantity,
      location: "Pantry",
      purchased: a.date,
      expiry: null,
    });
    d.movements.push({
      id: uid(),
      stock,
      meal: null,
      purchase: line,
      delta: quantity,
      date: a.date,
      reason: "Purchased",
    });
    s.state = "purchased";
  }
  return trip.id;
}
export function run(current: DB, input: Command): DB {
  const a = command.parse(input);
  const d = structuredClone(current);
  if (!d.profiles.length) {
    check(a.type === "settings", "Complete setup first");
    d.categories = structuredClone(categories);
  }
  switch (a.type) {
    case "settings": {
      const first = !d.profiles.length;
      d.profiles = [{ ...a.profile, id: "me" }];
      if (a.budget) saveBudget(d, { ...a.budget, type: "budget" });
      if (first && a.reserved) {
        const goal = uid();
        d.goals.push({
          id: goal,
          name: "Savings",
          target: a.reserved,
          due: a.budget?.start ?? today(),
        });
        d.transfers.push({
          id: uid(),
          goal,
          amount: a.reserved,
          date: a.budget?.start ?? today(),
          excluded: true,
          occurrence: null,
        });
      }
      break;
    }
    case "budget":
      saveBudget(d, a);
      break;
    case "category": {
      if (a.id) find(d.categories, a.id);
      check(
        !d.categories.some(
          (c) => c.id !== a.id && !c.archived && c.name.toLowerCase() === a.name.toLowerCase(),
        ),
        "Category already exists",
      );
      if (a.archived)
        check(
          !["groceries", "personal-spending", "fuel", "emergency-buffer"].includes(a.id ?? ""),
          "Dashboard categories can be renamed",
        );
      if (a.archived)
        check(
          !d.recurring.some((r) => r.category === a.id && r.active),
          "Stop related recurring expenses first",
        );
      replace(d.categories, { id: a.id ?? uid(), name: a.name, archived: a.archived });
      break;
    }
    case "expense":
      check(!find(d.categories, a.category).archived, "Category deleted");
      d.expenses.push({
        id: uid(),
        name: a.name,
        date: a.date,
        category: a.category,
        amount: a.amount,
        occurrence: null,
      });
      break;
    case "goal":
      d.goals.push({ id: uid(), target: a.target, name: a.name, due: a.due });
      break;
    case "transfer": {
      find(d.goals, a.goal);
      check(
        !a.withdraw ||
          d.transfers.filter((t) => t.goal === a.goal).reduce((s, t) => s + t.amount, 0) >=
            a.amount,
        "Withdrawal exceeds savings",
      );
      d.transfers.push({
        id: uid(),
        amount: a.withdraw ? -a.amount : a.amount,
        goal: a.goal,
        date: a.date,
        excluded: a.excluded,
        occurrence: null,
      });
      break;
    }
    case "recurring": {
      check(!!a.goal !== !!a.category, "Choose a savings goal or category");
      if (a.goal) find(d.goals, a.goal);
      if (a.category) find(d.categories, a.category);
      d.recurring.push({
        id: uid(),
        name: a.name,
        start: a.start,
        day: a.day,
        category: a.category,
        goal: a.goal,
        amount: a.amount,
        excluded: a.excluded,
        active: true,
      });
      break;
    }
    case "stop":
      find(d.recurring, a.id).active = false;
      break;
    case "pay": {
      const r = dueList(d, a.due, a.due).find((v) => v.rule.id === a.id)?.rule;
      check(r, "Already paid or not due");
      const payment = { id: uid(), amount: r.amount, date: a.date, occurrence: r.id + ":" + a.due };
      if (r.goal) d.transfers.push({ ...payment, goal: r.goal, excluded: r.excluded });
      else d.expenses.push({ ...payment, name: r.name, category: r.category! });
      break;
    }
    case "week": {
      const old = d.weeks.find((w) => w.start === a.start);
      saveWeek(d, {
        id: old?.id ?? a.start,
        start: a.start,
        end: a.end,
        store: a.store,
        groceries: a.groceries,
        personal: a.personal,
        checked: old?.checked ?? null,
      });
      break;
    }
    case "task":
      setTask(d, a.week, a.task, a.done);
      break;
    case "draft":
      draft(d, a.receipt);
      break;
    case "discard":
      check(!find(d.receipts, a.id).confirmed, "A confirmed receipt cannot be discarded");
      d.receipts = d.receipts.filter((r) => r.id !== a.id);
      break;
    case "confirmReceipt":
      confirmReceipt(d, a, checkout);
      break;
    case "import":
      loadPlan(d, a.plan, a.filename);
      break;
    case "removeImport":
      removeImport(d, a);
      break;
    case "meal": {
      const m = find(d.meals, a.id),
        w = find(d.weeks, m.week);
      check(between(a.date, w.start, w.end), "Date outside week");
      find(d.recipes, a.recipeId);
      check(
        !m.consumed || (a.recipeId === m.recipeId && a.servings === m.servings),
        "Servings and recipe are locked after a pantry deduction.",
      );
      if (a.status === "completed" && a.deduct && !m.consumed) {
        for (const part of deductions(d, a.recipeId, a.servings)) {
          const lot = find(d.inventory, part.stock);
          lot.quantity = Math.max(0, Number((lot.quantity - part.quantity).toFixed(9)));
          d.movements.push({
            id: uid(),
            stock: part.stock,
            meal: m.id,
            purchase: null,
            delta: -part.quantity,
            date: today(d.profiles[0].timezone),
            reason: "Meal completed",
          });
        }
        m.consumed = true;
      }
      Object.assign(m, {
        modified: true,
        date: a.date,
        recipeId: a.recipeId,
        servings: a.servings,
        status: a.status === "planned" && a.recipeId !== m.originalRecipeId ? "replaced" : a.status,
        notes: a.notes,
      });
      break;
    }
    case "review": {
      find(d.recipes, a.recipeId);
      if (a.rating)
        check(
          d.meals.some((m) => m.recipeId === a.recipeId && m.status === "completed") ||
            d.reviews.some((r) => r.recipeId === a.recipeId && r.rating === a.rating),
          "Complete this recipe before rating it",
        );
      replace(d.reviews, {
        id: a.recipeId,
        recipeId: a.recipeId,
        notes: a.notes,
        rating: a.rating,
        favorite: a.favorite,
      });
      break;
    }
    case "product":
      find(d.products, a.product.id);
      replace(d.products, a.product);
      break;
    case "add": {
      find(d.weeks, a.week);
      if (!d.products.some((p) => p.id === a.product.id)) d.products.push(a.product);
      d.shopping.push({
        id: uid(),
        week: a.week,
        productId: a.product.id,
        state: "open",
        packages: a.packages,
        price: null,
        substitute: null,
        unplanned: true,
      });
      break;
    }
    case "cart": {
      const s = find(d.shopping, a.id);
      check(s.state !== "purchased", "Already purchased");
      if (a.substitute && !d.products.some((p) => p.id === a.substitute!.id))
        d.products.push(a.substitute);
      Object.assign(s, {
        state: a.state,
        packages: a.packages,
        price: a.price,
        substitute: a.substitute?.id ?? null,
      });
      break;
    }
    case "checkout":
      checkout(d, a);
      break;
    case "moveStock": {
      const from = find(d.inventory, a.id);
      check(from.location !== a.location, "Select another storage location");
      check(a.quantity <= from.quantity, "Quantity exceeds available stock");
      const left = Number((from.quantity - a.quantity).toFixed(9));
      check(Math.abs(left + a.quantity - from.quantity) < 1e-9, "Unsupported precision");
      const to = { ...from, id: uid(), quantity: a.quantity, location: a.location };
      from.quantity = left;
      d.inventory.push(to);
      const date = today(d.profiles[0].timezone);
      for (const [stock, delta] of [
        [from.id, -a.quantity],
        [to.id, a.quantity],
      ] as const)
        d.movements.push({
          id: uid(),
          stock,
          delta,
          date,
          purchase: null,
          meal: null,
          reason: from.location + " → " + to.location,
        });
      break;
    }
    case "stock": {
      if (a.product && !d.products.some((p) => p.id === a.product?.id)) d.products.push(a.product);
      find(d.products, a.productId);
      const old = a.id ? find(d.inventory, a.id) : null;
      check(
        !old || (old.productId === a.productId && old.unit === a.unit),
        "Cannot change a lot’s product or unit",
      );
      const id = a.id ?? uid();
      const delta = a.quantity - (old?.quantity ?? 0);
      replace(d.inventory, {
        id,
        productId: a.productId,
        unit: a.unit,
        location: a.location,
        quantity: a.quantity,
        purchased: a.purchased,
        expiry: a.expiry,
      });
      if (delta)
        d.movements.push({
          id: uid(),
          stock: id,
          meal: null,
          purchase: null,
          delta,
          date: today(d.profiles[0].timezone),
          reason: "Stock count",
        });
      break;
    }
  }
  // Keep drafts editable if an import changes, or checkout uses their planned items.
  for (const r of d.receipts) {
    if (r.confirmed) continue;
    for (const l of r.content.lines) {
      if (
        l.shoppingId &&
        !d.shopping.some(
          (i) => i.id === l.shoppingId && i.week === r.week && i.state !== "purchased",
        )
      ) {
        l.shoppingId = null;
        l.confidence = "review";
        l.reviewed = false;
      }
    }
  }
  return d;
}
