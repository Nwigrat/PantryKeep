import type { DB } from "./model";
export function diff(before: DB, after: DB) {
  const changes: Record<string, unknown[]> = {},
    removed: Record<string, string[]> = {};
  for (const key of Object.keys(before) as (keyof DB)[]) {
    const rows = new Map(before[key].map((r) => [r.id, JSON.stringify(r)]));
    for (const r of after[key]) {
      if (rows.get(r.id) !== JSON.stringify(r)) (changes[key] ??= []).push(r);
      rows.delete(r.id);
    }
    if (rows.size) removed[key] = [...rows.keys()];
  }
  return { changes, removed };
}
export function clean(data: DB) {
  // Optional recipe fields come back as SQL NULL. Restore the import representation.
  for (const r of [...data.recipes, ...data.ingredients])
    for (const [key, v] of Object.entries(r)) if (v === null) Reflect.deleteProperty(r, key);
  data.receipts ??= [];
  data.prep_events ??= [];
  for (const p of data.profiles) p.timezone ??= "Africa/Casablanca";
  return data;
}
