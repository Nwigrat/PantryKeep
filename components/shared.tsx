import { createContext, useContext, useState, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { ChevronLeft, ChevronRight, X, CalendarDays, Inbox } from "lucide-react";
import { type DB, type Command } from "@/lib/model";
import { between, fmt, shift, weekStart } from "@/lib/dates";
import { cents } from "@/lib/contract";
import { Button } from "./ui/button";
export { Button };
export type Page =
  | "Home"
  | "Budget"
  | "Meals"
  | "Shopping"
  | "More"
  | "Recipe book"
  | "Pantry"
  | "Price history"
  | "Savings"
  | "Import & export"
  | "Settings";
export type Modal = { kind: string; id?: string; date?: string; extra?: string };
type App = {
  d: DB;
  day: string;
  go: (p: Page) => void;
  open: (kind: string, id?: string, date?: string, extra?: string) => void;
  close: () => void;
  save: (a: Command, message?: string, stay?: boolean) => Promise<boolean>;
  busy: boolean;
  notify: (s: string) => void;
  week: string;
  setWeek: (s: string) => void;
  preview: boolean;
};
export const Context = createContext<App>(null!);
export const useApp = () => useContext(Context);
export function num(n: number) {
  return (n / 100).toLocaleString("en-US", {
    minimumFractionDigits: n % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
}
export function money(n: number) {
  return num(n) + " MAD";
}
export function portion(n: number) {
  return Number(n.toFixed(3));
}
export const val = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const cash = (f: FormData, k = "amount") => cents(val(f, k) || "0");
export function Card({ children, cls = "" }: { children: ReactNode; cls?: string }) {
  return <section className={"card " + cls}>{children}</section>;
}
export function Title({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="row heading">
      <h2>{children}</h2>
      {action}
    </div>
  );
}
export function LinkBtn({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="link" onClick={onClick}>
      {children}
    </button>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={23} />
      {children}
    </div>
  );
}
export function Bar({ value, max, color }: { value: number; max: number; color?: string }) {
  return (
    <div
      className="track"
      role="progressbar"
      aria-label="Progress"
      aria-valuenow={Math.round(Math.max(0, Math.min(100, (value / (max || 1)) * 100)))}
    >
      <div
        style={{
          width: Math.max(0, Math.min(100, (value / (max || 1)) * 100)) + "%",
          background: color,
        }}
      />
    </div>
  );
}
export function Field({ title, ...props }: { title: string } & React.ComponentProps<"input">) {
  return (
    <label>
      {title}
      <input required {...props} />
    </label>
  );
}
export function Amount({
  title = "Amount (MAD)",
  name = "amount",
  n,
  optional = false,
}: {
  title?: string;
  name?: string;
  n?: number;
  optional?: boolean;
}) {
  return (
    <Field
      title={title}
      inputMode="decimal"
      placeholder="0.00"
      pattern="[0-9]+([.][0-9]{1,2})?"
      name={name}
      required={!optional}
      defaultValue={n === undefined ? "" : n / 100}
    />
  );
}
export function Check({ title, ...props }: { title: string } & React.ComponentProps<"input">) {
  return (
    <label className="check">
      <input type="checkbox" {...props} />
      {title}
    </label>
  );
}
export function Select({
  title,
  children,
  ...props
}: { title: string; children: ReactNode } & React.ComponentProps<"select">) {
  return (
    <label>
      {title}
      <select required {...props}>
        {children}
      </select>
    </label>
  );
}
export function Form({
  submit = "Save changes",
  children,
  send,
}: {
  submit?: string;
  children: ReactNode;
  send: (f: FormData) => unknown;
}) {
  const { busy, notify } = useApp();
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await send(new FormData(e.currentTarget));
        } catch (e) {
          notify((e as Error).message);
        }
      }}
    >
      {children}
      <Button disabled={busy} type="submit">
        {busy ? "Saving…" : submit}
      </Button>
    </form>
  );
}
export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  const { close, busy } = useApp();
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="sheet" aria-describedby={undefined}>
          <div className="row heading">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button size="icon" variant="ghost" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function usePeriod() {
  const { d, day, week, setWeek } = useApp();
  const cursor = week || day;
  const w = d.weeks.find((w) => between(cursor, w.start, w.end));
  const start =
    w?.start ??
    d.weeks
      .map((v) => v.end)
      .filter((end) => end < cursor && end >= weekStart(cursor))
      .sort()
      .map((end) => shift(end, 1))
      .at(-1) ??
    weekStart(cursor);
  const end =
    w?.end ??
    d.weeks
      .map((v) => v.start)
      .filter((s) => s > cursor && s <= shift(weekStart(cursor), 6))
      .sort()
      .map((s) => shift(s, -1))[0] ??
    shift(weekStart(cursor), 6);
  return { w, start, end, setWeek };
}
export function WeekNav() {
  const { start, end, setWeek } = usePeriod();
  const { day, d } = useApp();
  return (
    <div className="weeknav">
      <Button
        variant="outline"
        size="icon"
        aria-label="Previous week"
        onClick={() => setWeek(shift(start, -1))}
      >
        <ChevronLeft />
      </Button>
      <div className="datebtn">
        <CalendarDays size={17} />
        {fmt(start)} – {fmt(end)}, {end.slice(0, 4)}
        <select aria-label="Jump to plan" value="" onChange={(e) => setWeek(e.target.value)}>
          <option disabled value="">
            Jump to plan
          </option>
          <option value={day}>This week</option>
          {d.weeks.map((w) => (
            <option key={w.id} value={w.start}>
              {w.start} • {w.store}
            </option>
          ))}
        </select>
      </div>
      <Button
        variant="outline"
        size="icon"
        aria-label="Next week"
        onClick={() => setWeek(shift(end, 1))}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
export function useSearch<T>(items: T[], key: (t: T) => string) {
  const [q, set] = useState("");
  return {
    results: items.filter((i) => key(i).toLowerCase().includes(q.toLowerCase())),
    search: (
      <input
        aria-label="Search"
        type="search"
        value={q}
        onChange={(e) => set(e.target.value)}
        placeholder="Search…"
      />
    ),
  };
}
