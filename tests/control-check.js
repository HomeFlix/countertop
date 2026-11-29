// Control tiles end to end in Chromium, against the stand-in Home Assistant (tests/fake_ha.py): the dashboard draws
// the buttons outside the tile's frame, labelled from the device that was picked; a real tap works that one device;
// a scripted click, and everything the tile's own code tries, works nothing; a lock asks to confirm over the tile;
// the frame sees device states but not which devices were picked; nothing works while editing.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/control-check.js
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { root, sleep, until, boxOf, makeDataDir, startServer, startFakeHA, runSuite } = require("./pw-helper");

async function main() {
  await runSuite("control-check", async ({ openContext, watchErrors, onCleanup }) => {
    const ha = await startFakeHA();
    onCleanup(() => ha.stop());
    const calls = () => ha.calls().map(l => l.replace(/^called \/api\/services\/\w+\//, ""));

    const data = makeDataDir("controls", {
      setup(dir, cfg) {
        const cdir = path.join(dir, "community", "tiles");
        fs.mkdirSync(cdir, { recursive: true });
        fs.copyFileSync(path.join(root, "tests", "fixtures", "community-tiles", "front-porch.json"), path.join(cdir, "front-porch.json"));
        const srcFile = path.join(dir, "sources.json");
        const sources = fs.existsSync(srcFile) ? JSON.parse(fs.readFileSync(srcFile, "utf8")) : {};
        sources.homeassistant = [{ id: "ha1", name: "Home", url: ha.url, token: "countertop-test" }];
        fs.writeFileSync(srcFile, JSON.stringify(sources));

        const m = cfg.modules;
        m.tiles.settings.items.push({ id: "porch_a", type: "front-porch", settings: { "@src": "ha1", "@light": "light.porch", "@lock": "lock.front_door", "@secure": true, note: "hi" } });
        const main = m.pages.settings.items.find(p => p.id === "main");
        main.slots = [{ id: "b1", mod: "porch_a", x: 0, y: 0, w: 16, h: 16 }];
        m.pages.settings.items = m.pages.settings.items.filter(p => p.id === "main" || p.id === "night")
          .concat([{ id: "two", name: "Two", on: true, slots: [{ id: "n1", mod: "note_a", x: 0, y: 0, w: 12, h: 8 }] }]);
        m.tiles.settings.items.push({ id: "note_a", type: "note", settings: { text: ["Second page"] } });
      },
    });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const base = srv.base;

    const ctx = await openContext({ base, viewport: { width: 1920, height: 1080 }, useFixtures: true, realSaves: true, label: "controls" });
    const page = await ctx.newPage();
    const errors = [];
    watchErrors(page, errors, { prefix: "controls" });
    await page.goto(base + "/dash/content");
    const frame = () => page.frames().find(f => f.url().includes("/tile-frame/front-porch?"));
    const inFrame = async (sel, want) => {
      const f = await until(frame, "the tile's frame");
      return until(async () => { const h = await f.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel).catch(() => null);
        return h != null && (!want || want.test(h)) ? h || " " : null; }, sel + (want ? " to match " + want : ""));
    };
    const tile = page.locator('[data-mod="porch_a"]');
    const btn = id => tile.locator('.sbxc [data-sbxc="' + id + '"]');

    // --- the buttons: in the page, beside the frame, labelled from the picked device ---
    await until(async () => (await tile.locator(".sbxc button").count()) === 4, "four buttons");
    await until(async () => /Porch light/.test(await btn("on").textContent()), "the device's own name on its button");
    assert.deepEqual(await tile.locator(".sbxc button").evaluateAll(b => b.map(x => x.firstChild.textContent)), ["Turn on", "Turn off", "Lock", "Unlock"]);
    assert.match(await btn("unlock").textContent(), /Front door/);
    const [fb, cb] = [await boxOf(tile.locator("iframe"), "tile iframe"), await boxOf(tile.locator(".sbxc"), "tile buttons")];
    assert.ok(cb.y >= fb.y + fb.height, "the buttons sit below the frame, not over it");
    await inFrame("[data-dev]", /off/);
    assert.equal(await inFrame(".keys"), "note", "the frame doesn't see which devices were picked");
    console.log("✓ the dashboard draws the tile's buttons below its frame, named after the picked devices");

    // --- a real tap works that one device, and the tile sees the new state ---
    await btn("on").click();
    await until(() => calls().length === 1, "the light to be turned on");
    assert.deepEqual(calls(), ["turn_on for light.porch"]);
    await inFrame("[data-dev]", /^on$/);
    console.log("✓ a real tap turns on the porch light, and the tile shows it");

    // --- a click from a script isn't a tap ---
    await page.evaluate(() => document.querySelector('[data-sbxc="off"]').click());
    await page.evaluate(() => document.querySelector('[data-sbxc="off"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await sleep(800);
    assert.equal(calls().length, 1, "scripted clicks do nothing");
    console.log("✓ scripted clicks on the buttons do nothing");

    // --- the tile's own code tries to work the lock: act, messages to the dashboard, clicking the dashboard ---
    await tile.locator("iframe").click({ position: { x: 40, y: 40 } });
    const tried = await inFrame(".tried", /refused/);
    assert.match(tried, /act refused/);
    assert.match(tried, /can't reach the dashboard/);
    await sleep(800);
    assert.equal(calls().length, 1, "nothing the tile's code does works a device");
    assert.equal(await tile.locator(".sbxconf").count(), 0, "and no confirm appears");
    console.log("✓ the tile's code can't press its buttons: act is refused, its messages are ignored, the page is out of reach");

    // --- a lock: the dashboard asks first, over the tile ---
    await btn("unlock").click();
    await until(async () => (await tile.locator(".sbxconf").count()) === 1, "the confirm");
    assert.match(await tile.locator(".sbxconf p").textContent(), /^Unlock Front door\?$/);
    await page.evaluate(() => document.querySelector(".sbxconf .yes").click());          // a script can't say yes either
    await sleep(500);
    assert.equal(calls().length, 1);
    await tile.locator(".sbxconf .no").click();
    assert.equal(await tile.locator(".sbxconf").count(), 0);
    assert.equal(calls().length, 1, "Cancel does nothing");
    await btn("unlock").click();
    await tile.locator(".sbxconf .yes").click();
    await until(() => calls().length === 2, "the lock to open");
    assert.equal(calls()[1], "unlock for lock.front_door");
    console.log("✓ unlocking asks on the screen first; Cancel and scripted taps do nothing, Unlock unlocks");

    // --- editing: the buttons don't work ---
    await page.evaluate(() => { EDIT.on = true; render(); });
    await sleep(300);
    assert.equal(await tile.locator(".sbxc").evaluate(e => getComputedStyle(e).pointerEvents), "none");
    await page.evaluate(() => { EDIT.on = false; render(); });
    console.log("✓ the buttons are off while the screen is being edited");

    // --- holding a finger on a tile that takes taps starts editing, with that tile picked ---
    const fb2 = await boxOf(tile.locator("iframe"), "tile iframe before hold");
    await page.mouse.move(fb2.x + 30, fb2.y + 30);
    await page.mouse.down();
    await sleep(1000);
    await page.mouse.up();
    await until(() => page.evaluate(() => EDIT.on && EDIT.tile === "porch_a"), "the editor to open with the tile picked");
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.evaluate(() => editExit(false))]);
    console.log("✓ holding the tile opens the editor with it picked");

    // --- leaving the page says goodbye, so the quiet after it isn't a freeze, and coming back isn't a restart ---
    const status = async () => (await (await fetch(base + "/status")).json()).sandbox;
    await until(async () => (await status()).showing.includes("Front porch"), "the screen to check in");
    for (let i = 0; i < 3; i++) {
      await page.goto(base + "/control?echo=1");
      await until(async () => !(await status()).showing.length, "the goodbye when the dashboard closes");
      await page.goto(base + "/dash/content");
      await until(async () => (await status()).showing.length, "the screen to check in again");
    }
    assert.equal((await status()).safe, false, "three trips to Controls and back don't turn community tiles off");
    console.log("✓ going to Controls and back three times leaves community tiles on");

    // --- the same inside the Echo's shell, where the dashboard is a frame and isn't hidden when it goes: the gear
    // opens Controls in that frame, and a page that's left there for more than 30 seconds used to look frozen ---
    await page.goto(base + "/dash");
    const dash = () => page.frames().find(f => /\/dash\/content/.test(f.url()));
    await until(async () => (await status()).showing.length, "the screen in the shell to check in");
    await (await until(dash, "the dashboard frame")).evaluate(() => document.getElementById("gear").click());
    await until(() => page.frames().some(f => /\/control/.test(f.url())), "Controls in the shell");
    await until(async () => !(await status()).showing.length, "the goodbye from the dashboard frame");
    console.log("✓ in the Echo's shell, opening Controls says goodbye, so its quiet isn't taken for a freeze");

    // --- Settings → Edit the screen comes back to the page the screen was on ---
    await page.goto(base + "/dash/content");
    await until(() => page.evaluate(() => pageList().includes("c:two")).catch(() => false), "the dashboard to start");
    await page.evaluate(() => showPage(pageList().indexOf("c:two")));
    await page.evaluate(() => document.getElementById("gear").click());
    await page.waitForURL(/\/control\?echo=1&page=c%3Atwo/);
    await page.locator('[data-act="echoedit"]').first().click();
    const inner = () => page.frames().find(f => /\/dash\/content/.test(f.url())) || page.mainFrame();
    await until(() => inner().evaluate(() => typeof EDIT !== "undefined" && EDIT.on && pageList()[PAGE] === "c:two" && EDIT.page === "c:two").catch(() => false), "the editor on the second page");
    console.log("✓ Settings → Edit the screen opens the editor on the page the screen was on");

    // --- the night page in Controls' preview stays on the night page, and leaving it goes back to the main page ---
    await page.goto(base + "/control");
    await until(() => page.evaluate(() => typeof go === "function" && typeof pvWin().pageList === "function").catch(() => false), "Controls and its preview");
    await page.evaluate(() => go("night"));
    await sleep(3500);
    assert.equal(await page.evaluate(() => pvWin().dashPage()), "night");
    assert.equal(await page.evaluate(() => typeof pvCur()), "number");
    await page.evaluate(() => { stack = ["root"]; show(); });
    await until(() => page.evaluate(() => pvWin().dashPage() === "main").catch(() => false), "the preview back on the main page");
    console.log("✓ the night page stays showing in Controls' preview, and the main page returns after it");

    assert.deepEqual(errors, []);
    console.log("✓ no page errors");
  });
}

main().catch(e => { console.error(e); process.exit(1); });
