// Which tile a box of stacked tiles shows. A pure function: everything it needs comes in as plain values and
// callbacks, it touches no page, clock or global, so tests can run it on its own (tests/stack-selector-check.js).
// grid.js reads the page, calls this, and applies the answer.
//
// The rules, strongest first:
//   1. Editing: the tile selected in the editor is shown.
//   2. A tile picked by tapping the dots stays up for one turn (until its time runs out).
//   3. The first tile, in stack order, that takes the box over and matters right now (urgent).
//   4. Otherwise the tiles that have something to show take turns, by the wall clock: every N seconds
//      (minimum 5, default 20) the next one, so screens showing the same box stay in step.
//   5. Nothing to show: no tile (the box stays empty), except while editing, which shows the first.
// Then, unless the pick was forced by editing or the dots: a box that is in use keeps the tile it is showing.
//
// input: {ids, every, now, editing, editTile, manual:{id, until}|null, has(id), urgent(id),
//         current, busy(), pass}
//   ids      tile ids in the box, in stack order
//   every    seconds per turn from the box's settings (absent or too small: see rule 4)
//   now      milliseconds
//   editing  the editor is open; editTile is the tile selected in this box, or null
//   manual   the dots pick, if any
//   has/urgent  does the tile have something to show / does it take over now
//   current  the tile showing now (undefined before the first pass); busy() says whether someone is using the box
//   pass     true for a deliberate switch (the dots), which ignores busy
// returns {id, why}; why is one of: edit, manual, urgent, turns, none, hold
function stackSelect(c){
  const ids = c.ids, every = Math.max(5, +c.every || 20) * 1000;
  let id, why;
  if (c.editing && c.editTile && ids.includes(c.editTile)){ id = c.editTile; why = "edit"; }
  else if (c.manual && c.now < c.manual.until && ids.includes(c.manual.id)){ id = c.manual.id; why = "manual"; }
  else {
    const urg = ids.find(c.urgent);
    if (urg){ id = urg; why = "urgent"; }
    else {
      const show = ids.filter(c.has);
      if (!show.length){ id = c.editing ? ids[0] : null; why = "none"; }
      else { id = show[Math.floor(c.now / every) % show.length]; why = "turns"; }
    }
  }
  // someone is using the box: it keeps the tile it shows, for the turns and for a takeover alike
  if (c.current && c.current !== id && !c.pass && !c.editing && ids.includes(c.current) && c.has(c.current) && c.busy()){
    id = c.current; why = "hold";
  }
  return {id, why};
}
