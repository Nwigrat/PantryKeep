import { useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Pencil, Plus, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import {
  Amount,
  Button,
  Card,
  Check,
  Field,
  Form,
  LinkBtn,
  Select,
  Sheet,
  Title,
  WeekNav,
  Empty,
  useApp,
  usePeriod,
  money,
  num,
  cash,
  val,
  type Modal,
} from "./shared";
import { Balance, CategoryRows, Goal, Bills } from "./home";
import { Allocations, readBudget } from "./settings";
import { summary, weekly, find } from "@/lib/model";
import { fmt, shift } from "@/lib/dates";
function Rules({ saving = false }) {
  const { d, open, day } = useApp();
  return (
    <Card>
      <Title
        action={
          <LinkBtn onClick={() => open(saving ? "planned" : "recurring")}>
            <Plus />
            Add
          </LinkBtn>
        }
      >
        {saving ? "Planned transfers" : "Recurring bills"}
      </Title>
      <Bills start={shift(day, -31)} end={shift(day, 45)} mode={saving ? "saving" : "expense"} />
      <details>
        <summary>Manage monthly payments</summary>
        {d.recurring
          .filter((r) => r.active && !!r.goal === saving)
          .map((r) => (
            <div className="row line" key={r.id}>
              {r.name} • Day {r.day}
              <LinkBtn onClick={() => open("stop", r.id)}>Stop</LinkBtn>
            </div>
          ))}
      </details>
    </Card>
  );
}
export function Budget() {
  const { d, day, open } = useApp(),
    [date, set] = useState(day),
    s = summary(d, date);
  const [filter, category] = useState(""),
    [q, search] = useState(""),
    [all, toggle] = useState(false);
  const { w } = usePeriod(),
    info = w && weekly(d, w);
  const history = (all ? d.expenses : s.expenses)
    .filter(
      (e) => (!filter || e.category === filter) && e.name.toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const months = Array.from({ length: 6 }, (_, i) => {
    const key = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 6 + i, 1))
      .toISOString()
      .slice(0, 7);
    return {
      month: fmt(key + "-01", { month: "short" }),
      MAD: d.expenses.filter((e) => e.date.startsWith(key)).reduce((v, e) => v + e.amount, 0) / 100,
    };
  });
  return (
    <div className="stack">
      <div className="row wrap">
        <div className="weeknav">
          <Button
            size="icon"
            variant="outline"
            aria-label="Previous cycle"
            onClick={() => set(shift(s.start, -1))}
          >
            <ChevronLeft />
          </Button>
          <div className="datebtn">
            {fmt(s.start)} – {fmt(s.end)}, {s.end.slice(0, 4)}
            <select value="" aria-label="Cycle history" onChange={(e) => set(e.target.value)}>
              <option value="" disabled>
                Cycle history
              </option>
              <option value={day}>Current</option>
              {d.cycles.map((c) => (
                <option key={c.id}>{c.start}</option>
              ))}
            </select>
          </div>
          <Button
            size="icon"
            variant="outline"
            aria-label="Next cycle"
            onClick={() => set(shift(s.end, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
        <Button variant="outline" onClick={() => open("budget", undefined, date)}>
          <Pencil />
          Edit budget
        </Button>
      </div>
      <div className="split align-start">
        <div className="stack">
          <Balance date={date} />
          <Card>
            <Title action={<LinkBtn onClick={() => open("categories")}>Categories</LinkBtn>}>
              Budget vs. actual
            </Title>
            <CategoryRows date={date} all />
          </Card>
          <Card>
            <Title>Monthly expenses · MAD</Title>
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={months}>
                <XAxis dataKey="month" tickLine={false} axisLine={false} />
                <YAxis width={50} tickLine={false} axisLine={false} />
                <Tooltip />
                <Bar dataKey="MAD" fill="#119776" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </div>
        <div className="stack">
          <Card>
            <Title action={<LinkBtn onClick={() => open("week", w?.id)}>Set limits</LinkBtn>}>
              Weekly allowance
            </Title>
            <WeekNav />
            {info && w ? (
              <>
                <div className="row line">
                  Personal left<b>{money(info.allowance - info.personal)}</b>
                </div>
                <div className="row line">
                  Grocery trips left<b>{money(w.groceries - info.paid)}</b>
                </div>
                <small>Includes {money(info.carry)} carryover</small>
              </>
            ) : (
              <Empty>Set this week’s limits or import a plan.</Empty>
            )}
          </Card>
          <Rules />
          <Card>
            <Title>Expense history</Title>
            <div className="stack">
              <input
                type="search"
                placeholder="Search expenses"
                aria-label="Search expenses"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <select
                aria-label="Filter category"
                value={filter}
                onChange={(e) => category(e.target.value)}
              >
                <option value="">All categories</option>
                {d.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Check title="All cycles" checked={all} onChange={(e) => toggle(e.target.checked)} />
            </div>
            {!history.length && <Empty>No matching expenses</Empty>}
            {history.map((e) => (
              <div className="line row" key={e.id}>
                <div>
                  {e.name}
                  <small>
                    {find(d.categories, e.category).name} • {e.date}
                  </small>
                </div>
                <b>{money(e.amount)}</b>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </div>
  );
}
export function Savings() {
  const { d, open } = useApp();
  return (
    <div className="split align-start">
      <div className="stack">
        <Card>
          <Title
            action={
              <LinkBtn onClick={() => open("goal")}>
                <Plus />
                New goal
              </LinkBtn>
            }
          >
            Savings goals
          </Title>
          {!d.goals.length && <Empty>Add a savings goal to begin</Empty>}
          {d.goals.map((g) => (
            <div className="stack line" key={g.id}>
              <Goal goal={g} />
              <Button variant="outline" onClick={() => open("transfer", g.id)}>
                Contribute or withdraw
              </Button>
            </div>
          ))}
        </Card>
        {!!d.goals.length && <Rules saving />}
      </div>
      <Card>
        <Title>Transfer history</Title>
        {!d.transfers.length && <Empty>No transfers yet</Empty>}
        {[...d.transfers]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((t) => (
            <div className="line row" key={t.id}>
              <span>
                {find(d.goals, t.goal).name}
                <small>
                  {t.date} • {t.excluded ? "Outside spending balance" : "Balance adjusted"}
                </small>
              </span>
              <b>
                {t.amount > 0 ? "+" : ""}
                {money(t.amount)}
              </b>
            </div>
          ))}
      </Card>
    </div>
  );
}
export function FinanceDialog({ modal: m }: { modal: Modal }) {
  const { d, save, open, day } = useApp(),
    date = m.date ?? day;
  const when = <Field title="Date" type="date" name="date" defaultValue={day} />;
  const excluded = <Check name="excluded" title="Already accounted for in opening balance" />;
  const category = (
    <Select title="Category" name="category" defaultValue="personal-spending">
      {d.categories
        .filter((c) => !c.archived)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
    </Select>
  );
  const name = <Field title="Name" name="name" />;
  switch (m.kind) {
    case "budget":
      return (
        <Sheet title="Cycle budget">
          <Form send={(f) => save({ type: "budget", ...readBudget(f, summary(d, date).start) })}>
            <p>
              {summary(d, date).start} – {summary(d, date).end}
            </p>
            <Allocations date={date} />
          </Form>
        </Sheet>
      );
    case "categories":
      return (
        <Sheet title="Categories">
          <Button onClick={() => open("category")}>
            <Plus />
            New category
          </Button>
          {d.categories
            .filter((c) => !c.archived)
            .map((c) => (
              <button key={c.id} className="line row" onClick={() => open("category", c.id)}>
                {c.name}
                <Pencil size={16} />
              </button>
            ))}
        </Sheet>
      );
    case "category": {
      const c = d.categories.find((x) => x.id === m.id);
      return (
        <Sheet title={c ? "Edit category" : "New category"}>
          <Form
            send={(f) =>
              save({ type: "category", id: m.id, name: val(f, "name"), archived: false })
            }
          >
            <Field title="Category name" name="name" defaultValue={c?.name} />
          </Form>
          {c && !["groceries", "personal-spending", "fuel", "emergency-buffer"].includes(c.id) && (
            <Button className="mt-4" variant="destructive" onClick={() => open("delete", c.id)}>
              <Trash2 />
              Delete category
            </Button>
          )}
        </Sheet>
      );
    }
    case "delete":
      return (
        <Sheet title="Delete category?">
          <p>
            Past records are retained. Deleted categories cannot be used for new manual expenses.
          </p>
          <Button
            className="mt-4"
            variant="destructive"
            onClick={() =>
              save({
                type: "category",
                id: m.id,
                name: find(d.categories, m.id!).name,
                archived: true,
              })
            }
          >
            Confirm deletion
          </Button>
        </Sheet>
      );
    case "goal":
      return (
        <Sheet title="New savings goal">
          <Form
            send={(f) =>
              save({ type: "goal", name: val(f, "name"), due: val(f, "due"), target: cash(f) })
            }
          >
            {name}
            <Amount title="Target (MAD)" />
            <Field title="Target date" name="due" type="date" />
          </Form>
        </Sheet>
      );
    case "transfer":
      return (
        <Sheet title="Record transfer">
          <Form
            send={(f) =>
              save({
                type: "transfer",
                goal: m.id!,
                date: val(f, "date"),
                withdraw: val(f, "direction") === "Withdraw",
                amount: cash(f),
                excluded: f.has("excluded"),
              })
            }
          >
            <Select title="Direction" name="direction">
              <option>Contribute</option>
              <option>Withdraw</option>
            </Select>
            <Amount />
            {when}
            {excluded}
          </Form>
        </Sheet>
      );
    case "stop":
      return (
        <Sheet title="Stop future payments?">
          <Button onClick={() => save({ type: "stop", id: m.id! })}>Stop recurring payment</Button>
        </Sheet>
      );
    case "pay": {
      const r = find(d.recurring, m.id!);
      return (
        <Sheet title={r.name}>
          <Form
            submit={r.goal ? "Confirm transfer" : "Mark as paid"}
            send={(f) =>
              save({ type: "pay", id: r.id, due: date, date: val(f, "date") }, "Payment recorded")
            }
          >
            <p>
              Due {date} • {num(r.amount)} MAD
            </p>
            {when}
          </Form>
        </Sheet>
      );
    }
    case "recurring":
    case "planned": {
      const saving = m.kind === "planned";
      return (
        <Sheet title={saving ? "Plan savings transfer" : "Add recurring bill"}>
          <Form
            send={(f) =>
              save({
                type: "recurring",
                name: val(f, "name"),
                amount: cash(f),
                goal: val(f, "goal") || null,
                category: val(f, "category") || null,
                start: val(f, "start"),
                day: +val(f, "start").slice(-2),
                excluded: f.has("excluded"),
              })
            }
          >
            {name}
            {saving ? (
              <Select title="Goal" name="goal">
                {d.goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            ) : (
              category
            )}
            <Amount />
            <Field title="First due date (monthly)" type="date" name="start" defaultValue={day} />
            {saving && excluded}
          </Form>
        </Sheet>
      );
    }
    default:
      return (
        <Sheet title="Add expense">
          <Form
            submit="Save expense"
            send={(f) =>
              save(
                {
                  type: "expense",
                  name: val(f, "name"),
                  amount: cash(f),
                  category: val(f, "category"),
                  date: val(f, "date"),
                },
                "Expense added",
              )
            }
          >
            <Amount />
            {name}
            {category}
            {when}
          </Form>
        </Sheet>
      );
  }
}
