// The radar tile's rain-motion estimate: given a few radar pictures, does it find how far the rain moved?
// Needs only Node. Run with: node tests/radar-motion-check.js
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const world = vm.createContext({ viewTile: () => {} });
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "tools", "tiles", "radar.js"), "utf8"), world, { filename: "radar.js" });
const radarMotion = vm.runInContext("radarMotion", world);

const W = 120, H = 90;
// a soft blob of rain with its centre at (cx, cy)
const blob = (cx, cy, r = 14) => {
  const w = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d < r) w[y * W + x] = 1 - d / r * .6;
  }
  return w;
};
const at = (t, w) => ({ t: t * 60e3, w });

// moving 2 px right and 1 px up every 10 minutes
let v = radarMotion([at(0, blob(40, 50)), at(10, blob(42, 49)), at(20, blob(44, 48))], W, H, 6);
assert.ok(v, "found motion");
assert.ok(Math.abs(v.vx - 0.2) < 0.02 && Math.abs(v.vy + 0.1) < 0.02, "velocity per minute: " + JSON.stringify(v));
console.log("✓ finds rain moving right and up:", v.vx.toFixed(3), v.vy.toFixed(3), "px/min");

// a step of 2.5 px comes out between the whole-pixel steps
v = radarMotion([at(0, blob(40.0, 50)), at(10, blob(42.5, 50))], W, H, 6);
assert.ok(Math.abs(v.vx - 0.25) < 0.04, "sub-pixel motion: " + v.vx);
console.log("✓ resolves part of a pixel:", v.vx.toFixed(3));

// frames 20 minutes apart count as 20 minutes
v = radarMotion([at(0, blob(40, 50)), at(20, blob(44, 50))], W, H, 6);
assert.ok(Math.abs(v.vx - 0.2) < 0.02, "uneven spacing: " + v.vx);
console.log("✓ takes the time between pictures into account");

// no rain, or rain that vanished, gives no estimate
assert.equal(radarMotion([at(0, new Float32Array(W * H)), at(10, new Float32Array(W * H))], W, H, 6), null);
assert.equal(radarMotion([at(0, blob(40, 50)), at(10, new Float32Array(W * H))], W, H, 6), null);
assert.equal(radarMotion([at(0, blob(40, 50))], W, H, 6), null);
console.log("✓ gives no estimate without rain to follow");

// two unrelated far-apart blobs (rain that formed rather than moved) is not trusted
const other = blob(100, 20);
assert.equal(radarMotion([at(0, blob(20, 70)), at(10, other)], W, H, 6), null);
console.log("✓ gives no estimate when the rain changed too much");
