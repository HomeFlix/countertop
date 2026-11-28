"""Why did the screen go away? Keeps the last page events each screen reported (hidden, closing, frozen, full screen
left, audio stopped...), and writes one dated line to the log when a screen stops checking in, saying which of those
came last, and another when it is back. The events are only a clue: a page that is killed outright says nothing."""
import time

from server.core import log_entry

QUIET_AFTER = 180          # seconds without a check-in (they come every minute) before a screen counts as gone
LEAVING = ("hidden", "pagehide", "freeze", "fullscreen-exit", "audio-paused", "audio-stalled", "audio-stopped")
EVENTS = {}                # screen address -> [(time, name), ...], newest last
LAST = {}                  # screen address -> {"at", "beat", "quiet"}


def _clock(t):
    return time.strftime("%H:%M:%S", time.localtime(t))


def _stamp(t):
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t))


def record_events(ip, body, now=None):
    """A report of what the page just saw: {"name": "hidden", "ev": [["hidden", seconds ago], ...]}."""
    now = time.time() if now is None else now
    seen = EVENTS.setdefault(ip, [])
    names = []
    if isinstance(body, dict):
        names = body.get("ev") if isinstance(body.get("ev"), list) else [[body.get("name"), 0]]
    for item in names[-12:]:
        try:
            name, ago = str(item[0])[:30], max(0.0, float(item[1]))
        except (TypeError, ValueError, IndexError):
            continue
        if name == "audio-ended":          # older v0.8.1 shells sent this every minute when keep.js looped its clip
            continue
        if name and not any(n == name and abs(t - (now - ago)) < 1.5 for t, n in seen):
            seen.append((now - ago, name))
    del seen[:-30]


def note_beat(ip, beat, now=None):
    """A check-in from the shell. Says so when a screen that went quiet comes back."""
    now = time.time() if now is None else now
    rec = LAST.get(ip)
    if rec and rec.get("quiet"):
        up = (beat or {}).get("up")
        fresh = isinstance(up, (int, float)) and up < now - rec["at"]
        log_entry({"task": "screen-back", "client": ip, "t": time.strftime("%H:%M:%S", time.localtime(now)), "kind": "server",
                   "result": "%s Screen %s is back after %d minutes%s." % (
                       _stamp(now), ip, round((now - rec["at"]) / 60), ", on a new page" if fresh else ", the same page")})
    LAST[ip] = {"at": now, "beat": beat or {}, "quiet": False}
    if isinstance(beat, dict) and isinstance(beat.get("ev"), list):
        record_events(ip, {"ev": beat["ev"]}, now)


def last_event(ip, since=0):
    for t, n in reversed(EVENTS.get(ip, [])):
        if t >= since:
            return t, n
    return None


def left_before(ip, since):
    """The page reported something that only happens when it is being taken away (not frozen) after `since`."""
    return any(t >= since and n in LEAVING for t, n in EVENTS.get(ip, []))


def describe(beat):
    b = beat or {}
    bits = ["page " + str(b.get("vis")) if b.get("vis") else "", "full screen" if b.get("fs") else "not full screen" if "fs" in b else "",
            ("audio playing" if b.get("audio") else "audio not playing") if "audio" in b else ""]
    if b.get("audioMoving") is False:
        bits.append("audio not advancing")
    return ", ".join(x for x in bits if x) or "no details"


def check(now=None):
    """Called every few seconds: log each screen that has gone quiet, once."""
    now = time.time() if now is None else now
    found = []
    for ip, rec in LAST.items():
        if rec["quiet"] or now - rec["at"] <= QUIET_AFTER:
            continue
        rec["quiet"] = True
        ev = last_event(ip, rec["at"] - 600)
        tail = "Last page event: %s at %s." % (ev[1], _clock(ev[0])) if ev else "No page event came after the last check-in, so it went without saying why."
        log_entry({"task": "screen-quiet", "client": ip, "t": time.strftime("%H:%M:%S", time.localtime(now)), "kind": "server",
                   "result": "%s Screen %s went quiet. Last check-in %s (%s). %s" % (_stamp(now), ip, _clock(rec["at"]), describe(rec["beat"]), tail)})
        found.append(ip)
    return found


def watch_loop():
    while True:
        time.sleep(15)
        try:
            check()
        except Exception as e:
            print("screen watch failed: %s" % e, flush=True)
