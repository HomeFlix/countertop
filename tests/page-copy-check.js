// Copying: a box can be copied to another page from the on-screen editor, and a page can be duplicated in Controls. Either way the
// copy gets its own tiles (changing one never changes the other), and the original is left as it was.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/page-copy-check.js
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

async function main() {
  const ok = await runSuite("page-copy-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("pagecopy", {
      setup: (dir, cfg) => { cfg.modules.pages.settings.items.push({ id: "target1", name: "Target", on: true, cols: 48, slots: [] }); },
    });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, useFixtures: true, interceptReports: true, label: "copy" });
    const page = await ctx.newPage();
    watchErrors(page, [], { prefix: "dash" });

    // 1. copy a box to another page from the editor
    await page.goto(srv.base + "/dash/content?still=1", { waitUntil: "load" });
    await until(() => page.evaluate(() => document.querySelectorAll(".card").length > 3), "cards");
    const r = await page.evaluate(() => {
      dashEdit(true);
      const main = gridOf("main"), s = main.slots.find(v => live(v).length), tid = live(s)[0], type = tileItem(tid).type;
      tileItem(tid).settings.__marker = "orig";
      const before = {main: main.slots.length, tiles: tileItems().length, target: gridOf("c:target1").slots.length};
      EDIT.page = "main"; EDIT.sel = s.id; EDIT.tile = tid;
      const offered = copyTargets().includes("c:target1") && !copyTargets().includes("main") && !copyTargets().includes("night");
      duplicateBox(s, "c:target1");
      const t = gridOf("c:target1").slots, nid = t[0] && live(t[0])[0];
      const ntile = nid && tileItem(nid);
      if (ntile) ntile.settings.__marker = "changed";
      return {offered, before, after: {main: main.slots.length, tiles: tileItems().length, target: t.length}, sameType: !!ntile && ntile.type === type, newId: nid !== tid, orig: tileItem(tid).settings.__marker, copy: ntile && ntile.settings.__marker, stillOn: EDIT.page};
    });
    assert.ok(r.offered, "the page picker offers the other pages, not this one or the night page");
    assert.equal(r.after.main, r.before.main, "the box stays on its own page");
    assert.equal(r.after.target, 1, "the target page got one box");
    assert.equal(r.after.tiles, r.before.tiles + 1, "the tile was copied, not shared");
    assert.ok(r.sameType && r.newId, "the copy is a new tile of the same type");
    assert.equal(r.orig, "orig"); assert.equal(r.copy, "changed", "changing the copy leaves the original alone");
    assert.equal(r.stillOn, "main", "the editor stays on the page the box came from");

    // 2. duplicate a page in Controls
    const cp = await ctx.newPage();
    watchErrors(cp, [], { prefix: "control" });
    await cp.goto(srv.base + "/control", { waitUntil: "load" });
    await until(() => cp.evaluate(() => typeof dupPage === "function" && gpAll().length > 2), "Controls ready");
    const d = await cp.evaluate(() => {
      const before = {pages: gpAll().length, tiles: tileList().length}, src = cpById("target1");
      const main = gpAll().find(p => p.id === "main"), nMain = main.slots.length, tilesInMain = [].concat(...main.slots.map(smods)).length;
      dupPage("main");
      const copy = gpAll()[gpAll().length - 1];
      const ids = [].concat(...copy.slots.map(smods));
      return {pages: gpAll().length - before.pages, name: copy.name, slots: copy.slots.length === nMain, newTiles: tileList().length - before.tiles === tilesInMain,
        fresh: ids.every(id => ![].concat(...main.slots.map(smods)).includes(id)), on: copy.on, saved: !!copy.saved, srcKept: !!src};
    });
    assert.equal(d.pages, 1); assert.equal(d.name, "Main copy"); assert.ok(d.slots && d.newTiles && d.fresh, "the page copy has its own boxes and tiles");
    assert.ok(d.on && !d.saved, "the copy is a normal page"); 
    console.log("✓ a box copies to another page, and a page duplicates in Controls, each with its own tiles");
  });
  process.exit(ok ? 0 : 1);
}
main();
