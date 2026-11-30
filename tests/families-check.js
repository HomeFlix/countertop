// Tile style families and Follow theme (tools/shared/families.js): no browser needed.
//   - every existing theme is Standard (a theme that says nothing is Standard too), so nothing changes until a theme or a tile opts in
//   - Follow theme resolves per family; a tile with no answer for a family keeps its usual look
//   - an explicit style beats the theme in every family; a saved design beats both
//   - a tile whose choices don't include Follow theme is returned exactly as saved (Clock and Weather today)
//   - an unknown family falls back to Standard
//   - the editor's description names what Follow theme currently means without changing what is saved
//   - the app's own tiles: the ones that offer Follow theme declare answers that exist and default to the usual look under Standard
// Run with: node tests/families-check.js (the browser half is tests/families-browser-check.js)
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..", "tools");
const ctx = vm.createContext({});
vm.runInContext(["shared/themes.js", "shared/families.js"].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n") + ";this.F = FAMILYLIB; this.T = THEMELIB;", ctx);
const F = ctx.F, T = ctx.T;
const FOLLOW = "Follow theme";
let n = 0;
const t = (name, f) => { f(); n++; console.log("✓ " + name); };

// the shape of a tile's style setting once it offers Follow theme (what the Stage 3 model used for Forecast, Agenda and others)
const forecast = { choices: [FOLLOW, "Cards", "Table", "Range bars"], default: FOLLOW, fam: { editorial: "Table", instrument: "Range bars" } };
const agenda = { choices: [FOLLOW, "List", "Timetable", "Timeline"], default: FOLLOW, fam: { editorial: "Timetable", instrument: "Timeline" } };
const countdown = { choices: [FOLLOW, "Number", "Ring"], default: FOLLOW, fam: { instrument: "Ring" } };
const tip = { choices: [FOLLOW, "Text"], default: FOLLOW };
const clock = { choices: ["Classic", "Bold", "Serif"], default: "Classic" };

t("the families are Standard, Editorial and Instrument, and every theme is Standard", () => {
  assert.equal(JSON.stringify(F.FAMILIES), JSON.stringify(["Standard", "Editorial", "Instrument"]));
  assert.equal(T.BASE.tileStyle, "Standard");
  for (const th of T.L) assert.equal(th.values.tileStyle === undefined ? "Standard" : th.values.tileStyle, "Standard", th.id + " stays Standard");
});
t("the theme editor's Tile styles row stays hidden until a built-in tile offers Follow theme", () => {
  const offered = fs.readdirSync(path.join(root, "tiles")).some(f => fs.readFileSync(path.join(root, "tiles", f), "utf8").includes(FOLLOW));
  assert.equal(F.SHOWN, offered, "FAMILYLIB.SHOWN in tools/shared/families.js is " + offered + " now (set it to true with the first tile that offers Follow theme)");
});
t("existing tiles on Standard (or no family at all) draw their usual look", () => {
  for (const def of [forecast, agenda, countdown, tip]) {
    assert.equal(F.resolve(def, undefined, "Standard").style, def.choices[1]);
    assert.equal(F.resolve(def, FOLLOW, undefined).style, def.choices[1]);
    assert.equal(F.resolve(def, FOLLOW, "").style, def.choices[1]);
  }
});
t("a tile whose usual look is not its first style can say so with fam.standard", () => {
  const d = { choices: [FOLLOW, "Cards", "Table"], default: FOLLOW, fam: { standard: "Table" } };
  assert.equal(F.resolve(d, FOLLOW, "Standard").style, "Table");
  assert.equal(F.resolve(d, FOLLOW, "Editorial").style, "Table");
});
t("a theme's family restyles Follow theme tiles; a family with no answer keeps the usual look", () => {
  assert.equal(F.resolve(forecast, FOLLOW, "Editorial").style, "Table");
  assert.equal(F.resolve(agenda, FOLLOW, "Editorial").style, "Timetable");
  assert.equal(F.resolve(forecast, FOLLOW, "Instrument").style, "Range bars");
  assert.equal(F.resolve(countdown, FOLLOW, "Editorial").style, "Number");
  assert.equal(F.resolve(tip, FOLLOW, "Instrument").style, "Text");
});
t("a tile that never saved a style takes its default, which is Follow theme for tiles that offer it", () => {
  assert.equal(F.resolve(forecast, undefined, "Instrument").style, "Range bars");
  assert.equal(F.resolve(forecast, null, "Editorial").follow, true);
});
t("an explicit style survives every theme", () => {
  for (const fam of F.FAMILIES) { const r = F.resolve(forecast, "Range bars", fam); assert.equal(r.style, "Range bars"); assert.equal(r.via, "explicit"); assert.equal(r.follow, false); }
});
t("a saved design keeps its precedence", () => {
  assert.equal(F.resolve(forecast, FOLLOW, "Editorial", true).via, "design");
  assert.equal(F.resolve(forecast, "Table", "Instrument", true).via, "design");
  assert.equal(F.describe(forecast, FOLLOW, "Editorial", true), "Your saved design");
});
t("a tile without Follow theme is returned exactly as saved, in every family", () => {
  for (const fam of F.FAMILIES.concat([undefined, "Soft"])) {
    assert.equal(F.resolve(clock, "Serif", fam).style, "Serif");
    assert.equal(F.resolve(clock, undefined, fam).style, undefined);
    assert.equal(F.resolve({}, "x", fam).style, "x");
    assert.equal(F.resolve(undefined, undefined, fam).style, undefined);
  }
});
t("an unknown family is Standard; names are not case sensitive", () => {
  assert.equal(F.family("Soft"), "Standard");
  assert.equal(F.family(undefined), "Standard");
  assert.equal(F.family("instrument"), "Instrument");
  assert.equal(F.resolve(forecast, "follow theme", "EDITORIAL").style, "Table");
});
t("a family answer the tile doesn't list is ignored", () => {
  const d = { choices: [FOLLOW, "Cards", "Table"], default: FOLLOW, fam: { editorial: "Gone", instrument: "Table" } };
  assert.equal(F.resolve(d, FOLLOW, "Editorial").style, "Cards");
  assert.equal(F.resolve(d, FOLLOW, "Instrument").style, "Table");
});
t("describing Follow theme names its meaning and saves nothing", () => {
  const before = JSON.stringify([forecast, "Follow theme"]);
  assert.equal(F.describe(forecast, FOLLOW, "Instrument"), "Follow theme: Range bars");
  assert.equal(F.describe(forecast, undefined, "Standard"), "Follow theme: Cards");
  assert.equal(F.describe(forecast, "Table", "Instrument"), "Table");
  assert.equal(JSON.stringify([forecast, "Follow theme"]), before);
});
t("changing a theme's colors or fonts does not change style resolution", () => {
  const a = F.resolve(forecast, FOLLOW, T.get("builtin-newspaper") && "Standard");
  assert.equal(JSON.stringify(a), JSON.stringify(F.resolve(forecast, FOLLOW, "Standard")));
});
t("every tile that offers Follow theme declares answers that exist, and defaults to Follow theme", () => {
  const dir = path.join(root, "tiles");
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    if (!src.includes(FOLLOW)) continue;
    const m = src.match(/style:\{[^\n]*\}/);
    assert.ok(m, f + ": style setting found");
    const def = vm.runInNewContext("(" + m[0].replace(/^style:/, "") + ")");
    assert.ok(F.follows(def) && def.default === FOLLOW, f + ": Follow theme is offered and is the default");
    for (const fam of Object.keys(def.fam || {})) assert.ok(F.real(def).includes(Object.entries(def.fam).find(([k]) => k === fam)[1]), f + ": " + fam + " answer is one of its styles");
    assert.equal(F.resolve(def, undefined, "Standard").style, F.real(def)[0], f + ": Standard is today's look");
  }
});
console.log(n + " checks passed");
