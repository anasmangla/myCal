"""Integration test for the isolated PHP calendar. Never contacts a live account."""
import base64
import hashlib
import http.cookiejar
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.request


@unittest.skipUnless(shutil.which("php"), "PHP CLI not installed")
class OwnerCalendar(unittest.TestCase):
    def setUp(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            address = "127.0.0.1:" + str(sock.getsockname()[1])
        self.origin = "http://" + address
        self.password = secrets.token_hex(16)
        self.code = secrets.token_urlsafe(24)
        where = tempfile.TemporaryDirectory()
        self.addCleanup(where.cleanup)
        (Path(where.name) / "activation.sha256").write_text(
            hashlib.sha256(self.code.encode()).hexdigest(), encoding="ascii"
        )
        server = subprocess.Popen(
            ["php", "-S", address, "-t", str(Path(__file__).resolve().parents[1] / "hosting")],
            env={**os.environ, "MYCAL_TEST_DIR": where.name},
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        self.addCleanup(server.wait, 5)
        self.addCleanup(server.terminate)
        self.client = self.browser()
        for attempt in range(50):
            try:
                self.assertTrue(self.call("status")["setup"])
                break
            except urllib.error.URLError:
                if attempt == 49:
                    raise
                time.sleep(.04)

    def browser(self):
        return urllib.request.build_opener(urllib.request.ProxyHandler({}),
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def call(self, action, status=200, origin=None, **data):
        req = urllib.request.Request(
            self.origin + "/sync.php", json.dumps({"action": action, **data}).encode(),
            {"Content-Type": "application/json", "Origin": origin or self.origin, "X-MyCal": "1"},
        )
        try:
            response = self.client.open(req, timeout=6)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            self.assertEqual(status, response.code)
            self.assertIn("no-store", response.headers["Cache-Control"])
            return json.load(response)

    def test_account_lifecycle_and_conflicts(self):
        self.call("open", 401)
        self.call("save", 401)
        self.call("status", 403, origin="https://example.org")
        self.call("activate", 401, code="wrong", newPassword=self.password)
        self.call("activate", 400, code=self.code, newPassword=self.password)
        self.call("activate", code=self.code, username="test.owner", newPassword=self.password)
        first = self.client
        self.client = self.browser()
        self.call("activate", 409, code=self.code, newPassword=self.password)
        self.call("login", 401, password=self.password)
        self.call("login", 401, username="other", password=self.password)
        self.call("login", username="test.owner", password=self.password)
        key = "2027-01"
        doc = dict(month=key, docId="test", title="January", events=[], cells={},
                   settings={}, attachments={}, updatedAt="2027-01-01")
        args = {"id": secrets.token_hex(18), "docs": [{"doc": doc, "base": ""}]}
        result = self.call("save", **args)
        self.assertEqual(result, self.call("save", **args))
        self.client = first
        self.assertEqual(self.call("open")["months"][key]["doc"], doc)
        args["id"] = secrets.token_hex(18)
        self.call("save", 409, **args)
        args["docs"][0]["base"] = result["revisions"][key]
        self.call("save", **args)
        self.assertEqual(len(self.call("history", month=key)["rows"]), 2)
        updated = secrets.token_hex(16)
        self.call("password", password=self.password, newPassword=updated)
        self.call("logout")
        self.call("history", 401, month=key)
        self.call("login", username="test.owner", password=updated)
        self.assertEqual(self.call("open")["username"], "test.owner")

    def test_private_export_round_trip(self):
        month = "2027-02"
        self.call("fileList", 401, month=month)
        self.call("activate", code=self.code, username="test.owner", newPassword=self.password)
        file_id = "abcd" + secrets.token_hex(16)
        chunk = 1572864
        payload = b"%PDF-" + secrets.token_bytes(chunk + 19)
        meta = dict(size=len(payload), file="Buffalo-2027-02-r01.pdf", copies=[])
        for offset in (0, chunk):
            self.call("fileStore", fileId=file_id, month=month, offset=offset,
                      bytes=base64.b64encode(payload[offset:offset + chunk]).decode(), meta=meta)
            files = self.call("fileList", month=month)["files"]
            self.assertEqual(len(files), 0 if offset == 0 else 1)
        self.assertEqual(files[0]["file"], meta["file"])
        self.assertEqual(self.call("fileList", month="2027-03")["files"], [])
        parts = [self.call("fileRead", month=month, fileId=file_id, offset=offset)["bytes"]
                 for offset in (0, chunk)]
        self.assertEqual(b"".join(base64.b64decode(p) for p in parts), payload)
        self.call("logout")
        self.call("fileRead", 401, month=month, fileId=file_id)

    def test_recovery_kit_rotation_and_replay(self):
        self.call("activate", code=self.code, username="test.owner", newPassword=self.password)
        old = self.call("kit", password=self.password)["codes"]
        codes = self.call("kit", password=self.password)["codes"]
        self.assertEqual(len(set(codes)), 8)
        self.assertFalse(set(old).intersection(codes))
        signed_in = self.client
        self.client = self.browser()
        new = secrets.token_hex(15)
        self.call("kit", 401, password=self.password)
        self.call("recover", 401, username="test.owner", code=old[0], newPassword=new)
        self.call("recover", username="test.owner", code=codes[0], newPassword=new)
        self.call("recover", 401, username="test.owner", code=codes[0], newPassword=new)
        self.call("open", 401)
        self.client = signed_in
        self.call("open", 401)
        self.call("login", username="test.owner", password=new)
        self.call("logout")
        self.call("recover", username="test.owner", code=codes[1], newPassword=self.password)

    def test_approval_guards_contents_and_allows_release_log(self):
        self.call("activate", code=self.code, username="test.owner", newPassword=self.password)
        month = "2027-01"
        doc = dict(month=month, docId="test", title="January", events=[], cells={},
                   settings={"approved": True}, attachments={}, updatedAt="2027-01-01")
        entry = {"doc": doc, "base": ""}

        def write(reason, status=200):
            response = self.call("save", status, id=secrets.token_hex(18), docs=[entry], reason=reason)
            if status == 200:
                entry["base"] = response["revisions"][month]

        write("lock-month")
        doc["title"] = "Draft"
        write("event", 409)
        doc["settings"]["shared"] = {"number": 1}
        write("share-edition")
        doc["settings"]["approved"] = False
        write("event", 409)
        write("unlock-month")
        saved = self.call("open")["months"][month]["doc"]
        self.assertEqual(saved["title"], "January")
        self.assertEqual(saved["settings"], doc["settings"])
        write("event")
        self.assertEqual(self.call("open")["months"][month]["doc"]["title"], "Draft")

    def test_approved_correction_is_saved_separately_and_promoted_from_server(self):
        self.call("activate", code=self.code, username="test.owner", newPassword=self.password)
        key = "2027-01"
        doc = dict(month=key, docId="January", title="Approved", events=[], cells={},
                   settings={"approved": True, "shared": {"number": 4}}, attachments={}, updatedAt="2027-01-01")
        entry = {"doc": doc, "base": ""}

        def save(reason):
            r = self.call("save", id=secrets.token_hex(18), docs=[entry], reason=reason)
            entry["base"] = r["revisions"][key]

        save("lock-month")
        doc["correction"] = dict(doc, workingOn=True, title="Reviewed", settings={"approved": False})
        doc["title"] = "Unexpected change"
        save("save-correction")
        saved = self.call("open")["months"][key]["doc"]
        self.assertEqual(saved["title"], "Approved")
        self.assertEqual(saved["correction"]["title"], "Reviewed")
        del doc["correction"]
        save("promote-correction")
        saved = self.call("open")["months"][key]["doc"]
        self.assertEqual(saved["title"], "Reviewed")
        self.assertTrue(saved["settings"]["approved"])
        self.assertEqual(saved["settings"]["shared"]["number"], 4)
        self.assertNotIn("workingOn", saved)
        self.assertNotIn("correction", saved)

    def test_single_use_pin_provisioning(self):
        pin = str(1000 + secrets.randbelow(9000))
        self.call("activate", code=self.code, username="test.owner", newPassword=pin)
        self.call("logout")
        self.call("login", username="test.owner", password=pin)
        self.call("password", 400, password=pin, newPassword=pin)
        self.call("logout")
        for _ in range(5):
            self.call("login", 401, username="wrong", password=pin)
        self.call("login", 429, username="test.owner", password=pin)


if __name__ == "__main__":
    unittest.main()
