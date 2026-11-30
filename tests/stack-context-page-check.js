// Context boxes on the real screen and in layout files. A box in "ctx" mode with Primary = None is empty at rest, yet stays
// reachable by hand in landscape and in portrait (where an empty box would normally give its row away); a pick holds for a
// minute and then the box is empty again. A box that takes turns leaves out a tile flagged "only show when active or
// scheduled". The settings (mode, primary, flagged tiles, the real interval) go through a layout export and import by
// position and come back on new tile ids, a file from before them opens as it did, and a copy carries them.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/stack-context-page-check.js
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

async function main() {
  await runSuite("stack-context-page-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("stack-context", {
      setup(dir, cfg) {
        const m = cfg.modules;
        m.tiles.settings.items.push(...["a", "b", "c", "d"].map((k, i) => ({ id: "n_" + k, type: "note", settings: { text: ["Note " + k.toUpperCase()] } })));
        const main = m.pages.settings.items.find(p => p.id === "main");
        main.slots = [
          { id: "ctxbox", mod: "n_a", more: ["n_b"], mode: "ctx", primary: null, every: 45, x: 0, y: 0, w: 16, h: 16 },
          { id: "turns", mod: "n_c", more: ["n_d", "n_a"], every: 5, rest: ["n_d"], x: 20, y: 0, w: 16, h: 16 },
        ];
        // n_a is in two boxes in this fixture's second box only for the "turns" check below; keep the first box's tiles its own
        main.slots[1].more = ["n_d"]; main.slots[1].rest = ["n_d"];
      },
    });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const errors = [];
    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 800 }, useFixtures: true, label: "ctx" });
    await ctx.addInitScript(() => { const n = Date.now.bind(Date); window.__skew = 0; Date.now = () => n() + window.__skew; });
    const page = await ctx.newPage();
    watchErrors(page, errors, { prefix: "dash" });
    await page.goto(srv.base + "/dash/content?still=1");
    await until(() => page.evaluate(() => document.querySelectorAll(".slot.stack").length === 2), "two stacked boxes");
    const shown = id => page.evaluate(id => [...document.querySelectorAll('.slot[data-slot="' + id + '"] > [data-mod]')].filter(e => !e.classList.contains("stk-off")).map(e => e.dataset.mod), id);
    const tick = async (ms = 0) => { await page.evaluate(ms => { window.__skew += ms; stackTick(); }, ms); };

    await tick();
    assert.deepEqual(await shown("ctxbox"), [], "Primary = None: empty at rest");
    assert.deepEqual(await shown("turns"), ["n_c"]);
    await tick(5000); assert.deepEqual(await shown("turns"), ["n_c"], "the flagged tile is not in the turns");
    await tick(5000); assert.deepEqual(await shown("turns"), ["n_c"]);
    console.log("✓ a context box with Primary = None is empty at rest; a flagged tile is left out of the turns");

    await page.evaluate(() => document.querySelector('.slot[data-slot="ctxbox"] .stkdots').click());
    assert.deepEqual(await shown("ctxbox"), ["n_a"], "a pick by hand shows a member although the box is empty at rest");
    await tick(30000); assert.deepEqual(await shown("ctxbox"), ["n_a"], "the pick holds for a minute, not one turn");
    await tick(31000); assert.deepEqual(await shown("ctxbox"), [], "and the box is empty again afterwards");
    console.log("✓ a pick by hand reaches a member of an empty context box and holds for 60 s");

    // portrait: the empty box keeps its place and its dots can be tapped
    const portrait = await ctx.newPage();
    watchErrors(portrait, errors, { prefix: "portrait" });
    await portrait.setViewportSize({ width: 1080, height: 1920 });
    await portrait.goto(srv.base + "/dash/content?still=1");
    await until(() => portrait.evaluate(() => document.querySelectorAll(".slot.stack").length === 2), "portrait boxes");
    await portrait.evaluate(() => stackTick());
    const r = await portrait.evaluate(() => {
      const box = document.querySelector('.slot[data-slot="ctxbox"]'), dots = box.querySelector(".stkdots"), rc = dots.getBoundingClientRect();
      return { display: getComputedStyle(box).display, idle: box.classList.contains("idle"), w: rc.width, h: rc.height };
    });
    assert.ok(r.display !== "none" && !r.idle && r.w > 0 && r.h > 0, "an empty context box stays reachable in portrait: " + JSON.stringify(r));
    console.log("✓ in portrait an empty context box keeps its place and its dots");

    // layout files
    const ctl = await ctx.newPage();
    watchErrors(ctl, errors, { prefix: "ctl" });
    await ctl.goto(srv.base + "/control");
    await until(() => ctl.evaluate(() => typeof BOX === "object" && typeof libPack === "function" && typeof installStarter === "function" && !!mods.tiles), "Controls");
    const o = await ctl.evaluate(() => {
      const out = {};
      const tiles = tileList();
      for (const k of ["x", "y", "z"]) tiles.push({ id: "cx_" + k, type: "clock", settings: {} });
      const page = { id: "cxp", name: "Ctx", cols: 48, on: true, slots: [
        { id: "k1", mod: "cx_x", more: ["cx_y", "cx_z"], mode: "ctx", primary: "cx_y", rest: ["cx_z"], every: 90, x: 0, y: 0, w: 24, h: 16 },
        { id: "k2", mod: "cx_x", more: ["cx_y"], mode: "ctx", primary: null, every: 30, x: 24, y: 0, w: 12, h: 16 },
        { id: "k3", mod: "cx_x", more: ["cx_y"], every: 60, rest: ["cx_y"], x: 0, y: 16, w: 12, h: 8 },
      ] };
      const { pkg } = libPack(page, {}, "Ctx", "");
      const boxes = pkg.pages[0].boxes;
      out.file = boxes.map(b => ({ mode: b.mode, primary: b.primary, rest: b.rest, every: b.every, ev: b.ev }));
      LIB.imp = libRead(libParse(libCode(pkg))); LIB.impRaw = null;
      installStarter("import", true, false);
      const main = gpAll().find(p => p.id === "main");
      const pick = s => ({ mode: s.mode, primary: s.primary, rest: s.rest, every: s.every, ids: smods(s) });
      out.imp = main.slots.slice(0, 3).map(pick);
      const cp = cloneSlots(page.slots, "cxc"); out.copy = cp.map(pick);
      // a file from before: no new keys, and a context file's real interval survives a round trip
      const old = JSON.parse(JSON.stringify(pkg)); for (const b of old.pages[0].boxes) { delete b.mode; delete b.primary; delete b.rest; delete b.ev; }
      const rd = libRead(old); out.old = rd.boxes.map(b => ({ mode: b.mode, primary: b.primary, rest: b.rest, every: b.every }));
      const gone = JSON.parse(JSON.stringify(page)); gone.slots[0].primary = "cx_gone"; gone.slots[0].rest = ["cx_gone"];
      const g = libPack(gone, {}, "x", "").pkg.pages[0].boxes[0]; out.gone = { primary: g.primary, rest: g.rest };
      const bad = JSON.parse(JSON.stringify(pkg)); bad.pages[0].boxes[0].primary = 9; bad.pages[0].boxes[0].rest = [7, "x", 1];
      const bb = libRead(bad).boxes[0]; out.bad = { primary: bb.primary, rest: bb.rest };
      return out;
    });
    assert.deepEqual(o.file[0], { mode: "ctx", primary: 1, rest: [2], every: 600, ev: 90 }, "a context box is written with 600 for older versions and its real interval");
    assert.deepEqual(o.file[1], { mode: "ctx", primary: null, rest: undefined, every: 600, ev: 30 });
    assert.deepEqual(o.file[2], { mode: undefined, primary: undefined, rest: [1], every: 60, ev: undefined }, "a box that takes turns writes only its flagged tiles");
    const idsNew = s => s.ids.every(id => !id.startsWith("cx_"));
    assert.ok(o.imp.every(idsNew));
    assert.deepEqual([o.imp[0].mode, o.imp[0].every], ["ctx", 90], "the real interval comes back, not 600");
    assert.equal(o.imp[0].primary, o.imp[0].ids[1]); assert.deepEqual(o.imp[0].rest, [o.imp[0].ids[2]]);
    assert.equal(o.imp[1].primary, null); assert.deepEqual(o.imp[2].rest, [o.imp[2].ids[1]]); assert.equal(o.imp[2].mode, undefined);
    assert.ok(o.copy.every(idsNew) && o.copy[0].primary === o.copy[0].ids[1] && o.copy[1].primary === null && o.copy[0].every === 90);
    assert.deepEqual(o.old.map(b => [b.mode, b.primary, b.rest]), [[undefined, undefined, undefined], [undefined, undefined, undefined], [undefined, undefined, undefined]]);
    assert.deepEqual(o.old.map(b => b.every), [600, 600, 60], "an old-shape file reads as it always did");
    assert.deepEqual(o.gone, { primary: undefined, rest: undefined }, "a removed member's reference is not written");
    assert.deepEqual(o.bad, { primary: undefined, rest: [1] }, "positions outside the box are dropped");
    console.log("✓ context settings go through export, import and page copy by position, with the real interval, and an old-shape file is unchanged");
    assert.deepEqual(errors, [], "page errors");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
