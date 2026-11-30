// The icon set (tools/shared/icons.js): no browser needed.
//   - every emoji a tile, the weather codes or the holidays can put on the screen has an icon or is listed as left out on purpose,
//     so a line-icon screen never mixes in a color emoji (add the emoji to MAP or DROP when this fails)
//   - every icon in the set is used, every mapped icon exists, and no emoji is both mapped and dropped
//   - roles: the controls (play, pause, skip, refresh, lock) are functional; weather, sun and moon are informational
//   - the preference resolves as designed: a saved choice wins, Follow theme (or nothing saved) takes the theme's recommendation
//   - Selective color keeps 3:1 against the tile colors in dark and light themes
// Run with: node tests/icons-map-check.js (the browser half is tests/icons-check.js)
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..", "tools");
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, "shared", "icons.js"), "utf8") + ";this.ICONLIB = ICONLIB;", ctx);
const I = ctx.ICONLIB;

// the same test the dashboard uses for "an emoji": pictographs with emoji presentation, or with the emoji variation selector
const EMO = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|⃣|[\u{1F3FB}-\u{1F3FF}]|‍(?:\p{Extended_Pictographic}|\p{Emoji_Component}))*️?/gu;
const isEmoji = (e, k) => /\p{Emoji_Presentation}|\p{Regional_Indicator}/u.test(k) || e.includes("️");
const files = fs.readdirSync(path.join(root, "tiles")).map(f => path.join(root, "tiles", f))
  .concat([path.join(root, "dash", "core.js"), path.join(root, "dash", "holidays.js")]);
const seen = new Map();
for (const f of files) for (const m of fs.readFileSync(f, "utf8").matchAll(EMO)) {
  const k = I.key(m[0]);
  if (isEmoji(m[0], k) && !seen.has(k)) seen.set(k, path.basename(f));
}
// also the emoji the text builders can return without a literal in the source (moon phases, weather codes)
const loose = [...seen].filter(([k]) => !I.find(k) && !I.dropped(k)).map(([k, f]) => k + " (" + f + ")");
assert.deepEqual(loose, [], "emoji with no icon and not listed in DROP: " + loose.join(", ") + ". Map it to an icon in tools/shared/icons.js, or add it to DROP if no icon fits.");

const mapped = Object.keys(I.MAP), icons = Object.keys(I.PATHS);
assert.deepEqual(mapped.filter(k => I.dropped(k)), [], "no emoji is both mapped and dropped");
assert.deepEqual(mapped.filter(k => !I.PATHS[I.MAP[k][0]]), [], "every mapped icon exists");
assert.deepEqual(icons.filter(n => !mapped.some(k => I.MAP[k][0] === n)), [], "every icon in the set is used");
assert.ok(mapped.every(k => ["f", "i", "d"].includes(I.MAP[k][1])), "every emoji has a role");
for (const n of icons) assert.ok(I.PATHS[n].length && I.PATHS[n].every(d => /^[Mm]/.test(d)), n + " is path data");

// roles
for (const e of ["▶", "⏸", "⏮", "⏭", "🔄", "🔒", "🔓"]) assert.equal(I.find(e)[1], "f", e + " is a control");
for (const e of ["☀", "🌙", "🌧", "🌅", "🌇", "🌡", "✈"]) assert.equal(I.find(e)[1], "i", e + " is information");
for (const e of ["🎂", "✨", "🎉"]) assert.equal(I.find(e)[1], "d", e + " is decoration");
assert.equal(I.find("🌧️")[0], "cloud-rain", "a variation selector doesn't matter");
assert.equal(I.html("🦃"), "", "an emoji with no icon draws nothing");

// the preference
assert.deepEqual([...I.PREFS], ["Follow theme", ...I.KINDS]);
assert.equal(I.resolve("Follow theme", "Line"), "Line", "Follow theme takes the theme's recommendation");
assert.equal(I.resolve(undefined, "Accent line"), "Accent line", "nothing saved follows the theme");
assert.equal(I.resolve("Emoji", "Line"), "Emoji", "a saved choice wins");
assert.equal(I.resolve("No emoji", "Selective color"), "No emoji");
assert.equal(I.resolve("Line", ""), "Line");
assert.equal(I.resolve("Follow theme", "nonsense"), "Emoji", "an unknown recommendation is color emoji");
assert.equal(I.resolve("garbage", undefined), "Emoji");
assert.equal(I.mode("Selective color"), "color");
assert.equal(I.mode("No emoji"), "none");
assert.equal(I.label("No emoji"), "Words only");

// selective color: 3:1 on a solid dark tile (#12161c) and on a solid light tile (#fafbfd)
const lum = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map(c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }).reduce((a, c, i) => a + c * [.2126, .7152, .0722][i], 0); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
for (const [k, [dark, light]] of Object.entries(I.COL)) {
  assert.ok(ratio(dark, "#12161c") >= 3, k + " on a dark tile");
  assert.ok(ratio(light, "#fafbfd") >= 3, k + " on a light tile");
  assert.ok(Object.values(I.MAP).some(m => m[2] === k), "color " + k + " is used");
}
// the stylesheet defines a variable for each color, for dark and light
const css = fs.readFileSync(path.join(root, "dash", "style.css"), "utf8");
for (const [k, [dark, light]] of Object.entries(I.COL)) {
  assert.ok(css.includes("--ic-" + k + ":" + dark), "--ic-" + k + " dark value in style.css");
  assert.ok(css.includes("--ic-" + k + ":" + light), "--ic-" + k + " light value in style.css");
}
console.log("icons-map-check: " + mapped.length + " emoji map to " + icons.length + " icons, " + seen.size + " emoji used by tiles are classified");
