/* List: a shopping list, to-do list or daily checklist kept on this dashboard, or mirrored from another app */
Tile("list", {
  title:"List", cat:"Lists & food", cls:"m-groc", size:[12, 12, 8, 6], feeds:["notes", "sales"],
  desc:"A shopping list, to-do list or daily checklist. Lists kept on this dashboard can be added to and ticked right on the tile, in Controls → Lists, or from your phone at /list. Turn on the daily reset in Controls → Lists to use any list as a daily checklist whose ticks clear every morning at 00:00 while the items stay.",
  settings:{
    list:{type:"source", kind:"lists", label:"List", default:""},
    max:{type:"int", label:"Items to show", default:20, min:2, max:40},
    addBox:{type:"bool", label:"Add box on the tile", default:true, help:"Off: the tile only shows the items; add and edit them in Controls → Lists instead."},
    done:{type:"choice", label:"Ticked items", choices:["Stay in place", "Move to the bottom"], default:"Move to the bottom"},
    saleTag:{type:"bool", label:"Tag items that are on sale this week", default:true, needs:"deals"},
    deals:{type:"bool", label:"Fill spare room with deals on things you usually buy", default:false, needs:"deals"}
  },
  css:`.m-groc.editable .gl{grid-template-columns:1fr}
    .m-groc .prog{height:4px;border-radius:999px;background:var(--line);overflow:hidden;margin:0 0 8px;flex:none}
    .m-groc .prog i{display:block;height:100%;background:var(--accent);border-radius:999px;transition:width .2s}
    .m-groc .prog.all i{background:var(--ok)}
    .m-groc .add{display:flex;gap:8px;margin:2px 0 10px;flex:none}
    .m-groc .add input{flex:1;min-width:0;font:inherit;font-size:20px;padding:9px 13px;border-radius:12px;border:1px solid var(--line);background:var(--inset);color:inherit;outline:none}
    .m-groc .add input::placeholder{color:var(--dim)}
    .m-groc .add input:focus{border-color:var(--accent)}
    .m-groc .add button{font:inherit;font-size:26px;line-height:1;width:48px;border-radius:12px;border:0;background:var(--accent);color:#fff;cursor:pointer;flex:none}
    .m-groc.editable .gi{cursor:pointer}
    .m-groc .gi i.cb{width:28px;height:28px;border-radius:8px;border:2px solid var(--dim);background:transparent;opacity:1;display:flex;align-items:center;justify-content:center;font-size:17px;font-style:normal;color:#fff;flex:none;transition:background .15s,border-color .15s}
    .m-groc .gi.done i.cb{background:var(--accent);border-color:var(--accent)}
    .m-groc .gi > span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
    .m-groc .gi.done > span{text-decoration:line-through;opacity:.45}
    .m-groc .gi .rm{flex:none;color:var(--dim);font-size:24px;line-height:1;padding:2px 7px;border-radius:8px;cursor:pointer}
    .m-groc .gi .rm:active{color:var(--bad)}
    .m-groc .bar{display:flex;align-items:center;gap:10px;margin-top:8px;color:var(--dim);font-size:15px;flex:none}
    .m-groc .bar button{font:inherit;font-size:14px;line-height:1.2;min-height:28px;padding:6px 12px;border-radius:999px;background:var(--inset);border:0;color:var(--dim);cursor:pointer}
    .m-groc h3 small{float:right}
    .m-groc.mini .prog,.m-groc.mini .bar{display:none}
    .m-groc.mini .add{margin:0 0 6px}
    .m-groc.mini .add input{padding:5px 10px;font-size:16px}`,

  render(el){
    const s = this.s, max = s.max || 12;
    const src = (SOURCES.lists || []).find(x => x.id === s.list);
    const localSrc = !!(src && (!src.kind || src.kind === "This dashboard"));
    const d = s.list
      ? tileData(this, "/notes?list=" + encodeURIComponent(s.list), localSrc ? 5 : 30)
      : STATE.notes;
    const local = d ? ((d.source === "local" || d.source === "dashboard") && !d.readonly) : localSrc;
    el.classList.toggle("editable", local);
    const daily = !!(d && d.daily);
    const name = this.it.name || (d && d.list) || (src && src.name) || this.name;
    const rawItems = (d && d.items) || [];
    const doneCount = rawItems.filter(i => i.done).length, leftCount = rawItems.length - doneCount;
    const sub = local
      ? (daily
        ? (rawItems.length ? (leftCount ? tr("{n} to go", {n:leftCount}) : tr("all done ✓")) : tr("ticks reset at 00:00"))
        : tr("kept on this dashboard"))
      : (d && d.source === "reminders" ? tr("from Reminders")
        : d && (d.source === "pushed" || d.source === "url") ? tr("from {via}", {via: d.via || tr("another app")})
        : tr("add from your phone: {host}/list", {host: location.host}));
    let h = '<h3><span>' + esc(name) + '</span><small>' + esc(sub) + '</small></h3>';
    if (!d){ el.innerHTML = h + '<div class="empty">' + esc(tr("Loading…")) + '</div>'; return; }
    if (d.note) h += '<div class="note">📌 ' + esc(d.note) + '</div>';

    if (local){
      const inp = el.querySelector(".add input"), typed = inp ? inp.value : "", focused = inp && document.activeElement === inp;
      let items = rawItems.slice();
      if (s.done !== "Stay in place") items = items.filter(i => !i.done).concat(items.filter(i => i.done));
      const addBox = s.addBox !== false;
      if (daily && items.length){
        const pct = Math.round(100 * doneCount / items.length);
        h += '<div class="prog' + (leftCount === 0 ? " all" : "") + '"><i style="width:' + pct + '%"></i></div>';
      }
      if (addBox) h += '<form class="add"><input type="text" maxlength="80" placeholder="' + esc(tr(daily ? "Add something for today…" : "Add something…")) + '" autocomplete="off" autocapitalize="sentences"><button type="button" class="addbtn" title="' + esc(tr("Add")) + '">+</button></form>';
      h += items.length
        ? '<div class="gl" data-keep>' + items.slice(0, max).map(i => {
            const dl = !daily && !i.done && s.saleTag !== false && dealFor(i.text);
            return '<div class="gi' + (i.done ? " done" : "") + '" data-id="' + esc(i.id) + '"><i class="cb">' + (i.done ? "✓" : "") + '</i><span>' + esc(i.text) + '</span>' +
              (dl ? '<u>🏷 ' + esc(dl.price) + ' ' + esc(dl.store) + '</u>' : "") +
              '<span class="rm" data-rm="' + esc(i.id) + '" title="' + esc(tr("Delete")) + '">×</span></div>';
          }).join("") + '</div>' +
          (items.length > max ? '<div class="empty">' + esc(tr("+{n} more", {n: items.length - max})) + '</div>' : "")
        : '<div class="empty">' + esc(tr(addBox ? "Nothing on the list yet — add the first item above…" : "Nothing on the list yet")) + '</div>';
      if (items.length){
        const btn = daily
          ? '<button data-op="reset" title="' + esc(tr("Untick everything now")) + '">' + esc(tr("Untick all")) + '</button>'
          : (doneCount ? '<button data-op="clear_done" title="' + esc(tr("Remove ticked items")) + '">' + esc(tr("Clear checked")) + '</button>' : "");
        h += '<div class="bar"><span>' + esc(tr(daily ? "{done} / {total} done · resets at 00:00" : "{done} / {total} done", {done:doneCount, total:items.length})) + '</span>' + btn + '</div>';
      }
      el.innerHTML = h;
      const ni = el.querySelector(".add input");       // a redraw mustn't eat what someone is typing
      if (ni){ ni.value = typed; if (focused) ni.focus(); }
      if (!el._listBound){
        el._listBound = true;
        el.addEventListener("submit", e => {
          e.preventDefault();
          if (EDIT.on || PREVIEW) return;
          const box = el.querySelector(".add input");
          const text = box ? box.value.trim() : "";
          if (!text) return;
          box.value = "";
          this.post("add", {text});
        });
        el.addEventListener("click", e => {
          if (EDIT.on || PREVIEW) return;
          const add = e.target.closest(".addbtn");
          if (add){
            const box = el.querySelector(".add input");
            const text = box ? box.value.trim() : "";
            if (text){ box.value = ""; this.post("add", {text}); }
            return;
          }
          const rm = e.target.closest("[data-rm]");
          if (rm){ e.stopPropagation(); this.post("remove", {id: rm.getAttribute("data-rm")}); return; }
          const op = e.target.closest("[data-op]");
          if (op){ this.post(op.getAttribute("data-op"), {}); return; }
          const row = e.target.closest(".gi[data-id]");
          if (row) this.post("toggle", {id: row.getAttribute("data-id")});
        });
      }
      return;
    }

    const open = rawItems.filter(i => !i.done);
    h += open.length ? '<div class="gl" data-keep>' + open.slice(0, max).map(i => { const dl = s.saleTag !== false && dealFor(i.text);
      return '<div class="gi"><i></i><span>' + esc(i.text) + '</span>' + (dl ? '<u>🏷 ' + esc(dl.price) + ' ' + esc(dl.store) + '</u>' : "") + '</div>'; }).join("") + '</div>' +
      (open.length > max ? '<div class="empty">' + esc(tr("+{n} more", {n: open.length - max})) + '</div>' : "")
      : '<div class="empty">' + (d.error ? (d.source === "reminders" ? esc(tr("Reminders didn't answer yet")) : esc(d.error)) : esc(tr("Nothing on the list 🎉"))) + '</div>';
    // spare room: extras that give way as the list grows
    const blocks = [];
    const SD = deals().filter(x => x.why !== "onlist");
    if (s.deals && SD.length){
      blocks.push('<div class="fb sl"><small>' + esc(tr("On sale · things you usually buy")) + '</small><div class="dl">' + SD.slice(0, 6).map(dealRow).join("") + '</div></div>');
    }
    h += '<div class="filler">' + blocks.join("") + '</div>';
    el.innerHTML = h;

    // narrow tile: one item per line; if that overflows, two columns; then smaller text
    el.classList.remove("two", "small");
    const gl = el.querySelector(".gl");
    if (gl && el.clientWidth < 600){
      el.classList.add("narrow");
      if (el.scrollHeight > el.clientHeight + 2) el.classList.add("two");
      if (el.scrollHeight > el.clientHeight + 2) el.classList.add("small");
    } else el.classList.remove("narrow");
    // show only the extras that fit; the list always wins
    const f = el.querySelector(".filler"), fb = [...f.children];
    requestAnimationFrame(() => {
      let room = f.clientHeight;
      fb.forEach(b => {
        b.hidden = false;
        if (b.classList.contains("sl")){                       // trim deals to fit before giving up the block
          const rows = [...b.querySelectorAll(".dr")];
          while (b.offsetHeight + 14 > room && rows.length > 2) rows.pop().remove();
        }
        const need = b.offsetHeight + 14; if (need > room) b.hidden = true; else room -= need;
        if (b.classList.contains("sl")) STATE.salesShown = b.hidden ? 0 : b.querySelectorAll(".dr").length;
      });
      if (!f.querySelector(".sl")) STATE.salesShown = 0;
    });
  },

  post(op, extra){
    const lid = this.s.list || (this._fd && this._fd.data && this._fd.data.id) || (STATE.notes && STATE.notes.id) || "";
    fetch("/notes", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(Object.assign({op, list:lid}, extra || {}))})
      .then(r => r.json())
      .then(j => {
        if (this._fd){ this._fd.data = j; this._fd.at = Date.now(); }
        if (!this.s.list) STATE.notes = j;
        render(this.id);
      })
      .catch(() => {});
  }
});
