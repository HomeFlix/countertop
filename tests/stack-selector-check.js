// The stack selector (tools/dash/stack.js) is a pure function. This proves it picks exactly what the code it replaced
// picked, on 4,000 random situations, and documents the rules with named cases, including the two rules added when
// stacked tiles started waiting while someone uses them. Needs only Node. Run with: node tests/stack-selector-check.js
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ref = require("./fixtures/stack-selector-reference.js");

const src = fs.readFileSync(path.join(__dirname, "..", "tools", "dash", "stack.js"), "utf8");
const sandbox = { Math };
vm.createContext(sandbox);
vm.runInContext(src + "\nthis.stackSelect = stackSelect;", sandbox);
const select = (c) => { const r = sandbox.stackSelect(c); return { id: r.id, why: r.why }; };

let n = 0;
const ok = name => { n++; console.log("✓ " + name); };

// ---- parity with the logic on main (4,000 random situations)
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pickOf = (arr) => arr[Math.floor(rnd() * arr.length)];
const cases = [];
for (let i = 0; i < 4000; i++) {
  const size = 1 + Math.floor(rnd() * 5), ids = [...Array(size)].map((_, k) => "t" + k);
  const has = {}, urg = {};
  ids.forEach(id => { has[id] = rnd() > 0.3; urg[id] = rnd() > 0.75; });
  const now = Math.floor(rnd() * 1e9), editing = rnd() > 0.8;
  const manual = rnd() > 0.6 ? { id: pickOf(ids.concat(["gone"])), until: now + Math.floor((rnd() - 0.4) * 40000) } : null;
  const busyNow = rnd() > 0.5;
  cases.push({ ids, every: pickOf([undefined, 0, 3, 5, 8, 20, 45, "30"]), now, editing,
    editTile: editing && rnd() > 0.4 ? pickOf(ids.concat(["gone", null])) : null, manual,
    has: id => has[id], urgent: id => urg[id], current: rnd() > 0.2 ? pickOf(ids.concat(["gone"])) : undefined,
    busy: () => busyNow, pass: rnd() > 0.85 });
}
for (const c of cases) {
  assert.equal(select(c).id, ref.afterInteractionHold(c), JSON.stringify({ ids: c.ids, every: c.every, now: c.now, current: c.current, manual: c.manual }));
}
ok("parity: the selector equals the logic on main on " + cases.length + " random situations");

// busy() is only asked when it can matter, as before (it has side effects in the page)
let asked = 0;
const lazy = Object.assign({}, cases[0], { ids: ["a", "b"], editing: false, editTile: null, manual: null, has: () => true, urgent: () => false, current: "a", pass: false,
  busy: () => { asked++; return false; }, every: 20, now: 0 });
select(lazy); assert.equal(asked, 0, "pick equals the showing tile: busy not asked");
select(Object.assign({}, lazy, { now: 20000 })); assert.equal(asked, 1, "pick differs: busy asked once");
select(Object.assign({}, lazy, { now: 20000, pass: true })); assert.equal(asked, 1, "deliberate switch: busy not asked");
select(Object.assign({}, lazy, { now: 20000, editing: true })); assert.equal(asked, 1, "editing: busy not asked");
ok("busy() is asked only when the pick differs from the showing tile, not while editing, not on a deliberate switch");

// ---- the rules, one at a time
const base = { ids: ["a", "b", "c"], every: 20, now: 0, editing: false, editTile: null, manual: null,
  has: () => true, urgent: () => false, current: undefined, busy: () => false, pass: false };
const run = o => select(Object.assign({}, base, o));

assert.deepEqual(run({ now: 0 }), { id: "a", why: "turns" });
assert.deepEqual(run({ now: 20000 }), { id: "b", why: "turns" });
assert.deepEqual(run({ now: 60000 }), { id: "a", why: "turns" });
ok("turns follow the wall clock, one tile every interval");
assert.equal(run({ every: 1, now: 5000 }).id, "b"); assert.equal(run({ every: undefined, now: 20000 }).id, "b");
ok("interval is at least 5 s and defaults to 20 s");
assert.equal(run({ has: id => id !== "b", now: 20000 }).id, "c");
ok("a tile with nothing to show skips its turn");
assert.deepEqual(run({ has: () => false }), { id: null, why: "none" });
assert.equal(run({ has: () => false, editing: true }).id, "a");
ok("nothing to show: the box is empty, except in the editor");
assert.deepEqual(run({ urgent: id => id === "c" || id === "b", now: 0 }), { id: "b", why: "urgent" });
ok("a takeover beats the turns; the first urgent tile in stack order wins");
const manual = { id: "c", until: 5000 };
assert.deepEqual(run({ manual, urgent: id => id === "b", now: 1000 }), { id: "c", why: "manual" });
ok("a dots pick beats a takeover");
assert.equal(run({ manual, urgent: id => id === "b", now: 5000 }).id, "b");
ok("the dots pick ends when its time is up");
assert.equal(run({ manual: { id: "zzz", until: 9e9 } }).why, "turns");
ok("a dots pick of a tile no longer in the box is ignored");
assert.deepEqual(run({ editing: true, editTile: "b", manual, urgent: () => true }), { id: "b", why: "edit" });
ok("the tile selected in the editor is shown first");

// ---- a box in use (added by "Hold stacked tiles while someone is using them")
const used = { current: "a", busy: () => true };
assert.deepEqual(run(Object.assign({ now: 20000 }, used)), { id: "a", why: "hold" });
ok("a box in use keeps its tile through the turns");
assert.deepEqual(run(Object.assign({ urgent: id => id === "b" }, used)), { id: "a", why: "hold" });
ok("a box in use keeps its tile against a takeover");
assert.equal(run(Object.assign({ now: 20000, busy: () => false }, { current: "a" })).id, "b");
ok("when the box is no longer in use it moves on; a takeover or turn that cleared meanwhile is not applied late");
assert.equal(run(Object.assign({ urgent: id => id === "b", has: id => id !== "a" }, used)).id, "b");
ok("a box in use still leaves a tile that has nothing left to show");
assert.equal(run(Object.assign({ pass: true, now: 20000 }, used)).id, "b");
ok("a tap on the dots switches at once, even in use");

// ---- what changed with that rule: fixtures against the logic before it (differences are deliberate)
const sit = Object.assign({}, base, used, { urgent: id => id === "b" });
assert.equal(ref.beforeInteractionHold(sit), "b"); assert.equal(select(sit).id, "a");
const sit2 = Object.assign({}, base, used, { now: 20000 });
assert.equal(ref.beforeInteractionHold(sit2), "b"); assert.equal(select(sit2).id, "a");
const quiet = Object.assign({}, base, { current: "a", busy: () => false, urgent: id => id === "b", now: 20000 });
assert.equal(ref.beforeInteractionHold(quiet), select(quiet).id);
const cb = cases.filter(c => c.busy() === false || !c.current);
for (const c of cb) assert.equal(select(c).id, ref.beforeInteractionHold(c), "no difference unless the box is in use");
ok("compared with before: only a box in use differs (keeps its tile, takeover waits); every other case is identical");

// ---- rotation stability (deliberate change): membership changing inside an interval no longer moves the tile on screen
// Old behavior is shown with the same wall-clock formula the selector used before; the new one keeps a per-box turn memory.
const oldTurn = (ids, has, now, every) => { const show = ids.filter(has); return show[Math.floor(now / (every * 1000)) % show.length]; };
{
  const ids = ["a", "b", "c"], turn = {}, call = (now, has) => select(Object.assign({}, base, { now, has, turn }));
  const all = () => true, noA = id => id !== "a";
  // interval 1 (20-40 s) belongs to b. Inside it, "a" runs out of things to show: the wall-clock count shifts to c.
  assert.equal(call(20000, all).id, "b");
  assert.equal(oldTurn(ids, noA, 25000, 20), "c", "before: jumped from b to c mid-interval");
  assert.equal(call(25000, noA).id, "b", "after: b stays until the boundary");
  assert.equal(call(39000, all).id, "b");
  // next boundary: wall clock decides again, so screens stay in step
  assert.equal(call(40000, all).id, "c"); assert.equal(call(60000, all).id, "a");
  ok("a tile leaving or joining the turns mid-interval does not move the one on screen; the next boundary follows the wall clock");
  // if the tile on screen is the one that left, the turn moves on straight away
  const t2 = {}; const c2 = (now, has) => select(Object.assign({}, base, { now, has, turn: t2 }));
  assert.equal(c2(20000, all).id, "b"); assert.equal(c2(25000, id => id !== "b").id, "c");
  ok("when the tile showing is the one that left, the box moves on at once");
  // a second screen that starts mid-interval with no memory follows the wall clock, same as before
  assert.equal(select(Object.assign({}, base, { now: 25000, turn: {} })).id, "b");
  ok("a screen with no memory yet follows the wall clock");
  // intervals and order unchanged over a long run with steady membership
  const t3 = {};
  for (let now = 0; now < 600000; now += 1000) assert.equal(select(Object.assign({}, base, { now, turn: t3 })).id, oldTurn(ids, all, now, 20));
  ok("with steady membership the new rotation equals the old one for ten simulated minutes");
}

console.log(n + " checks passed");
