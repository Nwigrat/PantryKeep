import { Guide, Routine } from "./prep";
import { ReceiptScanner } from "./scanner";
import { useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import {
  Check as Tick,
  ChevronRight,
  Minus,
  Plus,
  ShoppingCart,
  ShoppingBasket,
  PackageOpen,
} from "lucide-react";
import {
  Amount,
  Button,
  Card,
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
  useSearch,
  money,
  portion,
  cash,
  val,
  type Modal,
} from "./shared";
import { summary, weekly, packageFor, find, type Entity } from "@/lib/model";
import { shift, fmt } from "@/lib/dates";
import { unit, cents, sum } from "@/lib/contract";
import { lines } from "@/lib/export";
type Product = Entity<"products">;
function ProductFields({ p }: { p?: Product }) {
  const { d } = useApp();
  return (
    <>
      <Field title="Product name" name="name" defaultValue={p?.name} />
      <div className="pair">
        <Field title="Brand" name="brand" defaultValue={p?.brand} required={false} />
        <Field title="Category" name="category" defaultValue={p?.category ?? "Pantry"} />
      </div>
      <div className="pair">
        <Field
          title="Package size"
          type="number"
          step="any"
          min="0.000001"
          name="size"
          defaultValue={p?.packageQuantity ?? 1}
        />
        <Units value={p?.packageUnit} />
      </div>
      <details>
        <summary>More product details</summary>
        <div className="stack">
          <Field title="Barcode" name="barcode" required={false} defaultValue={p?.barcode} />
          <Field
            required={false}
            title="Aliases, comma separated"
            name="aliases"
            defaultValue={p?.aliases.join(", ")}
          />
          <Field
            title="Default store"
            name="store"
            defaultValue={p?.store ?? d.profiles[0].store}
          />
        </div>
      </details>
    </>
  );
}
function Units({ value }: { value?: string }) {
  return (
    <Select title="Unit" name="unit" defaultValue={value ?? "piece"}>
      {unit.options.map((u) => (
        <option key={u}>{u}</option>
      ))}
    </Select>
  );
}
function readProduct(f: FormData, id: string = crypto.randomUUID()): Product {
  return {
    id,
    name: val(f, "name"),
    brand: val(f, "brand"),
    category: val(f, "category"),
    packageQuantity: +val(f, "size"),
    packageUnit: val(f, "unit") as Product["packageUnit"],
    barcode: val(f, "barcode"),
    aliases: val(f, "aliases")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    store: val(f, "store"),
  };
}
function Pick({
  skip,
  chosen,
  choose,
  original,
}: {
  skip?: string;
  chosen: string;
  choose: (id: string) => void;
  original?: string;
}) {
  const { d } = useApp();
  return (
    <>
      <Select
        title={skip ? "Product or substitute" : "Product"}
        value={chosen}
        onChange={(e) => choose(e.target.value)}
      >
        {original && <option value="original">{original} (original)</option>}
        <option value="new">New product</option>
        {d.products
          .filter((p) => p.id !== skip)
          .map((p) => (
            <option value={p.id} key={p.id}>
              {p.name} • {p.packageQuantity} {p.packageUnit}
            </option>
          ))}
      </Select>
      {chosen === "new" && <ProductFields />}
    </>
  );
}
export function Shopping() {
  const { d, day, go, open, busy, save } = useApp(),
    { w } = usePeriod(),
    [mode, toggle] = useState(false);
  if (!w)
    return (
      <div className="stack">
        <WeekNav />
        <Card>
          <Empty>
            No shopping list for this week
            <Button onClick={() => go("Import & export")}>Import plan</Button>
            <LinkBtn onClick={() => open("week")}>Start an empty list</LinkBtn>
          </Empty>
        </Card>
      </div>
    );
  const { items, cart, estimate, paid, estimated, cartEstimate, actual } = weekly(d, w);
  const product = (i: Entity<"shopping">) => packageFor(d, i);
  const groups = Array.from(new Set(items.map((i) => product(i).category)));
  const balance = find(summary(d, day).breakdown, "groceries").left;
  return (
    <div className={"stack " + (mode ? "shop-mode" : "")}>
      <div className="row wrap">
        <WeekNav />
        <Button variant={mode ? "outline" : "default"} onClick={() => toggle(!mode)}>
          <ShoppingCart />
          {mode ? "Exit shopping mode" : "Shopping mode"}
        </Button>
      </div>
      <ReceiptScanner key={w.id} week={w} />
      <Routine week={w.id} />
      <Card cls="shopping-summary">
        <Title
          action={
            <LinkBtn onClick={() => open("new", w.id)}>
              <Plus />
              Add item
            </LinkBtn>
          }
        >
          {w.store}
        </Title>
        <div className="metrics">
          <div>
            <small>List estimate</small>
            <b>{money(estimated)}</b>
          </div>
          <div>
            <small>Confirmed trips</small>
            <b>{money(paid)}</b>
          </div>
          <div>
            <small>Week left</small>
            <b>{money(w.groceries - paid)}</b>
          </div>
          <div>
            <small>Cycle groceries left</small>
            <b>{money(balance)}</b>
          </div>
        </div>
      </Card>
      {!items.length && <Empty>Add products to begin</Empty>}
      {groups.map((g) => (
        <Card key={g}>
          <Title>{g}</Title>
          {items
            .filter((i) => product(i).category === g)
            .map((i) => {
              const p = product(i),
                est = estimate(i),
                done = i.state === "purchased",
                checked = i.state === "checked";
              return (
                <div className="line" key={i.id}>
                  <div className={"row item " + i.state}>
                    <button
                      role="checkbox"
                      aria-label={"Select " + p.name}
                      aria-checked={done || checked}
                      className="tick"
                      disabled={done || busy}
                      onClick={() =>
                        checked
                          ? save(
                              {
                                type: "cart",
                                id: i.id,
                                price: i.price,
                                packages: i.packages,
                                state: "open",
                                substitute: i.substitute ? p : null,
                              },
                              "",
                            )
                          : open("cart", i.id)
                      }
                    >
                      {(checked || done) && <Tick />}
                    </button>
                    <button
                      className="row grow text-left"
                      disabled={done}
                      onClick={() => open("cart", i.id)}
                    >
                      <span className="grow">
                        <strong>
                          {p.name} {p.brand}
                        </strong>
                        {i.substitute && (
                          <small>Instead of {find(d.products, i.productId).name}</small>
                        )}
                        <small>
                          {est
                            ? "Need " +
                              portion(
                                est.requiredQuantity ?? est.packagesRequired * est.packageQuantity,
                              ) +
                              " " +
                              est.packageUnit +
                              " • " +
                              est.packagesRequired +
                              " × " +
                              est.packageQuantity +
                              " " +
                              est.packageUnit
                            : "Unplanned • " + p.packageQuantity + " " + p.packageUnit}
                        </small>
                        {est && (
                          <small>
                            Est. {money(cents(est.estimatedPricePerPackage))} each •{" "}
                            {money(cents(est.estimatedTotal))}
                          </small>
                        )}
                        {i.price !== null && (
                          <small>
                            Actual {i.packages} × {money(i.price)} •{" "}
                            {portion(i.packages * p.packageQuantity)} {p.packageUnit}
                          </small>
                        )}
                      </span>
                      <span className="text-right">
                        <b>
                          {i.price !== null
                            ? money(
                                d.purchases.find((x) => x.shopping === i.id)?.total ??
                                  i.price * i.packages,
                              )
                            : "Add price"}
                        </b>
                        <small>
                          {done
                            ? "Purchased"
                            : checked
                              ? "In cart"
                              : i.state === "skipped"
                                ? "Skipped"
                                : ""}
                        </small>
                      </span>
                    </button>
                  </div>
                  {!i.substitute && <Guide week={w.id} productId={i.productId} />}
                </div>
              );
            })}
        </Card>
      ))}
      <div className="cartbar row">
        <div>
          <strong>
            Cart ({cart.length}) · {money(actual)}
          </strong>
          <small>
            Est. {money(cartEstimate)} • Δ {money(actual - cartEstimate)}
          </small>
          {mode && <small>After cart · {money(balance - actual)} left</small>}
        </div>
        <Button disabled={!cart.length} onClick={() => open("checkout", w.id)}>
          Checkout
        </Button>
      </div>
    </div>
  );
}
function Cart({ i }: { i: Entity<"shopping"> }) {
  const { d, save } = useApp(),
    [chosen, choose] = useState(i.substitute ?? "original"),
    [n, set] = useState(i.packages);
  const p = packageFor(d, { ...i, substitute: null }),
    est = d.estimates.find((e) => e.id === i.id)?.estimate;
  return (
    <Sheet title={p.name}>
      <Form
        submit="Add to cart"
        send={(f) =>
          save(
            {
              type: "cart",
              id: i.id,
              state: "checked",
              price: cash(f),
              packages: n,
              substitute:
                chosen === "original"
                  ? null
                  : chosen === "new"
                    ? readProduct(f)
                    : find(d.products, chosen),
            },
            "Cart updated",
          )
        }
      >
        {est && <p>Estimated {money(cents(est.estimatedPricePerPackage))} per package</p>}
        <Amount title="Actual price per package (MAD)" n={i.price ?? undefined} />
        <div className="row">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Decrease quantity"
            onClick={() => set(Math.max(n - 1, 1))}
          >
            <Minus />
          </Button>
          <Field
            title="Packages"
            type="number"
            min={1}
            value={n || ""}
            onChange={(e) => set(+e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Increase quantity"
            onClick={() => set(n + 1)}
          >
            <Plus />
          </Button>
        </div>
        <Pick chosen={chosen} choose={choose} skip={p.id} original={p.name} />
      </Form>
      <Button
        variant="ghost"
        className="mt-3"
        onClick={() =>
          save(
            {
              type: "cart",
              id: i.id,
              state: "skipped",
              price: null,
              packages: n || 1,
              substitute: null,
            },
            "Skipped",
          )
        }
      >
        Skip unavailable item
      </Button>
    </Sheet>
  );
}
function Checkout({ w }: { w: Entity<"weeks"> }) {
  const { d, save, day } = useApp(),
    [date, set] = useState(day);
  const { cart, actual, cartEstimate } = weekly(d, w);
  const matches = d.expenses.filter(
    (e) =>
      e.category === "groceries" &&
      e.date === date &&
      e.amount === actual &&
      !d.trips.some((t) => t.expense === e.id),
  );
  return (
    <Sheet title="Finalize shopping trip">
      <Form
        submit="Confirm purchase"
        send={(f) =>
          save(
            {
              type: "checkout",
              week: w.id,
              date,
              store: val(f, "store"),
              expense: val(f, "expense") || undefined,
            },
            "Trip saved • Pantry and budget updated",
          )
        }
      >
        <Field title="Supermarket" name="store" defaultValue={w.store} />
        <Field
          title="Purchase date"
          type="date"
          value={date}
          onChange={(e) => set(e.target.value)}
        />
        {cart.map((i) => (
          <div className="row" key={i.id}>
            {i.packages} × {packageFor(d, i).name}
            <b>{money(i.price! * i.packages)}</b>
          </div>
        ))}
        <h3>Total {money(actual)}</h3>
        <p>Difference from estimate {money(actual - cartEstimate)}</p>
        {matches.length > 0 ? (
          <Select title="Matching grocery expense found" name="expense" required={false} key={date}>
            {matches.map((e) => (
              <option key={e.id} value={e.id}>
                Link to {e.name}
              </option>
            ))}
            <option value="">Create a different expense</option>
          </Select>
        ) : (
          <p>A grocery expense will be recorded.</p>
        )}
        <p>
          This adds the checked items to your pantry and saves confirmed prices. This purchase is
          final.
        </p>
      </Form>
    </Sheet>
  );
}
export function Pantry() {
  const { d, open, day } = useApp(),
    { search, results } = useSearch(
      d.inventory,
      (i) => find(d.products, i.productId).name + " " + i.location,
    );
  return (
    <div className="split align-start">
      <Card>
        <Title
          action={
            <LinkBtn onClick={() => open("stock")}>
              <Plus />
              Add stock
            </LinkBtn>
          }
        >
          Inventory
        </Title>
        {search}
        {!results.length && <Empty>No matching stock</Empty>}
        {results.map((i) => {
          const p = find(d.products, i.productId),
            soon = i.expiry && i.expiry <= shift(day, 5);
          return (
            <button className="row line" onClick={() => open("stock", i.id)} key={i.id}>
              <span className="tile">
                <PackageOpen />
              </span>
              <span className="grow">
                {p.name}
                <small>
                  {i.location} • {i.purchased}
                </small>
                {i.expiry && (
                  <small className={soon ? "red" : ""}>
                    {i.expiry < day ? "Expired" : "Expires"} {i.expiry}
                  </small>
                )}
              </span>
              <span>
                {portion(i.quantity)} {i.unit}
                {i.quantity <= (p.packageUnit === i.unit ? p.packageQuantity / 4 : 1) && (
                  <small className="red">Low stock</small>
                )}
              </span>
            </button>
          );
        })}
      </Card>
      <Card>
        <Title>Inventory history</Title>
        {!d.movements.length && <Empty>No stock changes</Empty>}
        {[...d.movements]
          .reverse()
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((m) => {
            const lot = find(d.inventory, m.stock);
            return (
              <div className="row line" key={m.id}>
                <span>
                  {find(d.products, lot.productId).name}
                  <small>
                    {m.reason} • {m.date}
                  </small>
                </span>
                <b>
                  {m.delta > 0 ? "+" : ""}
                  {portion(m.delta)} {lot.unit}
                </b>
              </div>
            );
          })}
      </Card>
    </div>
  );
}
function Stock({ lot }: { lot?: Entity<"inventory"> }) {
  const { d, save, day } = useApp(),
    [chosen, choose] = useState(lot?.productId ?? "new");
  return (
    <Sheet title={lot ? find(d.products, lot.productId).name : "Add stock"}>
      {lot && (
        <Guide
          week={
            d.trips.find(
              (t) =>
                t.id ===
                d.purchases.find(
                  (p) =>
                    p.id === d.movements.find((m) => m.stock === lot.id && m.purchase)?.purchase,
                )?.trip,
            )?.week ?? d.weeks.find((w) => w.start <= lot.purchased && w.end >= lot.purchased)?.id
          }
          productId={lot.productId}
        />
      )}
      {lot && lot.quantity > 0 && (
        <details className="mb-4">
          <summary>Move or split stock</summary>
          <Form
            submit="Move quantity"
            send={(f) =>
              save(
                {
                  type: "moveStock",
                  id: lot.id,
                  quantity: +val(f, "move"),
                  location: val(f, "destination"),
                },
                "Stock moved",
              )
            }
          >
            <p>
              {portion(lot.quantity)} {lot.unit} available in {lot.location}. Only the quantity you
              move will change location.
            </p>
            <Field
              title={"Move (" + lot.unit + ")"}
              type="number"
              name="move"
              min="0.000001"
              max={lot.quantity}
              step="any"
              defaultValue={lot.quantity}
            />
            <Field title="Destination" name="destination" placeholder="Freezer" />
          </Form>
        </details>
      )}
      <Form
        send={(f) => {
          const product = chosen === "new" ? readProduct(f) : find(d.products, chosen);
          return save({
            type: "stock",
            productId: product.id,
            product,
            unit: lot?.unit ?? ((val(f, "unit") || product.packageUnit) as Product["packageUnit"]),
            quantity: +val(f, "quantity"),
            purchased: val(f, "purchased"),
            expiry: val(f, "expiry") || null,
            location: val(f, "location"),
            id: lot?.id,
          });
        }}
      >
        {!lot && <Pick chosen={chosen} choose={choose} />}
        <Field
          title={"Stock count " + (lot?.unit ?? "")}
          type="number"
          min="0"
          step="any"
          name="quantity"
          defaultValue={lot?.quantity}
        />
        {!lot && chosen !== "new" && (
          <Units key={chosen} value={find(d.products, chosen).packageUnit} />
        )}
        <Field title="Storage location" name="location" defaultValue={lot?.location ?? "Pantry"} />
        <div className="pair">
          <Field
            title="Purchased"
            type="date"
            name="purchased"
            defaultValue={lot?.purchased ?? day}
          />
          <Field
            title="Expiry (optional)"
            required={false}
            type="date"
            name="expiry"
            defaultValue={lot?.expiry ?? ""}
          />
        </div>
      </Form>
    </Sheet>
  );
}
export function Prices() {
  const { d, open } = useApp(),
    { search, results } = useSearch(d.products, (p) =>
      [p.name, p.brand, p.barcode, ...p.aliases].join(" "),
    );
  const purchases = lines(d);
  return (
    <Card>
      <Title>Product catalogue</Title>
      {search}
      {!results.length && <Empty>No products found</Empty>}
      {results.map((p) => {
        const latest = purchases.find((x) => x.productId === p.id);
        return (
          <button className="line row" key={p.id} onClick={() => open("product", p.id)}>
            <span className="tile">
              <ShoppingBasket />
            </span>
            <span className="grow">
              {p.name} {p.brand}
              <small>
                {p.packageQuantity} {p.packageUnit} • {p.category}
              </small>
            </span>
            {latest ? money(latest.price) : "No purchases"}
            <ChevronRight size={16} />
          </button>
        );
      })}
    </Card>
  );
}
function Details({ p }: { p: Product }) {
  const { d, save } = useApp();
  const data = lines(d).filter((x) => x.productId === p.id),
    prices = data.map((x) => x.price);
  return (
    <Sheet title={p.name}>
      <div className="stack">
        <p>
          {p.brand} • {p.packageQuantity} {p.packageUnit} • {p.store}
        </p>
        {data.length ? (
          <>
            <div className="metrics">
              {Object.entries({
                Latest: prices[0],
                Average: Math.floor((sum(prices) + prices.length / 2) / prices.length),
                Lowest: Math.min(...prices),
                Highest: Math.max(...prices),
              }).map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <b>{money(v)}</b>
                </div>
              ))}
            </div>
            <h3>Price per package · MAD</h3>
            <ResponsiveContainer width="100%" height={175}>
              <LineChart
                data={data.map((x) => ({ date: fmt(x.date), MAD: x.price / 100 })).reverse()}
              >
                <XAxis dataKey="date" />
                <YAxis width={42} />
                <Tooltip />
                <Line type="linear" stroke="#109874" strokeWidth={3} dataKey="MAD" />
              </LineChart>
            </ResponsiveContainer>
            {data.map((x) => (
              <div key={x.id}>
                <div className="row">
                  <b>{x.store}</b>
                  {money(x.total)}
                </div>
                <small>
                  {x.date} • {x.packages} × {x.packageQuantity} {x.packageUnit} at {money(x.price)}{" "}
                  • {money(x.normalized)}/{x.baseUnit}
                </small>
                {d.receipts
                  .find((r) => r.trip === x.trip)
                  ?.content.lines.filter((l) => l.shoppingId === x.shopping)
                  .map((l) => (
                    <small key={l.id}>
                      Receipt · {l.description} · Before discounts {money(l.amount)} · Net
                      adjustment {money(x.total - l.amount)}
                    </small>
                  ))}
                {x.estimate !== null && (
                  <small>
                    Est. {money(x.estimate)} • Δ {money(x.total - x.estimate)}
                  </small>
                )}
              </div>
            ))}
          </>
        ) : (
          <Empty>No confirmed purchases yet</Empty>
        )}
        <details>
          <summary>Edit product details</summary>
          <Form send={(f) => save({ type: "product", product: readProduct(f, p.id) })}>
            <ProductFields p={p} />
          </Form>
        </details>
      </div>
    </Sheet>
  );
}
export function ShopDialog({ modal: m }: { modal: Modal }) {
  const { d, save } = useApp(),
    [chosen, choose] = useState("new");
  if (m.kind === "cart") return <Cart i={find(d.shopping, m.id!)} />;
  if (m.kind === "stock") return <Stock lot={d.inventory.find((i) => i.id === m.id)} />;
  if (m.kind === "checkout") return <Checkout w={find(d.weeks, m.id!)} />;
  if (m.kind === "product") return <Details p={find(d.products, m.id!)} />;
  return (
    <Sheet title="Unplanned item">
      <Form
        submit="Add item"
        send={(f) =>
          save({
            type: "add",
            week: m.id!,
            product: chosen === "new" ? readProduct(f) : find(d.products, chosen),
            packages: +val(f, "packages"),
          })
        }
      >
        <Pick chosen={chosen} choose={choose} />
        <Field title="Packages" type="number" min="1" name="packages" defaultValue="1" />
      </Form>
    </Sheet>
  );
}
