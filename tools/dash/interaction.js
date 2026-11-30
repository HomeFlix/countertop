// Interaction protection: when the screen must leave what someone is doing alone. A box of stacked tiles doesn't swap
// the tile under their hand (grid.js), and a scheduled theme change or a refresh of the dashboard waits (looks.js, the
// screen's shell). Each reason ends with the thing that started it, not with a clock:
//   down      a finger or button is on the screen: until it lifts (or the page loses focus, or the browser reports it isn't pressed)
//   scroll    until the scroll ends (the browser's scrollend, or a quarter second with no scrolling where it has none)
//   focus     a field has the cursor: until it loses it
//   unsent    a field holds text someone typed and the tile has not sent or cleared: until it is sent, cleared or gone
//   confirm   a "tap again" question or an "are you sure" box is up: until it is answered or closes on its own
//   acting    a request the tile sent to the server (a lock, a garage door) is still running
// Only two things stay timed, because the page gets no signal for them: UIX_SETTLE, the few seconds a box keeps still after
// a touch ended so the result of a tap can be read (every new touch starts it over), and a tap inside a community
// tile's frame, which never reaches this page, so it counts as a touch and gets the same settle.
// Nothing is remembered about what was held back: when protection ends, callers choose again from the signals as they are then.
const UIX_SETTLE = 8000;
const UIX_SCROLL_QUIET = 250;
const UIX = {boxes:{}, down:false, scrollAt:0, scrollEnded:true, acts:{}, edited:new Set()};
const uixBox = id => UIX.boxes[id] || (UIX.boxes[id] = {down:false, at:0, scrollAt:0, scrollEnded:true});
const uixSlot = e => e && e.target && e.target.closest ? e.target.closest(".slot.stack") : null;
const uixNoText = /^(button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/i;
const uixIsField = el => !!el && el.nodeType === 1 && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable ||
  (el.tagName === "INPUT" && !uixNoText.test(el.type || "")));
const uixHasText = el => el.isContentEditable && el.tagName !== "INPUT" && el.tagName !== "TEXTAREA" ? !!(el.textContent || "").trim() : !!String(el.value || "").trim();
function uixUsed(d, down){
  if (!d || !d.dataset) return;
  const b = uixBox(d.dataset.slot);
  b.at = Date.now(); if (down !== undefined) b.down = down;
}
function uixLift(){ UIX.down = false; for (const k in UIX.boxes) if (UIX.boxes[k].down){ UIX.boxes[k].down = false; UIX.boxes[k].at = Date.now(); } }
function uixScroll(e){
  const now = Date.now(), d = uixSlot(e);
  UIX.scrollAt = now; UIX.scrollEnded = false;
  if (d){ const b = uixBox(d.dataset.slot); b.scrollAt = now; b.scrollEnded = false; b.at = now; }
}
function uixScrollEnd(e){
  UIX.scrollEnded = true;
  const d = uixSlot(e); if (d){ const b = uixBox(d.dataset.slot); b.scrollEnded = true; b.at = Date.now(); }
}
{
  const opt = {capture:true, passive:true};
  document.addEventListener("pointerdown", e => { UIX.down = true; uixUsed(uixSlot(e), true); }, opt);
  document.addEventListener("touchstart", e => { UIX.down = true; uixUsed(uixSlot(e), true); }, opt);
  for (const t of ["pointerup", "pointercancel", "touchcancel", "mouseup", "dragend"]) document.addEventListener(t, uixLift, opt);
  document.addEventListener("touchend", e => { if (!e.touches || !e.touches.length) uixLift(); }, opt);
  // a lost "up": the next move that shows nothing is pressed, or the page going out of view, ends it
  document.addEventListener("pointermove", e => { if (UIX.down && e.pointerType === "mouse" && !e.buttons) uixLift(); }, opt);
  document.addEventListener("visibilitychange", () => { if (document.hidden) uixLift(); }, opt);
  for (const t of ["wheel", "scroll"]) document.addEventListener(t, uixScroll, opt);
  document.addEventListener("scrollend", uixScrollEnd, opt);
  for (const t of ["keydown", "focusin"]) document.addEventListener(t, e => uixUsed(uixSlot(e)), opt);
  document.addEventListener("input", e => {
    uixUsed(uixSlot(e));
    const el = e.target;
    if (e.isTrusted && uixIsField(el)){ if (uixHasText(el)) UIX.edited.add(el); else UIX.edited.delete(el); }
  }, opt);
  document.addEventListener("change", e => { if (e.isTrusted && uixIsField(e.target) && !uixHasText(e.target)) UIX.edited.delete(e.target); }, opt);
  // a tap inside a community tile's frame never reaches this page; the page does lose focus to the frame, though
  window.addEventListener("blur", () => setTimeout(() => {
    const a = document.activeElement;
    if (a && a.tagName === "IFRAME"){ const d = a.closest(".slot.stack"); if (d) uixUsed(d); }
    else uixLift();
  }, 0));
}
const uixScrolling = (at, ended) => !ended && Date.now() - at < UIX_SCROLL_QUIET;
// text someone typed that is still there: a field with text in it that this page saw them type
function uixUnsent(root){
  for (const el of [...UIX.edited]){
    if (!el.isConnected || !uixHasText(el)){ UIX.edited.delete(el); continue; }
    if (!root || root.contains(el)) return true;
  }
  return false;
}
// the tiles' requests to the server that haven't answered. A tap that starts one keeps the box still until it answers
// and the answer ("tap again to unlock") is on the screen; the count drops a moment later so the answer is drawn first
function uixAct(id, delta){
  if (delta > 0) UIX.acts[id] = (UIX.acts[id] || 0) + 1;
  else setTimeout(() => { if ((UIX.acts[id] = (UIX.acts[id] || 1) - 1) <= 0) delete UIX.acts[id]; }, 0);
}
const uixActing = ids => !ids || !ids.length ? Object.keys(UIX.acts).length > 0 : ids.some(id => UIX.acts[id]);
// is this box of stacked tiles in use? Says why, or "" when it is free
function uixBoxHold(d, ids){
  const b = uixBox(d.dataset.slot), a = document.activeElement;
  if (a && a.tagName === "IFRAME" && d.contains(a) && a !== d._frameSeen){ d._frameSeen = a; uixUsed(d); }
  else if (!a || a.tagName !== "IFRAME") d._frameSeen = null;
  if (b.down) return "down";
  if (uixScrolling(b.scrollAt, b.scrollEnded)) return "scroll";
  if (a && a !== d && d.contains(a) && uixIsField(a)) return "focus";
  if (uixUnsent(d)) return "unsent";
  if (d.querySelector(".msg.ask, .sbxconf")) return "confirm";
  if (uixActing(ids)) return "acting";
  if (Date.now() - b.at < UIX_SETTLE) return "settle";
  return "";
}
// the whole page: may it be reloaded or have its theme swapped now? (no settle: the page doesn't need to wait to be read)
function pageHold(){
  const a = document.activeElement;
  if (UIX.down) return "down";
  if (uixScrolling(UIX.scrollAt, UIX.scrollEnded)) return "scroll";
  if (uixIsField(a)) return "focus";
  if (uixUnsent(null)) return "unsent";
  if (document.querySelector(".msg.ask, .sbxconf")) return "confirm";
  if (uixActing()) return "acting";
  return "";
}
