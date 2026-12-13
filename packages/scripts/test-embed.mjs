// Run with the packed CLI serving a disposable workspace containing "alpha".
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const b = await chromium.launch({ executablePath: process.env.ASTRYX_CHROMIUM });
const page = await b.newPage();
page.setDefaultTimeout(10000);
const base = process.env.ASTRYX_URL ?? "http://127.0.0.1:7331";
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(base + "/?book=alpha");
  const ui = (q) => page.locator(q);
  await ui("#cell-1 [data-do=run]").click();
  await ui("#out-1").getByText("17", { exact: true }).waitFor();
  await ui("#cell-0 textarea").fill("export default [12, 34]");
  await ui("#cell-1 [data-do=run]").click();
  await ui("#out-1").getByText("46", { exact: true }).waitFor();
  await page.reload();
  assert.equal(await ui("#cell-0 textarea").inputValue(), "export default [12, 34]");
  await ui("#cell-1 [data-do=check]").click();
  await ui("#toast").getByText("Types checked").waitFor();
  const changed = await page.evaluate(async () => {
    const headers = { "X-Astryx": "1", "Content-Type": "application/json" };
    const current = await (await fetch("/api/notebook/alpha", { headers })).json();
    current.source.files["001-values.ts"] = "export default [17]";
    return (
      await fetch("/api/save/alpha", { method: "POST", headers, body: JSON.stringify(current) })
    ).status;
  });
  assert.equal(changed, 200);
  await ui("#cell-0 textarea").fill("export default [19]");
  await ui("[data-do=save]").click();
  await ui("#status")
    .getByText(/changed on disk/)
    .waitFor();
  await page.route("**/mount.js", (r) =>
    r.fulfill({
      path: resolve(process.env.ASTRYX_BUNDLE ?? "dist/index.js"),
      contentType: "application/javascript",
    }),
  );
  await page.route("**/embed-test", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<div id="a"></div><div id="b"></div><div id="v"></div>',
    }),
  );
  await page.goto(base + "/embed-test");
  await page.evaluate(async () => {
    const { mount, createNotebook, unpack, pack } = await import("/mount.js");
    const first = createNotebook("first");
    first.files["001-values.ts"] = "export default ([1,2,3] as number[])";
    const second = createNotebook("second");
    second.files["001-values.ts"] = "display([7,8])";
    const left = mount(document.querySelector("#a"), { notebook: unpack(pack(first)) });
    const right = mount(document.querySelector("#b"), { notebook: second });
    const viewer = mount(document.querySelector("#v"), {
      mode: "viewer",
      notebook: first,
      autoRun: true,
    });
    window.handles = { left, right, viewer };
    await Promise.all([left.run("002"), right.run("002")]);
  });
  const sum = (id) => page.frameLocator("#" + id + " #out-1 iframe").locator("pre");
  assert.equal(await sum("a").textContent(), "6");
  assert.equal(await sum("b").textContent(), "15");
  assert.equal(await ui("#v iframe").count(), 0);
  await page.evaluate(() => window.handles.left.destroy());
  assert.equal(await ui("#a article").count(), 0);
  assert.equal(await sum("b").textContent(), "15");
  await ui("#b #cell-0 textarea").fill('export default cell("002")');
  assert.match(
    await page.evaluate(() => window.handles.right.run("002").catch((e) => e.message)),
    /cycle/,
  );
  const zip = await page.evaluate(async () => {
    const { createNotebook, pack } = await import("/mount.js");
    return Array.from(pack(createNotebook("imported")));
  });
  await page.goto(base + "/example/?book=math");
  const [choose] = await Promise.all([
    page.waitForEvent("filechooser"),
    ui("[data-do=import]").click(),
  ]);
  await choose.setFiles({
    name: "imported.astryx.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zip),
  });
  await ui("h1").filter({ hasText: "imported" }).waitFor();
  assert.equal(await ui("iframe").count(), 0);
  await ui("#cell-1 [data-do=run]").click();
  assert.equal(await page.frameLocator("#out-1 iframe").locator("pre").textContent(), "17");
  assert.deepEqual(errors, []);
  console.log("Installed editor, stale saves, type check and isolated mounts passed");
} finally {
  await b.close();
}
