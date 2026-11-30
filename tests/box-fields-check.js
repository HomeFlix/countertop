// Box settings live in one list (tools/shared/boxfields.js). Every way a box is copied goes through it: a layout export and import,
// a layout put on a screen, a page copy in Controls, and a box duplicated or copied to another page in the editor. This adds a
// temporary setting that names a box's tiles and checks that each way carries it, with the tile ids made new each time.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/box-fields-check.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

// a setting that names one of the box's tiles ("pick"), written to a file by position
const ADD_FIELD = `
  BOXF.push({k:"pick", dup:true,
    pack:(s, n) => { const i = BOX.refsOut(smods(s), s.pick); return n > 1 && i >= 0 ? i : undefined; },
    read:(b, n, num) => n > 1 && isFinite(+b.pick) ? num(b.pick, 0, n - 1) : undefined,
    remap:(v, ctx) => ctx.map(v)});
`;

async function main() {
  await runSuite("box-fields-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("boxfields", {
      setup: (dir, cfg) => { cfg.modules.pages.settings.items.push({ id: "target1", name: "Target", on: true, cols: 48, slots: [] }); },
    });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 900 }, useFixtures: true, interceptReports: true, label: "boxfields" });
    const errors = [];
    const ctl = await ctx.newPage();
    watchErrors(ctl, errors, { prefix: "ctl" });
    await ctl.goto(srv.base + "/control");
    await until(() => ctl.evaluate(() => typeof BOX === "object" && typeof libPack === "function" && typeof installStarter === "function" && !!mods.tiles), "Controls");

    const r = await ctl.evaluate(({ ADD_FIELD }) => {
      (0, eval)(ADD_FIELD);
      const tiles = tileList();
      tiles.push({ id: "bf_a", type: "clock", settings: {} }, { id: "bf_b", type: "clock", settings: {} }, { id: "bf_c", type: "clock", settings: {} });
      const page = { id: "bfp", name: "Box fields", cols: 48, on: true, slots: [
        { id: "b1", mod: "bf_a", more: ["bf_b", "bf_c"], pick: "bf_b", every: 90, ts: 1.2, loff: true, p: { x: 0, y: 0, w: 32, h: 12 }, x: 0, y: 0, w: 48, h: 16 },
        { id: "b2", mod: "bf_a", x: 0, y: 16, w: 12, h: 8 },
      ] };
      const out = {};
      // export: the setting is written by position, and a plain box adds nothing
      const { pkg } = libPack(page, {}, "Box fields", "");
      out.file = pkg.pages[0].boxes.map(b => ({ keys: Object.keys(b).sort().join(), pick: b.pick }));
      // import: put on a screen with new tile ids, the setting pointing at the new tile at that position
      LIB.imp = libRead(libParse(libCode(pkg))); LIB.impRaw = null;
      installStarter("import", true, false);
      const main = gpAll().find(p => p.id === "main"), b1 = main.slots[0];
      out.imp = { pick: b1.pick, third: smods(b1)[1], ids: smods(b1).every(id => !["bf_a", "bf_b", "bf_c"].includes(id)), every: b1.every, ts: b1.ts, loff: b1.loff, p: b1.p, plainEvery: main.slots[1].every, plainPick: main.slots[1].pick };
      // a position outside the box, or a non-number, is dropped
      const bad = JSON.parse(JSON.stringify(pkg)); bad.pages[0].boxes[0].pick = 9;
      out.badPick = libRead(bad).boxes[0].pick;
      const worse = JSON.parse(JSON.stringify(pkg)); worse.pages[0].boxes[0].pick = "x";
      out.worsePick = libRead(worse).boxes[0].pick;
      // page copy in Controls: new tile ids, setting follows
      const cp = cloneSlots(page.slots, "bfc");
      out.page = { pick: cp[0].pick, ids: smods(cp[0]), ownP: cp[0].p !== page.slots[0].p, p: cp[0].p, ts: cp[0].ts, every: cp[0].every, loff: cp[0].loff };
      // a removed member: the reference is dropped, not left pointing at nothing
      const gone = JSON.parse(JSON.stringify(page)); gone.slots[0].pick = "bf_zzz";
      out.gone = libPack(gone, {}, "x", "").pkg.pages[0].boxes[0].pick;
      return out;
    }, { ADD_FIELD });
    assert.deepEqual(r.file[0], { keys: "every,h,loff,p,pick,tiles,ts,w,x,y", pick: 1 });
    assert.equal(r.file[1].keys, "h,tiles,w,x,y", "a plain box adds no extra keys");
    assert.ok(r.imp.ids && r.imp.pick === r.imp.third, "an imported box's setting points at its own new tile: " + JSON.stringify(r.imp));
    assert.deepEqual([r.imp.every, r.imp.ts, r.imp.loff, r.imp.p], [90, 1.2, true, { x: 0, y: 0, w: 32, h: 12 }]);
    assert.equal(r.imp.plainEvery, undefined); assert.equal(r.imp.plainPick, undefined);
    assert.equal(r.badPick, 2, "a position past the last tile is clamped to a tile of the box"); assert.equal(r.worsePick, undefined);
    assert.ok(r.page.ids.every(id => !id.startsWith("bf_")), "page copy makes new tiles");
    assert.equal(r.page.pick, r.page.ids[1], "page copy points the setting at the copied tile");
    assert.ok(r.page.ownP && r.page.ts === 1.2 && r.page.every === 90 && r.page.loff === true);
    assert.equal(r.gone, undefined, "a removed member's reference is not written");
    console.log("✓ export, import and page copy carry a member setting by position and remap it to the new tiles");

    // duplicate and copy to another page, in the editor
    const dash = await ctx.newPage();
    watchErrors(dash, errors, { prefix: "dash" });
    await dash.goto(srv.base + "/dash/content?still=1", { waitUntil: "load" });
    await until(() => dash.evaluate(() => typeof BOX === "object" && document.querySelectorAll(".card").length > 3), "dash");
    const d = await dash.evaluate(({ ADD_FIELD }) => {
      (0, eval)(ADD_FIELD);
      dashEdit(true);
      const main = gridOf("main"), o0 = {};
      const s = main.slots.find(v => live(v).length);
      const first = live(s)[0]; o0.first = first;
      Object.assign(s, { pick: first, every: 70, ts: 1.3, p: { x: 0, y: 0, w: 8, h: 8 } });
      EDIT.page = "main"; EDIT.sel = s.id;
      const nTarget = () => gridOf("c:target1").slots.length;
      duplicateBox(s, "c:target1");
      const t = gridOf("c:target1").slots[0];
      const o = { first: o0.first, target: nTarget(), pick: t.pick, ids: live(t), ts: t.ts, every: t.every, loff: t.loff, p: t.p };
      const before = main.slots.length; duplicateBox(s);
      const dup = main.slots[main.slots.length - 1];
      o.dup = { added: main.slots.length - before, pick: dup.pick, ids: live(dup), ts: dup.ts, every: dup.every, loff: dup.loff, p: dup.p };
      return o;
    }, { ADD_FIELD });
    assert.equal(d.target, 1);
    for (const x of [d, d.dup]) {
      assert.ok(x.ids.length >= 1 && !x.ids.includes(d.first), "duplicate makes new tiles " + JSON.stringify(x));
      assert.equal(x.pick, x.ids[0], "the duplicate's setting points at its own tile");
      assert.equal(x.ts, 1.3); assert.equal(x.every, 70);
      assert.equal(x.loff, undefined); assert.notEqual(x.p && x.p.w, 8, "a copy's portrait place is its own, not copied");
    }
    console.log("✓ a duplicated or copied box carries the setting, remapped, and keeps its place of its own");
    assert.deepEqual(errors, [], "page errors");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
