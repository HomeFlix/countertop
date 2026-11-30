/* Box appearance: how the frame of a box looks, apart from the tile (or tiles) inside it.
   The same module is used by the dashboard (tools/dash/grid.js puts it on every box) and by Controls (checking a layout file,
   and later the editor), so what is saved, what is shared and what is drawn all come from this one list.

   A box carries one object, `appearance`, and every field in it is optional. A missing field means "Follow theme", so a box with
   no object (every box saved before this existed) looks exactly as it did. The box owns it: every tile in a stack shares it,
   and it does not change when a different tile takes its turn.

     surface   solid | see-through | clear | tint | scrim
     opacity   a number, 0 to 100, for see-through, tint and scrim only (the range of each is in OPACITY)
     edge      none | hairline | outline | soft | rule-top | rule-bottom | rule-left | rule-thick
     title     show | hide              (the tile's title line)
     titleAlign left | center | right
     pad       compact | roomy | none   (none is ignored for a box that holds an input list)
     align     top | middle | bottom    (where the tile's content sits when it doesn't fill the box)
     tint      #rrggbb                  (the color of a tint surface; default: the box accent, else the theme accent)
     accent    #rrggbb                  (this box's accent color)

   Colors, in order (accent()): this box's accent; else the theme's accent when "Theme colors win" is on; else a color the tile
   or its design chose for itself; else the theme's accent. A box accent only replaces the theme's accent inside the box. It never
   recolors a color a tile chose for itself, and never the meaning colors (ok, warning, alert, rain, live).
   Text stays readable: a tint is lightened (its strength reduced) until the text on it keeps 4.5:1, a scrim is always dark enough
   (strength 70 or more) for its ink on any picture, and the ink on a scrim is set to suit the scrim, not the theme.
   Nothing here draws with color-mix: a tint or a scrim is an overlay, so it works on every screen the dashboard runs on. */
const BOXLOOK = (function(){
  const HEX = /^#[0-9a-f]{6}$/i;
  const CHOICES = {
    surface:["solid", "see-through", "clear", "tint", "scrim"],
    edge:["none", "hairline", "outline", "soft", "rule-top", "rule-bottom", "rule-left", "rule-thick"],
    title:["show", "hide"], titleAlign:["left", "center", "right"], pad:["compact", "roomy", "none"], align:["top", "middle", "bottom"]};
  // what a surface that takes a strength accepts, and the strength a tint or a scrim starts at (see-through starts at the theme's)
  const OPACITY = {"see-through":{lo:10, hi:100}, tint:{lo:10, hi:100, def:30}, scrim:{lo:70, hi:100, def:80}};
  const KEYS = ["surface", "opacity", "edge", "title", "titleAlign", "pad", "align", "tint", "accent"];
  const hex = h => HEX.test(h || "") ? h.toLowerCase() : "";

  // what a file, a saved box or a typed-in value says, checked: unknown values are dropped. Returns undefined for "nothing set".
  function norm(raw){
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
    const o = {};
    for (const k in CHOICES){ const v = typeof raw[k] === "string" ? raw[k].toLowerCase() : ""; if (CHOICES[k].includes(v)) o[k] = v; }
    for (const k of ["tint", "accent"]) if (hex(raw[k])) o[k] = hex(raw[k]);
    // a strength only means something for a surface that has one; Follow theme keeps it too (the theme's surface may be see-through)
    if (raw.opacity !== undefined && raw.opacity !== null && raw.opacity !== "" && isFinite(+raw.opacity) && !(o.surface === "solid" || o.surface === "clear")){
      const r = OPACITY[o.surface] || OPACITY["see-through"];
      o.opacity = Math.max(r.lo, Math.min(r.hi, Math.round(+raw.opacity)));
    }
    return Object.keys(o).length ? o : undefined;
  }
  const same = (a, b) => JSON.stringify(norm(a) || null) === JSON.stringify(norm(b) || null);

  // the color of a text or accent, as [r,g,b] (hex or "r,g,b" or rgba(...)), and the contrast of two
  const rgbOf = c => {
    if (Array.isArray(c)) return c;
    if (HEX.test(c || "")){ const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
    const m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(c || ""); return m ? [+m[1], +m[2], +m[3]] : null;
  };
  const lum = ([r, g, b]) => { const L = c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }; return .2126 * L(r) + .7152 * L(g) + .0722 * L(b); };
  const contrast = (a, b) => { const x = lum(a) + .05, y = lum(b) + .05; return x > y ? x / y : y / x; };
  const mix = (a, b, t) => a.map((c, i) => c * (1 - t) + b[i] * t);       // t of b over a

  /* The accent for something colored with it. box: the box's accent; theme: the theme's accent; wins: "Theme colors win";
     tile: a color the tile or its design chose for itself (empty when it didn't). */
  const accent = (box, theme, wins, tile) => hex(box) || (wins ? theme : "") || tile || theme;

  /* The look of one box as CSS custom properties and data attributes, from its appearance object and the theme's values.
     v: the theme's values (THEMELIB.BASE keys); ctx.input: the box holds an input list (padding "none" doesn't apply).
     Returns {vars, attrs, info}. A key left out of vars/attrs is simply not set on the box, so the theme shows through. */
  function resolve(app, v, ctx){
    app = norm(app) || {}; ctx = ctx || {}; v = v || {};
    const vars = {}, attrs = {}, T = THEMELIB, r = T.resolve(v), light = r.light, solid = T.resolve(Object.assign({}, v, {tiles:"Solid"}));
    const cardRGB = rgbOf(solid.card), dkInk = T.resolve({mode:"Dark"}), ltInk = T.resolve({mode:"Light"});
    const themeSurface = v.tiles === "Clear" ? "clear" : v.tiles === "See-through" ? "see-through" : "solid";
    const surface = app.surface || themeSurface, boxAccent = hex(app.accent), acc = boxAccent || r.accent;
    const info = {surface, followsSurface:!app.surface};
    if (boxAccent){
      vars["--accent"] = boxAccent; vars["--on-accent"] = T.onAccent(boxAccent); attrs["data-ap-accent"] = "1";
    }
    // the surface. Only set when this box says something about it (or about its strength); otherwise the theme's own shows
    if (app.surface || app.opacity !== undefined && surface === "see-through"){
      const base = "rgba(" + cardRGB.join(",") + ",";
      let card, ink = null;
      if (surface === "clear"){ card = "rgba(" + cardRGB.join(",") + ",0)"; attrs["data-ap-surface"] = "clear"; }
      else if (surface === "see-through"){
        const op = app.opacity !== undefined ? app.opacity : (v.tiles === "See-through" ? v.opacity || 60 : 60);
        card = base + (op / 100).toFixed(3) + ")"; info.opacity = op; attrs["data-ap-surface"] = "see-through";
      } else if (surface === "tint"){
        card = solid.card;
        const col = hex(app.tint) || acc, c = rgbOf(col), want = app.opacity !== undefined ? app.opacity : OPACITY.tint.def;
        // lighten the tint until the text still reads (4.5:1) on the tinted card; text colors checked: main and dimmer
        const inks = [rgbOf(r.text.fg), rgbOf(r.text.dim)].filter(Boolean);
        let op = want; while (op > 0 && inks.some(i => contrast(i, mix(cardRGB, c, op / 100)) < 4.5)) op -= 1;
        card = solid.card; vars["--box-tint"] = "rgba(" + c.join(",") + "," + (op / 100).toFixed(3) + ")"; info.opacity = op; info.asked = want;
        attrs["data-ap-surface"] = "tint";
      } else if (surface === "scrim"){
        const sc = rgbOf(r.scrim), op = app.opacity !== undefined ? app.opacity : OPACITY.scrim.def;
        card = "rgba(" + sc.join(",") + "," + (op / 100).toFixed(3) + ")"; info.opacity = op; attrs["data-ap-surface"] = "scrim";
        // the ink suits the scrim, whatever the theme's text is: light on a dark scrim, dark on a light one
        const A = lum(sc) < .4 ? dkInk : ltInk, text = A.text; info.ink = lum(sc) < .4 ? "light" : "dark";
        const set = (k, c) => { vars[k] = c; };
        set("--fg", text.fg); set("--fg2", text.fg2); set("--fg3", text.fg3); set("--dim", info.ink === "light" ? text.fg3 : text.fg2); set("--faint", text.faint);
        set("--text", text.fg); set("--text-dim", vars["--dim"]); set("--text-faint", text.faint); set("--big", text.fg);
      } else { card = solid.card; attrs["data-ap-surface"] = "solid"; }
      vars["--card"] = card; vars["--surface"] = card;
    }
    // the edge
    if (app.edge){
      const S = T.SURFACES, line = (a) => light ? "rgba(0,0,0," + (a * .7).toFixed(3) + ")" : "rgba(255,255,255," + a + ")";
      attrs["data-ap-edge"] = app.edge;
      if (app.edge === "none"){ vars["--border-w"] = "0px"; vars["--shadow"] = "none"; }
      else if (app.edge === "hairline"){ vars["--border-w"] = "1px"; vars["--surface-line"] = r.line; vars["--shadow"] = "none"; }
      else if (app.edge === "outline"){ vars["--border-w"] = S.Outline.border + "px"; vars["--surface-line"] = line(S.Outline.line); vars["--shadow"] = "none"; }
      else if (app.edge === "soft"){ vars["--border-w"] = "0px"; vars["--shadow"] = S.Soft.shadow[light ? 1 : 0]; }
      else {      // a rule: one line (top, bottom or left), thicker and in the accent for "thick"; square corners so the line is straight
        vars["--border-w"] = "0px"; vars["--shadow"] = "none";
        vars["--box-rule"] = app.edge === "rule-thick" ? acc : r.fg;
        vars["--box-rule-w"] = app.edge === "rule-thick" ? "4px" : "2px";
      }
    }
    if (app.title){ attrs["data-ap-title"] = app.title; }
    if (app.titleAlign) attrs["data-ap-ta"] = app.titleAlign;
    if (app.align) attrs["data-ap-align"] = app.align;
    if (app.pad && !(app.pad === "none" && ctx.input)){
      const D = T.DENSITY;
      if (app.pad === "none"){ vars["--pad-y"] = "0px"; vars["--pad-x"] = "0px"; }
      else { const d = D[app.pad === "compact" ? "Compact" : "Roomy"]; vars["--pad-y"] = d.py + "px"; vars["--pad-x"] = d.px + "px"; }
      attrs["data-ap-pad"] = app.pad;
    }
    return {vars, attrs, info};
  }

  const VARS = ["--accent", "--on-accent", "--card", "--surface", "--box-tint", "--border-w", "--surface-line", "--shadow", "--box-rule", "--box-rule-w",
    "--pad-y", "--pad-x", "--fg", "--fg2", "--fg3", "--dim", "--faint", "--text", "--text-dim", "--text-faint", "--big"];
  const ATTRS = ["data-ap-accent", "data-ap-surface", "data-ap-edge", "data-ap-title", "data-ap-ta", "data-ap-align", "data-ap-pad"];
  // put a resolved look on a box's element, clearing whatever an earlier look set. A box with no appearance ends up with nothing on it.
  function apply(el, app, v, ctx){
    const out = norm(app) ? resolve(app, v, ctx) : {vars:{}, attrs:{}};
    for (const k of VARS){ if (out.vars[k] !== undefined) el.style.setProperty(k, out.vars[k]); else el.style.removeProperty(k); }
    for (const k of ATTRS){ if (out.attrs[k] !== undefined) el.setAttribute(k, out.attrs[k]); else el.removeAttribute(k); }
    if (!el.getAttribute("style")) el.removeAttribute("style");
    return out;
  }
  return {CHOICES, OPACITY, KEYS, norm, same, accent, resolve, apply, contrast, rgbOf};
})();
