// Context boxes (mode "ctx"): a box that stays on one tile and changes only when something matters. This documents the rules
// of tools/dash/stack.js (ctxSelect) as named cases: precedence, the empty resting state, windows, the flag "only show when
// active or scheduled", settling (20 s minimum, 30 s re-arm, 60 s pick), and what flapping and competing signals may do.
// Needs only Node. Run with: node tests/stack-context-check.js
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const src = fs.readFileSync(path.join(__dirname, "..", "tools", "dash", "stack.js"), "utf8");
const sandbox = { Math };
vm.createContext(sandbox);
vm.runInContext(src + "\nthis.stackSelect = stackSelect; this.STK = STK;", sandbox);
const { stackSelect, STK } = sandbox;
let n = 0;
const ok = name => { n++; console.log("✓ " + name); };
const S = 1000;

// a box with a clock and live signals the test moves by hand
function box(o = {}) {
  const b = Object.assign({ ids: ["a", "b", "c"], primary: undefined, rest: undefined, hasNot: new Set(), live: new Set(), open: {}, busy: false, manual: null, editing: false, editTile: null, now: 0, state: {} }, o);
  b.at = (t, extra = {}) => {
    b.now = t * S;
    const r = stackSelect(Object.assign({ mode: "ctx", ids: b.ids, now: b.now, state: b.state, primary: b.primary, rest: b.rest, editing: b.editing, editTile: b.editTile,
      manual: b.manual, has: id => !b.hasNot.has(id), urgent: id => b.live.has(id), open: id => b.open[id], busy: () => b.busy, pass: false, current: undefined }, extra));
    return r;
  };
  return b;
}
const idAt = (b, t) => b.at(t).id;

// ---- rest
{
  const b = box(); assert.deepEqual(pick(b.at(0)), { id: "a", why: "rest" });
  b.primary = "b"; assert.equal(idAt(b, 1), "b");
  ok("at rest the box shows its primary (the first tile if none is named)");
  b.hasNot.add("b"); assert.equal(idAt(b, 2), "a");
  b.rest = ["a"]; assert.equal(idAt(b, 3), "c");
  b.rest = undefined; b.open.a = false; assert.equal(idAt(b, 4), "c");
  b.open.a = undefined; b.hasNot = new Set(["b", "a", "c"]); assert.deepEqual(pick(b.at(5)), { id: null, why: "none" });
  ok("an unavailable primary falls back to the first tile that is not flagged, not in a closed window and has something to show");
}
function pick(r) { return { id: r.id, why: r.why }; }
{
  const b = box({ primary: null });
  for (let t = 0; t < 100; t += 7) assert.deepEqual(pick(b.at(t)), { id: null, why: "none" });
  ok("Primary = None: empty at rest, whatever the other tiles have to show");
  b.live.add("c"); assert.deepEqual(pick(b.at(200)), { id: "c", why: "urgent" });
  b.live.clear(); assert.equal(idAt(b, 221), null);
  ok("Primary = None: a takeover fills it, and it is empty again once the takeover is over");
  const w = box({ primary: null, open: { b: true } }); assert.deepEqual(pick(w.at(0)), { id: "b", why: "window" });
  w.open.b = false; assert.equal(idAt(w, 1), null);
  ok("Primary = None: an open window fills it");
  const m = box({ primary: null, manual: { id: "c", until: 60 * S } }); assert.deepEqual(pick(m.at(1)), { id: "c", why: "manual" });
  m.at(70); assert.equal(m.at(70).id, null);
  ok("Primary = None: a pick by hand shows any tile, and the box is empty again when it ends");
}
{
  const b = box({ primary: "a", open: { b: true } });
  assert.deepEqual(pick(b.at(0)), { id: "b", why: "window" });
  const p = box({ primary: "a", open: { a: true } }); assert.equal(idAt(p, 0), "a");
  const o = box({ open: { b: true, c: true }, primary: "a" }); assert.equal(idAt(o, 0), "b");
  const nc = box({ primary: "a", open: { b: true } }); nc.hasNot.add("b"); assert.equal(idAt(nc, 0), "a");
  ok("an open window displaces the primary; overlapping windows go by stack order; a window with nothing to show does not");
}
{
  const b = box({ ids: ["a", "b", "c"], primary: "a" });
  b.live.add("c"); b.open.b = true; assert.equal(idAt(b, 0), "c");
  ok("a takeover comes before an open window");
  const r = box({ rest: ["b"], primary: "a" }); r.hasNot.add("a"); assert.equal(idAt(r, 0), "c");
  r.live.add("b"); assert.equal(idAt(r, 1), "b");
  ok("a flagged tile is skipped at rest but a takeover still shows it");
}
{
  const e = box({ editing: true, editTile: "c", primary: null }); e.live.add("b"); assert.deepEqual(pick(e.at(0)), { id: "c", why: "edit" });
  const e2 = box({ editing: true, primary: null }); assert.equal(idAt(e2, 0), "a");
  ok("editing shows the selected tile, or the first tile when none is selected");
}

// ---- precedence: interaction > pick > takeover
{
  const b = box({ primary: "a" });
  assert.equal(idAt(b, 0), "a");
  b.live.add("b"); b.manual = { id: "c", until: 60 * S };
  const r = b.at(1); assert.deepEqual([r.id, r.why, r.alert], ["c", "manual", true]);
  const none = box({ primary: "a" }); none.manual = { id: "c", until: 60 * S }; assert.equal(none.at(1).alert, false);
  b.manual = null; assert.deepEqual(pick(b.at(61)), { id: "b", why: "urgent" });
  ok("a pick by hand beats a takeover, shows that one is waiting, and the takeover is applied when the pick ends");
  const c = box({ primary: "a" }); c.live.add("b"); c.manual = { id: "c", until: 60 * S }; c.at(1); c.live.clear(); c.manual = null;
  assert.equal(c.at(61).id, "a");
  ok("an alert that cleared during a pick does not take over afterwards");
}
{
  const b = box({ primary: "a" }); assert.equal(idAt(b, 0), "a");
  b.busy = true; b.live.add("b");
  const held = b.at(1, { current: "a" }); assert.deepEqual([held.id, held.why, held.alert], ["a", "hold", true]);
  b.live.clear(); b.busy = false;
  assert.equal(b.at(2, { current: "a" }).id, "a");
  ok("a box in use keeps its tile; an alert that cleared meanwhile never takes over when protection ends (nothing is remembered)");
  const d = box({ primary: "a" }); d.at(0); d.busy = true; d.live.add("b");
  assert.equal(d.at(1, { current: "a", pass: true }).id, "b");
  ok("a deliberate switch ignores use");
  const e = box({ primary: "a" }); e.at(0); e.busy = true; e.live.add("b"); e.at(1, { current: "a" }); e.busy = false;
  const after = e.at(2, { current: "a" }); assert.deepEqual(pick(after), { id: "b", why: "urgent" });
  ok("an alert still live when protection ends takes over then");
}

// ---- settling
{
  const b = box({ primary: "a" }); b.at(0);
  b.live.add("b"); assert.equal(idAt(b, 1), "b");
  b.live.clear(); const r = b.at(5); assert.deepEqual([r.id, r.why, r.live], ["b", "urgent", false]);
  assert.equal(idAt(b, 20), "b");
  assert.equal(idAt(b, 22), "a");
  ok("a takeover is held for 20 s from when it was shown; after its signal clears the tile draws its resting look (live false)");
  const c = box({ primary: "a" }); c.at(0); c.live.add("b"); c.at(1);
  c.live.clear(); c.at(2); c.live.add("b"); c.at(3); c.live.clear(); c.at(4);
  assert.equal(idAt(c, 20), "b"); assert.equal(idAt(c, 22), "a");
  ok("a signal that comes back inside the 20 s does not extend it");
  const d = box({ primary: "a" }); d.at(0); d.live.add("b"); d.at(10); d.live.add("c"); assert.equal(idAt(d, 11), "b");
  ok("a lower tile never interrupts a takeover");
}
{
  // a first alert from an earlier tile interrupts at once; one that was clear for under 30 s waits; after 30 s it interrupts
  const b = box({ ids: ["h", "l"], primary: "h" }); b.at(0);
  b.live.add("l"); assert.equal(idAt(b, 1), "l");
  b.live.add("h"); assert.equal(idAt(b, 2), "h");
  ok("a first alert from an earlier tile interrupts a long takeover at once");
  b.live.delete("h"); b.live.add("l"); b.at(3);
  b.at(30); b.live.add("h"); assert.equal(idAt(b, 31), "l", "h cleared 28 s ago: it waits");
  assert.equal(b.at(60).id, "h", "...and is shown once the minimum time of the tile showing is over");
  const c = box({ ids: ["h", "l"], primary: "h" }); c.at(0); c.live.add("h"); c.at(1); c.live.clear(); c.at(2);
  c.live.add("l"); c.at(3);
  c.at(40); c.live.add("h"); assert.equal(idAt(c, 41), "h", "clear for 38 s: re-armed, interrupts at once");
  ok("an earlier tile interrupts at once when its signal had been clear for 30 s, otherwise it waits for the minimum time");
}

// ---- competing and flapping signals, counted over two simulated minutes
function simulate(b, period) {
  const log = []; let last;
  for (let t = 0; t <= 120; t++) {
    for (const [id, f] of Object.entries(period)) { if (f(t)) b.live.add(id); else b.live.delete(id); }
    const id = b.at(t).id; if (id !== last) { log.push([t, id]); last = id; }
  }
  return log;
}
const gaps = log => log.slice(1).map((x, i) => x[0] - log[i][0]);
{
  // the higher tile flaps on a 3 s cycle against a lower tile that stays urgent
  const b = box({ ids: ["h", "m", "l"], primary: "m" });
  const log = simulate(b, { h: t => t % 3 === 0, l: () => true });
  assert.ok(log.length <= 8, "changes: " + JSON.stringify(log));
  assert.ok(Math.min(...gaps(log.slice(1))) >= 20, "gaps " + gaps(log));
  assert.equal(log[1][1], "l", "the steady one shows first? " + JSON.stringify(log));
  ok("a higher tile flapping against a steadily urgent lower one: the box changes at most once per 20 s (" + log.length + " changes in 2 minutes)");
  const c = box({ ids: ["h", "m", "l"], primary: "m" });
  const l2 = simulate(c, { h: t => t % 6 < 3, m: t => t % 6 >= 3 });
  assert.ok(l2.length <= 8 && Math.min(...gaps(l2.slice(1))) >= 20, JSON.stringify(l2));
  ok("two tiles flapping out of phase: changes bounded by the minimum time (" + l2.length + " changes)");
  const d = box({ ids: ["a", "b", "c"], primary: null });
  const l3 = simulate(d, { a: t => t % 4 === 0, b: t => t % 5 < 2, c: t => t % 7 < 3 });
  assert.ok(Math.min(...gaps(l3.slice(1))) >= 20 || l3.length < 3, JSON.stringify(l3));
  assert.ok(l3.length <= 14, "changes " + l3.length);
  ok("three tiles flapping at once: the box settles (" + l3.length + " changes in 2 minutes)");
}
{
  // three urgent tiles, one after another: each earlier one interrupts at once (escalation), a later one waits
  const b = box({ ids: ["a", "b", "c"], primary: null }); b.at(0);
  b.live.add("c"); assert.equal(idAt(b, 1), "c");
  b.live.add("b"); assert.equal(idAt(b, 2), "b");
  b.live.add("a"); assert.equal(idAt(b, 3), "a");
  b.live.delete("a"); b.live.delete("b"); assert.equal(idAt(b, 4), "a");
  assert.equal(idAt(b, 22), "a"); assert.equal(idAt(b, 23), "c");
  ok("three urgent tiles: each earlier first alert escalates at once; when they clear the box moves on after the minimum time");
  const c = box({ ids: ["a", "b", "c"], primary: null }); c.live.add("a"); c.live.add("b"); c.live.add("c");
  assert.equal(idAt(c, 0), "a"); c.live.delete("a"); assert.equal(idAt(c, 5), "a"); assert.equal(idAt(c, 21), "b");
  ok("when all three are urgent together, the first in stack order shows and the next follows after the minimum time");
}

// ---- boxes that take turns are unchanged, apart from the flag
{
  const r = o => { const x = stackSelect(Object.assign({ ids: ["a", "b", "c"], every: 20, now: 0, editing: false, editTile: null, manual: null, has: () => true, urgent: () => false, busy: () => false, pass: false }, o)); return x.id; };
  assert.equal(r({ now: 20000 }), "b");
  assert.equal(r({ now: 20000, rest: ["b"] }), "c");
  assert.equal(r({ now: 0, rest: ["a", "b", "c"] }), null);
  assert.equal(r({ now: 0, rest: ["a"], urgent: id => id === "a" }), "a");
  assert.equal(r({ now: 0, rest: ["a"], manual: { id: "a", until: 5000 } }), "a");
  ok("a box that takes turns: a flagged tile is out of the turns but a takeover or a pick still shows it; without the flag nothing changes");
}
assert.deepEqual([STK.MIN, STK.REARM, STK.HOLD], [20000, 30000, 60000]); ok("settling constants are 20 s, 30 s and 60 s");
console.log(n + " checks passed");
