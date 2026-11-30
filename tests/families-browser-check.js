// Tile style families and Follow theme in the dashboard, in Chromium (tools/shared/families.js, tools/dash/designer.js, editor.js):
//   - a theme with no family (every existing theme) is Standard, and Clock and Weather draw exactly as before
//   - a theme's family reaches the page (data-family) and the dashboard
//   - a tile that offers Follow theme (a stand-in until a tile ships one) draws the family's answer, switches when the theme does,
//     and keeps an explicit style or a saved design whatever the theme says
//   - the editor says what Follow theme currently means, and looking at it saves nothing
// Needs Node, Python 3 and Playwright with Chromium. Run with: node tests/families-browser-check.js
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { until, makeDataDir, startServer, runSuite } = require("./pw-helper");

async function main() {
  await runSuite("families-browser-check", async ({ openContext, watchErrors, onCleanup }) => {
    const cases = [["standard", undefined], ["editorial", "Editorial"]];
    const got = {};
    for (const [name, fam] of cases) {
      const data = makeDataDir("families", { setup: (dir, cfg) => {
        cfg.modules.look.settings.use = ""; cfg.modules.look.settings.rules = [];
        if (fam) cfg.modules.look.settings.tileStyle = fam;
      } });
      onCleanup(() => fs.rmSync(data, { recursive: true, force: true }));
      const srv = await startServer(data);
      onCleanup(() => srv.stop());
      const ctx = await openContext({ base: srv.base, viewport: { width: 1920, height: 1080 }, useFixtures: true, label: name });
      const errors = [];
      const page = await ctx.newPage();
      watchErrors(page, errors, { prefix: name });
      await page.goto(srv.base + "/dash/content?still=1", { waitUntil: "load" });
      await until(() => page.evaluate(() => typeof LOOK === "object" && LOOK.ready && document.querySelectorAll("#pages .card").length > 3), name + " dashboard", 20000);
      got[name] = await page.evaluate(() => {
        const out = { family: document.documentElement.dataset.family, themeFamily: THEMEV.tileStyle };
        const clock = Object.values(MODULES).find(m => m.type === "clock"), weather = Object.values(MODULES).find(m => m.type === "weather");
        out.clock = { saved: clock.s.style, drawn: styleOf(clock), cls: (MOUNTED[clock.id].querySelector(".m-clock") || {}).className };
        out.weather = { saved: weather && weather.s.style, drawn: weather && styleOf(weather) };
        // a stand-in for a tile that offers Follow theme: Clock with a style list that does
        const D = TYPES.clock.settings.style, was = JSON.stringify(D);
        Object.assign(D, { choices: ["Follow theme", "Classic", "Serif", "Digital"], default: "Follow theme", fam: { editorial: "Serif", instrument: "Digital" } });
        const saved = clock.s.style;
        clock.s.style = "Follow theme"; render(clock.id);
        out.follow = { drawn: styleOf(clock), cls: MOUNTED[clock.id].querySelector(".m-clock").className, saved: clock.s.style, desc: FAMILYLIB.describe(D, clock.s.style, THEMEV.tileStyle) };
        THEMEV.tileStyle = "Instrument"; render(clock.id);
        out.instrument = { drawn: styleOf(clock), cls: MOUNTED[clock.id].querySelector(".m-clock").className, saved: clock.s.style };
        THEMEV.tileStyle = "Soft"; render(clock.id);
        out.unknown = styleOf(clock);
        THEMEV.tileStyle = "Instrument";
        clock.s.style = "Classic"; render(clock.id);
        out.explicit = { drawn: styleOf(clock), cls: MOUNTED[clock.id].querySelector(".m-clock").className };
        clock.s.style = "Follow theme";
        clock.s.design = { on: true, ref: "x", name: "x", parts: {} };
        out.design = FAMILYLIB.resolve(D, clock.s.style, THEMEV.tileStyle, designOf(clock)).via;
        clock.s.design = null; render(clock.id);
        // the editor: the Follow theme button says what it means, and is the one marked
        EDIT.tile = clock.id;
        const html = styleChooser(clock, null);
        out.chooser = { follow: /data-v="p:Follow theme" class="on">Follow theme: Digital</.test(html), real: !/Start over/.test(html) && /data-v="p:Serif"/.test(html), presets: presetsOf(clock) };
        out.savedAfter = clock.s.style;
        Object.assign(D, JSON.parse(was)); delete D.fam; clock.s.style = saved;
        return out;
      });
      assert.deepEqual(errors, [], name + ": no script errors");
      await ctx.close();
      srv.stop();
    }
    const S = got.standard, E = got.editorial;
    assert.equal(S.family, "standard"); assert.equal(S.themeFamily, "Standard", "a theme that says nothing is Standard");
    assert.equal(E.family, "editorial"); assert.equal(E.themeFamily, "Editorial");
    for (const g of [S, E]) {
      assert.equal(g.clock.drawn, g.clock.saved, "Clock draws the style it saved, in any family");
      assert.equal(g.weather.drawn, g.weather.saved, "Weather too");
    }
    assert.equal(S.clock.cls, E.clock.cls, "Clock looks the same under Standard and Editorial");
    // the stand-in tile
    assert.equal(S.follow.drawn, "Classic", "Follow theme under Standard is today's look");
    assert.equal(E.follow.drawn, "Serif", "Follow theme under Editorial takes the family's answer");
    assert.match(E.follow.cls, /cs-serif/);
    assert.equal(E.follow.saved, "Follow theme", "the resolved style is not saved over Follow theme");
    assert.equal(E.follow.desc, "Follow theme: Serif");
    assert.equal(E.instrument.drawn, "Digital", "a theme switch restyles Follow theme tiles");
    assert.match(E.instrument.cls, /cs-digital/);
    assert.equal(E.instrument.saved, "Follow theme");
    assert.equal(E.unknown, "Classic", "an unknown family is Standard");
    assert.equal(E.explicit.drawn, "Classic"); assert.match(E.explicit.cls, /cs-classic/, "an explicit style wins over the theme");
    assert.equal(E.design, "design", "a saved design wins");
    assert.ok(E.chooser.follow && E.chooser.real, "the editor lists Follow theme with its meaning, beside the real styles");
    assert.equal(JSON.stringify(E.chooser.presets), JSON.stringify(["Classic", "Serif", "Digital"]), "designs start from real styles only");
    assert.equal(E.savedAfter, "Follow theme", "looking at the editor saves nothing");
    console.log("✓ families and Follow theme: dormant for every existing tile, correct for a tile that offers it");
  });
}
main().catch(e => { console.error(e); process.exit(1); });
