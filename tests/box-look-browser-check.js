// Box appearance on the real dashboard, in Chromium (tools/shared/boxlook.js, tools/dash/grid.js):
//   - a box with no appearance (every box saved before this) has nothing extra on it and draws exactly as the theme says
//   - each choice reaches the drawn frame: surface, strength, edge and rules, title, padding, align, tint, accent
//   - a stack's tiles share the box's look, and a tile taking its turn changes nothing about it
//   - padding "none" is not used in a box that holds an input list
//   - a theme change (a scheduled theme switching) re-works the box's look against the new theme
//   - Reset appearance (removing the object) puts every box back, and the tile's own style is untouched
// Set BOXLOOK_SHOTS=/some/folder to also save a picture of each option.
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/box-look-browser-check.js
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

async function main() {
  await runSuite("box-look-browser-check", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("boxlook", {
      setup(dir, cfg) {
        const m = cfg.modules;
        m.look.settings.use = ""; m.look.settings.rules = [];
        const t = (id, type, settings, name) => ({ id, type, name, settings: settings || {} });
        m.tiles.settings.items.push(
          t("bl_a", "note", { text: ["Alpha box"] }, "Alpha"), t("bl_b", "note", { text: ["Beta box"] }, "Beta"), t("bl_c", "note", { text: ["Gamma box"] }, "Gamma"),
          t("bl_l", "list", {}, "Groceries"), t("bl_s1", "note", { text: ["Stack one"] }, "One"), t("bl_s2", "note", { text: ["Stack two"] }, "Two"), t("bl_k", "clock", {}, "Clock"));
        const main = m.pages.settings.items.find(p => p.id === "main");
        main.slots = [
          { id: "A", mod: "bl_a", x: 0, y: 0, w: 16, h: 12 }, { id: "B", mod: "bl_b", x: 16, y: 0, w: 16, h: 12 }, { id: "C", mod: "bl_c", x: 32, y: 0, w: 16, h: 12 },
          { id: "L", mod: "bl_l", x: 0, y: 12, w: 16, h: 12 }, { id: "S", mod: "bl_s1", more: ["bl_s2"], every: 5, x: 16, y: 12, w: 16, h: 12 },
          { id: "K", mod: "bl_k", x: 32, y: 12, w: 16, h: 12 },
        ];
      },
    });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const errors = [];
    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 800 }, useFixtures: true, label: "boxlook" });
    await ctx.addInitScript(() => { const n = Date.now.bind(Date); window.__skew = 0; Date.now = () => n() + window.__skew; });
    const page = await ctx.newPage();
    watchErrors(page, errors, { prefix: "dash" });
    await page.goto(srv.base + "/dash/content?still=1");
    await until(() => page.evaluate(() => ["A", "B", "C", "L", "S", "K"].every(id => document.querySelector('.slot[data-slot="' + id + '"] > [data-mod]'))), "five boxes", 20000);

    // what a box's card looks like, as the browser computed it
    const look = id => page.evaluate(id => {
      const slot = document.querySelector('.slot[data-slot="' + id + '"]'), card = [...slot.querySelectorAll(":scope > [data-mod]")].find(c => !c.hidden && !c.classList.contains("stk-off"));
      const cs = getComputedStyle(card), h3 = card.querySelector(":scope > h3"), h = h3 && getComputedStyle(h3);
      return { bg: cs.backgroundColor, bgImg: cs.backgroundImage, bw: cs.borderTopWidth, bl: cs.borderLeftWidth, bb: cs.borderBottomWidth, bc: cs.borderTopColor, shadow: cs.boxShadow, radius: cs.borderTopLeftRadius,
        padT: cs.paddingTop, padL: cs.paddingLeft, jc: cs.justifyContent, title: h3 ? h.display : null, tj: h ? h.justifyContent : null, accent: getComputedStyle(slot).getPropertyValue("--accent").trim(),
        attrs: slot.getAttributeNames().filter(n => n.startsWith("data-ap-")), style: slot.getAttribute("style") || "" };
    }, id);
    const set = (id, app) => page.evaluate(({ id, app }) => { const s = slotById(id); if (app === null) delete s.appearance; else s.appearance = app; boxLookAll(); }, { id, app });
    const alpha = c => { const m = /rgba\(([^)]*)\)/.exec(c); return m ? +m[1].split(",")[3] : 1; };

    // 1. nothing set: nothing extra, and every box draws the same as a box nobody touched
    const base = {}; for (const id of ["A", "B", "C", "L", "S", "K"]) base[id] = await look(id);
    for (const id in base){ assert.deepEqual(base[id].attrs, [], id + ": no appearance attributes"); assert.doesNotMatch(base[id].style, /--card|--surface|--accent|--border|--pad|--shadow/, id + ": no appearance variables"); }
    assert.equal(base.A.bg, base.B.bg); assert.equal(base.A.padT, base.B.padT);
    assert.ok(alpha(base.A.bg) > .5, "the theme's solid tile");
    assert.equal(base.A.title === "none", false, "titles show by default");

    // 2. surfaces
    await set("A", { surface:"clear" }); let a = await look("A"); assert.equal(alpha(a.bg), 0, "clear: no background"); assert.equal(a.bc, "rgba(0, 0, 0, 0)", "clear: no edge");
    await set("A", { surface:"clear", edge:"hairline" }); a = await look("A"); assert.notEqual(a.bc, "rgba(0, 0, 0, 0)", "an explicit edge shows on a clear surface"); assert.equal(a.bw, "1px");
    await set("A", { surface:"see-through", opacity:30 }); a = await look("A"); assert.ok(Math.abs(alpha(a.bg) - .3) < .01, "see-through strength " + a.bg);
    await set("A", { surface:"solid", opacity:30 }); a = await look("A"); assert.equal(a.bg, base.A.bg, "solid ignores a strength");
    await set("A", { surface:"tint", tint:"#ff6600", opacity:25 }); a = await look("A"); assert.match(a.bgImg, /linear-gradient/, "tint is an overlay"); assert.equal(a.bg, base.A.bg);
    await set("A", { surface:"scrim", opacity:80 }); a = await look("A"); assert.ok(Math.abs(alpha(a.bg) - .8) < .01); assert.equal(a.bg.startsWith("rgba(0, 0, 0"), true, "scrim is the theme's scrim color");
    const ink = await page.evaluate(() => getComputedStyle(document.querySelector('.slot[data-slot="A"] > .card h3, .slot[data-slot="A"] > .card')).color);
    assert.ok(/^rgb\((1[5-9]\d|2\d\d)/.test(ink), "light ink on a dark scrim: " + ink);

    // 3. edges
    await set("B", { edge:"none" }); let b = await look("B"); assert.equal(b.bw, "0px"); assert.equal(b.shadow, "none");
    await set("B", { edge:"outline" }); b = await look("B"); assert.equal(b.bw, "2px");
    await set("B", { edge:"soft" }); b = await look("B"); assert.equal(b.bw, "0px"); assert.notEqual(b.shadow, "none");
    await set("B", { edge:"rule-top" }); b = await look("B"); assert.equal(b.bw, "2px"); assert.equal(b.bl, "0px"); assert.equal(b.bb, "0px"); assert.equal(b.radius, "0px");
    await set("B", { edge:"rule-bottom" }); b = await look("B"); assert.equal(b.bb, "2px"); assert.equal(b.bw, "0px");
    await set("B", { edge:"rule-left" }); b = await look("B"); assert.equal(b.bl, "2px"); assert.equal(b.bw, "0px");
    await set("B", { edge:"rule-thick", accent:"#ff8800" }); b = await look("B"); assert.equal(b.bw, "4px"); assert.equal(b.bc, "rgb(255, 136, 0)");

    // 4. title, padding, align, accent
    await set("L", { title:"hide" }); let l = await look("L"); assert.equal(l.title, "none", "title hidden");
    await set("L", { title:"show", titleAlign:"center" }); l = await look("L"); assert.equal(l.title, "flex"); assert.equal(l.tj, "center");
    await set("L", { titleAlign:"right" }); l = await look("L"); assert.match(l.tj, /end$/);
    await set("L", { titleAlign:"left" }); l = await look("L"); assert.match(l.tj, /start$/);
    let c;
    await set("C", { pad:"none" }); c = await look("C"); assert.equal(c.padT, "0px"); assert.equal(c.padL, "0px");
    await set("C", { pad:"compact" }); c = await look("C"); assert.equal(c.padT, "10px");
    await set("C", { pad:"roomy" }); c = await look("C"); assert.equal(c.padT, "20px");
    await set("C", { align:"middle" }); c = await look("C"); assert.equal(c.jc, "center");
    await set("C", { align:"bottom" }); c = await look("C"); assert.match(c.jc, /end$/);
    await set("C", { accent:"#ff00aa" }); c = await look("C"); assert.equal(c.accent, "#ff00aa"); assert.equal((await look("A")).accent.toLowerCase().includes("ff00aa"), false, "the accent stays in its box");
    // theme titles off: Show brings the title back in this box only
    await page.evaluate(() => { document.documentElement.classList.add("notitles"); });
    await set("L", { title:"show" }); assert.equal((await look("L")).title, "flex", "Show beats a theme with titles off");
    await set("L", { title:undefined }); assert.equal((await look("L")).title, "none");
    await page.evaluate(() => { document.documentElement.classList.remove("notitles"); });

    // a tile that draws no frame of its own (the Clock) gets the box's frame once the box asks for one, and none until then
    const k0 = await look("K"); assert.equal(k0.bw, "0px"); assert.equal(alpha(k0.bg), 0, "a frameless tile has no frame by default");
    await set("K", { edge:"rule-top" }); let k = await look("K"); assert.ok(parseFloat(k.bw) >= 1.5, "a rule over a frameless tile (a fitted tile is zoomed): " + k.bw); assert.equal(k.bb, "0px");
    await set("K", { surface:"solid", edge:"hairline" }); k = await look("K"); assert.ok(parseFloat(k.bw) >= 1, k.bw); assert.ok(alpha(k.bg) > .5, "frameless tile on a solid surface");
    await set("K", null); k = await look("K"); assert.equal(k.bw, "0px"); assert.equal(alpha(k.bg), 0);

    // 5. input list: no padding "none"
    await set("L", { pad:"none" }); assert.notEqual((await look("L")).padT, "0px", "a box with an input list keeps its padding"); assert.equal((await look("L")).attrs.includes("data-ap-pad"), false);
    await set("L", { pad:"compact" }); assert.equal((await look("L")).padT, "10px");

    // 6. stacks: one look for every member, nothing changes when a tile takes its turn
    await set("S", { surface:"tint", tint:"#3366ff", edge:"outline", pad:"roomy", accent:"#22cc88" });
    const first = await look("S");
    await page.evaluate(() => { window.__skew += 6000; stackTick(); });
    await until(() => page.evaluate(() => [...document.querySelectorAll('.slot[data-slot="S"] > [data-mod]')].find(e => !e.classList.contains("stk-off")).dataset.mod === "bl_s2"), "the second tile's turn");
    const second = await look("S");
    assert.deepEqual(second, first, "the same look after a tile takes its turn");
    assert.equal(first.padT, "20px");

    // 7. a theme change re-works the look against the new theme: the box's solid card follows the light theme and comes back
    await set("B", { surface:"solid" }); await set("S", { surface:"tint", tint:"#3366ff" });
    const darkSolid = (await look("B")).bg, darkTint = (await look("S")).bgImg;
    await page.evaluate(() => { S("look").mode = "Light"; themeApply(); });
    const lightSolid = (await look("B")).bg;
    assert.notEqual(lightSolid, darkSolid, "the box's solid surface follows a light theme");
    assert.equal((await look("S")).attrs.includes("data-ap-surface"), true);
    await page.evaluate(() => { S("look").mode = "Dark"; themeApply(); });
    assert.equal((await look("B")).bg, darkSolid, "and the dark theme again");
    assert.equal((await look("S")).bgImg, darkTint);
    await set("B", null); await set("S", null);

    // 8. Reset appearance: every box back to what it was, tile style untouched
    await page.evaluate(() => { slotById("A").appearance = { surface:"clear" }; MODULES.bl_a.s.style = "Plain"; boxLookAll(); });
    for (const id of ["A", "B", "C", "L", "S", "K"]) await set(id, null);
    for (const id in base){ const r = await look(id); assert.deepEqual(r.attrs, [], id + " reset"); assert.equal(r.bg, base[id].bg, id + " bg back"); assert.equal(r.padT, base[id].padT); }
    assert.equal(await page.evaluate(() => MODULES.bl_a.s.style), "Plain", "Reset appearance leaves the tile's own style alone");

    assert.deepEqual(errors, [], "no script errors");
    console.log("box-look-browser-check passed");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
