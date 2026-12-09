"""The guards of the web service (aws/handler.py): daily cap in sign, one conversion per job in convert.

boto3 only exists in the Lambda image, so a small fake S3 stands in for it here."""

import json
import os
import sys
import types

import pytest


class ClientError(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.response = {"Error": {"Code": code}}


class FakeS3:
    def __init__(self):
        self.keys = set()
        self.deleted = []

    def list_objects_v2(self, Bucket, Prefix, Delimiter, ContinuationToken=None):
        folders = sorted({Prefix + k[len(Prefix):].split("/")[0] + "/" for k in self.keys
                          if k.startswith(Prefix) and "/" in k[len(Prefix):]})
        start = int(ContinuationToken or 0)
        page = folders[start:start + 2]  # tiny pages, to exercise the continuation
        more = start + 2 < len(folders)
        out = {"CommonPrefixes": [{"Prefix": p} for p in page], "IsTruncated": more}
        if more:
            out["NextContinuationToken"] = str(start + 2)
        return out

    def head_object(self, Bucket, Key):
        if Key not in self.keys:
            raise ClientError("404")
        return {}

    def delete_object(self, Bucket, Key):
        self.deleted.append(Key)
        self.keys.discard(Key)

    def generate_presigned_post(self, Bucket, Key, **_):
        return {"url": "https://bucket", "fields": {"key": Key}}

    def generate_presigned_url(self, *_args, Params, **_):
        return "https://bucket/" + Params["Key"]


@pytest.fixture
def handler(monkeypatch):
    boto3 = types.ModuleType("boto3")
    botocore = types.ModuleType("botocore")
    config = types.ModuleType("botocore.config")
    exceptions = types.ModuleType("botocore.exceptions")
    config.Config = lambda **_: None
    exceptions.ClientError = ClientError
    for name, mod in {"boto3": boto3, "botocore": botocore, "botocore.config": config,
                      "botocore.exceptions": exceptions}.items():
        monkeypatch.setitem(sys.modules, name, mod)
    monkeypatch.syspath_prepend(os.path.join(os.path.dirname(__file__), "..", "aws"))
    monkeypatch.delitem(sys.modules, "handler", raising=False)
    import handler as h
    fake = FakeS3()
    monkeypatch.setattr(h, "_s3", fake)
    monkeypatch.setattr(h, "MAX_JOBS_PER_DAY", 3)
    return h, fake


def sign(h, name="model.ifc", size=100):
    res = h.sign({"body": json.dumps({"name": name, "size": size})})
    return res["statusCode"], json.loads(res["body"])


def test_sign_accepts_until_the_daily_cap(handler):
    h, s3 = handler
    s3.keys |= {"jobs/a/status.json", "jobs/a/a.ifcx", "uploads/b/b.ifc"}
    assert sign(h)[0] == 200
    s3.keys.add("jobs/c/status.json")
    status, body = sign(h)
    assert status == 429
    assert "daily limit" in body["error"]


def test_jobs_today_follows_pages_and_stops_at_the_cap(handler):
    h, s3 = handler
    s3.keys |= {f"jobs/{i}/status.json" for i in range(7)}
    assert h.jobs_today() == 4  # stops as soon as the cap (3) is reached, at the end of a page of 2
    h.MAX_JOBS_PER_DAY = 100  # the fixture's monkeypatch restores it
    assert h.jobs_today() == 7


def test_sign_still_validates_the_request(handler):
    h, _ = handler
    assert sign(h, name="model.dwg")[0] == 400
    assert sign(h, size=0)[0] == 400


def test_convert_runs_each_job_once(handler, monkeypatch):
    h, s3 = handler
    runs = []
    monkeypatch.setattr(h, "_convert_one", lambda job, stem, key, ctx: runs.append((job, stem)))
    job = "0" * 32
    key = f"uploads/{job}/model.ifc"
    event = {"Records": [{"s3": {"object": {"key": key}}}]}
    s3.keys.add(key)
    h.convert(event)
    assert runs == [(job, "model")]
    # the conversion wrote its status: the same presigned POST used again converts nothing and the upload goes
    s3.keys |= {f"jobs/{job}/status.json", key}
    h.convert(event)
    assert runs == [(job, "model")]
    assert key in s3.deleted


def test_convert_ignores_keys_outside_uploads(handler, monkeypatch):
    h, _ = handler
    runs = []
    monkeypatch.setattr(h, "_convert_one", lambda *a: runs.append(a))
    h.convert({"Records": [{"s3": {"object": {"key": "jobs/x/model.ifc"}}}]})
    assert runs == []
