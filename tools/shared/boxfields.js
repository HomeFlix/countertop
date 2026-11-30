/* The settings a box carries beyond its place and tiles, in one list.
   A layout export, a layout or starter put on a screen, a page copy and a duplicated box all go through here, so a new box
   setting is added once (one entry below) and every one of them carries it.

   An entry is {k, pack, read, dup, remap}:
     k      the key on the box (the same key in a layout file)
     pack   (box, n, ids) => the value to write to a file, or undefined to leave it out; n is how many tiles the box has
     read   (raw, n, num) => the checked value from a file or starter, or undefined; a file made before the setting
            existed simply has no value. num(v, lo, hi) rounds and clamps a number
     dup    false: a box duplicated or copied to another page does not carry it (its place is its own)
     fill   (n) => a value for a box that has none when it's put on a screen (optional)
     remap  (value, ctx) => the value for a copy or a layout put on a screen; ctx.map(ref) gives the new tile's id (the
            ref is the old tile id for a copy, or the position in the file for an import). A setting that names tiles
            writes positions in pack (BOX.refsOut) and uses this to turn them into ids (BOX.refsIn).
   Values are plain JSON, so a copy is a deep clone. */
const BOXF = [
  // seconds per turn. A context box (mode "ctx") is written with 600 so an older version, which knows nothing of "ctx",
  // turns slowly instead of quickly; the real value is written as "ev" and read back, so a round trip keeps it
  {k:"every", pack:(s, n) => n > 1 ? s.mode === "ctx" ? 600 : s.every || 45 : undefined,
    read:(b, n, num) => n > 1 ? num(b.mode === "ctx" && b.ev !== undefined && isFinite(+b.ev) ? b.ev : b.every || 45, 5, 3600) : undefined, fill:n => n > 1 ? 45 : undefined},
  {k:"ev", pack:(s, n) => n > 1 && s.mode === "ctx" ? s.every || 45 : undefined, read:() => undefined},
  // "ctx": the box stays on one tile and changes only when something matters (tools/dash/stack.js); absent: take turns
  {k:"mode", pack:(s, n) => n > 1 && s.mode === "ctx" ? "ctx" : undefined, read:(b, n) => n > 1 && b.mode === "ctx" ? "ctx" : undefined},
  // the tile a context box rests on: a tile (a position in a file), or null for "None" (empty at rest); absent: the first tile
  {k:"primary", pack:(s, n, ids) => n > 1 && s.mode === "ctx" ? (s.primary === null ? null : s.primary ? (i => i >= 0 ? i : undefined)(ids.indexOf(s.primary)) : undefined) : undefined,
    read:(b, n, num) => n > 1 && b.mode === "ctx" ? (b.primary === null ? null : Number.isInteger(b.primary) && b.primary >= 0 && b.primary < n ? b.primary : undefined) : undefined,
    remap:(v, ctx) => v === null ? null : ctx.map(v) || undefined},
  // tiles flagged "only show when active or scheduled": not in the turns or at rest; a takeover, an open window or a pick still shows them
  {k:"rest", pack:(s, n, ids) => { const r = Array.isArray(s.rest) ? [...new Set(s.rest.map(t => ids.indexOf(t)).filter(i => i >= 0))].sort((a, b) => a - b) : []; return n > 1 && r.length ? r : undefined; },
    read:(b, n) => { const r = Array.isArray(b.rest) ? [...new Set(b.rest.filter(i => Number.isInteger(i) && i >= 0 && i < n))] : []; return n > 1 && r.length ? r : undefined; },
    remap:(v, ctx) => { const r = v.map(ctx.map).filter(Boolean); return r.length ? r : undefined; }},
  // how the box sits on a portrait screen, or that it is left off it
  {k:"p", dup:false,
    pack:s => s.p ? (s.p.off ? {off:true} : {x:s.p.x, y:s.p.y, w:s.p.w, h:s.p.h}) : undefined,
    read:(b, n, num) => {
      const p = b.p; if (!p || typeof p !== "object") return;
      if (p.off === true) return {off:true};
      if (isFinite(+p.x) && isFinite(+p.w) && +p.w >= 1){
        const px = num(p.x, 0, 31), py = num(p.y, 0, 47);
        return {x:px, y:py, w:num(p.w, 1, 32 - px), h:num(p.h, 1, 48 - py)};
      }
    }},
  // left off the landscape screen
  {k:"loff", dup:false, pack:s => s.loff ? true : undefined, read:b => b.loff === true ? true : undefined},
  // how the box's frame looks: surface, edge, title, padding, align, tint, accent (tools/shared/boxlook.js); absent: follow the theme
  {k:"appearance", pack:s => BOXLOOK.norm(s.appearance), read:b => BOXLOOK.norm(b.appearance)},
  // text size
  {k:"ts", pack:s => +s.ts && +s.ts !== 1 ? +s.ts : undefined, read:b => +b.ts >= 0.5 && +b.ts <= 2 ? +b.ts : undefined}
];
const boxClone = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
const BOX = {
  // the fields of a box as written to a layout file
  pack(sl, n, ids){ const o = {}; ids = ids || []; for (const f of BOXF){ const v = f.pack(sl, n, ids); if (v !== undefined) o[f.k] = v; } return o; },
  // the fields read from a layout file or starter box, checked
  read(raw, n, num){ const o = {}; raw = raw || {}; for (const f of BOXF){ const v = f.read(raw, n, num); if (v !== undefined) o[f.k] = v; } return o; },
  // put read fields on a box being made on a screen; n = tiles in the box; map = old tile id -> new tile id
  install(dst, src, n, map){
    for (const f of BOXF){
      let v = src[f.k]; if (v === undefined && f.fill) v = f.fill(n);
      if (v === undefined) continue;
      v = boxClone(v); if (f.remap) v = f.remap(v, {map:map || (id => id)});
      if (v === undefined) continue;
      dst[f.k] = v;
    }
    return dst;
  },
  // copy a box's fields onto another box; dupOnly: only the ones a duplicate or page-to-page copy keeps
  copy(dst, src, map, dupOnly){
    for (const f of BOXF){
      if (dupOnly && f.dup === false) continue;
      let v = src[f.k]; if (v === undefined) continue;
      v = boxClone(v); if (f.remap) v = f.remap(v, {map:map || (id => id)});
      if (v === undefined) continue;
      dst[f.k] = v;
    }
    return dst;
  },
  // tile ids <-> positions in the box, for settings that name members
  refsOut: (ids, id) => ids.indexOf(id),
  refsIn: (ids, i) => Number.isInteger(i) && i >= 0 && i < ids.length ? ids[i] : null
};
