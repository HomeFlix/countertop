// The icon preference end to end in Chromium (tools/shared/icons.js, tools/dash/looks.js):
//   - Follow theme takes the icon style the theme recommends; a saved choice always wins over it
//   - Line, Accent line and Selective color draw the emoji in tiles as inline icons (and on the Next hours chart canvas), in the text,
//     accent or weather colors, and leave no color emoji behind; Words only leaves none either
//   - Controls: Settings → Icons offers Follow theme (the default for a new install) and the theme editor has an Icons choice
//   - community tiles get the icon style as a theme token
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/icons-check.js
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

// any emoji left in what a person can see (not the effects canvas)
const EMO = "(?:\\p{Emoji_Presentation}|\\p{Regional_Indicator})";
const leftovers = () => document.body.innerText.match(new RegExp(EMO, "gu")) || [];

async function main() {
  await runSuite("icons-check", async ({ openContext, watchErrors, onCleanup }) => {
    // one server per case: [name, general.emoji (undefined: a new install, which follows the theme), theme in use]
    const cases = [
      ["follow-everyday", undefined, ""],
      ["follow-newspaper", undefined, "builtin-newspaper"],
      ["saved-emoji-newspaper", "Emoji", "builtin-newspaper"],
      ["saved-follow-minimal", "Follow theme", "builtin-minimal"],
      ["line", "Line", ""],
      ["accent", "Accent line", ""],
      ["color-dark", "Selective color", ""],
      ["color-light", "Selective color", "builtin-light"],
      ["words", "No emoji", ""],
    ];
    const got = {};
    for (const [name, pref, theme] of cases) {
      const data = makeDataDir("icons", { setup: (dir, cfg) => {
        if (pref !== undefined) cfg.modules.general.settings.emoji = pref; else { delete cfg.modules.general.settings.emoji; cfg.schema = 6; }      // a new install: nothing saved for icons
        cfg.modules.look.settings.use = theme;
        cfg.modules.look.settings.rules = [];
      } });
      onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
      const srv = await startServer(data);
      onCleanup(() => srv.stop());
      const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, useFixtures: true, label: name });
      // what reaches the canvas: strokes of icon paths, and any emoji text that is still drawn
      await ctx.addInitScript(() => {
        window.__cv = { strokes: 0, emoji: [] };
        const st = CanvasRenderingContext2D.prototype.stroke;
        CanvasRenderingContext2D.prototype.stroke = function (p) { if (p instanceof Path2D) window.__cv.strokes++; return st.apply(this, arguments); };
        const ft = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (t) { if (/\p{Emoji_Presentation}/u.test(String(t)) && !(this.canvas && /^(fx|fun2)$/.test(this.canvas.id))) window.__cv.emoji.push(String(t)); return ft.apply(this, arguments); };
      });
      const errors = [];
      const page = await ctx.newPage();
      watchErrors(page, errors, { prefix: name });
      await page.goto(srv.base + "/dash/content?still=1", { waitUntil: "load" });
      await until(() => page.evaluate(() => typeof LOOK === "object" && LOOK.ready && document.querySelectorAll("#pages .card").length > 3), name + " dashboard", 20000);
      await page.waitForTimeout(3500);
      got[name] = await page.evaluate(() => {
        const col = e => getComputedStyle(e).color, any = s => document.querySelector(s);
        const text = col(document.querySelector(".card"));
        return { mode: LOOK.mode, gfx: LOOK.gfx, icons: document.querySelectorAll(".icn").length, left: [...document.body.innerText.matchAll(/(?:\p{Emoji_Presentation}|\p{Regional_Indicator})/gu)].map(m => m[0]),
          accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(), text, light: document.documentElement.classList.contains("light"),
          rain: any(".icn-rain") && col(any(".icn-rain")), sun: any(".icn-sun") && col(any(".icn-sun")), plain: any(".icn:not(.icn-rain):not(.icn-sun):not(.icn-moon):not(.icn-sunrise):not(.icn-sunset)") && col(any(".icn:not(.icn-rain):not(.icn-sun):not(.icn-moon):not(.icn-sunrise):not(.icn-sunset)")),
          html: document.documentElement.className, cv: window.__cv, token: typeof sbxTheme === "function" ? sbxTheme(document.querySelector(".card")).icons : null,
          tags: [...document.querySelectorAll(".icn")].map(e => e.dataset.ic) };
      });
      assert.deepEqual(errors, [], name + ": no script errors");
      await ctx.close();
      srv.stop();
    }
    const rgb = hex => { const n = parseInt(hex.slice(1), 16); return "rgb(" + [n >> 16, (n >> 8) & 255, n & 255].join(", ") + ")"; };

    // a new install on Everyday follows a theme that recommends color emoji
    assert.equal(got["follow-everyday"].mode, "emoji");
    assert.equal(got["follow-everyday"].icons, 0);
    assert.ok(got["follow-everyday"].left.length > 3, "color emoji show");
    // Newspaper recommends Line: a new install follows it
    assert.equal(got["follow-newspaper"].mode, "line");
    assert.ok(got["follow-newspaper"].icons > 5, "line icons show: " + got["follow-newspaper"].icons);
    assert.deepEqual(got["follow-newspaper"].left, [], "no color emoji beside the line icons");
    // a saved choice wins over the theme
    assert.equal(got["saved-emoji-newspaper"].mode, "emoji");
    assert.equal(got["saved-emoji-newspaper"].icons, 0);
    assert.ok(got["saved-emoji-newspaper"].left.length > 3);
    // a saved Follow theme follows (Minimal recommends Line)
    assert.equal(got["saved-follow-minimal"].mode, "line");
    assert.ok(got["saved-follow-minimal"].icons > 5);

    // Line: the text color; weather icons, the grocery tag and the chart's canvas icons are all drawn
    const L = got.line;
    assert.equal(L.mode, "line"); assert.ok(L.gfx);
    assert.ok(L.icons > 8, "icons show");
    assert.deepEqual(L.left, [], "no color emoji beside the line icons");
    assert.equal(L.plain, L.text, "Line icons are in the text color");
    assert.ok(L.cv.strokes > 0, "the Next hours chart draws icon strokes: " + L.cv.strokes);
    assert.deepEqual(L.cv.emoji, [], "no emoji text reaches the canvas");
    assert.equal(L.token, "line");
    for (const t of ["sun", "cloud-rain", "sunrise"]) assert.ok(L.tags.includes(t), t + " icon is on the screen");
    // Accent line
    assert.equal(got.accent.plain, rgb(got.accent.accent), "Accent line icons use the accent color");
    // Selective color: weather carries color, the rest stays in the text color
    const C = got["color-dark"];
    assert.equal(C.mode, "color");
    assert.equal(C.rain, rgb("#6cb6ff"), "rain is blue on dark");
    assert.equal(C.sun, rgb("#ffc857"), "sun is amber on dark");
    assert.equal(C.plain, C.text, "other icons stay in the text color");
    assert.ok(C.cv.strokes > 0);
    const CL = got["color-light"];
    assert.ok(CL.light);
    assert.equal(CL.rain, rgb("#1f6fc2"), "a darker blue on a light theme");
    assert.equal(CL.sun, rgb("#b36b00"));
    // Words only: nothing drawn, nothing left
    assert.equal(got.words.icons, 0);
    assert.deepEqual(got.words.left, []);
    assert.equal(got.words.token, "none");
    assert.equal(got["follow-everyday"].token, "emoji");

    // Controls
    const data = makeDataDir("icons-ctl", { setup: (dir, cfg) => { delete cfg.modules.general.settings.emoji; cfg.schema = 6; cfg.modules.look.settings.use = "builtin-newspaper"; } });
    onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
    const srv = await startServer(data);
    onCleanup(() => srv.stop());
    const ctx = await openContext({ base: srv.base, viewport: { width: 1280, height: 1000 }, useFixtures: true, realSaves: true, label: "controls" });
    const errs = [];
    const ctl = await ctx.newPage();
    watchErrors(ctl, errs, { prefix: "ctl", ignoreConsole: t => /reported: config: TypeError: Failed to fetch/.test(t) });
    await ctl.goto(srv.base + "/control", { waitUntil: "load" });
    await until(() => ctl.evaluate(() => typeof mods === "object" && !!mods.look && typeof emojiPicker === "function"), "Controls loaded");
    await ctl.evaluate(() => go("gen:icons"));
    await until(() => ctl.locator('input[name="emoji"]').count().then(n => n === 7), "seven icon choices");
    assert.equal(await ctl.locator('input[name="emoji"]:checked').getAttribute("value"), "Follow theme", "a new install follows the theme");
    assert.ok((await ctl.locator(".emopt").first().innerText()).toLowerCase().includes("line icons"), "Follow theme says what the theme recommends");
    assert.ok(await ctl.locator('.emopt .icn').count() >= 6, "the examples are drawn with the real icons");
    await ctl.locator('input[name="emoji"][value="Selective color"]').check();
    await until(() => ctl.evaluate(() => mods.general.settings.emoji === "Selective color"), "choice saved in the form");
    // a theme editor Icons choice
    await ctl.evaluate(() => go("looks"));
    assert.ok(await ctl.evaluate(() => ICONLIB.KINDS.length === 6 && LOOK_KEYS.includes("icons")), "icons is a theme setting");
    const row = await ctl.evaluate(() => typeof LTAB_KEYS === "object" && LTAB_KEYS.type.includes("icons"));
    assert.ok(row, "the theme editor lists the Icons setting");
    assert.deepEqual(errs, [], "no script errors in Controls");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
