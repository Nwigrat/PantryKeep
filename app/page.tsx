"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import {
  House,
  Wallet,
  Utensils,
  ShoppingCart,
  Ellipsis,
  BookOpen,
  PackageOpen,
  ChartNoAxesCombined,
  PiggyBank,
  ArrowLeftRight,
  Settings as Gear,
  Plus,
  ChevronRight,
  Sun,
  Moon,
  LogOut,
  LoaderCircle,
  X,
} from "lucide-react";
import { Button, Context, Field, Card, Title, type Page, type Modal } from "@/components/shared";
import { AfterDialog } from "@/components/prep";
import { preparationFor } from "@/lib/prep";
import { Home } from "@/components/home";
import { Budget, FinanceDialog, Savings } from "@/components/finance";
import { Meals, Recipes, FoodDialog } from "@/components/food";
import { Shopping, Pantry, Prices, ShopDialog } from "@/components/shop";
import { Exchange, Settings, WeekDialog, RemoveImportDialog } from "@/components/settings";
import { type DB, type Command, empty } from "@/lib/model";
import { projectUrl, publicKey } from "@/lib/project";
import { today } from "@/lib/dates";
const auth = publicKey
  ? createClient(projectUrl, publicKey, { auth: { detectSessionInUrl: false } }).auth
  : null;
const menu = {
  Home: House,
  Budget: Wallet,
  Meals: Utensils,
  Shopping: ShoppingCart,
  More: Ellipsis,
  "Recipe book": BookOpen,
  Pantry: PackageOpen,
  "Price history": ChartNoAxesCombined,
  Savings: PiggyBank,
  "Import & export": ArrowLeftRight,
  Settings: Gear,
};
const pages = Object.keys(menu) as Page[];
const screens = {
  Home,
  Budget,
  Meals,
  Shopping,
  "Recipe book": Recipes,
  Pantry,
  "Price history": Prices,
  Savings,
  "Import & export": Exchange,
  Settings,
};
function Brand() {
  return (
    <div className="brand">
      <i />
      PantryKeep
    </div>
  );
}
async function request(session: Session, body?: object) {
  const r = await fetch("/api/household", {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: {
      Authorization: "Bearer " + session.access_token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result as { data: DB; version: number };
}
export default function PageRoot() {
  const [day, setDay] = useState(""),
    [d, set] = useState<DB>(empty),
    [ready, readySet] = useState(false),
    [session, login] = useState<Session | null>(null);
  const [page, pageSet] = useState<Page>("Home"),
    [modal, dialog] = useState<Modal | null>(null),
    [week, setWeek] = useState(""),
    [busy, pending] = useState(false),
    [notice, note] = useState(""),
    [error, fail] = useState(""),
    [systemDark, dark] = useState(false);
  const version = useRef(0),
    lock = useRef(false),
    user = useRef<string | undefined>(undefined),
    timer = useRef(0);
  const notify = useCallback((v: string) => {
    note(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => note(""), 5500);
  }, []);
  const zone = d.profiles[0]?.timezone;
  useEffect(() => {
    const tick = () => setDay(today(zone));
    const timer = setInterval(tick, 30000);
    queueMicrotask(tick);
    return () => clearInterval(timer);
  }, [zone]);
  useEffect(() => {
    const mode = matchMedia("(prefers-color-scheme: dark)");
    const refresh = () => {
      dark(mode.matches);
    };
    refresh();

    mode.addEventListener("change", refresh);
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    const sub = auth?.onAuthStateChange((_, s) => {
      login(s);
      if (s && s.user.id === user.current) return;
      user.current = s?.user.id;
      set(empty());
      dialog(null);
      pageSet("Home");
      setWeek("");
      fail("");
      readySet(!s);
      if (s)
        request(s)
          .then((r) => {
            if (s.user.id === user.current) {
              set(r.data);
              version.current = r.version;
            }
          })
          .catch((e) => fail(e.message))
          .finally(() => readySet(true));
    });
    return () => {
      sub?.data.subscription.unsubscribe();

      mode.removeEventListener("change", refresh);
    };
  }, []);
  const profile = d.profiles[0],
    isDark = profile?.theme === "dark" || ((profile?.theme ?? "system") === "system" && systemDark);
  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
  }, [isDark]);
  function go(p: Page) {
    pageSet(p);
    dialog(null);
    window.scrollTo(0, 0);
  }
  function open(kind: string, id?: string, date?: string, extra?: string) {
    dialog({ kind, id, date, extra });
  }
  async function save(command: Command, message = "Changes saved", stay = false) {
    if (lock.current) return false;
    pending(true);
    lock.current = true;
    try {
      if (session) {
        const r = await request(session, { command, version: version.current });
        if (user.current !== session.user.id) return false;
        set(r.data);
        version.current = r.version;
      } else throw Error("Sign in to continue");
      if (message) notify(message);
      const week =
        command.type === "checkout"
          ? command.week
          : command.type === "confirmReceipt"
            ? command.receipt.week
            : null;
      if (week && preparationFor(d, week)) open("after", week, undefined, "success");
      else if (!stay) dialog(null);
      return true;
    } catch (e) {
      notify((e as Error).message);
      return false;
    } finally {
      pending(false);
      lock.current = false;
    }
  }
  const ctx = {
    d,
    day,
    go,
    open,
    close: () => dialog(null),
    save,
    busy,
    notify,
    week,
    setWeek,
  };
  const toast = notice && (
    <div className="toast" role="status">
      {notice}
      <button aria-label="Dismiss" onClick={() => note("")}>
        <X size={16} />
      </button>
    </div>
  );
  if (!auth)
    return (
      <main className="center">
        <Brand />
        <p>Sign-in is unavailable. Check the Supabase configuration.</p>
      </main>
    );
  if (!ready)
    return (
      <main className="center">
        <Brand />
        <LoaderCircle className="animate-spin" aria-label="Loading" />
      </main>
    );
  if (error || !session)
    return (
      <main className="center login">
        <Brand />
        <Card cls="login-card">
          <Title>{error ? "Connection problem" : "Welcome to PantryKeep"}</Title>
          {error ? (
            <>
              <p>{error}</p>
              <Button onClick={() => location.reload()}>Retry</Button>{" "}
              <Button variant="ghost" onClick={() => auth?.signOut({ scope: "local" })}>
                Sign out
              </Button>
            </>
          ) : (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                pending(true);
                const f = new FormData(e.currentTarget);
                try {
                  const { error } = await auth!.signInWithPassword({
                    email: String(f.get("email")).trim(),
                    password: String(f.get("password")),
                  });
                  if (error)
                    notify(
                      error.status === 400
                        ? "Incorrect email or password."
                        : "Could not sign in. Please try again.",
                    );
                } catch {
                  notify("Unable to connect. Check your connection and try again.");
                } finally {
                  pending(false);
                }
              }}
            >
              <p>Sign in to manage your household.</p>
              <Field
                title="Email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
              />
              <Field
                title="Password"
                name="password"
                type="password"
                autoComplete="current-password"
              />
              <Button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
            </form>
          )}
        </Card>
        {toast}
      </main>
    );
  if (!profile)
    return (
      <Context.Provider value={ctx}>
        <main className="setup">
          <div className="row">
            <Brand />
            <Button variant="ghost" onClick={() => auth?.signOut({ scope: "local" })}>
              Sign out
            </Button>
          </div>
          <Settings />
          {toast}
        </main>
      </Context.Provider>
    );
  const theme = (
    <Button
      variant="outline"
      size="icon"
      aria-label="Switch theme"
      onClick={() =>
        save({ type: "settings", profile: { ...profile, theme: isDark ? "light" : "dark" } }, "")
      }
    >
      {isDark ? <Sun /> : <Moon />}
    </Button>
  );
  const signout = auth && (
    <Button variant="ghost" onClick={() => auth?.signOut({ scope: "local" })}>
      <LogOut />
      Sign out
    </Button>
  );
  const nav = (p: Page) => {
    const Icon = menu[p];
    return (
      <button key={p} aria-current={p === page ? "page" : undefined} onClick={() => go(p)}>
        <Icon />
        {p}
      </button>
    );
  };
  const Screen = page === "More" ? null : screens[page];
  return (
    <Context.Provider value={ctx}>
      <aside>
        <Brand />
        <nav>
          {pages.slice(0, 4).map(nav)}
          <h4>Household</h4>
          {pages.slice(5, 9).map(nav)}
          <h4>Manage</h4>
          {pages.slice(9).map(nav)}
        </nav>
        <div className="aside-bottom">
          {page !== "Settings" && signout}
          <button onClick={() => go("Settings")} className="profile">
            <b>{profile.name[0]}</b>
            <span>
              {profile.name}
              <small>My household</small>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
      </aside>
      <main className="workspace">
        <header>
          <div className="mobile-brand">
            <Brand />
          </div>
          <div className="desktop-title">
            <h1>{page === "Home" ? "Overview" : page}</h1>
          </div>
          <div className="inline-actions">
            {theme}
            <Button onClick={() => open("expense")} aria-label="Add expense" className="addExpense">
              <Plus />
              <span>Add expense</span>
            </Button>
          </div>
        </header>
        <div className="mobile-title">
          <h1>{page === "Home" ? "Overview" : page}</h1>
        </div>
        {Screen ? (
          <Screen />
        ) : (
          <Card>
            {pages.slice(5).map((p) => {
              const Icon = menu[p];
              return (
                <button className="line row" key={p} onClick={() => go(p)}>
                  <span className="inline-actions">
                    <Icon />
                    {p}
                  </span>
                  <ChevronRight />
                </button>
              );
            })}
            {signout}
          </Card>
        )}
        {page === "Settings" && <div className="mt-4">{signout}</div>}
      </main>
      <nav className="bottom">{pages.slice(0, 5).map(nav)}</nav>
      {modal &&
        (modal.kind === "after" ? (
          <AfterDialog week={modal.id!} success={modal.extra === "success"} />
        ) : modal.kind === "removeImport" ? (
          <RemoveImportDialog id={modal.id!} />
        ) : modal.kind === "week" ? (
          <WeekDialog key={modal.id} modal={modal} />
        ) : ["meal", "recipe"].includes(modal.kind) ? (
          <FoodDialog key={modal.kind + modal.id} modal={modal} />
        ) : ["stock", "cart", "new", "product", "checkout"].includes(modal.kind) ? (
          <ShopDialog key={modal.kind + modal.id} modal={modal} />
        ) : (
          <FinanceDialog key={modal.kind + modal.id} modal={modal} />
        ))}
      {toast}
    </Context.Provider>
  );
}
