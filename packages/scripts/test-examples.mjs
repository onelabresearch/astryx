// Run against a running local Astryx server with Playwright Chromium installed.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ executablePath: process.env.ASTRYX_CHROMIUM });
const page = await b.newPage();
page.setDefaultTimeout(12000);
const errors = [];
page.on("pageerror", (e) => {
  console.log(e.message);
  errors.push(e.message);
});
page.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 180));
});
page.on("response", (r) => {
  if (!r.ok()) errors.push([r.status(), r.url()]);
});
const loc = (q) => page.locator(q),
  click = (q) => loc(q).click();
const output = (i) => page.frameLocator("#out-" + i + " iframe");
const code = (i) => loc("#cell-" + i + " textarea");
const play = async (i) => {
  await click("#cell-" + i + " [data-do=run]");
  await loc("#cell-" + i + " .timing svg").waitFor();
};
const go = (route) => page.goto((process.env.ASTRYX_URL ?? "http://localhost:7331") + route);
try {
  for (const book of ["dunes", "math", "web"]) {
    await go("/example/?book=" + book);
    await loc("article").last().locator(".timing svg").waitFor();
    await page.waitForTimeout(500);
    for (const width of [1360, 390, 320]) {
      await page.setViewportSize({ width, height: 920 });
      await page.waitForTimeout(350);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    }
    await page.setViewportSize({ width: 1360, height: 920 });
    if (book === "dunes") {
      await output(0).locator("button").first().click();
      await loc("#viewer[open]").waitFor();
      await page.keyboard.press("Escape");
      const download = page.waitForEvent("download");
      await output(4).locator("button").click();
      assert.match((await download).suggestedFilename(), /\.png$/);
    }
    if (book === "math") {
      const before = await output(0)
        .locator("canvas")
        .evaluate((c) => c.toDataURL());
      await code(0).fill(
        (await code(0).inputValue()).replace("=> Math.sin(k*x)", "=> Math.cos(k * x) + 0.5"),
      );
      await play(0);
      await page.waitForTimeout(300);
      assert.match(await code(0).inputValue(), /=> Math.cos/);
      assert.notEqual(
        await output(0)
          .locator("canvas")
          .evaluate((c) => c.toDataURL()),
        before,
      );
      await click("main [data-do=add]");
      await code(3).fill("const values: number[] = xs.slice(0, 4)\nvalues.length * 3");
      await code(3).press("Shift+Enter");
      await output(3).getByText("12", { exact: true }).waitFor();
      await code(3).fill("let wrong = ");
      await click("#cell-3 [data-do=run]");
      await loc("#cell-3 .error:visible").waitFor();
      await code(3).fill("const test = await Promise.resolve(17)\nconsole.log(test + 1)");
      await play(3);
      await output(3).getByText("18", { exact: true }).waitFor();
    }
    if (book === "web") {
      await code(0).fill((await code(0).inputValue()).replace("step = 1", "step = 5"));
      await play(0);
      await output(0).getByText("+", { exact: true }).click();
      assert.equal(await output(0).locator("output").textContent(), "13");
      await click("[data-do=settings]");
      await loc("[name=width]").fill("580");
      await click("#config [type=submit]");
      assert.equal(await output(0).locator("output").textContent(), "13");
      await output(2).getByText("Play").click();
      await output(2).locator(".pads .now").first().waitFor();
      await output(2).getByText("Stop").click();
    }
  }

  assert.deepEqual(errors, []);
  console.log("Notebook examples passed");
} finally {
  await b.close();
}
