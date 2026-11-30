/* 10-day forecast: one row per day with a high/low bar. Styles: Rows (the usual look), Table (Editorial) and Range bars (Instrument); a wide, shallow box lays the days out as columns */
Tile("forecast", {
  title:"10-day forecast", cat:"Weather", every:600, size:[12, 16, 10, 8], feeds:["wx"],
  desc:"The coming days, one row each: icon, chance of rain and a bar showing the low and high, so warm and cold spells stand out.",
  settings:{
    style:{type:"choice", label:"Style", choices:["Follow theme", "Rows", "Table", "Range bars"], default:"Follow theme", fam:{standard:"Rows", editorial:"Table", instrument:"Range bars"}, help:"Rows: the usual bars. Table: a quiet table of lows and highs. Range bars: a bar from each day's low to its high, with the temperature now marked on today."},
    days:{type:"int", label:"Days", default:10, min:3, max:10},
    rain:{type:"bool", label:"Chance of rain", default:true}
  },
  css:`.m-fc .fr{display:grid;grid-template-columns:var(--fcols,3.2em 1.6em 2.6em 2.2em 1fr 2.2em);align-items:center;gap:10px;font-size:24px;padding:5px 0}
    .m-fc .fr .d{color:var(--dim)} .m-fc .fr .p{font-size:17px;color:var(--info);text-align:right}
    .m-fc .fr .lo{color:var(--dim);text-align:right} .m-fc .bar{position:relative;height:8px;border-radius:4px;background:var(--inset)}
    .m-fc .bar i{position:absolute;top:0;bottom:0;border-radius:4px;background:linear-gradient(90deg,#7cc4ff,#ffd166,#ff8a5c)}
    .m-fc .vb{display:none}
    .m-fc.fs-table .fr{column-gap:8px;padding:7px 0;border-bottom:1px solid var(--line)} .m-fc.fs-table .fr:last-child{border-bottom:0}
    .m-fc.fs-table .fr .ic,.m-fc.fs-table .fr .p,.m-fc.fs-table .fr .lo,.m-fc.fs-table .fr .hi{text-align:center} .m-fc.fs-table .fr .ic{font-size:1.15em} .m-fc.fs-table .fr .lo,.m-fc.fs-table .fr .hi{font-size:1.1em} .m-fc.fs-table .fr .p{font-size:.8em}
    .m-fc.fs-table .fr .d{font-size:.78em;letter-spacing:.12em;text-transform:uppercase}
    .m-fc.fs-table .fr .hi{font-weight:600} .m-fc.fs-table .fr .lo{color:var(--dim)}
    .m-fc.fs-bars .fr{padding:4px 0} .m-fc.fs-bars .bar{height:14px;background:none;border-radius:0} .m-fc.fs-bars .bar svg{display:block;width:100%;height:100%;overflow:visible}
    .m-fc.fs-bars .fr .hi{font-weight:500}
    .m-fc.tight.fs-table .fr,.m-fc.tight.fs-bars .fr{font-size:18px;gap:6px} .m-fc.tight.fs-bars .fr{font-size:17px;column-gap:5px;grid-template-columns:2.9em 1.3em 1.9em 2em minmax(2.4em,1fr) 2em} .m-fc.tight.fs-bars .fr.nr{grid-template-columns:2.9em 1.3em 2em minmax(2.4em,1fr) 2em} .m-fc.tight.fs-table .fr .p,.m-fc.tight.fs-bars .fr .p{font-size:14px}
    .m-fc.fs-table:not(.ad-wide),.m-fc.fs-bars:not(.ad-wide){display:flex;flex-direction:column}
    .m-fc.fs-table:not(.ad-wide) .rows,.m-fc.fs-bars:not(.ad-wide) .rows{flex:1 1 auto;min-height:0;max-height:calc(var(--n,8) * 4em);display:grid;grid-auto-rows:minmax(0,1fr)}
    .m-fc.fs-table:not(.ad-wide) .fr,.m-fc.fs-bars:not(.ad-wide) .fr{padding-top:0;padding-bottom:0}
    .m-fc.fs-table.ad-wide .rows,.m-fc.fs-bars.ad-wide .rows{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:0 6px}
    .m-fc.fs-table.ad-wide .fr,.m-fc.fs-bars.ad-wide .fr{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:22px;padding:4px 2px;border-bottom:0;min-width:0}
    .m-fc.fs-table.ad-wide .fr{border-left:1px solid var(--line)} .m-fc.fs-table.ad-wide .fr:first-child{border-left:0}
    .m-fc.fs-table.ad-wide .fr,.m-fc.fs-bars.ad-wide .fr{--o:0}
    :is(.fs-table,.fs-bars).m-fc.ad-wide .fr .d{order:1} :is(.fs-table,.fs-bars).m-fc.ad-wide .fr .ic{order:2} :is(.fs-table,.fs-bars).m-fc.ad-wide .fr .p{order:3;text-align:center;min-height:1.2em}
    :is(.fs-table,.fs-bars).m-fc.ad-wide .fr .hi{order:4;text-align:center} :is(.fs-table,.fs-bars).m-fc.ad-wide .fr .bar,:is(.fs-table,.fs-bars).m-fc.ad-wide .fr .vb{order:5} :is(.fs-table,.fs-bars).m-fc.ad-wide .fr .lo{order:6;text-align:center}
    .m-fc.fs-table.ad-wide .fr .bar,.m-fc.fs-table.ad-wide .fr .vb{display:none}
    .m-fc.fs-bars.ad-wide .fr .bar{display:none}
    .m-fc.fs-bars.ad-wide .fr .vb{display:block;position:relative;width:12px;flex:1 1 auto;min-height:44px;border-radius:6px;background:var(--track)}
    .m-fc.fs-bars.ad-wide .fr .vb i{position:absolute;left:0;right:0;border-radius:6px;background:var(--accent)}
    .m-fc.fs-bars.ad-wide .fr .vb u{position:absolute;left:-3px;right:-3px;height:4px;margin-top:-2px;border-radius:2px;background:var(--fg);text-decoration:none}`,
  cls:"m-fc",
  render(el){
    const j = STATE.wx;
    if (!j){ el.innerHTML = '<h3>' + esc(this.name) + '</h3><div class="empty">' + tr(STATE.noLoc ? "Set your location in Setup" : "Loading…") + '</div>'; return; }
    const D = j.daily, n = Math.min(this.s.days || 10, D.time.length);
    const lo = Math.min(...D.temperature_2m_min.slice(0, n)), hi = Math.max(...D.temperature_2m_max.slice(0, n)), span = Math.max(1, hi - lo);
    const rain = this.s.rain !== false, dflt = !this.name || this.name === this.title || this.name === tr(this.title);      // a name you chose is kept as it is
    const st = slug(styleOf(this)), bars = st === "range-bars", table = st === "table", cur = j.current && j.current.temperature_2m;
    el.classList.toggle("fs-table", table); el.classList.toggle("fs-bars", bars);      // Rows (the usual look) has neither
    let h = '<h3>' + esc(dflt ? tr("{n}-day forecast", {n}) : this.name) + '</h3><div class="rows" data-keep style="--n:' + n + '">';
    for (let i = 0; i < n; i++){
      const d = new Date(D.time[i] + "T12:00"), a = D.temperature_2m_min[i], b = D.temperature_2m_max[i], p = (D.precipitation_probability_max || [])[i];
      const now = i === 0 && cur != null && cur >= a && cur <= b ? cur : null;
      const cell = table ? "" : bars ? '<span class="bar">' + DRAWLIB.bar({min:lo, max:hi, from:a, to:b, now, color:"var(--accent)", width:10}) + '</span>' +
          '<span class="vb"><i style="top:' + ((hi - b) / span * 100).toFixed(1) + '%;bottom:' + ((a - lo) / span * 100).toFixed(1) + '%"></i>' + (now != null ? '<u style="top:' + ((hi - now) / span * 100).toFixed(1) + '%"></u>' : "") + '</span>' :
        '<span class="bar"><i style="left:' + ((a - lo) / span * 100).toFixed(1) + '%;right:' + ((hi - b) / span * 100).toFixed(1) + '%"></i></span>';
      h += '<div class="fr'+ (rain ? "" : " nr") +'"><span class="d">' + (i === 0 ? tr("Today") : d.toLocaleDateString([], {weekday:"short"})) + '</span><span class="ic">' + wx(D.weather_code[i]).g + '</span>' +
        (rain ? '<span class="p">' + (p >= 20 ? p + "%" : "") + '</span>' : "") + '<span class="lo">' + Math.round(a) + '°</span>' + cell + '<span class="hi">' + Math.round(b) + '°</span></div>';
    }
    el.innerHTML = h + '</div>';
    // Rows keeps its usual columns; Table has no bar column
    const cols = bars ? (rain ? "2.8em 1.4em 2.4em 2em minmax(1em,1fr) 2.2em" : "2.8em 1.4em 2em minmax(1em,1fr) 2.2em") : table ? (rain ? "1.5fr 1fr 1fr 1fr 1fr" : "1.5fr 1fr 1fr 1fr") : rain ? "" : "3.2em 1.6em 2.2em 1fr 2.2em";
    el.style.setProperty("--fcols", cols);
  }
});
