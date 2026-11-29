"""Tests for the Reopen screen webhook (storage, secret redaction, backoff, quiet hours, HTTP routes)."""
import importlib.util
import json
import os
import sys
import threading
import time
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
TMP = TemporaryDirectory()
os.environ["COUNTERTOP_DATA"] = TMP.name
spec = importlib.util.spec_from_file_location("countertop", ROOT / "tools" / "countertop.py")
ct = importlib.util.module_from_spec(spec)
sys.argv = ["countertop.py"]
spec.loader.exec_module(ct)
from server import screenwatch as sw  # noqa: E402
from server import status as st  # noqa: E402


class ReopenWebhook(unittest.TestCase):
    def setUp(self):
        sw.EVENTS.clear()
        sw.LAST.clear()
        sw.REOPEN_STATE.update(tries=0, nextAt=0.0, lastAt=0.0, lastOk=None, lastStatus=None, lastError="")
        if sw.REOPEN_FILE.exists():
            sw.REOPEN_FILE.unlink()
        self.sent = []
        self.logs = []
        self.addCleanup(setattr, sw, "REOPEN_SEND", sw.REOPEN_SEND)
        self.addCleanup(setattr, sw, "log_entry", sw.log_entry)
        sw.REOPEN_SEND = lambda url, method: (self.sent.append((url, method)) or 200)
        sw.log_entry = self.logs.append

    def test_save_keeps_url_secret_and_validates(self):
        with self.assertRaises(ValueError):
            sw.reopen_save({"enabled": True})
        with self.assertRaises(ValueError):
            sw.reopen_save({"url": "file:///etc/passwd"})
        with self.assertRaises(ValueError):
            sw.reopen_save({"url": "https://example.com/hook bad"})

        url = "https://api-v2.voicemonkey.io/trigger?token=supersecrettoken123&device=echo-show"
        pub = sw.reopen_save({"enabled": True, "url": url, "method": "GET", "cooldown": 15})
        self.assertTrue(pub["enabled"])
        self.assertTrue(pub["urlSet"])
        self.assertEqual(pub["host"], "api-v2.voicemonkey.io")
        self.assertNotIn("url", pub)
        self.assertNotIn("supersecrettoken123", json.dumps(pub))
        self.assertEqual(sw.REOPEN_FILE.stat().st_mode & 0o777, 0o600)

        # blank URL preserves saved link
        pub2 = sw.reopen_save({"enabled": True, "url": "", "method": "POST", "cooldown": 20})
        self.assertTrue(pub2["urlSet"])
        self.assertEqual(pub2["method"], "POST")
        self.assertEqual(pub2["cooldown"], 20)
        self.assertEqual(sw.reopen_load()["url"], url)

        # redaction scrubs both the link and its token
        self.assertNotIn("supersecrettoken123", st.redact("failed calling " + url + " with supersecrettoken123"))

        # clearUrl removes secret and turns it off
        pub3 = sw.reopen_save({"clearUrl": True})
        self.assertFalse(pub3["enabled"])
        self.assertFalse(pub3["urlSet"])
        self.assertEqual(sw.reopen_load()["url"], "")

    def test_triggers_on_quiet_backs_off_and_resets_when_back(self):
        url = "https://api-v2.voicemonkey.io/trigger?token=tok123456&device=echo"
        sw.reopen_save({"enabled": True, "url": url, "cooldown": 10})
        sw.note_beat("10.0.0.9", {"up": 600, "fs": True, "audio": True}, now=1000)

        # not quiet yet
        sw.check(now=1100)
        self.assertEqual(len(self.sent), 0)

        # goes quiet after QUIET_AFTER (180s) -> try 1
        sw.check(now=1200)
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(self.sent[0], (url, "GET"))
        self.assertTrue(any("api-v2.voicemonkey.io" in ln["result"] and "tok123456" not in ln["result"] for ln in self.logs if ln["task"] == "screen-reopen"))

        # inside 10 min cooldown -> no second send
        sw.check(now=1200 + 500)
        self.assertEqual(len(self.sent), 1)

        # after 10 min -> try 2
        sw.check(now=1200 + 601)
        self.assertEqual(len(self.sent), 2)

        # retry 3 waits 2x cooldown (20 min)
        sw.check(now=1200 + 601 + 900)
        self.assertEqual(len(self.sent), 2)
        sw.check(now=1200 + 601 + 1201)
        self.assertEqual(len(self.sent), 3)

        # capped at 3 tries until screen comes back
        sw.check(now=1200 + 10000)
        self.assertEqual(len(self.sent), 3)

        # screen returns -> resets tries, so a later drop fires again
        sw.note_beat("10.0.0.9", {"up": 20, "fs": True, "audio": True}, now=20000)
        sw.check(now=20250)
        self.assertEqual(len(self.sent), 4)

    def test_does_not_fire_if_another_screen_is_active_or_session_was_brief_preview(self):
        url = "https://api-v2.voicemonkey.io/trigger?token=tok123456"
        sw.reopen_save({"enabled": True, "url": url})

        # Echo Show is active while a laptop tab closes
        sw.note_beat("10.0.0.9", {"up": 1000, "fs": True, "audio": True}, now=1000)
        sw.note_beat("10.0.0.20", {"up": 30, "fs": False, "audio": False}, now=1000)
        sw.note_beat("10.0.0.9", {"up": 1200, "fs": True, "audio": True}, now=1200)
        sw.check(now=1250)
        self.assertEqual(len(self.sent), 0)

        # Only a brief non-fullscreen/non-audio preview tab
        sw.LAST.clear()
        sw.note_beat("10.0.0.20", {"up": 45, "fs": False, "audio": False}, now=2000)
        sw.check(now=2300)
        self.assertEqual(len(self.sent), 0)

    def test_respects_quiet_hours(self):
        url = "https://api-v2.voicemonkey.io/trigger?token=tok123456"
        sw.reopen_save({"enabled": True, "url": url, "quiet": True, "quietFrom": 23, "quietTo": 7})
        t_2am = time.mktime((2026, 6, 15, 2, 0, 0, 0, 0, -1))
        t_8am = time.mktime((2026, 6, 15, 8, 0, 0, 0, 0, -1))
        sw.note_beat("10.0.0.9", {"up": 600, "fs": True}, now=t_2am - 300)
        sw.check(now=t_2am)
        self.assertEqual(len(self.sent), 0)
        sw.check(now=t_8am)
        self.assertEqual(len(self.sent), 1)

    def test_error_never_leaks_url(self):
        url = "https://api-v2.voicemonkey.io/trigger?token=mysecret999"
        sw.REOPEN_SEND = lambda u, m: (_ for _ in ()).throw(RuntimeError("boom on " + u))
        res = sw.reopen_test({"url": url, "method": "GET"})
        self.assertFalse(res["ok"])
        self.assertNotIn("mysecret999", res["error"])
        self.assertNotIn("mysecret999", sw.reopen_public()["lastError"])
        self.assertNotIn("mysecret999", self.logs[-1]["result"])


class ReopenRoutes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = ct.ThreadingHTTPServer(("127.0.0.1", 0), ct.Handler)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.base = "http://127.0.0.1:%d" % cls.srv.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def setUp(self):
        sw.REOPEN_STATE.update(tries=0, nextAt=0.0, lastAt=0.0, lastOk=None, lastStatus=None, lastError="")
        if sw.REOPEN_FILE.exists():
            sw.REOPEN_FILE.unlink()
        self.sent = []
        self.addCleanup(setattr, sw, "REOPEN_SEND", sw.REOPEN_SEND)
        sw.REOPEN_SEND = lambda url, method: (self.sent.append((url, method)) or 204)

    def _req(self, path, body=None, headers=None):
        data = json.dumps(body).encode() if body is not None else None
        h = {"Content-Type": "application/json"} if body is not None else {}
        if headers:
            h.update(headers)
        try:
            with urlopen(Request(self.base + path, data=data, headers=h), timeout=5) as r:
                return r.status, json.loads(r.read())
        except HTTPError as e:
            raw = e.read()
            try:
                return e.code, json.loads(raw)
            except Exception:
                return e.code, raw

    def test_get_post_and_test_routes(self):
        code, j = self._req("/reopen")
        self.assertEqual(code, 200)
        self.assertFalse(j["enabled"])
        self.assertFalse(j["urlSet"])

        url = "http://192.168.1.20:8123/api/webhook/countertop-reopen-secret"
        code, j = self._req("/reopen", {"enabled": True, "url": url, "method": "POST", "cooldown": 10})
        self.assertEqual(code, 200)
        self.assertTrue(j["enabled"])
        self.assertTrue(j["urlSet"])
        self.assertEqual(j["method"], "POST")
        self.assertNotIn("url", j)

        # test using saved link when url is blank
        code, j = self._req("/reopen/test", {"url": "", "method": "POST"})
        self.assertEqual(code, 200)
        self.assertTrue(j["ok"])
        self.assertEqual(self.sent, [(url, "POST")])

        # sandboxed tile frames cannot touch /reopen
        code, _ = self._req("/reopen", {"enabled": False}, {"Origin": "null"})
        self.assertEqual(code, 403)


if __name__ == "__main__":
    unittest.main()
