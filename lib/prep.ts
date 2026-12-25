import type { DB } from "./model";
import { scale, type Task } from "./contract";

export function preparationFor(d: DB, week: string) {
  const latest = d.imports
    .filter((i) => i.week === week)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]?.content;
  return latest?.schemaVersion === "1.1" ? latest.postShoppingPlan : undefined;
}
export function taskState(d: DB, week: string, t: Task) {
  const event = d.prep_events
    .filter((e) => e.week === week && e.task === t.id)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const review = t.productIds.flatMap((id) => {
    const i = d.shopping.find((s) => s.week === week && s.productId === id && !s.unplanned);
    const name = d.products.find((p) => p.id === id)?.name ?? id;
    if (i?.state === "purchased" && !i.substitute) {
      const portions = preparationFor(d, week)?.storageGuidance.find(
        (g) => g.productId === id,
      )?.portions;
      if (!portions?.length) return [];
      const [factor, unit] = scale(portions[0].unit);
      const required = portions.reduce((n, p) => n + p.quantity * scale(p.unit)[0], 0);
      const purchased = d.purchases
        .filter(
          (p) =>
            p.productId === id &&
            scale(p.packageUnit)[1] === unit &&
            d.trips.some((t) => t.week === week && p.trip === t.id),
        )
        .reduce((n, p) => n + p.packages * p.packageQuantity * scale(p.packageUnit)[0], 0);
      return purchased + 1e-10 < required
        ? [
            name +
              " needs " +
              Number((required / factor).toFixed(6)) +
              " " +
              portions[0].unit +
              " for planned portions",
          ]
        : [];
    }
    return [name + (i?.substitute ? " substituted" : " not purchased")];
  });
  return { completed: event?.done ? event.at : null, review };
}
export function setTask(d: DB, week: string, id: string, done: boolean) {
  const t = preparationFor(d, week)?.tasks.find((v) => v.id === id);
  if (!t) throw Error("Preparation task no longer available");
  const prev = taskState(d, week, t);
  if (!!prev.completed === done) return;
  const last = d.prep_events
    .filter((e) => e.week === week && e.task === id)
    .map((e) => Date.parse(e.at));
  d.prep_events.push({
    id: crypto.randomUUID(),
    week,
    task: id,
    done,
    at: new Date(Math.max(Date.now(), ...last.map((x) => x + 1))).toISOString(),
  });
}
