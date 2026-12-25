import { useState } from "react";
import { Download, Upload, Trash2 } from "lucide-react";
import {
  Amount,
  Button,
  Card,
  Check,
  Field,
  Form,
  Select,
  Sheet,
  Title,
  WeekNav,
  useApp,
  usePeriod,
  money,
  cash,
  val,
  type Modal,
} from "./shared";
import { categories, defaults, find, summary, weekly, type Entity } from "@/lib/model";
import { cycle, fmt } from "@/lib/dates";
import { plan, cents, sum, type Plan } from "@/lib/contract";
import { samePlan, importHistory, importRemoval } from "@/lib/actions";
import { expenseCSV, purchaseCSV, report, report11 } from "@/lib/export";

export function Allocations({ date }: { date: string }) {
  const { d } = useApp(),
    s = summary(d, date);
  return (
    <>
      <Amount title="Opening spending balance (MAD)" name="opening" n={s.opening || undefined} />
      <h3>Category budgets · MAD</h3>
      <div className="pair">
        {(d.categories.length ? d.categories : categories)
          .filter((c) => !c.archived)
          .map((c) => (
            <Amount
              key={c.id}
              name={"cat-" + c.id}
              title={c.name}
              n={s.breakdown.find((x) => x.id === c.id)?.budget || undefined}
              optional
            />
          ))}
      </div>
    </>
  );
}
export function readBudget(f: FormData, start: string) {
  return {
    start,
    opening: cash(f, "opening"),
    allocations: Array.from(f.keys())
      .filter((k) => k.startsWith("cat-"))
      .map((k) => ({ category: k.slice(4), amount: cash(f, k) })),
  };
}
export function Settings() {
  const { d, day, save } = useApp(),
    first = !d.profiles.length,
    p = d.profiles[0] ?? defaults;
  const [start, set] = useState(p.day),
    [date, setDate] = useState(day),
    period = cycle(date, start);
  return (
    <Card cls="narrow">
      <Title>{first ? "Set up your household" : "Household preferences"}</Title>
      <Form
        submit={first ? "Start planning" : "Save settings"}
        send={(f) =>
          save({
            type: "settings",
            profile: {
              name: val(f, "name"),
              timezone: val(f, "timezone"),
              day: start,
              store: val(f, "store"),
              shoppingDay: +val(f, "shoppingDay"),
              servings: +val(f, "servings"),
              diet: val(f, "diet"),
              rollover: f.has("rollover"),
              theme: val(f, "theme") as typeof p.theme,
            },
            ...(first
              ? { budget: readBudget(f, period.start), reserved: cash(f, "reserved") }
              : {}),
          })
        }
      >
        <Field title="First name" name="name" defaultValue={p.name} />
        <Field title="Default supermarket" name="store" defaultValue={p.store} />
        <div className="pair">
          <Select title="Shopping day" name="shoppingDay" defaultValue={p.shoppingDay}>
            {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
              (v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ),
            )}
          </Select>
          <Field
            title="Default servings"
            name="servings"
            type="number"
            defaultValue={p.servings}
            min="1"
          />
        </div>
        <Field title="Dietary preferences" name="diet" defaultValue={p.diet} required={false} />
        <div className="pair">
          <Select title="Cycle start day" value={start} onChange={(e) => set(+e.target.value)}>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </Select>
          <Select title="Appearance" name="theme" defaultValue={p.theme}>
            {["system", "light", "dark"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </div>
        <Field title="Time zone" name="timezone" defaultValue={p.timezone ?? "Africa/Casablanca"} />
        <p>MAD • English</p>
        <Check
          title="Carry unused personal allowance into the next week"
          name="rollover"
          defaultChecked={p.rollover}
        />
        {first ? (
          <>
            <Field
              title="Date in your first financial cycle"
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
            <h3>
              {period.start} – {period.end}
            </h3>
            <p>
              Enter spendable funds after any bills and savings already paid. Leave those bills out
              of expenses.
            </p>
            <Allocations date={date} />
            <Amount title="Savings already set aside (MAD)" name="reserved" optional />
          </>
        ) : (
          <p>
            Changes to cycle dates apply to new cycles. Existing budgets and payments stay in their
            original periods.
          </p>
        )}
      </Form>
    </Card>
  );
}
export function WeekDialog({ modal }: { modal: Modal }) {
  const { d, save, setWeek } = useApp(),
    { start, end } = usePeriod(),
    w = modal.id ? find(d.weeks, modal.id) : null;
  return (
    <Sheet title="Weekly allowances">
      <Form
        send={async (f) => {
          if (
            await save({
              type: "week",
              start: val(f, "start"),
              end: val(f, "end"),
              groceries: cash(f, "groceries"),
              personal: cash(f, "personal"),
              store: val(f, "store"),
            })
          )
            setWeek(val(f, "start"));
        }}
      >
        <div className="pair">
          <Field title="Start" type="date" name="start" defaultValue={start} readOnly={!!w} />
          <Field title="End" type="date" name="end" defaultValue={end} readOnly={!!w} />
        </div>
        <Field title="Supermarket" name="store" defaultValue={w?.store ?? d.profiles[0].store} />
        <Amount title="Groceries (MAD)" name="groceries" n={w?.groceries} />
        <Amount title="Personal spending (MAD)" name="personal" n={w?.personal} />
      </Form>
    </Sheet>
  );
}
function download(filename: string, data: unknown) {
  const csv = filename.endsWith(".csv");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv ? String(data) : JSON.stringify(data, null, 2)], {
      type: csv ? "text/csv" : "application/json",
    }),
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function ImportFile({ entry, archived = false }: { entry: Entity<"imports">; archived?: boolean }) {
  const { open, busy } = useApp();
  return (
    <div className="line">
      <strong>{entry.filename}</strong>
      <small>
        {entry.content.startDate} – {entry.content.endDate}
      </small>
      <small>
        Imported {new Date(entry.at).toLocaleString("en-GB", { timeZone: "Africa/Casablanca" })}
      </small>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            download(
              entry.filename.toLowerCase().endsWith(".json")
                ? entry.filename
                : entry.filename + ".json",
              entry.content,
            )
          }
        >
          <Download />
          Download JSON
        </Button>
        <Button
          disabled={busy}
          size="sm"
          variant="ghost"
          className="red"
          onClick={() => open("removeImport", entry.id)}
        >
          <Trash2 />
          {archived ? "Remove version" : "Remove plan"}
        </Button>
      </div>
    </div>
  );
}
export function RemoveImportDialog({ id }: { id: string }) {
  const { d, close, save, busy } = useApp();
  const info = importRemoval(d, id);
  const { entry } = info;
  return (
    <Sheet title={info.scope === "plan" ? "Remove weekly plan?" : "Remove previous version?"}>
      <div className="stack">
        <div>
          <strong>{entry.filename}</strong>
          <small>
            {entry.content.startDate} – {entry.content.endDate}
          </small>
        </div>
        {info.scope === "revision" ? (
          <p>Only this saved JSON version will be deleted. Your current plan stays as it is.</p>
        ) : (
          <>
            <p>
              This permanently removes{" "}
              {info.versions.length === 1
                ? "the saved JSON file"
                : "all " + info.versions.length + " saved JSON versions for this week"}{" "}
              and clears the following entries.
            </p>
            <div>
              <div className="row line">
                Unedited meals <b>{info.mealIds.size}</b>
              </div>
              <div className="row line">
                Untouched shopping items <b>{info.itemIds.size}</b>
              </div>
            </div>
            <p>
              Recipes, products, edited meals, cart changes, purchases, expenses and pantry history
              stay saved.
            </p>
            {info.keepWeek ? (
              <p>
                We’ll keep the week and its limits for your existing activity or changes. Use{" "}
                <strong>weekId {entry.week}</strong> when importing a replacement.
              </p>
            ) : (
              <p>
                The weekly limits will also be removed. You can reuse these dates for another plan.
              </p>
            )}
          </>
        )}
        <div className="pair">
          <Button disabled={busy} variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            variant="destructive"
            onClick={() =>
              save(
                { type: "removeImport", id, scope: info.scope },
                info.scope === "plan"
                  ? "Plan removed. You can import a new file."
                  : "Previous version removed",
              )
            }
          >
            {busy ? "Removing…" : info.scope === "plan" ? "Remove plan" : "Remove version"}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
export function Exchange() {
  const { d, save, busy, setWeek, notify, go } = useApp(),
    { w } = usePeriod();
  const [file, choose] = useState<{ plan: Plan; name: string }>(),
    [errors, show] = useState<string[]>([]);
  const p = file?.plan,
    existing = p && d.weeks.some((w) => w.id === p.weekId),
    duplicate = p && samePlan(d, p),
    total = p ? sum(p.shoppingList.map((s) => cents(s.estimatedTotal))) : 0;
  return (
    <div className="split align-start">
      <div className="stack">
        <Card>
          <Title>
            <Upload />
            Import weekly plan
          </Title>
          <div className="stack">
            <p>Choose a version 1.0 or 1.1 JSON file up to 1 MB. Review the plan before saving.</p>
            <input
              aria-label="Weekly plan JSON"
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                choose(undefined);
                show([]);
                if (!f) return;
                try {
                  if (f.size > 1000000) throw Error("File exceeds 1 MB");
                  const v = plan.safeParse(JSON.parse(await f.text()));
                  if (!v.success)
                    show(
                      v.error.issues.slice(0, 10).map((i) => i.path.join(".") + " • " + i.message),
                    );
                  else choose({ plan: v.data, name: f.name });
                } catch (e) {
                  show([(e as Error).message]);
                }
              }}
            />
            {errors.map((s, i) => (
              <p className="red" key={i}>
                {s}
              </p>
            ))}

            {file && p && (
              <>
                <h3>
                  {p.startDate} – {p.endDate}
                </h3>
                <p>
                  {p.store} • {p.meals.length} meals • {p.recipes.length} recipes
                </p>
                <div>
                  {p.shoppingList.map((s) => (
                    <div className="row line" key={s.productId}>
                      <span>
                        {s.packagesRequired} × {s.name}
                      </span>
                      {money(cents(s.estimatedTotal))}
                    </div>
                  ))}
                </div>
                {p.schemaVersion === "1.1" && (
                  <p>
                    {p.postShoppingPlan.tasks.length} preparation tasks •{" "}
                    {p.postShoppingPlan.storageGuidance.length} storage guides
                  </p>
                )}
                <strong>Estimated groceries · {money(total)}</strong>
                <p>
                  Weekly grocery budget {money(cents(p.budget.groceries))} • Personal{" "}
                  {money(cents(p.budget.personalSpending))}
                </p>
                {total > cents(p.budget.groceries) && (
                  <p className="red">Estimate exceeds the grocery budget.</p>
                )}
                {!p.priceCheckedDate && <p>No price check date supplied.</p>}
                {existing && (
                  <p>
                    {duplicate
                      ? "Already imported."
                      : "This update replaces unedited meals and open items, updates shared recipes and weekly limits, and preserves purchases, edited meals and reviews."}
                  </p>
                )}
                <Button
                  disabled={busy || duplicate}
                  onClick={async () => {
                    if (
                      await save(
                        { type: "import", plan: p, filename: file.name },
                        "Weekly plan imported",
                      )
                    ) {
                      setWeek(p.startDate);
                      go("Meals");
                    }
                  }}
                >
                  {existing ? "Confirm update" : "Confirm import"}
                </Button>
              </>
            )}
          </div>
        </Card>
        <Card>
          <Title>Import history</Title>
          {!d.imports.length ? (
            <p>No imports yet.</p>
          ) : (
            <p>
              To make changes, download the JSON, edit it and upload it above with the same weekId.
              You can update a plan without removing it first.
            </p>
          )}
          {Array.from(importHistory(d), ([week, [current, ...older]]) => (
            <div key={week} className="line">
              <small>Week ID · {week}</small>
              <ImportFile entry={current} />
              {!!older.length && (
                <details>
                  <summary>Previous versions ({older.length})</summary>
                  {older.map((i) => (
                    <ImportFile key={i.id} entry={i} archived />
                  ))}
                </details>
              )}
            </div>
          ))}
        </Card>
      </div>
      <Card>
        <Title>
          <Download />
          Export results
        </Title>
        <div className="stack">
          <WeekNav />
          {w ? (
            <p>
              {fmt(w.start)} • {money(weekly(d, w).paid)} in confirmed purchases
            </p>
          ) : (
            <p>Select an imported or configured week.</p>
          )}
          <Button
            disabled={!w}
            onClick={() => {
              try {
                download("feedback-" + w!.id + ".json", report(d, w!.id));
              } catch {
                notify("Unable to export. Check plan quantities and amounts.");
              }
            }}
          >
            Weekly feedback JSON
          </Button>
          <Button
            variant="outline"
            disabled={!w}
            onClick={() => {
              try {
                download("feedback-" + w!.id + "-1.1.json", report11(d, w!.id));
              } catch {
                notify("Unable to export this plan.");
              }
            }}
          >
            Feedback 1.1 · Prep & receipts
          </Button>
          <p>
            Includes current inventory, financial totals and personal recipe notes. Review before
            sharing.
          </p>
          <Button variant="outline" onClick={() => download("expenses.csv", expenseCSV(d))}>
            All expenses CSV
          </Button>
          <Button variant="outline" onClick={() => download("purchases.csv", purchaseCSV(d))}>
            All purchases CSV
          </Button>
        </div>
      </Card>
    </div>
  );
}
