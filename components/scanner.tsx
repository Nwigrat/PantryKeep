import { useState } from "react";
import { ScanLine, Plus, Trash2, Save, ReceiptText } from "lucide-react";
import {
  Button,
  Card,
  Title,
  Check,
  Field,
  Select,
  useApp,
  portion,
  money,
  LinkBtn,
} from "./shared";
import { type Entity, type Receipt, type ReceiptLine, normalized, receipt } from "@/lib/model";
import { cents, unit } from "@/lib/contract";
import { parseReceipt, propose, newReceipt, blankLine } from "@/lib/parser";
import { reconcile, collision } from "@/lib/receipts";
import { Capture } from "./capture";

type Props = { week: Entity<"weeks"> };
function Price({
  title,
  value,
  on,
}: {
  title: string;
  value: number | null;
  on: (n: number | null) => void;
}) {
  const [raw, set] = useState<string>();
  return (
    <Field
      title={title}
      inputMode="decimal"
      value={raw ?? (value === null ? "" : (value / 100).toFixed(2))}
      placeholder="0.00"
      onFocus={(e) => e.target.select()}
      onBlur={() => set(undefined)}
      onChange={(e) => {
        const v = e.target.value;
        if (/^\d{0,9}([,.]\d{0,2})?$/.test(v)) {
          set(v);
          const str = v.replace(",", ".").replace(/^\./, "0.").replace(/\.$/, "");
          on(str ? cents(str) : null);
        }
      }}
    />
  );
}
function Line({
  l,
  week,
  net,
  patch,
  remove,
}: {
  l: ReceiptLine;
  week: string;
  net: number;
  patch: (v: Partial<ReceiptLine>) => void;
  remove: () => void;
}) {
  const { d } = useApp();
  const planned = d.shopping.filter((s) => s.week === week && s.state !== "purchased");
  const p = d.products.find((p) => p.id === l.productId);
  const est = d.estimates.find((e) => e.id === l.shoppingId)?.estimate;
  const grocery = l.category === "groceries";
  const select = (v: string) => {
    const item = v.startsWith("s:") ? planned.find((s) => s.id === v.slice(2)) : undefined;
    const product = d.products.find(
      (p) => p.id === (item ? (item.substitute ?? item.productId) : v.slice(2)),
    );
    patch({
      create: v === "new",
      productId: product?.id ?? null,
      shoppingId: item?.id ?? null,
      confidence: "review",
      reviewed: false,
      ...(product && l.unit === "unit" && l.size === 1
        ? { size: product.packageQuantity, unit: product.packageUnit }
        : {}),
    });
  };
  const selected = l.create
    ? "new"
    : l.shoppingId &&
        planned.some((i) => i.id === l.shoppingId && (i.substitute ?? i.productId) === l.productId)
      ? "s:" + l.shoppingId
      : p
        ? "p:" + p.id
        : "";
  let per = "";
  try {
    if (l.size > 0 && net >= 0 && l.packages > 0) {
      const n = normalized(net, l.size, l.unit, l.packages);
      per = money(n.normalized) + "/" + n.baseUnit;
    }
  } catch {}
  return (
    <section className="receipt-line stack">
      <div className="row">
        <span className={"pill " + (l.reviewed || l.confidence === "matched" ? "" : "warning")}>
          {l.reviewed
            ? "Reviewed"
            : l.confidence === "matched"
              ? "Matched"
              : l.confidence === "review"
                ? "Needs review"
                : "Unmatched"}
        </span>
        <Button size="icon" variant="ghost" onClick={remove} aria-label="Remove line">
          <Trash2 />
        </Button>
      </div>
      <div className="pair compare">
        <div>
          <small>On receipt</small>
          <strong>{l.description || "New item"}</strong>
          <p>
            {l.packages} × {l.size} {l.unit}
          </p>
          <b>{money(net)}</b>
          {net !== l.amount && <small>Printed {money(l.amount)}</small>}
          {l.discount > 0 && <small>Discount {money(l.discount)}</small>}
        </div>
        <div>
          <small>Shopping list</small>
          <strong>{est?.name ?? (grocery ? "Unplanned" : "Other expense")}</strong>
          {est && (
            <>
              <p>
                {portion(est.requiredQuantity ?? est.packageQuantity * est.packagesRequired)}{" "}
                {est.packageUnit}
              </p>
              <b>{money(cents(est.estimatedTotal))}</b>
              <small>Δ {money(net - cents(est.estimatedTotal))}</small>
            </>
          )}
        </div>
      </div>
      <details open={l.confidence !== "matched"}>
        <summary>{grocery ? (p?.name ?? "Choose product") : "Expense"} · Edit details</summary>
        <div className="stack mt-3">
          <Field
            title="Receipt description"
            maxLength={180}
            value={l.description}
            onChange={(e) =>
              patch({ description: e.target.value, reviewed: false, confidence: "review" })
            }
          />
          <Select
            title="Expense category"
            value={l.category}
            onChange={(e) =>
              patch({ category: e.target.value, reviewed: false, confidence: "review" })
            }
          >
            {d.categories
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
          {grocery ? (
            <>
              <Select
                title="Product match"
                value={selected}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">Choose a product</option>
                <option value="new">Create product from description</option>
                <optgroup label="This shopping list">
                  {planned.map((i) => (
                    <option key={i.id} value={"s:" + i.id}>
                      {d.products.find((p) => p.id === (i.substitute ?? i.productId))?.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Catalogue · separate purchase">
                  {d.products.map((p) => (
                    <option key={p.id} value={"p:" + p.id}>
                      {p.name} {p.brand}
                    </option>
                  ))}
                </optgroup>
              </Select>
              {(l.create || selected.startsWith("p:")) && (
                <Select
                  title="Replaces planned item"
                  required={false}
                  value={l.shoppingId ?? ""}
                  onChange={(e) => patch({ shoppingId: e.target.value || null, reviewed: false })}
                >
                  <option value="">Unplanned product</option>
                  {planned.map((i) => (
                    <option value={i.id} key={i.id}>
                      {d.products.find((p) => p.id === i.productId)?.name}
                    </option>
                  ))}
                </Select>
              )}
              {p && (
                <Check
                  title="Save description as an alias"
                  checked={l.alias}
                  onChange={(e) => patch({ alias: e.target.checked })}
                />
              )}
              {l.size === 0 && (
                <p className="red">Unreadable size. Enter the weight and unit from the receipt.</p>
              )}
              <div className="receipt-sizes">
                <Field
                  title="Packages"
                  type="number"
                  min="1"
                  value={l.packages || ""}
                  onChange={(e) => patch({ packages: +e.target.value })}
                />
                <Field
                  title="Size each"
                  type="number"
                  min="0.000001"
                  step="any"
                  value={l.size || ""}
                  onChange={(e) => patch({ size: +e.target.value })}
                />
                <Select
                  title="Unit"
                  value={l.unit}
                  onChange={(e) => patch({ unit: e.target.value as ReceiptLine["unit"] })}
                >
                  {unit.options.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </Select>
              </div>
            </>
          ) : (
            <p>Recorded as an expense only. No inventory added.</p>
          )}
          <div className="pair">
            <Price
              title="Line total (MAD)"
              value={l.amount}
              on={(v) => patch({ amount: v ?? 0 })}
            />
            <Price
              title="Line discount"
              value={l.discount}
              on={(v) => patch({ discount: v ?? 0 })}
            />
          </div>
          <small>
            {per} {l.unitPrice !== null ? " · Printed rate " + money(l.unitPrice) : ""}
          </small>
          <details>
            <summary>Barcode or reference</summary>
            <Price
              title="Printed unit price"
              value={l.unitPrice}
              on={(v) => patch({ unitPrice: v })}
            />
            <Field
              title="Code"
              required={false}
              value={l.barcode}
              onChange={(e) => patch({ barcode: e.target.value })}
            />
          </details>
        </div>
      </details>
      {l.confidence !== "matched" && (
        <Check
          title="I checked this line"
          checked={l.reviewed}
          onChange={(e) => patch({ reviewed: e.target.checked })}
        />
      )}
    </section>
  );
}
export function ReceiptScanner({ week }: Props) {
  const { d, day, busy, save } = useApp();
  const [r, set] = useState<Receipt | null>(null);
  const drafts = d.receipts.filter((x) => x.week === week.id && !x.confirmed);
  const [distinct, allow] = useState(false),
    [expense, link] = useState(""),
    [checked, review] = useState(false),
    [warning, warn] = useState("");
  function change(next: Receipt | null) {
    set(next);
    allow(false);
    link("");
    review(false);
    warn("");
  }
  if (!r)
    return (
      <div className="stack">
        <Button onClick={() => change(newReceipt(week.id, week.store, day))}>
          <ScanLine /> Scan Receipt
        </Button>
        {drafts.map((x) => (
          <div className="row wrap" key={x.id}>
            <LinkBtn onClick={() => change(x.content)}>
              Resume draft · {x.content.store} · {x.content.date} ({x.content.lines.length})
            </LinkBtn>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (window.confirm("Discard this saved draft?"))
                  save({ type: "discard", id: x.id }, "Draft discarded");
              }}
            >
              Discard
            </Button>
          </div>
        ))}
      </div>
    );
  function update(p: Partial<Receipt>) {
    change({ ...r!, ...p });
  }
  function scan(pages: { text: string; confidence: number }[]) {
    const used = new Set<string>();
    const parts = pages.map((p) => parseReceipt(p.text));
    const lines = parts.flatMap((p, i) =>
      p.lines.map((l) => propose(d, week.id, l, pages[i].confidence, used)),
    );
    if (!lines.length) {
      warn("No item rows detected. Adjust the crop or add items manually.");
      return;
    }
    if (r!.lines.length && !window.confirm("Replace the current lines with this scan?")) return;
    update({
      lines,
      store: parts.find((p) => p.store)?.store || r!.store,
      date: parts.find((p) => p.date)?.date || r!.date,
      number: parts.find((p) => p.number)?.number ?? "",
      total: parts.findLast((p) => p.total !== null)?.total ?? null,
      fees: parts.reduce((n, p) => n + p.fees, 0),
      discount: parts.reduce((n, p) => n + p.discount, 0),
    });
    if (!parts.some((p) => p.date)) warn("No receipt date recognized. Check the purchase date.");
  }
  const totals = reconcile(r),
    duplicate = collision(d, r);
  const matches = d.expenses.filter(
    (e) =>
      e.date === r.date &&
      e.amount === totals.groceries &&
      e.category === "groceries" &&
      !d.trips.some((t) => t.expense === e.id),
  );
  const unsure = r.lines.some(
    (l) =>
      !l.description.trim() ||
      (l.category === "groceries" && (!l.size || (!l.create && !l.productId))) ||
      (l.confidence !== "matched" && !l.reviewed),
  );
  const valid = receipt.safeParse(r);
  const blocked =
    !valid.success ||
    !r.lines.length ||
    !totals.balanced ||
    unsure ||
    duplicate.exact ||
    (!distinct && (duplicate.possible || (!!matches.length && !expense)));
  return (
    <Card cls="scanner">
      <Title
        action={
          <LinkBtn
            onClick={() => {
              if (!r.lines.length || window.confirm("Close without saving changes?")) change(null);
            }}
          >
            Close
          </LinkBtn>
        }
      >
        <ReceiptText />
        Receipt review
      </Title>
      <div className="stack">
        <Capture onResult={scan} />
        {warning && <p className="red">{warning}</p>}
        <Field
          title="Supermarket"
          value={r.store}
          onChange={(e) => update({ store: e.target.value })}
        />
        <div className="pair">
          <Field
            title="Purchase date"
            type="date"
            value={r.date}
            onChange={(e) => update({ date: e.target.value })}
          />
          <Field
            title="Receipt number"
            required={false}
            value={r.number}
            onChange={(e) => update({ number: e.target.value })}
          />
        </div>
        <h3>Review lines · {r.lines.length}</h3>
        <p>
          Check each description, weight and amount. Enter totals before any discounts you list
          separately. Remove overlapping lines from multiple photos.
        </p>
        {r.lines.map((l, i) => (
          <Line
            key={l.id}
            l={l}
            week={week.id}
            net={totals.effective[i]}
            patch={(v) =>
              update({ lines: r.lines.map((x) => (x.id === l.id ? { ...x, ...v } : x)) })
            }
            remove={() => update({ lines: r.lines.filter((x) => x.id !== l.id) })}
          />
        ))}
        <Button variant="outline" onClick={() => update({ lines: [...r.lines, blankLine()] })}>
          <Plus />
          Add line manually
        </Button>
        <div className="pair">
          <Price
            title="Basket discount"
            value={r.discount}
            on={(v) => update({ discount: v ?? 0 })}
          />
          <Price title="Fees" value={r.fees} on={(v) => update({ fees: v ?? 0 })} />
        </div>
        <small>Fees and basket discounts are split proportionally across lines.</small>
        <Price
          title="Printed receipt total (MAD)"
          value={r.total}
          on={(v) => update({ total: v })}
        />
        <div className="row">
          <b>Calculated total</b>
          <h2>{money(totals.total)}</h2>
        </div>
        {!totals.balanced && (
          <p className="red">
            {!totals.valid
              ? "Check negative amounts and discounts."
              : r.total === null
                ? "Enter the printed total to reconcile."
                : "Difference " +
                  money(totals.total - r.total) +
                  " · correct the lines or printed total."}
          </p>
        )}
        {!valid.success && (
          <p className="red">
            {valid.error.issues[0].path.join(" ")} · {valid.error.issues[0].message}
          </p>
        )}
        {unsure && <p className="red">Match or create a product and check each uncertain line.</p>}
        {duplicate.exact ? (
          <p className="red">
            This receipt matches a confirmed purchase. No new records will be created.
          </p>
        ) : (
          <>
            {!!matches.length && (
              <Select
                title="Matching grocery expense"
                required={false}
                value={expense}
                onChange={(e) => {
                  link(e.target.value);
                  review(false);
                }}
              >
                <option value="">Choose an expense to link</option>
                {matches.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} · {money(e.amount)}
                  </option>
                ))}
              </Select>
            )}
            {(duplicate.possible || (!!matches.length && !expense)) && (
              <Check
                title="A similar payment exists. This is a separate purchase."
                checked={distinct}
                onChange={(e) => {
                  allow(e.target.checked);
                  review(false);
                }}
              />
            )}
          </>
        )}
        <Button
          variant="outline"
          disabled={busy || !valid.success}
          onClick={async () => {
            if (await save({ type: "draft", receipt: r }, "Draft saved without photos"))
              change(null);
          }}
        >
          <Save />
          Save draft
        </Button>
        <p>Only reviewed receipt lines will be recorded. Other cart items stay open.</p>
        <Check
          title="I verified this receipt and its total"
          checked={checked}
          disabled={blocked}
          onChange={(e) => review(e.target.checked)}
        />
        <Button
          disabled={busy || blocked || !checked}
          onClick={async () => {
            if (
              await save(
                { type: "confirmReceipt", receipt: r, distinct, expense: expense || undefined },
                "Receipt confirmed",
              )
            ) {
              change(null);
              window.scrollTo(0, 0);
            }
          }}
        >
          Confirm receipt · {money(totals.total)}
        </Button>
      </div>
    </Card>
  );
}
