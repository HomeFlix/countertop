// The shared drawing pieces and the box-shape convention (tools/shared/draw.js): no browser needed.
//   - every piece stays inside its node budget however much it shows (the Echo Show's browser is slow with big SVG)
//   - values are clamped, nonsense is safe, and a color from settings can't inject markup
//   - the empty part of a piece uses the theme's --track
//   - shape() gives the same answer as the old data-room rules, and handles wide/shallow and tall/narrow boxes
// Run with: node tests/draw-check.js
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "tools", "shared", "draw.js"), "utf8") + ";this.D = DRAWLIB;", ctx);
const D = ctx.D;
let n = 0;
const t = (name, f) => { f(); n++; console.log("✓ " + name); };
const nodes = s => (s.match(/<(svg|path|circle|line|rect|g)\b/g) || []).length;
const bad = s => /[<>"]/.test(s.replace(/<\/?(svg|path|circle|line)\b[^>]*>/g, ""));

t("every piece stays inside its node budget, from empty to full and at the largest sizes", () => {
  const cases = {
    ring: [0, 0.01, 0.5, 1, 7, -3].map(v => D.ring(v)),
    arc: [0, 0.5, 1].map(v => D.arc(v)).concat(D.arc(0.5, {sweep: 340})),
    bar: [D.bar({min: 0, max: 100}), D.bar({min: 0, max: 100, from: 20, to: 60}), D.bar({min: 0, max: 100, from: 20, to: 60, now: 40})],
    dots: [D.dots(0, {cols: 60, rows: 60}), D.dots(1800, {cols: 60, rows: 60}), D.dots(3600, {cols: 60, rows: 60}), D.dots(40, {cols: 12, rows: 31})],
    lane: [D.lane({from: 0, to: 24}), D.lane({from: 0, to: 24, blocks: Array.from({length: 500}, (_, i) => [i / 21, i / 21 + 0.3]), now: 9})]
  };
  for (const k of Object.keys(cases)) for (const s of cases[k]) assert.ok(nodes(s) <= D.BUDGET[k], k + " has " + nodes(s) + " nodes, budget " + D.BUDGET[k]);
});
t("a piece is a single svg that fills its box and is hidden from screen readers", () => {
  for (const s of [D.ring(.3), D.arc(.3), D.bar({min: 0, max: 1, from: 0, to: .5}), D.dots(3), D.lane({from: 0, to: 1})]) {
    assert.equal((s.match(/<svg/g) || []).length, 1); assert.ok(s.includes('aria-hidden="true"')); assert.ok(s.includes("viewBox="));
  }
});
t("the empty part is drawn with the theme's Track color, the filled part with the accent", () => {
  for (const s of [D.ring(.3), D.arc(.3), D.bar({min: 0, max: 1, from: 0, to: .5}), D.dots(3), D.lane({from: 0, to: 1, blocks: [[.1, .3]]})]) {
    assert.ok(s.includes("var(--track,"), "no track color"); assert.ok(s.includes("var(--accent,"), "no accent color");
  }
  assert.ok(D.ring(.3, {track: "#112233", color: "#abcdef"}).includes("#112233"));
});
t("an empty value draws no fill, a full ring is a full circle, and the arc stays finite", () => {
  assert.equal(nodes(D.ring(0)), 2); assert.equal(nodes(D.ring(1)), 3);
  assert.ok(!/NaN|Infinity/.test(D.ring(NaN) + D.arc(undefined) + D.bar() + D.dots() + D.lane() + D.ring(1) + D.arc(1)));
  assert.equal(D.ring("junk"), D.ring(0));
});
t("a color from settings can't inject markup or leave the allowed forms", () => {
  for (const c of ['"/><script>x</script>', "red", "url(javascript:1)", "var(--x);}", "#12", '#fff" onload="x']) {
    const s = D.ring(.5, {color: c, track: c}) + D.bar({min: 0, max: 1, from: 0, to: 1, color: c, mark: c, now: .5}) + D.dots(2, {color: c});
    assert.ok(!/script|onload|javascript|red/.test(s), "leaked " + c); assert.ok(!bad(s), "unescaped markup for " + c);
  }
  assert.ok(D.ring(.5, {color: "currentColor"}).includes("currentColor")); assert.ok(D.ring(.5, {color: "var(--ink)"}).includes("var(--ink)"));
});
t("a range bar keeps the bar inside its track, even for a reversed or out-of-range value", () => {
  for (const o of [{from: -50, to: 500}, {from: 60, to: 20}, {from: 20, to: 20}, {from: 5, to: 6, now: 900}]) {
    const xs = [...D.bar(Object.assign({min: 0, max: 100}, o)).matchAll(/x[12]="([\d.-]+)"/g)].map(m => +m[1]);
    assert.ok(xs.every(x => x >= 3 && x <= 97.02), JSON.stringify(o) + " leaves the track: " + xs);
  }
});
t("a dot grid has the dots it says: the first `on` filled, the rest empty", () => {
  const s = D.dots(3, {cols: 5, rows: 2}), dots = p => (p.match(/h0/g) || []).length, paths = [...s.matchAll(/ d="([^"]*)"/g)].map(m => m[1]);
  assert.equal(paths.length, 2); assert.equal(dots(paths[0]) + dots(paths[1]), 10); assert.equal(dots(paths.find(p => dots(p) === 3) || ""), 3);
  assert.ok(s.includes('viewBox="0 0 50 20"'));
});
t("the box shape: wide, tall and big, from the same rules the fitter always used", () => {
  const s = (w, h, a) => D.shape(w, h, a).join(" ");
  assert.equal(s(400, 400, 1), ""); assert.equal(s(800, 400, 1), "wide"); assert.equal(s(799, 400, 1), ""); assert.equal(s(400, 480, 1), "tall");
  assert.equal(s(400, 479, 1), ""); assert.equal(s(400, 400, 2), "big"); assert.equal(s(900, 300, 2.5), "wide big"); assert.equal(s(300, 900, 2.5), "tall big");
  assert.equal(s(0, 400, 1), ""); assert.equal(s(NaN, 400, 1), "");
});
t("wide/shallow and tall/narrow boxes: only the right mark, and never both", () => {
  const boxes = [[1200, 120], [600, 90], [2000, 300], [90, 600], [120, 1200], [150, 400]];
  for (const [w, h] of boxes) {
    const r = D.shape(w, h, 1);
    assert.equal(r.includes("wide"), w > h, w + "x" + h); assert.equal(r.includes("tall"), h > w, w + "x" + h); assert.ok(!(r.includes("wide") && r.includes("tall")));
  }
  assert.equal(D.shape(1200, 120, 1).join(), "wide"); assert.equal(D.shape(120, 1200, 1).join(), "tall");
});
console.log("draw-check: " + n + " ok");
