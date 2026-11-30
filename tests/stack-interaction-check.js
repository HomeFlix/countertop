// A box of stacked tiles must not swap the tile under someone's hand: not for its timed turns and not for a tile that
// takes the box over. A finger on the box, a scroll, typing, a "tap again" question waiting for an answer, or a tap in a
// community tile's frame holds it; a few seconds after the last touch it goes back to its turns. A tap on the dots still
// switches at once. Time is moved forward in the page instead of waiting.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/stack-interaction-check.js
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { root, until, makeDataDir, startServer, runSuite } = require("./pw-helper");

async function main() {
  await runSuite("stack-interaction-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("stack-interaction", {
      setup(dir, cfg) {
        const cdir = path.join(dir, "community", "tiles");
        fs.mkdirSync(cdir, { recursive: true });
        const fx = path.join(root, "tests", "fixtures", "community-tiles");
        fs.copyFileSync(path.join(fx, "moon-facts.json"), path.join(cdir, "moon-facts.json"));
        const m = cfg.modules;
        m.tiles.settings.items.push({ id: "n_a", type: "note", settings: { text: ["One"] } }, { id: "n_b", type: "note", settings: { text: ["Two"] } },
          { id: "n_c", type: "note", settings: { text: ["Three"] } }, { id: "moon_a", type: "moon-facts", settings: { label: "Taps" } });
        const main = m.pages.settings.items.find(p => p.id === "main");
        main.slots = [{ id: "s1", mod: "n_a", more: ["n_b"], every: 5, x: 0, y: 0, w: 16, h: 16 },
          { id: "s2", mod: "n_c", more: ["moon_a"], every: 5, x: 20, y: 0, w: 16, h: 16 }];
      },
    });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 800 }, useFixtures: true, label: "stack" });
    await ctx.addInitScript(() => { const n = Date.now.bind(Date); window.__skew = 0; Date.now = () => n() + window.__skew; });
    const errors = [];
    const page = await ctx.newPage();
    watchErrors(page, errors, { prefix: "stack", ignoreConsole: t => /Content Security Policy|sandboxed|SecurityError|Blocked/.test(t) });
    await page.goto(srv.base + "/dash/content");
    await until(() => page.evaluate(() => document.querySelectorAll(".slot.stack").length === 2), "two stacked boxes");

    const slot = id => page.locator('.slot[data-slot="' + id + '"]');
    const skew = ms => page.evaluate(ms => { window.__skew += ms; stackTick(); }, ms);
    const state = id => page.evaluate(id => { const d = document.querySelector('.slot[data-slot="' + id + '"]'), s = slotById(id);
      const ids = live(s).filter(t => MOUNTED[t] && MOUNTED[t].parentNode === d); return { cur: d._cur, pick: stackPick(s, ids) }; }, id);
    // move time along in whole turns (5 s each) until the clock's pick is another tile than the one showing
    const untilPickDiffers = async (id) => { for (let i = 0; i < 4; i++) { const st = await state(id); if (st.cur !== st.pick) return st; await skew(5000); } throw new Error("pick never differed"); };

    // 1. nothing is happening: the turns rotate as before
    let st = await state("s1"); await skew(5000);
    assert.notEqual((await state("s1")).cur, st.cur, "an untouched box rotates");
    console.log("✓ an untouched box rotates as before");

    // 2. a finger down holds the box, however long; lifting starts the wait
    const box = await slot("s1").boundingBox();
    await page.mouse.move(box.x + 30, box.y + 30); await page.mouse.down();
    await skew(0); const held = await state("s1");
    st = await untilPickDiffers("s1"); await skew(10000);
    assert.equal((await state("s1")).cur, held.cur, "held under a finger"); assert.notEqual((await state("s1")).pick, held.cur);
    await page.mouse.up();
    await skew(3000); assert.equal((await state("s1")).cur, held.cur, "still held just after letting go");
    await skew(15000); await skew(5000);
    st = await state("s1"); assert.equal(st.cur, st.pick, "back on its turns after the wait");
    console.log("✓ a finger on the box holds it, then it resumes after a grace period");

    // 3. a finger that never lifts doesn't hold the box for ever
    await page.mouse.down(); await skew(0); await untilPickDiffers("s1"); await skew(70000); await skew(5000);
    st = await state("s1"); assert.equal(st.cur, st.pick, "a stuck press lets go");
    await page.mouse.up();
    console.log("✓ a press that never ends lets go after a minute");

    // 4. typing holds it while the field has focus
    await page.evaluate(() => { const d = document.querySelector('.slot[data-slot="s1"]'); const i = document.createElement("input"); i.id = "typed"; (MOUNTED[d._cur] || d).appendChild(i); i.focus(); });
    await page.keyboard.type("hi"); await skew(15000);
    await untilPickDiffers("s1"); const typed = await state("s1"); await skew(10000);
    assert.equal((await state("s1")).cur, typed.cur, "held while typing");
    await page.evaluate(() => document.getElementById("typed").remove());
    await skew(30000); st = await state("s1"); assert.equal(st.cur, st.pick, "released after typing");
    console.log("✓ typing holds the box");

    // 5. a "tap again" question holds it, and a takeover can't push past it either
    await page.evaluate(() => { const d = document.querySelector('.slot[data-slot="s1"]'); const q = document.createElement("div"); q.className = "msg ask"; q.id = "q"; (MOUNTED[d._cur] || d).appendChild(q); window.__tu = tileUrgent; });
    await untilPickDiffers("s1"); const asked = await state("s1");
    await page.evaluate(other => { window.tileUrgent = id => id === other; }, asked.pick); await skew(0);
    assert.equal((await state("s1")).cur, asked.cur, "a takeover waits for the question");
    await page.evaluate(() => document.getElementById("q").remove()); await skew(30000);
    st = await state("s1"); assert.equal(st.cur, st.pick, "the takeover goes ahead after the question");
    await page.evaluate(() => { window.tileUrgent = window.__tu; });
    console.log("✓ a pending confirmation holds the box, and a takeover waits too");

    // 6. a tap inside a community tile's frame holds it
    await skew(40000); await until(async () => (await state("s2")).cur === "moon_a" || (await skew(5000), false), "moon tile showing");
    await page.locator('.slot[data-slot="s2"] iframe').click();
    await untilPickDiffers("s2"); const fr = await state("s2"); await skew(3000);
    assert.equal((await state("s2")).cur, fr.cur, "held after a tap in a frame");
    await skew(30000); st = await state("s2"); assert.equal(st.cur, st.pick, "released after the wait");
    console.log("✓ a tap in a community tile's frame holds the box");

    // 7. the dots still switch at once, even while the box is held
    await page.mouse.move(box.x + 30, box.y + 30); await page.mouse.down(); await page.mouse.up();
    const before = (await state("s1")).cur;
    await slot("s1").locator(".stkdots").click();
    assert.notEqual((await state("s1")).cur, before, "a tap on the dots switches now");
    console.log("✓ the dots switch right away");

    assert.deepEqual(errors, [], "no page errors");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
