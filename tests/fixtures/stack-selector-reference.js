// Frozen copies of the stack selection logic, kept so tests can prove the extracted selector (tools/dash/stack.js)
// behaves exactly as before. Do not edit these to follow new behavior; when a rule changes on purpose, add a fixture
// to tests/stack-selector-check.js that names the change.
//
//   afterInteractionHold  the logic on main after "Hold stacked tiles while someone is using them" (the parity baseline)
//   beforeInteractionHold the logic before that change (rotation and takeover ignored whether a box was in use)
//
// Both take the same plain input as stackSelect and return the chosen tile id.
function basePick(c){
  if (c.editing && c.editTile && c.ids.includes(c.editTile)) return c.editTile;
  const mp = c.manual; if (mp && c.now < mp.until && c.ids.includes(mp.id)) return mp.id;
  const urg = c.ids.find(c.urgent); if (urg) return urg;
  const show = c.ids.filter(c.has);
  if (!show.length) return c.editing ? c.ids[0] : null;
  return show[Math.floor(c.now / (Math.max(5, +c.every || 20) * 1000)) % show.length];
}
function afterInteractionHold(c){
  let cur = basePick(c);
  if (c.current && c.current !== cur && !c.pass && !c.editing && c.ids.includes(c.current) && c.has(c.current) && c.busy()) cur = c.current;
  return cur;
}
function beforeInteractionHold(c){ return basePick(c); }
module.exports = { afterInteractionHold, beforeInteractionHold };
