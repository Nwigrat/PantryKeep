import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import next from "next";
if (process.env.NEXT_PUBLIC_SUPABASE_URL) throw Error("Smoke tests require a demo build");
const app = next({ dev: false, hostname: "127.0.0.1", port: 3194 });
await app.prepare();
const server = createServer(app.getRequestHandler());
await new Promise((r) => server.listen(3194, "127.0.0.1", r));
mkdirSync("test-results", { recursive: true });
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [1440, 390]) {
    const mobile = width < 600;
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 980 },
      isMobile: mobile,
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
    try {
      await page.goto("http://127.0.0.1:3194");
      await page.getByText(/Demo/).filter({ visible: true }).first().waitFor();
      await page.getByText("Budget overview").waitFor();
      await snap("home");
      await click("Switch theme");
      await page.locator("html[data-theme=dark]").waitFor();
      await snap("dark");
      await click("Switch theme");
      await more("Settings");
      await click("Try onboarding with an empty demo");
      await page.getByLabel("First name").fill("Test");
      await page.getByLabel("Opening spending balance").fill("800");
      await page.getByLabel("Groceries", { exact: true }).fill("100");
      await click("Start planning");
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
      assert.deepEqual(issues, []);
      console.log(width, "px workflow passed");
    } catch (error) {
      console.error(
        issues,
        await page
          .locator("body")
          .innerText()
          .then((x) => x.slice(-800)),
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
