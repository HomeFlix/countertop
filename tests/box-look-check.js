// Box appearance (tools/shared/boxlook.js): the pure rules, no browser needed.
//   - nothing set (or an empty or unknown object) means nothing is drawn differently: a box saved before this follows the theme
//   - each field is independent of the others; unknown values are dropped; strengths are kept in their range and only for surfaces that take one
//   - the accent order: box accent, then the theme's when "Theme colors win" is on, then a tile's own color, then the theme's
//   - a tint never makes text unreadable; a scrim is always dark enough for its ink, and the ink suits the scrim
//   - padding "none" is ignored for a box that holds an input list
// Run with: node tests/box-look-check.js (the browser half is tests/box-look-browser-check.js)
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..", "tools");
const ctx = vm.createContext({});
vm.runInContext(["shared/themes.js", "shared/boxlook.js"].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n") + ";this.B = BOXLOOK; this.T = THEMELIB;", ctx);
const B = ctx.B, T = ctx.T;
const dark = Object.assign({}, T.BASE), light = Object.assign({}, T.BASE, {mode:"Light"});
let n = 0;
const t = (name, f) => { f(); n++; console.log("✓ " + name); };
const J = o => JSON.parse(JSON.stringify(o));

t("nothing set draws nothing", () => {
  for (const a of [undefined, null, {}, [], "x", 3, {surface:"bogus", edge:7, tint:"red", accent:"#12"}]){
    assert.equal(B.norm(a), undefined);
    const r = B.resolve(a, dark); assert.deepEqual(J(r.vars), {}); assert.deepEqual(J(r.attrs), {});
  }
});
t("norm keeps valid values, drops the rest, and is stable", () => {
  const o = B.norm({surface:"Tint", edge:"rule-top", title:"hide", titleAlign:"center", pad:"none", align:"bottom", tint:"#ABCDEF", accent:"#112233", opacity:50, junk:1});
  assert.deepEqual(J(o), {surface:"tint", edge:"rule-top", title:"hide", titleAlign:"center", pad:"none", align:"bottom", tint:"#abcdef", accent:"#112233", opacity:50});
  assert.deepEqual(J(B.norm(o)), J(o));
  assert.equal(B.norm({edge:"zigzag", title:"maybe", pad:"huge"}), undefined);
});
t("a strength is clamped to the surface's range and dropped for solid and clear", () => {
  assert.equal(B.norm({surface:"scrim", opacity:5}).opacity, 70);
  assert.equal(B.norm({surface:"scrim", opacity:500}).opacity, 100);
  assert.equal(B.norm({surface:"tint", opacity:1}).opacity, 10);
  assert.equal(B.norm({surface:"see-through", opacity:40.6}).opacity, 41);
  assert.deepEqual(J(B.norm({surface:"solid", opacity:40})), {surface:"solid"});
  assert.equal(B.norm({surface:"clear", opacity:40}).opacity, undefined);
  assert.equal(B.norm({opacity:"x"}), undefined);
  assert.equal(B.norm({opacity:30}).opacity, 30);      // Follow theme: kept, used when the theme's own surface is see-through
});
t("fields are independent: each one sets only its own variables", () => {
  const only = (a, keys) => { const r = B.resolve(a, dark); assert.deepEqual(Object.keys(r.vars).sort().concat(Object.keys(r.attrs).sort()), keys.sort(), JSON.stringify(a)); return r; };
  only({title:"hide"}, ["data-ap-title"]);
  only({titleAlign:"right"}, ["data-ap-ta"]);
  only({align:"middle"}, ["data-ap-align"]);
  only({pad:"compact"}, ["--pad-y", "--pad-x", "data-ap-pad"]);
  only({edge:"soft"}, ["--border-w", "--shadow", "data-ap-edge"]);
  only({edge:"hairline"}, ["--border-w", "--surface-line", "--shadow", "data-ap-edge"]);
  only({accent:"#ff8800"}, ["--accent", "--on-accent", "data-ap-accent"]);
  only({surface:"solid"}, ["--card", "--surface", "data-ap-surface"]);
});
t("surfaces", () => {
  const solid = T.resolve(dark).card;
  assert.equal(B.resolve({surface:"solid"}, dark).vars["--card"], solid);
  assert.equal(B.resolve({surface:"solid"}, Object.assign({}, dark, {tiles:"Clear"})).vars["--card"], solid);      // solid beats the theme's clear
  assert.match(B.resolve({surface:"clear"}, dark).vars["--card"], /,0\)$/);
  assert.match(B.resolve({surface:"see-through", opacity:40}, dark).vars["--card"], /,0\.400\)$/);
  assert.match(B.resolve({surface:"see-through"}, dark).vars["--card"], /,0\.600\)$/);      // theme not see-through: 60
  assert.match(B.resolve({surface:"see-through"}, Object.assign({}, dark, {tiles:"See-through", opacity:75})).vars["--card"], /,0\.750\)$/);
  // Follow theme with a strength: only a see-through theme uses it
  assert.deepEqual(J(B.resolve({opacity:30}, dark).vars), {});
  assert.match(B.resolve({opacity:30}, Object.assign({}, dark, {tiles:"See-through"})).vars["--card"], /,0\.300\)$/);
  const tint = B.resolve({surface:"tint", tint:"#ff0000", opacity:20}, dark);
  assert.equal(tint.vars["--card"], solid); assert.match(tint.vars["--box-tint"], /^rgba\(255,0,0,0\.200\)$/);
  // a tint with no color uses the box accent, then the theme's
  assert.match(B.resolve({surface:"tint", accent:"#00ff00"}, dark).vars["--box-tint"], /^rgba\(0,255,0,/);
  assert.match(B.resolve({surface:"tint"}, dark).vars["--box-tint"], /^rgba\(124,183,255,/);
  const s = B.resolve({surface:"scrim"}, dark); assert.match(s.vars["--card"], /^rgba\(0,0,0,0\.800\)$/); assert.equal(s.info.ink, "light");
});
t("edges", () => {
  assert.equal(B.resolve({edge:"none"}, dark).vars["--border-w"], "0px");
  assert.equal(B.resolve({edge:"outline"}, dark).vars["--border-w"], "2px");
  assert.equal(B.resolve({edge:"hairline"}, dark).vars["--border-w"], "1px");
  assert.notEqual(B.resolve({edge:"soft"}, dark).vars["--shadow"], B.resolve({edge:"soft"}, light).vars["--shadow"]);
  for (const e of ["rule-top", "rule-bottom", "rule-left"]){ const r = B.resolve({edge:e}, dark); assert.equal(r.vars["--box-rule-w"], "2px"); assert.equal(r.attrs["data-ap-edge"], e); }
  const thick = B.resolve({edge:"rule-thick", accent:"#ff8800"}, dark); assert.equal(thick.vars["--box-rule-w"], "4px"); assert.equal(thick.vars["--box-rule"], "#ff8800");
});
t("padding: none is ignored in a box that holds an input list", () => {
  assert.equal(B.resolve({pad:"none"}, dark).vars["--pad-x"], "0px");
  assert.deepEqual(J(B.resolve({pad:"none"}, dark, {input:true}).vars), {});
  assert.equal(B.resolve({pad:"compact"}, dark, {input:true}).vars["--pad-y"], T.DENSITY.Compact.py + "px");
  assert.equal(B.resolve({pad:"roomy"}, dark).vars["--pad-x"], T.DENSITY.Roomy.px + "px");
});
t("accent order: box, theme when it wins, tile's own, theme", () => {
  assert.equal(B.accent("#111111", "#222222", true, "#333333"), "#111111");
  assert.equal(B.accent("", "#222222", true, "#333333"), "#222222");
  assert.equal(B.accent("", "#222222", false, "#333333"), "#333333");
  assert.equal(B.accent("", "#222222", false, ""), "#222222");
  assert.equal(B.accent("nope", "#222222", false, ""), "#222222");
  assert.equal(B.accent("#AA0000", "#222222", false, "#333333"), "#aa0000");
});
t("the box accent comes with readable ink", () => {
  for (const a of ["#ffffff", "#000000", "#7cb7ff", "#ffd84d", "#2f6a8c"]){
    const r = B.resolve({accent:a}, dark).vars; assert.ok(B.contrast(B.rgbOf(r["--on-accent"]), B.rgbOf(a)) >= 4.5, a);
  }
});
t("a tint is eased back until text keeps 4.5:1, in dark and light", () => {
  for (const v of [dark, light]) for (const col of ["#ff0000", "#ffffff", "#000000", "#00ff00", "#ffd84d", "#7cb7ff"]){
    const r = B.resolve({surface:"tint", tint:col, opacity:100}, v), res = T.resolve(v);
    const card = B.rgbOf(T.resolve(Object.assign({}, v, {tiles:"Solid"})).card), c = B.rgbOf(col), op = r.info.opacity / 100;
    const m = card.map((x, i) => x * (1 - op) + c[i] * op);
    for (const ink of [res.text.fg, res.text.dim]) assert.ok(B.contrast(B.rgbOf(ink), m) >= 4.5, v.mode + " " + col + " " + ink + " " + r.info.opacity);
  }
  assert.equal(B.resolve({surface:"tint", tint:"#ff0000", opacity:100}, dark).info.asked, 100);      // the box keeps what was asked; only the drawing eases
});
t("a scrim keeps its ink readable: light ink on a dark scrim, dark on a light one", () => {
  for (const [v, scrim, ink] of [[dark, "", "light"], [light, "", "light"], [dark, "#f5f5f5", "dark"]]){
    const r = B.resolve({surface:"scrim", opacity:70}, Object.assign({}, v, {scrim})), res = T.resolve(Object.assign({}, v, {scrim}));
    assert.equal(r.info.ink, ink);
    const sc = B.rgbOf(res.scrim), op = .7;
    // over the worst picture for this ink: white for light ink, black for dark ink
    const bg = ink === "light" ? [255, 255, 255] : [0, 0, 0], m = bg.map((x, i) => x * (1 - op) + sc[i] * op);
    for (const k of ["--fg", "--dim"]) assert.ok(B.contrast(B.rgbOf(r.vars[k]), m) >= 4.5, v.mode + " " + scrim + " " + k);
  }
});
t("every combination resolves without throwing, and only to known variables", () => {
  const C = B.CHOICES; let count = 0;
  for (const surface of [undefined].concat(C.surface)) for (const edge of [undefined].concat(C.edge)) for (const pad of [undefined].concat(C.pad)) for (const v of [dark, light]){
    const r = B.resolve({surface, edge, pad, title:"hide", align:"top", titleAlign:"left", accent:"#336699", tint:"#99aa00"}, v, {input:pad === "none"}); count++;
    for (const k of Object.keys(r.vars)) assert.ok(/^--/.test(k)); for (const k of Object.keys(r.attrs)) assert.ok(/^data-ap-/.test(k));
  }
  assert.ok(count > 400);
});
console.log("\n" + n + " groups passed");
