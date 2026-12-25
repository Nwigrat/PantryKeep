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
import { Home } from "@/components/home";
import { Budget, FinanceDialog, Savings } from "@/components/finance";
import { Meals, Recipes, FoodDialog } from "@/components/food";
import { Shopping, Pantry, Prices, ShopDialog } from "@/components/shop";
import { Exchange, Settings, WeekDialog } from "@/components/settings";
import { type DB, type Command, empty } from "@/lib/model";
import { run } from "@/lib/actions";
import { demo } from "@/lib/sample";
import { today } from "@/lib/dates";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const auth = url && key ? createClient(url, key).auth : null;
const preview = !auth;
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
  useEffect(() => {
    const date = today(),
      mode = matchMedia("(prefers-color-scheme: dark)");
    const refresh = () => {
      setDay(today());
      dark(mode.matches);
    };
    refresh();
    const interval = setInterval(refresh, 60000);
    mode.addEventListener("change", refresh);
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    if (!auth)
      queueMicrotask(() => {
        set(demo(date));
        readySet(true);
      });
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
      clearInterval(interval);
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
      if (preview) set(run(d, command));
      else if (session) {
        const r = await request(session, { command, version: version.current });
        if (user.current !== session.user.id) return false;
        set(r.data);
        version.current = r.version;
      } else throw Error("Sign in to continue");
      if (message) notify(message);
      if (!stay) dialog(null);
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
    preview,
  };
  const toast = notice && (
    <div className="toast" role="status">
      {notice}
      <button aria-label="Dismiss" onClick={() => note("")}>
        <X size={16} />
      </button>
    </div>
  );
  if (!ready)
    return (
      <main className="center">
        <Brand />
        <LoaderCircle className="animate-spin" aria-label="Loading" />
      </main>
    );
  if (error || (!session && !preview))
    return (
      <main className="center">
        <Brand />
        <Card>
          <Title>{error ? "Connection problem" : "Welcome to PantryKeep"}</Title>
          {error ? (
            <>
              <p>{error}</p>
              <Button onClick={() => location.reload()}>Retry</Button>{" "}
              <Button variant="ghost" onClick={() => auth?.signOut()}>
                Sign out
              </Button>
            </>
          ) : (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                pending(true);
                const { error } = await auth!.signInWithOtp({
                  email: String(new FormData(e.currentTarget).get("email")),
                  options: { emailRedirectTo: location.origin },
                });
                pending(false);
                notify(error?.message ?? "Check your email for a sign-in link.");
              }}
            >
              <p>Enter your email to receive a secure sign-in link.</p>
              <Field title="Email" name="email" type="email" autoComplete="email" />
              <Button disabled={busy}>Email me a link</Button>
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
          <Brand />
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
    <Button variant="ghost" onClick={() => auth?.signOut()}>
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
          {signout}
          <button onClick={() => go("Settings")} className="profile">
            <b>{profile.name[0]}</b>
            <span>
              {profile.name}
              <small>{preview ? "Demo • resets on reload" : "My household"}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
      </aside>
      <main className="workspace">
        <header>
          <div className="mobile-brand">
            <Brand />
            {preview && <small>Demo</small>}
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
            {preview ? <p>Demo data resets on reload.</p> : signout}
          </Card>
        )}
        {page === "Settings" && (
          <div className="mt-4">
            {signout}
            {preview && (
              <Button
                variant="outline"
                onClick={() => {
                  set(empty());
                  go("Home");
                }}
              >
                Try onboarding with an empty demo
              </Button>
            )}
          </div>
        )}
      </main>
      <nav className="bottom">{pages.slice(0, 5).map(nav)}</nav>
      {modal &&
        (modal.kind === "week" ? (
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
