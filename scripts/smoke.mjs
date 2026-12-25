import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import next from "next";
import { empty } from "../lib/model.ts";
import { run } from "../lib/actions.ts";
const app = next({ dev: false, hostname: "127.0.0.1", port: 3194 });
await app.prepare();
const server = createServer(app.getRequestHandler());
await new Promise((r) => server.listen(3194, "127.0.0.1", r));
mkdirSync("test-results", { recursive: true });
let browser;
try {
  const safari = process.env.PANTRYKEEP_WEBKIT === "1";
  browser = safari
    ? await webkit.launch({ headless: true })
    : await chromium.launch({ channel: "chrome", headless: true });
  for (const width of safari ? [390] : [1440, 390]) {
    const mobile = width < 600;
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 980 },
      isMobile: mobile,
      serviceWorkers: "block",
      hasTouch: mobile,
      colorScheme: "light",
      acceptDownloads: true,
    });
    page.setDefaultTimeout(5500);
    const issues = [];
    page.on("pageerror", (e) => issues.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") issues.push(m.text());
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const more = async (name) => {
      if (mobile) await click("More");
      await click(name);
    };
    const snap = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: "test-results/" + name + width + ".png", fullPage: true });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + " overflow",
      );
    };
    // Isolate all test records and credentials. No test data reaches Supabase.
    let data = empty(),
      version = 0;
    const fixture = {
      id: "test-owner",
      email: "fixture@example.invalid",
      aud: "authenticated",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {},
    };
    await page.route(/^https?:/, async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.pathname === "/auth/v1/token")
        return route.fulfill({
          json: {
            access_token: "test-token",
            token_type: "bearer",
            refresh_token: "mock-refresh",
            expires_in: 3600,
            user: fixture,
          },
        });
      if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204 });
      if (url.hostname !== "127.0.0.1") return route.abort();
      if (url.pathname === "/api/household") {
        assert.equal(req.headers().authorization, "Bearer test-token");
        if (req.method() === "POST") {
          const body = req.postDataJSON();
          assert.equal(body.version, version);
          data = run(data, body.command);
          version++;
        }
        return route.fulfill({ json: { data, version } });
      }
      return route.continue();
    });
    try {
      await page.goto("http://127.0.0.1:3194");
      await button("Sign in").waitFor();
      await snap("login");
      assert.equal(await page.getByText(/sign up|demo|register/i).count(), 0);
      await page.getByLabel("Email").fill(fixture.email);
      await page.getByLabel("Password").fill("test-only");
      await click("Sign in");
      await page.getByLabel("First name").fill("Test");
      await page.getByLabel("Opening spending balance").fill("800");
      await page.getByLabel("Groceries", { exact: true }).fill("100");
      await click("Start planning");
      await page.getByText("Budget overview").waitFor();
      await snap("home");
      await click("Switch theme");
      await page.locator("html[data-theme=dark]").waitFor();
      await snap("dark");
      await click("Switch theme");
      await more("Import & export");
      await page.getByLabel("Weekly plan JSON").setInputFiles("schemas/example-import.json");
      await click("Confirm import");
      await page.getByText("Banana honey oats").waitFor();
      await snap("meals");
      await click("Shopping");
      await click("Shopping mode");
      await page.getByRole("checkbox", { name: "Select Rolled oats" }).click();
      await page.getByLabel("Actual price per package").fill("22.25");
      await click("Add to cart");
      await snap("shopping");
      await click("Checkout");
      await click("Confirm purchase");
      await page.getByText("Purchased", { exact: true }).waitFor();
      await click("Budget");
      await page.getByText("777.75", { exact: false }).first().waitFor();
      await snap("budget");
      await click("Meals");
      await page.getByText("Banana honey oats").click();
      await page.getByLabel("Meal status").selectOption("completed");
      await page.getByLabel("Deduct available").check();
      await click("Save meal");
      await page.getByLabel("Your rating").selectOption("4");
      await click("Save recipe preferences");
      await more("Pantry");
      await page.getByText("450 g", { exact: true }).waitFor();
      await more("Price history");
      await page.getByRole("button", { name: /Rolled oats/ }).click();
      await page.getByText("Latest").waitFor();
      await click("Close");
      await more("Import & export");
      const download = page.waitForEvent("download");
      await click("Weekly feedback JSON");
      const json = JSON.parse(readFileSync(await (await download).path(), "utf8"));
      assert.equal(json.purchases[0].total, 22.25);
      assert.equal(json.pantry[0].quantity, 450);
      assert.equal(json.recipes[0].rating, 4);
      const original = page.waitForEvent("download");
      await click("Download JSON");
      const plan = JSON.parse(readFileSync(await (await original).path(), "utf8"));
      assert.equal(plan.weekId, json.weekId);
      await click("Remove plan");
      await snap("remove");
      await click("Cancel");
      await click("Remove plan");
      await page.getByRole("dialog").getByRole("button", { name: "Remove plan" }).click();
      await page.getByText("No imports yet.").waitFor();
      assert.equal(data.meals.length, 1);
      assert.equal(data.shopping.length, 1);
      plan.store = "Revised store";
      await page.getByLabel("Weekly plan JSON").setInputFiles({
        name: "revised.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(plan)),
      });
      await click("Confirm update");
      await page.getByText("Banana honey oats").waitFor();
      assert.equal(data.purchases.length, 1);
      assert.equal(data.inventory[0].quantity, 450);
      assert.equal(data.weeks[0].store, plan.store);
      await more("Import & export");
      await page.getByLabel("Weekly plan JSON").setInputFiles("schemas/example-import-1.1.json");
      await click("Confirm update");
      await page.getByText("Banana honey oats").first().waitFor();
      await click("Shopping");
      await click("Scan Receipt");
      assert.equal(await page.getByLabel("Take photo").getAttribute("capture"), "environment");
      const picture = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 1040;
        c.height = 520;
        const g = c.getContext("2d");
        g.fillStyle = "white";
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = "black";
        g.font =
          innerWidth < 600 && navigator.userAgent.includes("Chrome")
            ? "bold 36px monospace"
            : "36px Arial";
        [
          "MARJANE",
          "TICKET 832147",
          "06/03/2027",
          "FILET POULET 0,500 KG   39,90",
          "RIZ BASMATI 1 KG        20,00",
          "REMISE                   2,00",
          "TOTAL TTC               57,90",
          "ESPECES                 60,00",
        ].forEach((s, i) => g.fillText(s, 60, 65 + i * 57));
        return c.toDataURL().split(",")[1];
      });
      const photo = {
        name: "test.png",
        mimeType: "image/png",
        buffer: Buffer.from(picture, "base64"),
      };
      await page.getByLabel("Take photo").setInputFiles(photo);
      await page.getByText("Photo 1").waitFor();
      await page.getByRole("button", { name: "Remove photo" }).click();
      await page
        .getByLabel("Upload images")
        .setInputFiles([photo, { ...photo, name: "second.png" }]);
      await page.getByText("Photo 2").waitFor();
      await page.getByRole("button", { name: "Remove photo" }).last().click();
      for (let i = 0; i < 4; i++) await click("Rotate");
      await page.getByText("Crop edges").click();
      await page.getByLabel(/top ·/).press("ArrowRight");
      await click("Read receipt");
      await page
        .getByText(/Scan complete|Unable to read|Recognition failed/)
        .waitFor({ timeout: 60000 });
      await snap("receipt");
      const descriptions = await page
        .getByLabel("Receipt description")
        .evaluateAll((nodes) => nodes.map((n) => n.value));
      console.log("Synthetic OCR", descriptions);
      assert.equal(descriptions.length, 2);
      assert.equal(await page.getByLabel("Printed receipt total").inputValue(), "57.90");
      const weight = page.getByLabel("Size each").first();
      if ((await weight.inputValue()) !== "500") {
        assert.equal((await page.getByText("Needs review", { exact: true }).count()) > 0, true);
        await weight.fill("500");
        await page.locator(".receipt-sizes select").first().selectOption("g");
      }
      for (const checkbox of await page.getByLabel("I checked this line").all())
        await checkbox.check();
      await click("Save draft");
      await page.getByRole("button", { name: /Resume draft/ }).click();
      assert.equal(data.purchases.length, 1);
      await page.getByLabel("I verified this receipt").check();
      await click("Confirm receipt · 57.90 MAD");
      await page.getByRole("dialog").getByText("Trip confirmed").waitFor();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Start or resume preparation" })
        .click();
      const portion = page.getByRole("dialog").getByLabel("Label chicken portions");
      await portion.click();
      await page
        .getByRole("dialog")
        .getByText(/Completed /)
        .waitFor();
      await snap("after");
      await portion.click();
      await page
        .getByRole("dialog")
        .getByText(/Completed /)
        .waitFor({ state: "hidden" });
      await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
      assert.equal(data.purchases.length, 3);
      assert.equal(data.purchases[1].normalized, 7980);
      assert.equal(data.inventory[1].quantity, 500);
      assert.equal(data.inventory[1].unit, "g");
      assert.equal(data.prep_events.length, 2);
      await more("Settings");
      await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
      await button("Sign in").waitFor();
      assert.equal(await page.getByText("Budget overview").count(), 0);
      assert.deepEqual(issues, []);
      console.log(width, "px workflow passed");
    } catch (error) {
      console.error(
        issues,
        await page
          .locator("body")
          .innerText()
          .then((x) =>
            x.includes("Receipt review")
              ? x.slice(x.indexOf("Receipt review"), x.indexOf("Receipt review") + 600)
              : x.slice(-800),
          ),
      );
      await page.screenshot({ path: "test-results/error.png" });
      throw error;
    }
    await page.close();
  }
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
  await app.close();
}
