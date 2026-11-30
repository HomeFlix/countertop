// Pictures of each box appearance option on the demo layout (a developer tool, not part of the checks).
// Run with: node tests/box-look-shots.js <folder>   (needs Node, Python 3 and Playwright with Chromium)
const fs = require("node:fs");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");
const out = process.argv[2] || "box-look-shots";

async function main() {
  await runSuite("box-look-shots", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("blshots", { setup(dir, cfg) {
      const L = cfg.modules.look.settings; L.use = ""; L.rules = []; L.bg = "Gradient"; L.gradient = "Ocean"; L.fx = "Off"; L.tiles = "Solid";
    } });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 800 }, useFixtures: true, deviceScaleFactor: 1, label: "blshots" });
    const page = await ctx.newPage();
    watchErrors(page, [], { prefix: "dash" });
    await page.goto(srv.base + "/dash/content?still=1");
    await until(() => page.evaluate(() => document.querySelectorAll(".slot .card").length > 6), "dashboard", 20000);
    fs.mkdirSync(out, { recursive: true });
    // the demo boxes: clock, weather, week, radar stack, groceries, dinner stack, team, small stack
    const ID = { clock:"m0mwnqp4uc", weather:"m1mwnqp4uc", week:"m2mwnqp4ud", radar:"m3mwnqp4ud", list:"m4mwnqp4ud", dinner:"m5mwnqp4ud", team:"m6mwnqp4ud", fun:"m7mwnqp4ud" };
    const set = (apps, mode) => page.evaluate(({ apps, ID, mode }) => {
      S("look").mode = mode || "Dark"; S("look").gradient = mode === "Light" ? "Mist" : "Ocean"; themeApply();
      for (const k in ID){ const s = slotById(ID[k]); if (apps[k]) s.appearance = apps[k]; else delete s.appearance; }
      boxLookAll();
    }, { apps, ID, mode });
    const shot = async (name, apps, mode) => { await set(apps, mode); await page.waitForTimeout(250); await page.screenshot({ path: out + "/" + name + ".png" }); console.log(name); };
    const surf = { clock:{ surface:"solid" }, weather:{ surface:"see-through", opacity:35 }, week:{ surface:"clear", edge:"hairline" }, radar:{ surface:"scrim", opacity:80 }, list:{ surface:"tint", tint:"#ff7a1a", opacity:30 }, dinner:{ surface:"tint", tint:"#2ec4b6", opacity:100 }, team:{ surface:"see-through", opacity:12 } };
    await shot("0-default", {});
    await shot("1-surfaces-dark", surf);
    await shot("2-surfaces-light", surf, "Light");
    await shot("3-edges", { clock:{ edge:"none" }, weather:{ edge:"outline" }, week:{ edge:"rule-top" }, list:{ edge:"soft" }, dinner:{ edge:"rule-thick", accent:"#ff7a1a" }, team:{ edge:"rule-left" }, fun:{ edge:"rule-bottom" } });
    await shot("4-title-pad-align", { clock:{ title:"hide", align:"bottom" }, weather:{ titleAlign:"center", pad:"roomy" }, week:{ title:"hide", pad:"none" }, list:{ titleAlign:"right", pad:"compact" }, dinner:{ pad:"none", align:"middle" }, team:{ title:"hide", align:"top" } });
    await shot("5-accent", { clock:{ accent:"#ff4d6d" }, weather:{ accent:"#ffd23f" }, week:{ accent:"#2ec4b6" }, radar:{ accent:"#9b5de5" }, list:{ accent:"#f15bb5" }, dinner:{ accent:"#ff7a1a" }, team:{ accent:"#2ec4b6" } });
  });
}
main().catch(e => { console.error(e); process.exit(1); });
