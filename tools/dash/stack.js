// Which tile a box of stacked tiles shows. A pure function: everything it needs comes in as plain values and
// callbacks, it touches no page, clock or global, so tests can run it on its own (tests/stack-selector-check.js).
// grid.js reads the page, calls this, and applies the answer.
//
// The rules, strongest first:
//   1. Editing: the tile selected in the editor is shown.
//   2. A tile picked by tapping the dots stays up for one turn (until its time runs out).
//   3. The first tile, in stack order, that takes the box over and matters right now (urgent).
//   4. Otherwise the tiles that have something to show take turns, by the wall clock: every N seconds
//      (minimum 5, default 20) the next one, so screens showing the same box stay in step. The turn is settled when an
//      interval starts: if tiles come or go inside it (one runs out of things to show, or gains some) and the tile
//      showing is still among them, it stays until the next boundary instead of the count shifting under it.
//   5. Nothing to show: no tile (the box stays empty), except while editing, which shows the first.
// Then, unless the pick was forced by editing or the dots: a box that is in use keeps the tile it is showing.
//
// A box can also be a "context" box (mode "ctx"): it stays on one tile and changes only when something matters. That
// has its own rules, below (ctxSelect), and its own memory (c.state) that the caller keeps for the box between calls.
//
// input: {ids, every, now, editing, editTile, manual:{id, until}|null, has(id), urgent(id),
//         current, busy(), pass, rest:[id]}
//   ids      tile ids in the box, in stack order
//   every    seconds per turn from the box's settings (absent or too small: see rule 4)
//   now      milliseconds
//   editing  the editor is open; editTile is the tile selected in this box, or null
//   manual   the dots pick, if any
//   has/urgent  does the tile have something to show / does it take over now
//   current  the tile showing now (undefined before the first pass); busy() says whether someone is using the box
//   pass     true for a deliberate switch (the dots), which ignores busy
//   turn     optional memory for a box that takes turns ({} to start, kept by the caller between calls; updated here).
//            Without it every call follows the wall clock alone.
//   rest     tiles flagged "only show when active or scheduled": left out of the turns (and of resting), but still
//            shown by a takeover, an open window or a pick. Absent: every tile that has something to show takes turns.
// returns {id, why}; why is one of: edit, manual, urgent, turns, none, hold (context boxes add window, rest, and
// live/alert/reason, see ctxSelect)
function stackSelect(c){
  if (c.mode === "ctx" && !(c.editing && c.editTile && c.ids.includes(c.editTile))) return ctxSelect(c);
  const ids = c.ids, every = Math.max(5, +c.every || 20) * 1000;
  let id, why;
  if (c.editing && c.editTile && ids.includes(c.editTile)){ id = c.editTile; why = "edit"; }
  else if (c.manual && c.now < c.manual.until && ids.includes(c.manual.id)){ id = c.manual.id; why = "manual"; }
  else {
    const urg = ids.find(c.urgent);
    if (urg){ id = urg; why = "urgent"; }
    else {
      const show = ids.filter(id => c.has(id) && !(c.rest && c.rest.includes(id)));
      if (!show.length){ id = c.editing ? ids[0] : null; why = "none"; }
      else {
        const slot = Math.floor(c.now / every), t = c.turn;
        if (t && t.slot === slot && show.includes(t.id)) id = t.id;
        else { id = show[slot % show.length]; if (t){ t.slot = slot; t.id = id; } }
        why = "turns";
      }
    }
  }
  // someone is using the box: it keeps the tile it shows, for the turns and for a takeover alike
  if (c.current && c.current !== id && !c.pass && !c.editing && ids.includes(c.current) && c.has(c.current) && c.busy()){
    id = c.current; why = "hold";
  }
  return {id, why};
}

// ---- context boxes: stay on one tile, change when something matters
// Settling constants (ms), internal on purpose and subject to testing on the device:
//   MIN    a tile that took the box over keeps it at least this long, counted from when it is actually shown
//   REARM  a signal must have been clear this long before it may interrupt a tile that is still holding on
//   HOLD   how long a tile picked by hand stays up (the caller uses it for the pick's "until")
const STK = {MIN:20000, REARM:30000, HOLD:60000};
// The rules, strongest first, evaluated on every call:
//   1. Editing: the tile selected in the editor.
//   2. Someone is using the box and its tile is still valid: it keeps that tile. Nothing is remembered about what was
//      held back; when protection ends the choice is made again from the signals as they are then, so an alert that
//      cleared in the meantime never takes over late. A blocked alert shows as `alert`.
//   3. A tile picked by hand (until its time is up). An alert that arrives meanwhile shows as `alert` and is applied when
//      the pick ends, if it still holds.
//   4. A tile whose takeover is on and whose signal is live: the first in stack order. Ignores windows.
//   5. A tile whose time window is open (c.open(id) true) and that has something to show: the first in stack order. It
//      displaces the primary. A tile with a closed window (false) is never picked automatically. No window: undefined.
//   6. Rest: the primary tile if it has something to show (c.primary: a tile id, null for "None", undefined for the
//      first tile). If the primary has nothing to show, the first tile that is not flagged (c.rest), has something to
//      show and is not in a closed window. With Primary = None the box is empty at rest: other tiles appear only by 3, 4 or 5.
// Settling (rule 4 against what is already showing): a tile shown because of a takeover keeps the box for MIN. Only a
// tile earlier in stack order may interrupt it sooner, and only if its signal is on for the first time or had been clear
// for REARM. A tile that is flapping is therefore never ahead of the time it takes to re-arm, and the box changes at most
// once per MIN when signals flap. After a takeover the box goes back to rest by rules 5-6, not wherever a clock lands.
// Three states stay separate: the live signal (`live`: is the shown tile's signal on right now, so a tile held past the
// end of its alert draws its resting look), what is shown (state.shown), and what is drawn (the tile's own render).
// c.state is the box's memory ({} to start); c.signal(id) -> {urgent, reason, since, until} is optional, else c.urgent(id).
// returns {id, why, live, alert, reason}; why: edit, hold, manual, urgent, window, rest, none
function ctxSelect(c){
  const ids = c.ids, now = c.now, S = c.state || (c.state = {});
  const sigs = S.sigs || (S.sigs = {});
  // what the box showed last, which includes showing nothing: an empty box is settled for the minimum time too
  const known = S.at !== undefined && (S.shown === null || ids.includes(S.shown)), cur = known ? S.shown : null;
  const rank = id => ids.indexOf(id);
  // trigger state: the live signals, and for each, whether it may interrupt (first time, or clear for REARM)
  const info = {};
  for (const id of ids){
    let g = c.signal ? c.signal(id) : {urgent:!!c.urgent(id)};
    g = g || {};
    const on = !!g.urgent && !(g.until && now > g.until);
    const s = sigs[id] || (sigs[id] = {on:false, since:null, seen:false, armed:false});
    if (on && !s.on){ s.armed = !s.seen || (s.since !== null && now - s.since >= STK.REARM); s.seen = true; s.on = true; }
    else if (!on && s.on){ s.on = false; s.since = now; }
    else if (!on && s.since === null) s.since = now;
    info[id] = {on, reason:on ? g.reason || "" : ""};
  }
  const live = ids.filter(id => info[id].on);
  const resting = () => {
    const closed = id => c.open && c.open(id) === false;
    const p = c.primary === null ? null : c.primary !== undefined && ids.includes(c.primary) ? c.primary : ids[0];
    if (p === null) return null;
    if (c.has(p)) return p;
    return ids.find(id => id !== p && !(c.rest && c.rest.includes(id)) && c.has(id) && !closed(id)) || null;
  };
  let id, why, forced = false;
  if (c.editing && c.editTile && ids.includes(c.editTile)){ id = c.editTile; why = "edit"; forced = true; }
  else if (c.manual && now < c.manual.until && ids.includes(c.manual.id)){ id = c.manual.id; why = "manual"; }
  else {
    let t;
    if (live.length) t = {id:live[0], why:"urgent"};
    else {
      const w = c.open ? ids.find(x => x !== c.primary && c.open(x) === true && c.has(x)) : null;
      if (w) t = {id:w, why:"window"};
      else { const r = resting(); t = r ? {id:r, why:"rest"} : {id:c.editing ? ids[0] : null, why:"none"}; }
    }
    // settling: what is showing may be held a little longer
    if (known && t.id !== cur && (S.why === "urgent" || t.why === "urgent") && now - S.at < STK.MIN){
      const limit = S.why === "urgent" ? rank(cur) : Infinity;
      const intr = live.find(x => sigs[x].armed && rank(x) < limit);
      t = intr ? {id:intr, why:"urgent"} : {id:cur, why:S.why};
    }
    id = t.id; why = t.why;
  }
  let alert = false;
  // someone is using the box: it keeps the tile it shows
  if (cur && cur !== id && !c.pass && !forced && !c.editing && c.has(cur) && c.busy()){ id = cur; why = "hold"; }
  if (why === "hold" || why === "manual") alert = live.some(x => x !== id);
  if (why !== "hold" && (id !== S.shown || (why === "urgent") !== (S.why === "urgent"))){ S.shown = id; S.why = why; S.at = now; }
  return {id, why, live:!!id && info[id].on, alert, reason:id && info[id].on ? info[id].reason : ""};
}
