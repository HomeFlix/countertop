// The tile API end to end: two Daily to-do tiles on the dashboard keep separate lists, an item added and ticked on
// the screen is saved on the server and survives a reload, and the Controls preview can't change anything.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/tile-data-check.js
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { sleep, until, makeDataDir, startServer, runSuite } = require("./pw-helper");

async function main() {
  await runSuite("tile-data-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("tiles", {
      setup(dir, cfg) {
        cfg.schema = 5;         // keep these explicit daily tiles on this.store rather than running the old-settings migration
        const m = cfg.modules;
        m.tiles.settings.items.push({ id: "daily_a", type: "daily", name: "Morning", settings: {} }, { id: "daily_b", type: "daily", name: "Evening", settings: {} });
        const main = m.pages.settings.items.find(p => p.id === "main");
        main.slots = [{ id: "sa", x: 0, y: 0, w: 24, h: 32, mod: "daily_a" }, { id: "sb", x: 24, y: 0, w: 24, h: 32, mod: "daily_b" }];
      },
    });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const base = srv.base;
    const stored = async () => (await (await fetch(base + "/tile-data?since=0")).json()).tiles;

    const ctx = await openContext({ base, viewport: { width: 1920, height: 1080 }, useFixtures: true, realSaves: true, label: "tile-data" });
    const page = await ctx.newPage();
    const errors = [];
    watchErrors(page, errors, { prefix: "dash" });
    await page.goto(base + "/dash/content");
    const A = page.locator('[data-mod="daily_a"]'), B = page.locator('[data-mod="daily_b"]');
    await A.locator(".add input").waitFor();

    await A.locator(".add input").fill("Water the plants");
    await A.locator(".add button").click();
    await A.locator(".add input").fill("Walk the dog");
    await A.locator(".add input").press("Enter");
    await A.locator(".di", { hasText: "Water the plants" }).click();
    const t1 = await until(async () => {
      const t = await stored();
      return t.daily_a && t.daily_a.items && t.daily_a.items.length === 2 && t.daily_a.items[0].done ? t : null;
    }, "add and tick saved");
    assert.deepEqual(t1.daily_a.items.map(i => [i.text, i.done]), [["Water the plants", true], ["Walk the dog", false]]);
    assert.equal(t1.daily_b, undefined, "the second tile's list must stay empty");
    assert.equal(await B.locator(".di").count(), 0);
    console.log("✓ add and tick on the screen; the other tile is untouched");

    await page.reload();
    await A.locator(".di").first().waitFor();
    assert.equal(await A.locator(".di.done").count(), 1);
    assert.match(await A.locator(".di").first().innerText(), /Walk the dog/);     // ticked items move down
    console.log("✓ survives a reload");

    await A.locator(".di", { hasText: "Walk the dog" }).locator("[data-rm]").click();
    await until(async () => {
      const t = await stored();
      return t.daily_a && t.daily_a.items.length === 1;
    }, "delete saved");
    assert.deepEqual((await stored()).daily_a.items.map(i => i.text), ["Water the plants"]);
    console.log("✓ delete");

    // a new day: ticks clear once, items stay
    const day = new Date(); day.setDate(day.getDate() + 1);
    await page.clock.install({ time: day });
    await page.reload();
    await A.locator(".di").first().waitFor();
    await until(async () => {
      const t = await stored();
      return t.daily_a && t.daily_a.items.length === 1 && t.daily_a.items[0].done === false;
    }, "ticks cleared on new day");
    assert.deepEqual((await stored()).daily_a.items.map(i => i.done), [false]);
    console.log("✓ ticks clear on a new day");

    const pv = await ctx.newPage();
    watchErrors(pv, errors, { prefix: "preview" });
    await pv.goto(base + "/dash/content?preview=1");
    const PA = pv.locator('[data-mod="daily_a"]');
    await PA.locator(".di").first().waitFor();
    await PA.locator(".di").first().click({ force: true });
    await sleep(400);
    assert.deepEqual((await stored()).daily_a.items.map(i => i.done), [false], "the preview must not write");
    console.log("✓ the Controls preview shows the list but can't change it");

    const res = await fetch(base + "/tile-data/not_a_tile", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"op":"set","key":"a","value":1}' });
    assert.equal(res.status, 404);
    assert.deepEqual(errors, []);
  });
}

main().catch(e => { console.error(e); process.exit(1); });
