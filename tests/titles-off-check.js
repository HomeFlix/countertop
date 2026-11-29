// With Titles off, a tile's name is hidden, but a count that shares its heading stays: Planes' "N within X mi" is
// information, not a title. Draws the Planes tile with demo planes and checks both with Titles on and off.
// Run with: node tests/titles-off-check.js   (needs Playwright + Chromium)
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

async function main() {
  await runSuite("titles-off-check", async ({ openContext, onCleanup }) => {
    const data = makeDataDir("titles-off");
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, useFixtures: true });
    const page = await ctx.newPage();
    await page.goto(srv.base + "/dash/content?preview=1&still=1&solo=planes&w=40&h=16", { waitUntil: "load" });
    await until(() => page.evaluate(() => { const s = document.querySelector("[data-type=planes] .side h3 small"); return s && s.textContent.trim(); }), "planes count", 15000);
    const read = () => page.evaluate(() => {
      const vis = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== "none";
      return { name: vis(document.querySelector("[data-type=planes] .side h3 .nm")), count: vis(document.querySelector("[data-type=planes] .side h3 small")), notitles: document.documentElement.classList.contains("notitles") };
    });
    const on = await read();
    assert.deepEqual([on.name, on.count], [true, true], "Titles on shows the name and the count: " + JSON.stringify(on));
    await page.evaluate(() => document.documentElement.classList.add("notitles"));
    const off = await read();
    assert.equal(off.name, false, "Titles off still shows the Planes name");
    assert.equal(off.count, true, "Titles off hides the plane count");
    console.log("✓ Titles off hides the Planes name and keeps its count");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
