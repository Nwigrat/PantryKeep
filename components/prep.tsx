import { ChevronDown, ClipboardCheck, Snowflake } from "lucide-react";
import { useApp, Bar, Button, Card, Title, Sheet, LinkBtn } from "./shared";
import { preparationFor, taskState } from "@/lib/prep";
import { fmt } from "@/lib/dates";
import type { Task, Preparation } from "@/lib/contract";

type Props = { week: string };
export function Guide({ week, productId }: { week?: string; productId: string }) {
  const { d } = useApp();
  if (!week) return null;
  const guide = preparationFor(d, week)?.storageGuidance.find((g) => g.productId === productId);
  if (!guide) return null;
  return (
    <details className="guide">
      <summary>
        <span className="pill">{guide.location}</span> Storage guide <ChevronDown size={15} />
      </summary>
      <div className="steps">
        {guide.instructions.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
        {guide.portions?.map((p) => (
          <div className="line" key={p.id}>
            <b>
              {p.quantity} {p.unit} · {p.location}
            </b>
            <small>
              {fmt(p.mealRef.date, { weekday: "long" })} {p.mealRef.mealType} ·{" "}
              {d.recipes.find((r) => r.id === p.mealRef.recipeId)?.name}
            </small>
          </div>
        ))}
      </div>
    </details>
  );
}
function TaskRow({ week, t }: Props & { t: Task }) {
  const { day, d, save, busy, open } = useApp();
  const { completed, review } = taskState(d, week, t);
  const late = !completed && t.scheduledDate < day;
  return (
    <div className="prep-row">
      <input
        type="checkbox"
        aria-label={t.title}
        disabled={busy}
        checked={!!completed}
        onChange={() =>
          save(
            { type: "task", week, task: t.id, done: !completed },
            completed ? "Task reopened" : "Task complete",
            true,
          )
        }
      />
      <details>
        <summary>
          <span className={completed ? "line-through" : ""}>{t.title}</span>
          <ChevronDown size={17} />
          <small className="wrap">
            {t.priority === "high" ? <b className="priority">High</b> : <span>Normal · </span>}
            {late && <b className="red">Overdue</b>}
            {t.scheduledDate === day ? "Today" : fmt(t.scheduledDate)} ·{" "}
            {t.timeOfDay.replaceAll("-", " ")} · {t.estimatedMinutes} min
          </small>
          {review.length > 0 && <small className="red">Review · {review.join(", ")}</small>}
          {completed && (
            <small>
              Completed{" "}
              {new Date(completed).toLocaleString("en-GB", { timeZone: d.profiles[0].timezone })}
            </small>
          )}
        </summary>
        <div className="steps">
          {t.instructions.map((v, i) => (
            <p key={i}>
              {i + 1}. {v}
            </p>
          ))}
          {t.productIds.map((id) => (
            <div key={id}>
              <b>{d.products.find((p) => p.id === id)?.name}</b>
              <Guide productId={id} week={week} />
            </div>
          ))}
          {t.mealRefs.map((ref, i) => {
            const meal = d.meals.find(
              (m) =>
                m.week === week &&
                m.date === ref.date &&
                m.mealType === ref.mealType &&
                m.recipeId === ref.recipeId,
            );
            return (
              <div className="row wrap" key={i}>
                {meal ? (
                  <LinkBtn onClick={() => open("meal", meal.id)}>
                    {fmt(ref.date)} · {ref.mealType}
                  </LinkBtn>
                ) : (
                  <small>Meal changed · {fmt(ref.date)}</small>
                )}
                <LinkBtn onClick={() => open("recipe", ref.recipeId)}>
                  {d.recipes.find((r) => r.id === ref.recipeId)?.name}
                </LinkBtn>
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}
const groups = [
  "Refrigerate and store groceries",
  "Portion and freeze meat",
  "Prepare ingredients",
  "Upcoming thawing reminders",
  "Later preparation tasks",
];
function group(p: Preparation, t: Task) {
  if (t.phase === "thaw") return 3;
  if (t.scheduledDate > p.shoppingDate || t.phase === "check") return 4;
  if (t.phase === "store") return 0;
  return p.storageGuidance.some(
    (g) => t.productIds.includes(g.productId) && g.portions?.some((v) => v.location === "freezer"),
  )
    ? 1
    : 2;
}
function order(a: Task, b: Task) {
  return (
    a.scheduledDate.localeCompare(b.scheduledDate) ||
    a.priority.localeCompare(b.priority) ||
    Number(b.phase === "store") - Number(a.phase === "store")
  );
}
function Progress({ week, tasks }: Props & { tasks: Task[] }) {
  const { d } = useApp();
  const n = tasks.filter((t) => taskState(d, week, t).completed).length;
  return (
    <div>
      <div className="row mb-2">
        <b>Shopping day</b>
        <small>
          {n} of {tasks.length} done
        </small>
      </div>
      <Bar value={n} max={tasks.length} />
    </div>
  );
}
export function Routine({ week }: Props) {
  const { d } = useApp(),
    p = preparationFor(d, week);
  if (!p) return null;
  return (
    <Card>
      <Title>
        <ClipboardCheck /> After Shopping
      </Title>
      <div className="stack">
        <Progress week={week} tasks={p.tasks.filter((t) => t.scheduledDate === p.shoppingDate)} />
        <Start week={week} />
      </div>
    </Card>
  );
}
function Start({ week }: Props) {
  const { open } = useApp();
  return (
    <Button variant="outline" onClick={() => open("after", week)}>
      Start or resume preparation
    </Button>
  );
}
export function AfterDialog({ week, success }: Props & { success: boolean }) {
  const { d, close } = useApp(),
    p = preparationFor(d, week);
  if (!p) return null;
  return success ? (
    <Sheet title="Trip confirmed">
      <div className="stack">
        <p>Purchases saved. Your storage and preparation checklist is ready.</p>
        <Start week={week} />
        <Button variant="ghost" onClick={close}>
          Later
        </Button>
      </div>
    </Sheet>
  ) : (
    <Sheet title="After Shopping">
      <div className="stack">
        <p>{p.summary}</p>
        <Progress week={week} tasks={p.tasks.filter((t) => t.scheduledDate === p.shoppingDate)} />
        {groups.map((title, i) => {
          const list = p.tasks.filter((t) => group(p, t) === i).sort(order);
          return list.length ? (
            <section key={title}>
              <h3>{title}</h3>
              {list.map((t) => (
                <TaskRow key={t.id} t={t} week={week} />
              ))}
            </section>
          ) : null;
        })}
        <details>
          <summary>All storage guides ({p.storageGuidance.length})</summary>
          {p.storageGuidance.map((g) => (
            <div key={g.productId} className="line">
              <b>{d.products.find((x) => x.id === g.productId)?.name}</b>
              <Guide week={week} productId={g.productId} />
            </div>
          ))}
        </details>
        {p.sourceUrls.length > 0 && (
          <details>
            <summary>Plan sources</summary>
            {p.sourceUrls.map((url, i) => (
              <a className="block underline" href={url} target="_blank" rel="noreferrer" key={i}>
                {new URL(url).hostname}
              </a>
            ))}
          </details>
        )}
        <p>
          Checking a task only records progress. Update stock locations in Pantry when you move
          items.
        </p>
      </div>
    </Sheet>
  );
}
export function Reminders({
  week,
  recipeId,
  date,
}: {
  week?: string;
  recipeId?: string;
  date?: string;
}) {
  const { d, day, open } = useApp();
  const all = d.weeks
    .filter((w) => !week || w.id === week)
    .flatMap((w) => {
      const plan = preparationFor(d, w.id);
      return (plan?.tasks ?? []).map((t) => ({
        t,
        week: w.id,
        done: !!taskState(d, w.id, t).completed,
      }));
    })
    .sort((a, b) => order(a.t, b.t));
  const selected = all.filter(({ t, done }) =>
    date
      ? t.scheduledDate === date
      : recipeId
        ? t.mealRefs.some((r) => r.recipeId === recipeId)
        : !done,
  );
  if (!selected.length && !all.length) return null;
  const rows = (items: typeof all) =>
    items.map(({ t, week }) => <TaskRow key={week + t.id} week={week} t={t} />);
  if (date || recipeId)
    return selected.length ? (
      <section className="prep-inline">
        <h3>Preparation</h3>
        {rows(selected)}
      </section>
    ) : null;
  const done = all.length - selected.length;
  const sections: [string, typeof all][] = [
    ["Overdue", selected.filter((x) => x.t.scheduledDate < day)],
    ["Today", selected.filter((x) => x.t.scheduledDate === day)],
    ["Upcoming thawing", selected.filter((x) => x.t.scheduledDate > day && x.t.phase === "thaw")],
    [
      "Advance preparation",
      selected.filter((x) => x.t.scheduledDate > day && x.t.phase !== "thaw"),
    ],
  ];
  return (
    <Card>
      <Title
        action={
          <small>
            {done} / {all.length} done
          </small>
        }
      >
        <Snowflake />
        Preparation
      </Title>
      <Bar value={done} max={all.length} />
      {sections.map(([title, items]) =>
        items.length ? (
          <div key={title} className="mt-4">
            <h3>{title}</h3>
            {rows(items.slice(0, 2))}
            {items.length > 2 && (
              <details>
                <summary>Show {items.length - 2} more</summary>
                {rows(items.slice(2))}
              </details>
            )}
          </div>
        ) : null,
      )}
      {week && (
        <Button variant="outline" className="mt-3" onClick={() => open("after", week)}>
          After Shopping
        </Button>
      )}
    </Card>
  );
}
