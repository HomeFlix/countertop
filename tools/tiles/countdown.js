/* Countdown: days until the dates you care about. Styles: Number (the usual look) and Ring (Instrument) */
Tile("countdown", {
  api:1, uses:[],
  title:"Countdown", cat:"Time", every:600, size:[12, 8, 8, 5], grow:"value",
  desc:"Days until the dates you care about: a trip, a birthday, the last day of school. The nearest one is big; the next few are listed under it. Past dates drop off on their own.",
  settings:{
    style:{type:"choice", label:"Style", choices:["Follow theme", "Number", "Ring"], default:"Follow theme", fam:{standard:"Number", instrument:"Ring"}, help:"Number: a big number of days. Ring: a ring that fills as the date comes within a year."},
    dates:{type:"list", share:false, label:"Dates", help:"One per line: name, then the date. For example: Beach trip, 2027-06-14", placeholder:"Beach trip, 2027-06-14", default:[]},
    yearly:{type:"bool", label:"Dates without a year come back every year", default:true},
    more:{type:"int", label:"How many more to list", default:3, min:0, max:6}
  },
  demo:{dates:["Beach trip, " + (new Date().getFullYear() + 1) + "-06-14", "Grandma's birthday, 03-02", "Last day of school, " + (new Date().getFullYear() + 1) + "-05-22"]},
  css:`.m-count .big{display:flex;align-items:baseline;gap:14px;margin:4px 0 6px}
    .m-count .big b{font-size:96px;font-weight:200;line-height:1;color:var(--accent)}
    .m-count .big span{font-size:26px;color:var(--dim)}
    .m-count .what{font-size:32px;font-weight:500;line-height:1.2}
    .m-count .li .t{min-width:110px}
    .m-count.cs-ring .cr{position:absolute;left:var(--pad-x);right:var(--pad-x);top:calc(var(--pad-y) + 1.9em);bottom:var(--pad-y);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:0}
    html.notitles .m-count.cs-ring .cr{top:var(--pad-y)}
    .m-count .cr .rg{flex:0 1 auto;width:100%;aspect-ratio:1;min-height:96px;position:relative}
    .m-count .cr .rg svg{position:absolute;inset:0;width:100%;height:100%} .m-count .cr .rg text{font-family:inherit;font-weight:200;fill:var(--accent);text-anchor:middle}
    .m-count .cr .tx{text-align:center;min-width:0;max-width:100%;flex:0 0 auto} .m-count .cr .what{font-size:28px} .m-count .cr .sub{font-size:20px;color:var(--dim)}
    .m-count .cr .more{width:100%;text-align:left}
    .m-count .cr.row{flex-direction:row;gap:24px;justify-content:flex-start} .m-count .cr.row .rg{flex:0 1 auto;height:100%;width:auto;min-height:0}
    .m-count .cr.row .tx{text-align:left;flex:1 1 0}
    .m-count.tight .big b{font-size:64px} .m-count.tight .big span{font-size:20px} .m-count.tight .what{font-size:24px}`,
  cls:"m-count",
  list(){
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const out = [];
    for (const line of this.s.dates || []){
      const m = String(line).match(/^(.*?)[,;]\s*(?:(\d{4})-)?(\d{1,2})-(\d{1,2})\s*$/); if (!m) continue;
      let d = new Date(m[2] ? +m[2] : now.getFullYear(), +m[3] - 1, +m[4]);
      if (d < now && (!m[2] && this.s.yearly !== false)) d = new Date(now.getFullYear() + 1, +m[3] - 1, +m[4]);
      if (d < now) continue;
      out.push({name:m[1].trim(), d, days:Math.round((d - now) / 86400e3)});
    }
    return out.sort((a, b) => a.d - b.d);
  },
  has(){ return this.list().length > 0; },
  render(el){
    const L = this.list(), esc = x => this.esc(x), tr = (x, v) => this.t(x, v);
    if (!L.length){ el.innerHTML = '<h3>' + esc(this.name) + '</h3><div class="empty">Add dates in this tile\'s settings</div>'; return; }
    const a = L[0], n = a.days, ring = this.styleName === "Ring", more = L.slice(1, 1 + (this.s.more == null ? 3 : this.s.more));
    const li = more.map(x => '<div class="li"><div class="t">' + x.days + (x.days === 1 ? " day" : " days") + '</div><div class="s">' + esc(x.name) + '</div></div>').join("");
    el.classList.toggle("cs-ring", ring);
    if (ring){
      // the ring fills as the date comes within a year (empty when it is further away); the number sits inside it and scales with it
      const k = String(n).length, svg = this.draw.ring(1 - Math.min(n, 365) / 365, {color:"var(--accent)", width:8});
      el.innerHTML = '<h3>' + esc(this.name) + '</h3><div class="cr' + (el.clientWidth >= el.clientHeight * 1.7 ? " row" : "") + '"><div class="rg" data-keep>' + svg.replace("</svg>", '<text x="50" y="' + (k > 3 ? 57 : k > 2 ? 59 : 61) + '" font-size="' + (k > 3 ? 22 : k > 2 ? 28 : k > 1 ? 36 : 44) + '">' + (n === 0 ? "0" : n) + '</text></svg>') + '</div>' +
        '<div class="tx"><div class="what">' + esc(a.name) + '</div><div class="sub">' + (n === 0 ? tr("Today!") : tr(n === 1 ? "day to go" : "days to go")) + '</div><div class="more">' + li + '</div></div></div>';
      return;
    }
    let h = '<h3>' + esc(this.name) + '</h3><div class="what">' + esc(a.name) + '</div><div class="big" data-keep><b>' + (n === 0 ? tr("Today!") : n) + '</b><span>' +
      (n === 0 ? "" : tr(n === 1 ? "day to go" : "days to go")) + '</span></div>' + li;
    el.innerHTML = h;
  }
});
