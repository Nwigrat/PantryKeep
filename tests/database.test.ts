import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { demo } from "../lib/sample";
import { run } from "../lib/actions";
import { empty, type DB } from "../lib/model";
import { diff, clean } from "../lib/storage";
test("Postgres migration, tenant isolation, checkout rollback and concurrent writes", async () => {
  const db = new PGlite();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key);
insert into auth.users values ('${a}'),('${b}');
create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.account')::uuid $$;`);
    await db.exec(readFileSync("supabase/migrations/202612250001_household.sql", "utf8"));
    await db.exec(
      readFileSync("supabase/migrations/20261225141648_private_registration.sql", "utf8"),
    );
    await assert.rejects(
      db.exec("insert into auth.users values (gen_random_uuid())"),
      /Registration is closed/,
    );
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
    const write = async (user: string, v: number, before: DB, after: DB) => {
      const patch = diff(before, after);
      await db.query("select write_household($1,$2,$3,$4)", [
        user,
        v,
        JSON.stringify(patch.changes),
        JSON.stringify(patch.removed),
      ]);
    };
    const day = "2027-03-06",
      fixture = demo(day);
    await db.exec("set role service_role");
    await write(a, 0, empty(), fixture);
    const read = async () =>
      clean(
        (await db.query<{ result: { data: DB } }>("select read_household($1) as result", [a]))
          .rows[0].result.data,
      );
    const current = await read(),
      item = current.shopping[0];
    const cart = run(current, {
      type: "cart",
      id: item.id,
      state: "checked",
      price: 3100,
      packages: 2,
      substitute: null,
    });
    const paid = run(cart, { type: "checkout", store: "Market", week: day, date: day });
    const broken = structuredClone(paid);
    broken.purchases[0].total = 1;
    await assert.rejects(write(a, 1, current, broken));
    assert.equal((await read()).trips.length, 0);
    await write(a, 1, current, paid);
    await assert.rejects(write(a, 1, current, paid), /Stale/);
    assert.equal((await read()).purchases[0].total, 6200);
    const changed = run(await read(), {
      type: "expense",
      amount: 10,
      category: "fuel",
      name: "Sample",
      date: day,
    });
    await write(a, 2, paid, changed);
    await write(b, 0, empty(), demo(day));
    const before = await read();
    const cleared = run(before, { type: "removeImport", scope: "plan", id: before.imports[0].id });
    await write(a, 3, before, cleared);
    const after = await read();
    assert.equal(after.imports.length, 0);
    assert.equal(after.meals.length, 0);
    assert.equal(after.shopping.length, 1);
    assert.equal(after.estimates.length, 1);
    assert.deepEqual(after.inventory, before.inventory);
    assert.deepEqual(after.expenses, before.expenses);
    await assert.rejects(write(a, 3, before, cleared), /Stale/);
    await db.exec(`reset role; set role authenticated; set test.account='${b}'`);
    assert.equal((await db.query("select * from price_history")).rows.length, 0);
    assert.equal((await db.query("select * from profiles")).rows.length, 1);
    assert.equal((await db.query("select * from imports")).rows.length, 1);
    await assert.rejects(db.query("select read_household($1)", [a]), /permission denied/);
    await assert.rejects(db.query("delete from expenses"), /permission denied/);
    await db.exec(`set test.account='${a}'`);
    assert.equal((await db.query("select * from price_history")).rows.length, 1);
  } finally {
    await db.close();
  }
});
