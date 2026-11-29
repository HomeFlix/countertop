/* Rain radar: an animated map of rain and snow around your home */

// How fast the rain is moving, estimated from a few recent radar pictures. `list` is oldest first, each
// {t: milliseconds, w: Float32Array of w*h rain strengths 0..1}. Returns {vx, vy, q} in pixels per minute (q 0..1 says
// how well the pictures lined up), or null when there isn't enough rain to follow. Every pair of neighbours is
// compared at each shift of up to `max` pixels and the best match wins, refined to a fraction of a pixel.
function radarMotion(list, w, h, max){
  max = max || 6;
  let sx = 0, sy = 0, sq = 0, n = 0;
  for (let k = 1; k < list.length; k++){
    const a = list[k - 1].w, b = list[k].w, dt = (list[k].t - list[k - 1].t) / 60e3;
    if (!(dt > 0)) continue;
    let pts = [], sa = 0;
    for (let i = 0; i < a.length; i++) if (a[i] > .15) pts.push(i);
    if (pts.length < Math.max(30, a.length * .003)) continue;               // hardly any rain to follow
    if (pts.length > 5000){ const st = Math.ceil(pts.length / 5000); pts = pts.filter((_, i) => i % st === 0); }
    for (const i of pts) sa += a[i] * a[i];
    const S = 2 * max + 1, sc = new Float32Array(S * S);
    let best = -1, bi = 0;
    for (let dy = -max; dy <= max; dy++) for (let dx = -max; dx <= max; dx++){
      let sum = 0;
      for (const i of pts){
        const x = i % w + dx, y = ((i / w) | 0) + dy;
        if (x >= 0 && x < w && y >= 0 && y < h) sum += a[i] * b[y * w + x];
      }
      const idx = (dy + max) * S + dx + max;
      sc[idx] = sum;
      if (sum > best){ best = sum; bi = idx; }
    }
    const q = best / sa;
    if (q < .25) continue;                                                  // the rain changed too much to say where it went
    let bx = bi % S, by = (bi / S) | 0;
    const sub = (m, c, p) => { const d = m - 2 * c + p; return d < 0 ? Math.max(-.5, Math.min(.5, (m - p) / (2 * d))) : 0; };
    const fx = bx > 0 && bx < S - 1 ? sub(sc[by * S + bx - 1], sc[by * S + bx], sc[by * S + bx + 1]) : 0;
    const fy = by > 0 && by < S - 1 ? sub(sc[(by - 1) * S + bx], sc[by * S + bx], sc[(by + 1) * S + bx]) : 0;
    sx += (bx - max + fx) / dt * q; sy += (by - max + fy) / dt * q; sq += q; n++;
  }
  return n ? {vx: sx / sq, vy: sy / sq, q: sq / n} : null;
}
viewTile("radar", {
  title:"Rain radar", cat:"Weather", size:[26, 18, 12, 10], feeds:["wx"],
  takeover:"Take over the box when rain is near", demo:{onlyRain:false},
  desc:"An animated map of rain and snow around your home, from RainViewer, followed by an estimate of where the rain heads next. Can stay hidden until rain is close, and take over its box when it is.",
  settings:{
    zoom:{type:"choice", label:"Map", choices:["Close", "Region", "Wide"], default:"Region"},
    lookahead:{type:"choice", label:"Look ahead", choices:["Off", "30 minutes", "1 hour"], default:"30 minutes",
      help:"An estimate, not a forecast: the radar can't see the future, so this slides the rain along the way it has been heading. It can be wrong when rain forms, fades or turns. Shown as faded “Forecast” frames."},
    onlyRain:{type:"bool", label:"Only show when rain or snow is near", default:true},
    hours:{type:"int", label:"Counts as near within (hours)", default:2, min:1, max:6},
    chance:{type:"int", label:"…at a chance of at least (%)", default:40, min:10, max:90}
  },
  has(){ return !this.s.onlyRain || !!rainSoon(this.s); },
  urgent(){ return !!rainSoon(this.s); }
}, {
  build(box){
    box.innerHTML = '<div class="map" data-keep><div class="lyr base"></div><div class="lyr frames"></div><div class="lyr labels"></div><div class="home"></div></div>' +
      '<div class="ovl tl"><b class="rk"></b><span class="rt"></span></div><div class="ovl br rtime"></div><div class="rbar"><i></i></div>' + OSM_CREDIT;
    this.box = box; this.frames = []; this.fi = 0; this.loadedAt = 0;
  },
  async show(){
    const box = this.box, g = S("general"), s = this.s;
    const zm = String(s.zoom || "").toLowerCase(), z = zm === "close" ? 9 : zm === "wide" ? 7 : 8,      // saved lowercase choices still work
       rz = Math.min(z - 1, 7);
    const W = box.clientWidth, H = box.clientHeight, cx = TILE.x(g.lon, z), cy = TILE.y(g.lat, z);
    const key = [W, H, z, g.lat, g.lon, s.lookahead].join();
    if (this.mapKey !== key){
      TILE.fill(box.querySelector(".base"), OSM, z, z, cx, cy, W, H, "dkmap");
      box.querySelector(".frames").replaceChildren();
      this.frames = [];
      this.width = W; this.height = H;
      this.mapKey = key; this.loadedAt = 0;
    }
    this.headline();
    if (Date.now() - this.loadedAt < 5 * 60e3 && this.frames.length) return this.play();
    if (this.request && this.request.key === key) return;
    const request = this.request = {key};
    let R;
    try{ R = await getJSON("/radar"); }catch(e){ R = null; }
    if (this.request !== request) return;
    this.request = null;
    this.loadedAt = Date.now();
    if (!R || !R.past || !R.past.length){ box.querySelector(".rtime").textContent = "Radar unavailable" + (R && R.error ? " (" + R.error + ")" : ""); return; }
    const past = R.past.slice(-8).map(f => ({t:f.time * 1000, path:f.path, fc:false}));
    const ahead = /^off/i.test(String(s.lookahead || "30 minutes")) ? 0 : /hour/i.test(String(s.lookahead)) ? 6 : 3;   // frames, 10 minutes apart
    const own = ahead ? (R.nowcast || []).slice(0, ahead).map(f => ({t:f.time * 1000, path:f.path, fc:true})) : [];   // the source's own forecast, if it ever offers one again
    const list = past.concat(own);
    const fl = box.querySelector(".frames");
    fl.innerHTML = "";
    const url = f => (zz, x, y) => R.host + f.path + "/256/" + zz + "/" + x + "/" + y + "/2/1_1.png";
    this.frames = list.map(f => {
      const d = document.createElement("div"); d.className = "lyr fr"; fl.appendChild(d);
      // radar tiles at zoom rz (RainViewer's free maps stop at zoom 7), stretched over the base map
      TILE.fill(d, url(f), rz, z, cx, cy, W, H);
      return Object.assign(f, {el:d});
    });
    if (ahead && !own.length && past.length >= 3) this.estimate(past, ahead, url, {rz, z, cx, cy, W, H}, this.tok = {});
    this.fi = 0;
    this.play();
  },
  // Slide the newest radar picture along the way the rain has been heading, a few steps ahead. Needs the browser to
  // read the radar pictures (it asks for them with CORS); if it can't, there is simply no look-ahead.
  async estimate(past, ahead, url, g, tok){
    const DS = 4, M = Math.max(120, Math.round(.25 * Math.min(g.W, g.H))), P = 256 * Math.pow(2, g.z - g.rz);
    const x0 = g.cx - g.W / 2 - M, y0 = g.cy - g.H / 2 - M, n = Math.pow(2, g.rz);
    const tx0 = Math.floor(x0 / P), tx1 = Math.floor((x0 + g.W + 2 * M) / P), ty0 = Math.max(0, Math.floor(y0 / P)), ty1 = Math.min(n - 1, Math.floor((y0 + g.H + 2 * M) / P));
    const gw = (tx1 - tx0 + 1) * 256 / DS, gh = (ty1 - ty0 + 1) * 256 / DS;
    if (gw * gh > 120000) return;                                                        // a very big screen: skip it, to stay light
    const read = f => Promise.all([].concat(...Array.from({length:ty1 - ty0 + 1}, (_, j) => Array.from({length:tx1 - tx0 + 1}, (_, i) => new Promise(ok => {
      const im = new Image(); im.crossOrigin = "anonymous";
      im.onload = () => ok({im, i, j}); im.onerror = () => ok(null); im.src = url(f)(g.rz, (((tx0 + i) % n) + n) % n, ty0 + j);
    }))))).then(parts => {
      const c = document.createElement("canvas"); c.width = gw; c.height = gh;
      const x = c.getContext("2d", {willReadFrequently:true});
      for (const p of parts) if (p) x.drawImage(p.im, p.i * 256 / DS, p.j * 256 / DS, 256 / DS, 256 / DS);
      const d = x.getImageData(0, 0, gw, gh).data, w = new Float32Array(gw * gh);        // throws if the pictures can't be read
      for (let i = 0; i < w.length; i++){
        const a = d[i * 4 + 3] / 255;
        w[i] = a * (.35 + .65 * (1 - (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765));
      }
      return {t:f.t, w};
    });
    let v;
    try{
      const pics = await Promise.all(past.slice(-3).map(read));
      v = radarMotion(pics, gw, gh, 6);
    }catch(e){ return; }
    if (!v || this.tok !== tok || !this.active) return;
    const step = 600e3, last = past[past.length - 1], k = Math.pow(2, g.z - g.rz) * DS;   // grid pixels to screen pixels
    const sh = document.createElement("div"); sh.className = "lyr fr";
    sh.style.cssText = "inset:auto;left:" + -M + "px;top:" + -M + "px;width:" + (g.W + 2 * M) + "px;height:" + (g.H + 2 * M) + "px";
    TILE.fill(sh, url(last), g.rz, g.z, g.cx, g.cy, g.W + 2 * M, g.H + 2 * M);
    this.box.querySelector(".frames").appendChild(sh);
    for (let j = 1; j <= ahead; j++){
      const min = j * step / 60e3;
      this.frames.push({t:last.t + j * step, fc:true, est:true, el:sh, shared:sh, dx:Math.round(v.vx * min * k), dy:Math.round(v.vy * min * k), op:(.7 - .25 * j / ahead).toFixed(2)});
    }
  },
  play(){
    clearTimeout(this.timer);
    const step = () => {
      if (!this.frames.length || !this.active) return;
      const f = this.frames[this.fi];
      this.frames.forEach(x => (x.est ? x.shared : x.el).style.opacity = "0");
      f.el.style.opacity = f.est ? "0" : ".78";
      if (f.est){ f.shared.style.transform = "translate(" + f.dx + "px," + f.dy + "px)"; f.shared.style.opacity = f.op; }
      const t = new Date(f.t), past = Math.round((Date.now() - f.t) / 60e3);
      this.box.querySelector(".rtime").textContent = (f.fc ? tr("Forecast") + " " : "") + fmtTime(t) + (f.est ? " · " + tr("estimate") : f.fc ? "" : past <= 5 ? " · now" : " · " + past + " min ago");
      this.box.querySelector(".rbar i").style.width = ((this.fi + 1) / this.frames.length * 100) + "%";
      const last = this.fi === this.frames.length - 1;
      this.fi = (this.fi + 1) % this.frames.length;
      this.timer = setTimeout(step, last ? 2200 : 550);
    };
    step();
  },
  headline(){
    const r = rainSoon(this.s), b = this.box.querySelector(".rk"), t = this.box.querySelector(".rt");
    if (!r){ b.textContent = "Radar"; t.textContent = "Nothing nearby right now"; return; }
    b.textContent = r.inMin <= 10 ? (r.kind === "Snow" ? "Snowing" : r.kind === "Storms" ? "Storms" : "Raining") + " now" :
      r.kind + " in about " + (r.inMin < 90 ? Math.round(r.inMin / 5) * 5 + " min" : Math.round(r.inMin / 60) + " hours");
    t.textContent = r.inMin > 10 ? r.pp + "% chance" : "";
  },
  hide(){ clearTimeout(this.timer); },
  tick(){
    if (this.width !== this.box.clientWidth || this.height !== this.box.clientHeight || Date.now() - this.loadedAt > 5 * 60e3) this.show();
    else this.headline();
  }
});
