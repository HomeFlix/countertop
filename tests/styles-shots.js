// Renders Forecast and Countdown in each tile style family at several box shapes and saves screenshots (run by hand, not part of CI).
// Usage: SHOTS_OUT=/some/dir node tests/styles-shots.js
const fs = require("node:fs");
const path = require("node:path");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");
const OUT = process.env.SHOTS_OUT || path.join(__dirname, "..", "test-results", "styles-shots");
const SHAPES = { small: [8, 10], usual: null, large: [24, 20], wide: [24, 8], tall: [8, 24] };
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  await runSuite("styles-shots", async ({ openContext, watchErrors, onCleanup }) => {
    const data = makeDataDir("shots"); onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data); onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, useFixtures: true, label: "shots" });
    const page = await ctx.newPage(); const errors = []; watchErrors(page, errors, { prefix: "shots" });
    const report = [];
    for (const type of ["forecast", "countdown"]) for (const [shape, sz0] of Object.entries(SHAPES)) for (const fam of ["Standard", "Editorial", "Instrument"]) {
      await page.goto(srv.base + "/dash/content?preview=1&solo=" + type + (sz0 ? "&w=" + sz0[0] + "&h=" + sz0[1] : "") + "&still=1", { waitUntil: "load" });
      await until(() => page.evaluate(() => typeof MODULES === "object" && Object.keys(MODULES).length && document.querySelector("[data-type]:not(.tc)")?.clientWidth), type, 10000);
      await page.waitForTimeout(300);
      const info = await page.evaluate(async ([fam, type]) => {
        THEMEV.tileStyle = fam; document.documentElement.dataset.family = fam.toLowerCase();
        const m = Object.values(MODULES).find(x => x.type === type); render(m.id); await new Promise(r => setTimeout(r, 250));
        const c = document.querySelector("[data-type=" + type + "]:not(.tc)"), r = c.getBoundingClientRect();
        const rows = c.querySelectorAll(".fr").length, over = c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1;
        const vis = [...c.querySelectorAll(".fr")].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom <= r.bottom + 1 && b.right <= r.right + 1; }).length;
        return { style: styleOf(m), box: Math.round(r.width) + "x" + Math.round(r.height), rows, vis, over, cls: c.className };
      }, [fam, type]);
      const el = await page.$("[data-type=" + type + "]:not(.tc)");
      await el.screenshot({ path: path.join(OUT, type + "-" + shape + "-" + fam.toLowerCase() + ".png") });
      report.push([type, shape, fam, JSON.stringify(info)].join(" | "));
    }
    fs.writeFileSync(path.join(OUT, "report.txt"), report.join("\n") + "\nerrors: " + JSON.stringify(errors) + "\n");
    console.log(report.join("\n")); console.log("errors", errors);
  });
})();
