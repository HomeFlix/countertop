// The theme tokens `track` (the empty part of a bar or ring) and `scrim` (the layer under text on pictures): absent means derived,
// so a theme saved before they existed resolves exactly as it did, an explicit color wins, a bad value falls back, and both
// travel with a shared theme. No browser needed. Run with: node tests/theme-tokens-check.js
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const assert = require("node:assert/strict");

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "tools", "shared", "themes.js"), "utf8") + "\nthis.THEMELIB = THEMELIB;", ctx);
const T = ctx.THEMELIB;

// an older theme (no track, no scrim) gets the derived values
const old = { mode: "Dark", accent: "#123456" };
let r = T.resolve(old);
assert.equal(r.track, "rgba(255,255,255,0.38)");
assert.equal(r.scrim, "#000000");
assert.equal(r.kc, "");
assert.equal(r.sc, "");
r = T.resolve({ mode: "Light" });
assert.equal(r.track, "rgba(0,0,0,0.56)");
// the derived track follows a custom text color
assert.equal(T.resolve({ mode: "Light", textColor: "#224466" }).track, "rgba(34,68,102,0.56)");
// an explicit color wins, the other stays derived
r = T.resolve({ mode: "Dark", track: "#3366ff", scrim: "#101820" });
assert.equal(r.track, "#3366ff");
assert.equal(r.scrim, "#101820");
assert.equal(T.resolve({ track: "#3366ff" }).scrim, "#000000");
// anything that is not six hex digits falls back to derived
for (const bad of ["red", "#fff", "rgba(0,0,0,.5)", "url(x)", 5, null]) {
  r = T.resolve({ mode: "Dark", track: bad, scrim: bad });
  assert.equal(r.track, "rgba(255,255,255,0.38)", String(bad));
  assert.equal(r.scrim, "#000000", String(bad));
}
// every built-in has both keys empty (derived), like Everyday, so none looks different
for (const t of T.L) { assert.equal(t.values.track, "", t.id); assert.equal(t.values.scrim, "", t.id); }
// both are part of a shared theme
const p = T.portable({ track: "#3366ff", scrim: "#101820", wallpaper: "w-abc" });
assert.equal(p.track, "#3366ff");
assert.equal(p.scrim, "#101820");
assert.equal(p.wallpaper, undefined);
console.log("✓ theme tokens track and scrim: derived when absent, explicit wins, bad values fall back, shared with the theme");
