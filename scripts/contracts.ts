import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { plan10, plan11, feedback, feedback11 } from "../lib/contract";
import { sample, demo } from "../lib/sample";
import { report, report11 } from "../lib/export";
import { blankLine, newReceipt } from "../lib/parser";
import { run } from "../lib/actions";
mkdirSync("schemas", { recursive: true });
const write = (name: string, data: unknown) =>
  writeFileSync("schemas/" + name + ".json", JSON.stringify(data, null, 2) + "\n");
for (const [key, schema] of Object.entries({ import: plan10, export: feedback }))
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

for (const [key, schema] of Object.entries({ import: plan11, export: feedback11 }))
  write(key + "-1.1.schema", z.toJSONSchema(schema, { io: "input" }));
const mealRef = { date: "2027-03-08", mealType: "lunch", recipeId: "rice-bowl" };
const plan = plan11.parse({
  ...sample(day),
  schemaVersion: "1.1",
  meals: [...sample(day).meals, { ...mealRef, servings: 1 }],
  postShoppingPlan: {
    shoppingDate: day,
    summary: "Organize the groceries and label portions for the week.",
    sourceUrls: [],
    storageGuidance: [
      {
        productId: "chicken",
        priority: "high",
        location: "mixed",
        instructions: ["Follow the package instructions for storage."],
        portions: [
          {
            id: "lunch-one",
            quantity: 150,
            unit: "g",
            location: "refrigerator",
            mealRef: { ...mealRef, date: day },
          },
          { id: "lunch-two", quantity: 0.15, unit: "kg", location: "freezer", mealRef },
        ],
      },
    ],
    tasks: [
      {
        id: "portion",
        phase: "prep",
        title: "Label chicken portions",
        scheduledDate: day,
        timeOfDay: "after-shopping",
        priority: "high",
        estimatedMinutes: 5,
        productIds: ["chicken"],
        mealRefs: [mealRef],
        instructions: ["Label each portion with its planned meal and date."],
      },
      {
        id: "thaw",
        phase: "thaw",
        title: "Check Monday’s chicken portion",
        scheduledDate: "2027-03-07",
        timeOfDay: "evening",
        priority: "normal",
        estimatedMinutes: 2,
        productIds: ["chicken"],
        mealRefs: [mealRef],
        instructions: ["Check the thawing instructions on the package."],
      },
    ],
  },
});
write("example-import-1.1", plan);
d = run(d, { type: "import", plan, filename: "example.json" });
d = run(d, {
  type: "confirmReceipt",
  receipt: {
    ...newReceipt(day, "Example Market", day),
    number: "EXAMPLE-1",
    total: 3990,
    lines: [
      {
        ...blankLine(),
        description: "FILET POULET",
        amount: 3990,
        unit: "g",
        size: 500,
        productId: "chicken",
        shoppingId: day + ":chicken",
        reviewed: true,
      },
    ],
  },
  distinct: false,
});
d = run(d, { type: "task", task: "portion", week: day, done: true });
d.prep_events[0].at = "2027-03-06T12:00:00Z";
write("example-export-1.1", report11(d, day));
