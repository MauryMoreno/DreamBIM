"""IFC -> IFCX conversion service for the Dream BIM web demo (AWS Lambda).

Two handlers in the same container image:

- ``sign``: Function URL. ``POST {"name": "model.ifc", "size": 1234}`` returns a presigned S3 POST to upload the
  .ifc, and presigned GETs for the status and the result of the job. The file never passes through Lambda (Function
  URLs accept at most 6 MB per request).
- ``convert``: runs when the .ifc lands in ``uploads/<job>/<name>.ifc``. It writes ``jobs/<job>/status.json``
  (converting, done or error) and ``jobs/<job>/<name>.ifcx`` (JSON, gzip content encoding), then deletes the upload.

The bucket deletes everything after one day (lifecycle rule in deploy/converter.yaml).

The endpoint has no accounts, so two guards keep a stranger from running up the bill: ``sign`` refuses new jobs once
``MAX_JOBS_PER_DAY`` jobs are in the bucket (that is, started in the last day), and ``convert`` runs each job once:
uploading again with the same presigned POST (valid two hours) does not convert again.
"""

from __future__ import annotations

import gzip
import json
import os
import re
import shutil
import tempfile
import threading
import time
import traceback
import urllib.parse
import uuid

import boto3
from botocore.config import Config

BUCKET = os.environ.get("BUCKET", "")
MAX_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "300")) * 1024 * 1024
URL_TTL = 2 * 3600  # seconds the presigned URLs stay valid
MAX_JOBS_PER_DAY = int(os.environ.get("MAX_JOBS_PER_DAY", "200"))
UPLOAD_KEY = re.compile(r"^uploads/([0-9a-f]{32})/([^/]+)\.ifc$")

_s3 = None


def s3():
    global _s3
    if _s3 is None:
        # virtual-hosted URLs on the regional endpoint: the host is the one the web CSP allows
        region = os.environ.get("AWS_REGION", "us-east-1")
        _s3 = boto3.client("s3", region_name=region, endpoint_url=f"https://s3.{region}.amazonaws.com",
                           config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
    return _s3


def safe_stem(name: str) -> str:
    """File name without extension, safe as an S3 key and as a download name."""
    stem = os.path.splitext(os.path.basename(name.replace("\\", "/")))[0]
    stem = re.sub(r"[^\w\-. ()]+", "_", stem, flags=re.UNICODE).strip(" .")
    return stem[:120] or "model"


def _response(status: int, body: dict) -> dict:
    return {"statusCode": status, "headers": {"Content-Type": "application/json", "Cache-Control": "no-store"},
            "body": json.dumps(body)}


# ---------------------------------------------------------------- sign


def sign(event, _context=None):
    method = event.get("requestContext", {}).get("http", {}).get("method", "POST")
    if method != "POST":
        return _response(405, {"error": "Use POST"})
    try:
        raw = event.get("body") or "{}"
        if event.get("isBase64Encoded"):
            import base64
            raw = base64.b64decode(raw).decode("utf-8")
        req = json.loads(raw)
        name = str(req.get("name", ""))
        size = int(req.get("size", 0))
    except (ValueError, TypeError):
        return _response(400, {"error": "Invalid request"})
    if not name.lower().endswith(".ifc"):
        return _response(400, {"error": "Only .ifc files can be converted"})
    if size <= 0:
        return _response(400, {"error": "The file is empty"})
    if size > MAX_BYTES:
        return _response(413, {"error": f"The file is larger than {MAX_BYTES // 1048576} MB"})

    if jobs_today() >= MAX_JOBS_PER_DAY:
        return _response(429, {"error": "The conversion service has reached its daily limit. Try again tomorrow."})

    job = uuid.uuid4().hex
    stem = safe_stem(name)
    key = f"uploads/{job}/{stem}.ifc"
    post = s3().generate_presigned_post(
        BUCKET, key,
        Fields={"Content-Type": "application/octet-stream"},
        Conditions=[["content-length-range", 1, MAX_BYTES], {"Content-Type": "application/octet-stream"}],
        ExpiresIn=URL_TTL,
    )
    get = lambda k: s3().generate_presigned_url("get_object", Params={"Bucket": BUCKET, "Key": k}, ExpiresIn=URL_TTL)
    return _response(200, {
        "job": job,
        "name": f"{stem}.ifcx",
        "upload": {"url": post["url"], "fields": post["fields"]},
        "status": get(f"jobs/{job}/status.json"),
        "result": get(f"jobs/{job}/{stem}.ifcx"),
    })


def jobs_today() -> int:
    """Jobs in the bucket: uploads waiting or converting plus finished jobs. The lifecycle rule deletes everything
    after a day, so this counts the jobs of the last day (a job converting right now counts twice: a safe excess)."""
    n = 0
    for prefix in ("uploads/", "jobs/"):
        token = None
        while True:
            args = {"Bucket": BUCKET, "Prefix": prefix, "Delimiter": "/"}
            if token:
                args["ContinuationToken"] = token
            page = s3().list_objects_v2(**args)
            n += len(page.get("CommonPrefixes", []))
            if n >= MAX_JOBS_PER_DAY or not page.get("IsTruncated"):
                break
            token = page["NextContinuationToken"]
    return n


# ---------------------------------------------------------------- convert


def _put_status(job: str, status: dict) -> None:
    s3().put_object(Bucket=BUCKET, Key=f"jobs/{job}/status.json", Body=json.dumps(status).encode("utf-8"),
                    ContentType="application/json", CacheControl="no-store")


def convert(event, context=None):
    for rec in event.get("Records", []):
        key = urllib.parse.unquote_plus(rec["s3"]["object"]["key"])
        m = UPLOAD_KEY.match(key)
        if not m:
            continue
        job = m.group(1)
        if _has_status(job):  # the same presigned POST used again: convert each job once
            print(f"job {job} already started: the new upload is ignored")
            _delete_quietly(key)
            continue
        _convert_one(job, m.group(2), key, context)


def _has_status(job: str) -> bool:
    from botocore.exceptions import ClientError
    try:
        s3().head_object(Bucket=BUCKET, Key=f"jobs/{job}/status.json")
        return True
    except ClientError as e:
        if e.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
            return False
        raise


def _delete_quietly(key: str) -> None:
    try:
        s3().delete_object(Bucket=BUCKET, Key=key)
    except Exception:
        traceback.print_exc()


def _convert_one(job: str, stem: str, key: str, context) -> None:
    from ifc2ifcx.convert import Options, convert_file  # heavy import: only in the convert function

    t0 = time.perf_counter()
    _put_status(job, {"state": "converting"})
    # Lambda kills the function at its timeout without running anything else: the error is written just before
    watchdog = None
    if context is not None:
        left = context.get_remaining_time_in_millis() / 1000 - 20
        watchdog = threading.Timer(max(left, 1), lambda: _put_status(job, {
            "state": "error", "message": "The model took too long to convert (limit of the web service)"}))
        watchdog.daemon = True
        watchdog.start()

    work = tempfile.mkdtemp(dir="/tmp" if os.path.isdir("/tmp") else None)
    try:
        src = os.path.join(work, "in.ifc")
        out = os.path.join(work, "out.ifcx.gz")
        s3().download_file(BUCKET, key, src)
        doc, report = convert_file(src, Options(file_id=f"{stem}.ifcx"))
        os.remove(src)
        with gzip.open(out, "wt", encoding="utf-8", compresslevel=6) as fh:
            json.dump(doc, fh, separators=(",", ":"), ensure_ascii=False)
        nodes = len(doc["data"])
        del doc
        s3().upload_file(out, BUCKET, f"jobs/{job}/{stem}.ifcx", ExtraArgs={
            "ContentType": "application/json", "ContentEncoding": "gzip", "CacheControl": "no-store"})
        status = {"state": "done", "entities": report.entities, "geometries": report.geometries, "nodes": nodes,
                  "warnings": report.warnings[:20], "warningCount": len(report.warnings),
                  "seconds": round(time.perf_counter() - t0, 1)}
    except Exception as e:  # the visitor sees the reason; the trace stays in CloudWatch
        traceback.print_exc()
        status = {"state": "error", "message": _friendly(e)}
    finally:
        if watchdog:
            watchdog.cancel()
        shutil.rmtree(work, ignore_errors=True)
        _delete_quietly(key)
    _put_status(job, status)


def _friendly(e: Exception) -> str:
    text = str(e).strip() or type(e).__name__
    if "Unable to parse" in text or "Unable to open" in text:
        return "The file is not a valid IFC (STEP) file"
    return text[:500]
