"""Why did the screen go away? Keeps the last page events each screen reported (hidden, closing, frozen, full screen
left, audio stopped...), and writes one dated line to the log when a screen stops checking in, saying which of those
came last, and another when it is back. The events are only a clue: a page that is killed outright says nothing.
Optionally calls a saved webhook (Voice Monkey, Home Assistant, etc.) to reopen the dashboard when no screen is checking in."""
import json
import re
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlparse
from urllib.request import Request, urlopen

from server.core import VERSION, WORK, log_entry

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
    REOPEN_STATE["tries"] = 0
    REOPEN_STATE["nextAt"] = 0.0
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
    """Called every few seconds: log each screen that has gone quiet, once, and trigger reopen if configured."""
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
    _maybe_reopen(now)
    return found


# ---------- Reopen screen webhook (kept in work/reopen.json, mode 0600, never in settings or shared layouts) ----------
REOPEN_FILE = WORK / "reopen.json"
REOPEN_LOCK = threading.Lock()
REOPEN_DEFAULTS = {
    "enabled": False,
    "url": "",
    "method": "GET",
    "cooldown": 15,            # minutes before retry 2; retry 3 waits 2x cooldown
    "quiet": False,
    "quietFrom": 23,
    "quietTo": 7,
}
REOPEN_MAX_TRIES = 3
REOPEN_STATE = {
    "tries": 0,
    "nextAt": 0.0,
    "lastAt": 0.0,
    "lastOk": None,
    "lastStatus": None,
    "lastError": "",
}


def _url_host(url):
    try:
        u = urlparse(url)
        if u.scheme in ("http", "https") and u.hostname:
            return u.hostname
    except Exception:
        pass
    return ""


def _clean_url(raw):
    url = str(raw or "").strip()[:2000]
    if not url:
        return ""
    if re.search(r"[\s\x00-\x1f\x7f]", url) or not _url_host(url):
        raise ValueError("The webhook link must start with http:// or https://.")
    return url


def _clamp_int(v, lo, hi, default):
    try:
        return max(lo, min(hi, int(v)))
    except (TypeError, ValueError):
        return default


def reopen_load():
    with REOPEN_LOCK:
        try:
            raw = json.loads(REOPEN_FILE.read_text())
            if not isinstance(raw, dict):
                raw = {}
        except (OSError, ValueError):
            raw = {}
    out = dict(REOPEN_DEFAULTS)
    out["enabled"] = bool(raw.get("enabled"))
    out["url"] = str(raw.get("url") or "").strip()[:2000]
    m = str(raw.get("method") or "GET").upper()
    out["method"] = m if m in ("GET", "POST") else "GET"
    out["cooldown"] = _clamp_int(raw.get("cooldown"), 5, 240, REOPEN_DEFAULTS["cooldown"])
    out["quiet"] = bool(raw.get("quiet"))
    out["quietFrom"] = _clamp_int(raw.get("quietFrom"), 0, 23, REOPEN_DEFAULTS["quietFrom"])
    out["quietTo"] = _clamp_int(raw.get("quietTo"), 0, 23, REOPEN_DEFAULTS["quietTo"])
    return out


def _reopen_write(d):
    with REOPEN_LOCK:
        REOPEN_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = REOPEN_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(d, indent=1, ensure_ascii=False))
        tmp.chmod(0o600)
        tmp.replace(REOPEN_FILE)


def reopen_public():
    cfg = reopen_load()
    return {
        "enabled": cfg["enabled"] and bool(cfg["url"]),
        "urlSet": bool(cfg["url"]),
        "host": _url_host(cfg["url"]),
        "method": cfg["method"],
        "cooldown": cfg["cooldown"],
        "quiet": cfg["quiet"],
        "quietFrom": cfg["quietFrom"],
        "quietTo": cfg["quietTo"],
        "lastAt": int(REOPEN_STATE["lastAt"]) if REOPEN_STATE["lastAt"] else 0,
        "lastOk": REOPEN_STATE["lastOk"],
        "lastStatus": REOPEN_STATE["lastStatus"],
        "lastError": REOPEN_STATE["lastError"],
    }


def reopen_secrets():
    """Saved webhook link and any long query tokens, for diagnostics redaction."""
    url = reopen_load().get("url") or ""
    if not url:
        return []
    out = [url]
    try:
        for vals in parse_qs(urlparse(url).query).values():
            for v in vals:
                if len(v.strip()) > 5:
                    out.append(v.strip())
    except Exception:
        pass
    return out


def reopen_save(body):
    if not isinstance(body, dict):
        raise ValueError("expected a settings object")
    cfg = reopen_load()
    if body.get("clearUrl"):
        cfg["url"] = ""
        cfg["enabled"] = False
    elif "url" in body and body["url"] is not None:
        v = str(body["url"]).strip()
        if v:
            cfg["url"] = _clean_url(v)
    if "enabled" in body:
        cfg["enabled"] = bool(body["enabled"])
    if cfg["enabled"] and not cfg["url"]:
        raise ValueError("Paste a webhook link first.")
    if "method" in body:
        m = str(body["method"] or "GET").upper()
        if m not in ("GET", "POST"):
            raise ValueError("Request type must be GET or POST.")
        cfg["method"] = m
    if "cooldown" in body:
        cfg["cooldown"] = _clamp_int(body["cooldown"], 5, 240, cfg["cooldown"])
    if "quiet" in body:
        cfg["quiet"] = bool(body["quiet"])
    if "quietFrom" in body:
        cfg["quietFrom"] = _clamp_int(body["quietFrom"], 0, 23, cfg["quietFrom"])
    if "quietTo" in body:
        cfg["quietTo"] = _clamp_int(body["quietTo"], 0, 23, cfg["quietTo"])
    _reopen_write(cfg)
    REOPEN_STATE["tries"] = 0
    REOPEN_STATE["nextAt"] = 0.0
    return reopen_public()


def _in_quiet_hours(cfg, now):
    if not cfg.get("quiet"):
        return False
    h = time.localtime(now).tm_hour
    a, b = cfg["quietFrom"], cfg["quietTo"]
    if a == b:
        return False
    return (h >= a or h < b) if a > b else (a <= h < b)


def _http_send(url, method):
    data = b"{}" if method == "POST" else None
    headers = {"User-Agent": "Countertop/%s" % VERSION}
    if method == "POST":
        headers["Content-Type"] = "application/json"
    req = Request(url, data=data, headers=headers, method=method)
    with urlopen(req, timeout=10) as r:
        return r.status


REOPEN_SEND = _http_send


def _sanitize_err(msg, url):
    s = str(msg or "").replace(url, "(link)")
    s = re.sub(r"https?://[^\s'\"]+", "(link)", s)
    return s[:160]


def _fire_reopen(url, method, reason, now=None):
    now = time.time() if now is None else now
    host = _url_host(url) or "webhook"
    ok, status, err = False, None, ""
    try:
        status = int(REOPEN_SEND(url, method))
        ok = 200 <= status < 400
        if not ok:
            err = "HTTP %d" % status
    except HTTPError as e:
        status = e.code
        err = "HTTP %d" % e.code
    except URLError as e:
        err = _sanitize_err(getattr(e, "reason", e), url)
    except Exception as e:
        err = _sanitize_err(e, url)
    REOPEN_STATE["lastAt"] = now
    REOPEN_STATE["lastOk"] = ok
    REOPEN_STATE["lastStatus"] = status
    REOPEN_STATE["lastError"] = err
    msg = "%s Reopen webhook%s sent to %s (HTTP %s)." % (
        _stamp(now), " (test)" if reason == "test" else "", host, status) if ok else "%s Reopen webhook%s to %s failed: %s" % (
        _stamp(now), " (test)" if reason == "test" else "", host, err)
    log_entry({"task": "screen-reopen", "client": "server", "t": _clock(now), "kind": "server", "ok": ok, "result": msg})
    return {"ok": ok, "status": status, "host": host, "detail": "Sent to %s (HTTP %s)" % (host, status) if ok else "", "error": err}


def reopen_test(body=None):
    body = body if isinstance(body, dict) else {}
    cfg = reopen_load()
    raw_url = str(body.get("url") or "").strip()
    url = _clean_url(raw_url) if raw_url else cfg["url"]
    if not url:
        raise ValueError("Paste a webhook link first.")
    m = str(body.get("method") or cfg["method"] or "GET").upper()
    method = m if m in ("GET", "POST") else cfg["method"]
    return _fire_reopen(url, method, "test")


def _maybe_reopen(now):
    cfg = reopen_load()
    if not cfg["enabled"] or not cfg["url"]:
        return False
    if not LAST or any(not r["quiet"] for r in LAST.values()):
        return False
    # only fire when at least one quiet screen looked like a real display session (not a quick preview tab)
    if not any(r["beat"].get("fs") or r["beat"].get("audio") or (r["beat"].get("up") or 0) >= 180 for r in LAST.values()):
        return False
    if _in_quiet_hours(cfg, now):
        return False
    if REOPEN_STATE["tries"] >= REOPEN_MAX_TRIES or now < REOPEN_STATE["nextAt"]:
        return False
    _fire_reopen(cfg["url"], cfg["method"], "auto", now=now)
    REOPEN_STATE["tries"] += 1
    REOPEN_STATE["nextAt"] = now + cfg["cooldown"] * REOPEN_STATE["tries"] * 60
    return True


def watch_loop():
    while True:
        time.sleep(15)
        try:
            check()
        except Exception as e:
            print("screen watch failed: %s" % e, flush=True)
