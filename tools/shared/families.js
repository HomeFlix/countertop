/* ---------- tile style families and Follow theme ----------
   A theme can say how information is *presented*: its `tileStyle` is one of three families.
     Standard    what Countertop has always drawn (every existing theme)
     Editorial   quiet, typographic: tables, rules and headlines
     Instrument  gauges, range bars, rings and a timeline
   A tile that offers several looks lists them in its `style` setting. When that list also contains "Follow theme", the tile can
   take the look its theme's family asks for. The tile declares its answer next to the list:
       style:{type:"choice", choices:["Follow theme", "Cards", "Table", "Range bars"], default:"Follow theme",
              fam:{editorial:"Table", instrument:"Range bars"}}
   Put the tile's usual look first among the real styles (or name it with fam.standard): it answers any family the tile doesn't.

   One order of precedence, in resolve() below:
     1. a saved Tile Designer design keeps the tile (it replaces the style altogether)
     2. an explicit style the person picked, whatever the theme says
     3. Follow theme: the family's answer, else the tile's usual look
   The result is only ever drawn. It is never written back over "Follow theme", so changing the theme (or a schedule switching it)
   restyles those tiles, and sharing a layout shares "Follow theme", not whatever it happened to resolve to.
   A tile whose choices don't include "Follow theme" is untouched: resolve() hands back what was saved. */
const FAMILYLIB = (function(){
  const FAMILIES = ["Standard", "Editorial", "Instrument"], FOLLOW = "Follow theme";
  // The theme editor's "Tile styles" row stays hidden while no built-in tile offers Follow theme (it would change nothing). The first tile that does flips this.
  const SHOWN = false;
  const NOTES = {Standard:"Countertop as it has always looked", Editorial:"Quiet and typographic: tables, rules, headlines", Instrument:"Gauges, range bars, rings and timelines"};
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  // a theme's tileStyle, or Standard for anything missing or unknown (an older theme, a newer app's value)
  const family = v => FAMILIES.find(f => same(f, v)) || "Standard";
  const real = def => ((def && def.choices) || []).filter(c => !same(c, FOLLOW));
  const follows = def => ((def && def.choices) || []).some(c => same(c, FOLLOW));
  const pick = (def, name) => real(def).find(c => same(c, name));
  // what Follow theme means for this tile under this family
  function answer(def, fam){
    const f = (def && def.fam) || {}, key = family(fam).toLowerCase();
    return pick(def, f[key]) || pick(def, f.standard) || real(def)[0];
  }
  // saved: the tile's saved style (undefined when never set); fam: the theme's tileStyle; design: the tile has a saved design in use
  function resolve(def, saved, fam, design){
    const v = saved == null ? (def || {}).default : saved;
    if (!follows(def) || !same(v, FOLLOW)) return {style:saved, via:design ? "design" : "explicit", follow:false};
    return {style:answer(def, fam), via:design ? "design" : "follow", follow:true};
  }
  // what the editor says next to Style; display only
  function describe(def, saved, fam, design){
    const r = resolve(def, saved, fam, design);
    return design ? "Your saved design" : r.follow ? FOLLOW + ": " + r.style : String(r.style);
  }
  return {FAMILIES, FOLLOW, SHOWN, NOTES, family, follows, real, answer, resolve, describe};
})();
