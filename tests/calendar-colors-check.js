// Each calendar's own color marks its events in Week ahead, Month and Next hours, as it already does in Agenda, Next event
// and Timeline. Uses the demo calendars (Family blue, School orange) at a fixed time of day.
// Run with: node tests/calendar-colors-check.js   (needs Playwright + Chromium)
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

const NOW = "2026-11-19T09:24:00";      // the browser's own time zone, so Today's events are still ahead
const FREEZE = "(() => { const R = Date, T = new R(" + JSON.stringify(NOW) + ").getTime(); class FD extends R { constructor(...a) { if (a.length === 0) super(T); else super(...a); } static now() { return T; } } window.Date = FD; })();\n";
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return "rgb(" + [n >> 16, (n >> 8) & 255, n & 255].join(", ") + ")"; };

async function main() {
  await runSuite("calendar-colors-check", async ({ openContext, onCleanup }) => {
    const data = makeDataDir("calcolors", { setup(dir, cfg) {
      cfg.modules.tiles.settings.items.push({ id: "t_week", type: "week", settings: {} }, { id: "t_month", type: "month", settings: {} }, { id: "t_nh", type: "nexthours", settings: {} });
      const main = cfg.modules.pages.settings.items.find(p => p.id === "main");
      main.slots = [{ id: "c1", mod: "t_week", x: 0, y: 0, w: 48, h: 8 }, { id: "c2", mod: "t_month", x: 0, y: 9, w: 24, h: 22 }, { id: "c3", mod: "t_nh", x: 25, y: 9, w: 23, h: 14 }];
    } });
    onCleanup(() => require("node:fs").rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, useFixtures: true, demoTime: NOW });
    await ctx.addInitScript(FREEZE + `(() => { const rec = window.__drawn = new Set(), norm = v => typeof v === "string" ? v.toLowerCase() : "";
      const P = CanvasRenderingContext2D.prototype;
      for (const m of ["stroke", "fill"]) { const f = P[m]; P[m] = function () { rec.add(norm(m === "stroke" ? this.strokeStyle : this.fillStyle)); return f.apply(this, arguments); }; } })();`);
    const page = await ctx.newPage();
    await page.goto(srv.base + "/dash/content?still=1", { waitUntil: "load" });
    await until(() => page.evaluate(() => ["week", "month", "nexthours"].every(t => { const c = document.querySelector("[data-type=" + t + "]"); return c && c.clientWidth > 0; }) && STATE.events && STATE.events.length && document.querySelectorAll(".m-week .ev").length), "tiles", 15000);
    await page.waitForTimeout(1500);
    const failures = [], seen = {};
    // Week ahead and Month: every calendar event carries its calendar's color
    for (const [type, sel, prop] of [["week", ".day .ev:not(.team):not(.hol)", "borderLeftColor"], ["month", ".cell .e:not(.team):not(.hol)", "boxShadow"]]) {
      const res = await page.evaluate(([sel, prop]) => [...document.querySelectorAll("[data-type] " + sel)].map(el => {
        const text = el.textContent, ev = STATE.events.find(e => e.summary && e.color && text.includes(e.summary));
        return ev ? { summary: ev.summary, color: ev.color, got: getComputedStyle(el)[prop] } : null;
      }).filter(Boolean), [sel, prop]);
      assert.ok(res.length >= 4, type + " drew too few calendar events to mean anything: " + res.length);
      for (const r of res) { seen[r.color] = (seen[r.color] || 0) + 1; if (!r.got.includes(rgb(r.color))) failures.push(type + ": “" + r.summary + "” should be " + r.color + " but is " + r.got); }
    }
    assert.ok(Object.keys(seen).length >= 2, "the demo should have events from two calendars: " + JSON.stringify(seen));
    // Next hours (a canvas): the colors it drew include both calendars' colors for the events inside the chart
    const want = await page.evaluate(() => { const now = Date.now(); return [...new Set(STATE.events.filter(e => !e.allDay && evDate(e).getTime() > now && evDate(e).getTime() < now + 8 * 3600e3).map(e => e.color))]; });
    const drawn = await page.evaluate(() => [...window.__drawn]);
    assert.ok(want.length >= 2, "two calendars' events should be in the chart window: " + JSON.stringify(want));
    for (const c of want) if (!drawn.includes(c.toLowerCase())) failures.push("nexthours: no event marker in " + c);
    assert.deepEqual(failures, [], "events without their calendar's color:\n  " + failures.join("\n  "));
    console.log("✓ calendar colors show in Week ahead, Month and Next hours (" + Object.entries(seen).map(([k, v]) => k + " ×" + v).join(", ") + ")");
  });
}
main().catch(e => { console.error(e); process.exitCode = 1; });
