/* ---------- shared drawing pieces for tile styles (rings, gauges, range bars, dot grids, lanes) ----------
   Tile styles that show a value as a shape (a Countdown ring, a Forecast range bar, an Agenda timeline) draw it with these, so every
   style gets the theme's Track color (--track, the empty part) and the same cheap markup. Each function returns one SVG string:
       el.innerHTML = DRAWLIB.ring(0.4, {color:"var(--accent)"});
   Cheap on purpose (the Echo Show's browser is slow with big SVG): a piece is at most BUDGET nodes however much it shows. A dot grid
   is two paths, never one element per dot, and a lane is one path of blocks. The budgets are checked in tests/draw-check.js.
   Colors are a #hex, currentColor or var(--name); anything else falls back to the default, so a value from settings can't inject markup.
   Sizes come from the tile's CSS (the SVG fills its box), so a piece reshapes with the box instead of being drawn at one size.
   shape() is the box-shape convention (see roomFor in tools/dash/grid.js and docs/tile-api.md). */
const DRAWLIB = (function(){
  const TRACK = "var(--track,rgba(255,255,255,.38))", FILL = "var(--accent,#7cb7ff)";
  const BUDGET = {ring:3, arc:3, bar:4, dots:3, lane:4};      // elements in a piece, the <svg> included
  const n = v => { v = +v; return isFinite(v) ? v : 0; };
  const f = v => String(+n(v).toFixed(2));                     // short numbers keep the markup small
  const clamp = (v, a, b) => Math.min(b, Math.max(a, n(v)));
  const frac = v => clamp(v, 0, 1);
  const color = (c, d) => typeof c === "string" && /^(#[0-9a-f]{3,8}|currentColor|var\(--[\w-]+(,[^()<>"';]*)?\))$/i.test(c.trim()) ? c.trim() : d;
  const svg = (box, body, cls) => '<svg class="dw ' + (cls || "") + '" viewBox="' + box + '" preserveAspectRatio="' + (/none/.test(cls || "") ? "none" : "xMidYMid meet") + '" aria-hidden="true">' + body + '</svg>';
  const pt = (cx, cy, r, deg) => { const a = deg * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  // an arc of a circle from degree a to degree b (clockwise, 0 = 3 o'clock); an empty span draws nothing
  const arcPath = (cx, cy, r, a, b) => {
    if (b - a < 0.05) return "";
    const s = pt(cx, cy, r, a), e = pt(cx, cy, r, Math.min(b, a + 359.9));
    return "M" + f(s[0]) + " " + f(s[1]) + "A" + r + " " + r + " 0 " + (b - a > 180 ? 1 : 0) + " 1 " + f(e[0]) + " " + f(e[1]);
  };
  const stroke = (d, w, c, cap) => '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="' + (cap || "round") + '"/>';

  // A ring filled clockwise from 12 o'clock to `value` (0..1). 3 elements.
  function ring(value, o){
    o = o || {}; const w = clamp(o.width == null ? 9 : o.width, 1, 30), r = 50 - w / 2 - 1;
    return svg("0 0 100 100", '<circle cx="50" cy="50" r="' + f(r) + '" fill="none" stroke="' + color(o.track, TRACK) + '" stroke-width="' + w + '"/>' +
      (frac(value) > 0 ? stroke(arcPath(50, 50, r, -90, -90 + 359.9 * frac(value)), w, color(o.color, FILL)) : ""), "ring");
  }
  // A gauge: the same, over an open arc (default 240 degrees, opening at the bottom). 3 elements.
  function arc(value, o){
    o = o || {}; const w = clamp(o.width == null ? 9 : o.width, 1, 30), r = 50 - w / 2 - 1, sweep = clamp(o.sweep == null ? 240 : o.sweep, 30, 340), a = 90 + (360 - sweep) / 2;
    return svg("0 0 100 100", stroke(arcPath(50, 50, r, a, a + sweep), w, color(o.track, TRACK)) +
      (frac(value) > 0 ? stroke(arcPath(50, 50, r, a, a + sweep * frac(value)), w, color(o.color, FILL)) : ""), "arc");
  }
  // A range bar: the track spans `min..max`, the bar `from..to` inside it (a day's low and high), and an optional marker `now`.
  // Stretches to its box without distorting the stroke. 4 elements.
  function bar(o){
    o = o || {}; const lo = n(o.min), hi = Math.max(lo + 1e-9, n(o.max)), x = v => 3 + 94 * frac((n(v) - lo) / (hi - lo)), w = clamp(o.width == null ? 8 : o.width, 1, 30);
    const line = (a, b, c, ww) => '<line x1="' + f(a) + '" y1="5" x2="' + f(b) + '" y2="5" stroke="' + c + '" stroke-width="' + ww + '" stroke-linecap="round" vector-effect="non-scaling-stroke"/>';
    return svg("0 0 100 10", line(3, 97, color(o.track, TRACK), w) +
      (o.from != null && o.to != null ? line(x(o.from), x(Math.max(n(o.from), n(o.to))), color(o.color, FILL), w) : "") +
      (o.now != null ? line(x(o.now), x(o.now) + 0.01, color(o.mark, "currentColor"), w + 4) : ""), "bar none");
  }
  // A dot grid: cols x rows dots, the first `on` filled (a year, a month, a quota). Two paths however many dots. 3 elements.
  function dots(on, o){
    o = o || {}; const cols = Math.round(clamp(o.cols || 10, 1, 60)), rows = Math.round(clamp(o.rows || 1, 1, 60)), total = cols * rows, k = Math.round(clamp(on, 0, total));
    const step = 10, d = (a, b) => { let s = ""; for (let i = a; i < b; i++) s += "M" + (step / 2 + (i % cols) * step) + " " + (step / 2 + Math.floor(i / cols) * step) + "h0"; return s; };
    const dia = clamp(o.dot == null ? 6 : o.dot, 1, step);
    return svg("0 0 " + cols * step + " " + rows * step, (k < total ? stroke(d(k, total), dia, color(o.track, TRACK)) : "") + (k > 0 ? stroke(d(0, k), dia, color(o.color, FILL)) : ""), "dots");
  }
  // A lane: a time line from `from` to `to` with blocks (events, hours of rain) as [start, end] pairs and an optional `now` tick.
  // One path for all the blocks. 4 elements.
  function lane(o){
    o = o || {}; const lo = n(o.from), hi = Math.max(lo + 1e-9, n(o.to)), x = v => 2 + 96 * frac((n(v) - lo) / (hi - lo)), w = clamp(o.width == null ? 8 : o.width, 1, 30);
    let d = ""; (Array.isArray(o.blocks) ? o.blocks : []).slice(0, 200).forEach(b => { if (Array.isArray(b) && n(b[1]) > n(b[0])) d += "M" + f(x(b[0])) + " 5H" + f(Math.max(x(b[1]), x(b[0]) + 0.5)); });
    const line = (p, c, ww, cap) => '<path d="' + p + '" fill="none" stroke="' + c + '" stroke-width="' + ww + '" stroke-linecap="' + cap + '" vector-effect="non-scaling-stroke"/>';
    return svg("0 0 100 10", line("M2 5H98", color(o.track, TRACK), w, "round") + (d ? line(d, color(o.color, FILL), w, "butt") : "") +
      (o.now != null ? line("M" + f(x(o.now)) + " 0V10", color(o.mark, "currentColor"), 2, "butt") : ""), "lane none");
  }
  // The box-shape convention: which of "wide", "tall" and "big" a box is. W and H are the box in pixels; `area` is its area as a multiple of
  // the tile's usual area. Wide is twice as wide as tall or more; tall is 20% taller than wide or more; big is twice the usual area or more.
  // A wide, shallow box and a tall, narrow one are the two ends: a tile's CSS should have an answer for each.
  function shape(W, H, area){
    const s = []; W = n(W); H = n(H); if (!(W > 0 && H > 0)) return s;
    if (W / H >= 2) s.push("wide"); if (H / W >= 1.2) s.push("tall"); if (n(area) >= 2) s.push("big");
    return s;
  }
  return {BUDGET, TRACK, FILL, ring, arc, bar, dots, lane, shape};
})();
