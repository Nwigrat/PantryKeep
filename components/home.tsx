import { Reminders } from "./prep";
import { useState } from "react";
import {
  Wallet,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ShoppingBasket,
  Fuel,
  ShieldCheck,
  UserRound,
  CircleDollarSign,
  Clock3,
  ChevronRight,
  Check,
  PiggyBank,
  MapPin,
  ArrowRightLeft,
  ReceiptText,
} from "lucide-react";
import { Bar, Button, Card, Title, LinkBtn, Empty, useApp, money, num } from "./shared";
import { summary, dueList, weekly, find, type Entity } from "@/lib/model";
import { cents, sum } from "@/lib/contract";
import { fmt, shift, between } from "@/lib/dates";
import { Plate, Waves } from "./art";
export function Balance({ date }: { date: string }) {
  const { d } = useApp(),
    s = summary(d, date);
  const [hidden, hide] = useState(false);
  return (
    <section className="balance">
      <Waves />
      <div className="relative">
        <div className="inline-actions">
          <Wallet size={19} />
          Remaining balance
          <button aria-label="Toggle balance" onClick={() => hide(!hidden)}>
            {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <div className="big">
          {hidden ? "••••••" : num(s.remaining)} <span>MAD</span>
        </div>
        <Bar value={Math.max(0, s.remaining)} max={s.opening} color="#b8ed9b" />
        <div className="balance-detail">
          <div>
            <small>
              <ArrowDownLeft size={15} />
              Opening balance
            </small>
            {hidden ? "••••" : money(s.opening)}
          </div>
          <div>
            <small>
              <ArrowUpRight size={15} />
              Total spent
            </small>
            {hidden ? "••••" : money(s.spent)}
          </div>
        </div>
        {!!s.saved && <small>Net savings impact {hidden ? "••••" : money(s.saved)}</small>}
      </div>
    </section>
  );
}
const icons = {
  groceries: ShoppingBasket,
  "personal-spending": UserRound,
  fuel: Fuel,
  "emergency-buffer": ShieldCheck,
};
export function CategoryRows({ date, all = false }: { date: string; all?: boolean }) {
  const { d } = useApp(),
    s = summary(d, date);
  const list = all
    ? s.breakdown.filter((c) => !c.archived || c.used || c.budget)
    : Object.keys(icons).map((k) => find(s.breakdown, k));
  return (
    <div>
      {list.map((c) => {
        const Icon = icons[c.id as keyof typeof icons] ?? CircleDollarSign;
        return (
          <div className="category" key={c.id}>
            <div className={"tile " + c.id}>
              <Icon />
            </div>
            <div className="grow">
              <div className="row">
                <strong>{c.name}</strong>
                <b className={c.left < 0 ? "red" : ""}>
                  {money(c.left)} <small>left</small>
                </b>
              </div>
              <Bar max={c.budget} value={c.used} />
              <small>
                {money(c.used)} of {money(c.budget)}
              </small>
            </div>
          </div>
        );
      })}
    </div>
  );
}
export function Bills({
  start,
  end,
  mode,
}: {
  start: string;
  end: string;
  mode?: "saving" | "expense";
}) {
  const { d, open } = useApp();
  const rows = dueList(d, start, end).filter(
    (x) => !mode || (mode === "saving" ? x.rule.goal : x.rule.category),
  );
  return rows.length ? (
    rows.map(({ rule, due }) => (
      <button key={rule.id + due} className="line row" onClick={() => open("pay", rule.id, due)}>
        <span className="inline-actions">
          <span className="tile">{rule.goal ? <ArrowRightLeft /> : <ReceiptText />}</span>
          <span>
            {rule.name}
            <small>
              {fmt(due)} {rule.goal ? "• Savings" : ""}
            </small>
          </span>
        </span>
        <b>{money(rule.amount)}</b>
      </button>
    ))
  ) : (
    <Empty>No upcoming payments</Empty>
  );
}
export function Goal({ goal }: { goal: Entity<"goals"> }) {
  const { d } = useApp(),
    total = d.transfers.filter((t) => t.goal === goal.id).reduce((s, t) => s + t.amount, 0);
  return (
    <div className="goal">
      <div className="row">
        <strong>{goal.name}</strong>
        <b>{Math.round((total / goal.target) * 100)}%</b>
      </div>
      <Bar value={total} max={goal.target} />
      <small>
        {money(total)} of {money(goal.target)} • By {fmt(goal.due, { dateStyle: "medium" })}
      </small>
    </div>
  );
}
export function MealRow({ m }: { m: Entity<"meals"> }) {
  const { d, open } = useApp();
  const r = find(d.recipes, m.recipeId);
  return (
    <button className="line row meal-row" onClick={() => open("meal", m.id)}>
      {r.imageUrl ? (
        <span
          className="plate"
          style={{ backgroundImage: 'url("' + encodeURI(r.imageUrl) + '")' }}
        />
      ) : (
        <Plate id={r.id} />
      )}
      <span className="grow">
        <small className="capitalize">
          {m.mealType}
          {m.status !== "planned" ? " • " + m.status : ""}
        </small>
        <strong>{r.name}</strong>
        <small>
          <Clock3 size={13} /> {r.prepMinutes + r.cookMinutes} min
        </small>
      </span>
      {m.status === "completed" ? <Check /> : <ChevronRight size={17} />}
    </button>
  );
}
export function Home() {
  const { d, day, open, go, setWeek } = useApp(),
    s = summary(d, day),
    p = d.profiles[0];
  const date = shift(day, (p.shoppingDay - new Date(day).getUTCDay() + 7) % 7);
  const w =
    d.weeks.find((v) => between(date, v.start, v.end)) ??
    d.weeks.filter((v) => v.end >= day).sort((a, b) => a.start.localeCompare(b.start))[0];
  const info = w && weekly(d, w);
  const next = w && !between(date, w.start, w.end) && w.start > day ? w.start : date;
  const remaining =
    info?.items.filter((i) => i.state !== "purchased" && i.state !== "skipped") ?? [];
  const meals = d.meals
    .filter((m) => m.date === day)
    .sort(
      (a, b) =>
        "breakfast lunch dinner snack".indexOf(a.mealType) -
        "breakfast lunch dinner snack".indexOf(b.mealType),
    );
  return (
    <div className="stack home">
      <div className="row intro">
        <p>
          Welcome back, <strong>{p.name.split(" ")[0]}</strong>
        </p>
        <button className="datebtn" onClick={() => go("Budget")}>
          <CalendarDays size={17} />
          {fmt(s.start)} – {fmt(s.end)}, {s.end.slice(0, 4)}
          <ChevronRight size={15} />
        </button>
      </div>
      {!s.id && (
        <Button onClick={() => open("budget", undefined, day)}>
          Set opening balance for this cycle
        </Button>
      )}
      <div className="split">
        <Balance date={day} />
        <section className="trip">
          <div className="trip-art" />
          <div className="relative">
            <h2>Next grocery trip</h2>
            <div className="market-date">
              {next === day
                ? "Today"
                : next === shift(day, 1)
                  ? "Tomorrow"
                  : fmt(next, { weekday: "long" })}
              , {fmt(next)}
            </div>
            <p>
              <MapPin size={15} />
              {w?.store ?? p.store}
            </p>
            <div className="trip-total">
              {info
                ? remaining.length +
                  " items • " +
                  money(sum(remaining.map((i) => cents(info.estimate(i)?.estimatedTotal ?? 0)))) +
                  " est."
                : "No list yet"}
            </div>
            <Button
              size="sm"
              onClick={() => {
                setWeek(w?.start ?? next);
                go(w ? "Shopping" : "Import & export");
              }}
            >
              {w ? "View list" : "Import plan"}
              <ArrowRight size={16} />
            </Button>
          </div>
        </section>
      </div>
      <Reminders />{" "}
      <div className="split">
        <Card>
          <Title
            action={
              <LinkBtn onClick={() => go("Budget")}>
                View budget <ArrowRight />
              </LinkBtn>
            }
          >
            Budget overview
          </Title>
          <CategoryRows date={day} />
        </Card>
        <Card>
          <Title
            action={
              <LinkBtn
                onClick={() => {
                  setWeek(day);
                  go("Meals");
                }}
              >
                View plan <ArrowRight />
              </LinkBtn>
            }
          >
            Today’s meals
          </Title>
          {meals.length ? (
            meals.map((m) => <MealRow key={m.id} m={m} />)
          ) : (
            <Empty>
              No meals planned today
              <LinkBtn onClick={() => go("Import & export")}>Import a plan</LinkBtn>
            </Empty>
          )}
        </Card>
      </div>
      <div className="split">
        <Card>
          <Title
            action={
              <LinkBtn onClick={() => go("Budget")}>
                View all <ArrowRight />
              </LinkBtn>
            }
          >
            Upcoming payments
          </Title>
          <Bills start={day} end={shift(day, 14)} />
        </Card>
        <Card>
          <Title
            action={
              <LinkBtn onClick={() => go("Savings")}>
                View savings <ArrowRight />
              </LinkBtn>
            }
          >
            <PiggyBank /> Savings progress
          </Title>
          {d.goals.length ? (
            d.goals.slice(0, 3).map((g) => <Goal key={g.id} goal={g} />)
          ) : (
            <Empty>No savings goals yet</Empty>
          )}
        </Card>
      </div>
    </div>
  );
}
