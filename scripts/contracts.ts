import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { plan, feedback } from "../lib/contract";
import { sample, demo } from "../lib/sample";
import { report } from "../lib/export";
import { run } from "../lib/actions";
mkdirSync("schemas", { recursive: true });
const write = (name: string, data: unknown) =>
  writeFileSync("schemas/" + name + ".json", JSON.stringify(data, null, 2) + "\n");
for (const [key, schema] of Object.entries({ import: plan, export: feedback }))
  write(key + "-1.0.schema", z.toJSONSchema(schema, { io: "input" }));
const day = "2027-03-06";
write("example-import", sample(day));
let d = demo(day);
d = run(d, {
  type: "cart",
  id: d.shopping[0].id,
  state: "checked",
  price: 2700,
  packages: 1,
  substitute: null,
});
d = run(d, { type: "checkout", date: day, week: day, store: "Example store" });
write("example-export", report(d, day));
