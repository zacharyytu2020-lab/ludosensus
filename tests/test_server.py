"""New FastAPI server: same predictions as the Gradio app and the raw pipeline, same validation,
privacy headers, Gradio fallback mounted, and no user input stored by a real running server."""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

import pytest
from fastapi.testclient import TestClient

from cases import INVALID_CASES, MALFORMED_CASES, VALID
from conftest import ROOT
from src.validation import validate

SCORE_TOL = 1e-12


@pytest.fixture(scope="module")
def server_module():
    import server
    return server


@pytest.fixture(scope="module")
def client(server_module):
    return TestClient(server_module.app)


def post(client, payload):
    return client.post("/api/predict", json=payload)


# ---------- prediction equivalence ----------

def test_api_matches_gradio_app_and_service(client, server_module):
    import app as classic
    r = post(client, VALID)
    assert r.status_code == 200
    body = r.json()
    check = validate(dict(VALID), classic.service.vocabulary, classic.service.stats["numeric_ranges"])
    direct = classic.service.predict(check.values)
    assert body["class"] == direct["class"] and body["label"] == direct["label"]
    assert body["score"] == direct["score"]                      # bit-for-bit with n_jobs=1
    # Gradio callback: its sensitivity figure carries the exact score of the user's point.
    _, sens_fig, _ = classic.run_prediction(VALID["price"], VALID["release_year"], VALID["required_age"],
                                            VALID["dlc_count"], VALID["achievements"], VALID["n_languages"],
                                            True, False, False, ["Indie", "Action"], [], [])
    assert list(sens_fig.data[1].y) == [body["score"]]
    assert list(sens_fig.data[0].y) == body["sensitivity"]["scores"]


def test_api_matches_raw_pipeline_on_training_rows(client, server_module, split):
    """500 training rows sent through the HTTP API vs the raw pipeline on the original row."""
    service = server_module.service
    sample = split[0].sample(500, random_state=0)
    checked = exact = 0
    for _, row in sample.iterrows():
        tokens = set(str(row["labels"]).split(","))
        payload = {k: (row[k].item() if hasattr(row[k], "item") else row[k])
                   for k in ["price", "release_year", "required_age", "dlc_count", "achievements", "n_languages"]}
        payload.update({p: bool(row[p]) for p in ["windows", "mac", "linux"]})
        payload["labels"] = [t for t in service.vocabulary if t in tokens]
        r = post(client, payload)
        if r.status_code == 422:              # e.g. 0 languages: rejected by the form rules
            continue
        body = r.json()
        frame = row.to_frame().T.astype({c: "float64" for c in service.features if c != "labels"})
        assert body["class"] == int(service.pipeline.predict(frame)[0])
        raw_score = service.pipeline.predict_proba(frame)[0, 1]
        assert body["score"] == pytest.approx(raw_score, abs=SCORE_TOL)
        exact += body["score"] == raw_score
        checked += 1
    assert checked >= 490
    print(f"\nAPI vs raw pipeline: {checked} rows, classes identical, scores bit-identical in {exact}/{checked}")


def test_imputation_and_warnings_reported(client, server_module):
    body = post(client, dict(VALID, dlc_count="", achievements=None, release_year=2027)).json()
    med = server_module.service.medians
    assert body["imputed"] == {"dlc_count": float(med["dlc_count"]), "achievements": float(med["achievements"])}
    assert any("extrapolation" in w for w in body["warnings"])
    assert body["profile"]["dlc_count"]["imputed"] is True


def test_profile_percentiles_are_in_range(client):
    body = post(client, VALID).json()
    for k, v in body["profile"].items():
        assert 0 <= v["percentile"] <= 100, k


# ---------- validation parity ----------

@pytest.mark.parametrize("field,value,message", INVALID_CASES + MALFORMED_CASES)
def test_invalid_inputs_return_422_with_validate_messages(client, server_module, field, value, message):
    payload = dict(VALID, **{field: value})
    if isinstance(value, float) and (value != value or value in (float("inf"), float("-inf"))):
        # JSON has no NaN/Infinity literals; send them the way JavaScript's JSON.stringify would (null)
        # or as a string, and check the server still rejects/handles them.
        payload[field] = None if value != value else str(value)
    r = client.post("/api/predict", content=json.dumps(payload), headers={"Content-Type": "application/json"})
    expected = validate(payload, server_module.service.vocabulary, server_module.service.stats["numeric_ranges"])
    assert r.status_code == 422
    assert r.json() == {"ok": False, "errors": expected.errors}


@pytest.mark.parametrize("body,status", [
    (b"not json", 422), (b"[1, 2]", 422), (b"null", 422), (b'"text"', 422), (b"", 422),
    (b'{"price": "' + b"9" * 20000 + b'"}', 413),
])
def test_malformed_bodies_never_crash(client, body, status):
    r = client.post("/api/predict", content=body, headers={"Content-Type": "application/json"})
    assert r.status_code == status and r.json()["ok"] is False


def test_predictions_cannot_be_made_with_get(client):
    """Inputs must never travel in a URL (URLs end up in logs/history). GET is not served:
    Starlette hands the method-mismatched path to the static mount, which answers 404."""
    r = client.get("/api/predict?price=9.99&release_year=2020")
    assert r.status_code in (404, 405) and "score" not in r.text


# ---------- bootstrap, headers, routes ----------

def test_bootstrap_serves_the_generated_files(client, server_module):
    b = client.get("/api/bootstrap").json()
    assert b["model_info"] == json.loads((ROOT / "model" / "model_info.json").read_text())
    for key, name in [("reference_stats", "reference_stats.json"), ("feature_importance", "feature_importance.json"),
                      ("explorer_stats", "explorer_stats.json"), ("evaluation_extras", "evaluation_extras.json")]:
        assert b[key] == json.loads((ROOT / "data" / name).read_text()), key
    assert b["vocabulary"] == server_module.service.vocabulary
    status = b["site"]["licence_status"]
    assert "MIT" in status and "declared" in status and "not independently confirmed" in status   # no "cleared" claim
    assert "cleared" not in status.lower()


def test_security_and_privacy_headers(client):
    for path in ["/", "/api/bootstrap", "/js/main.js"]:
        h = client.get(path).headers
        assert "default-src 'self'" in h["content-security-policy"], path
        assert h["x-content-type-options"] == "nosniff" and h["referrer-policy"] == "no-referrer"
        assert "set-cookie" not in h
    assert client.post("/api/predict", json=VALID).headers["cache-control"] == "no-store"


def test_classic_gradio_fallback_is_mounted_with_privacy_options(client):
    assert client.get("/classic/").status_code == 200
    cfg = client.get("/classic/config").json()
    assert cfg.get("run_history") is False


def test_healthz(client):
    r = client.get("/healthz")
    assert r.status_code == 200 and r.text == "ok"


def test_frontend_makes_no_external_requests_in_source():
    """Our own HTML/CSS/JS must reference no external hosts (vendored libraries and licence texts excluded)."""
    allowed = ("http://www.w3.org/",)                     # SVG namespace identifiers, not requests
    offenders = []
    for p in (ROOT / "frontend").rglob("*"):
        if p.suffix not in {".html", ".css", ".js", ".mjs", ".svg"} or "vendor" in p.parts:
            continue
        for token in ("http://", "https://", "//fonts.", "//cdn"):
            for line in p.read_text().splitlines():
                if token in line and not any(a in line for a in allowed):
                    offenders.append(f"{p.relative_to(ROOT)}: {line.strip()[:100]}")
    assert not offenders, offenders


# ---------- live server: nothing stored ----------

def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _snapshot(folder, skip=(".venv", "__pycache__", ".pytest_cache")):
    return {str(p.relative_to(folder)): (p.stat().st_mtime_ns, p.stat().st_size)
            for p in folder.rglob("*") if p.is_file() and not any(s in p.parts for s in skip)}


def test_running_new_server_stores_no_user_input(tmp_path):
    server_tmp = tmp_path / "server_tmp"
    server_tmp.mkdir()
    port = _free_port()
    env = {k: v for k, v in os.environ.items() if k != "GRADIO_TEMP_DIR"}
    env.update(TMPDIR=str(server_tmp), PORT=str(port), HOST="127.0.0.1")
    before = _snapshot(ROOT)
    log_path = tmp_path / "server.log"
    sentinels = ["123.4567", "98765.4321"]
    with open(log_path, "wb") as log:
        proc = subprocess.Popen([sys.executable, "server.py"], cwd=ROOT, env=env, stdout=log, stderr=log)
        try:
            base = f"http://127.0.0.1:{port}"
            for _ in range(120):
                try:
                    if urllib.request.urlopen(base + "/healthz", timeout=2).status == 200:
                        break
                except OSError:
                    time.sleep(0.5)
            else:
                pytest.fail("server did not start")

            def call(payload):
                req = urllib.request.Request(base + "/api/predict", data=json.dumps(payload).encode(),
                                             headers={"Content-Type": "application/json"}, method="POST")
                try:
                    with urllib.request.urlopen(req, timeout=10) as r:
                        return r.status, json.loads(r.read())
                except urllib.error.HTTPError as e:
                    return e.code, json.loads(e.read())

            ok_status, ok_body = call(dict(VALID, price=float(sentinels[0])))
            bad_status, _ = call(dict(VALID, price=float(sentinels[1])))
            assert ok_status == 200 and ok_body["ok"] and bad_status == 422
        finally:
            proc.terminate()
            proc.wait(timeout=20)
    written = [p for p in server_tmp.rglob("*") if p.is_file()]
    for p in written:
        data = p.read_bytes()
        assert not any(s.encode() in data for s in sentinels), f"user input found in {p}"
    log_text = log_path.read_text(errors="replace")
    assert not any(s in log_text for s in sentinels), "user input written to server log"
    assert "POST /api/predict" not in log_text, "access log should be off"
    assert _snapshot(ROOT) == before, "project files changed while serving"
    print(f"\nnew server temp files written: {len(written)}")


def test_classic_view_has_back_link_and_root_assets(client):
    cfg = client.get("/classic/config").text
    assert "Back to LudoSensus" in cfg and "/#overview" in cfg
    assert client.get("/manifest.json").status_code == 200
    r = client.get("/favicon.ico")
    assert r.status_code == 200 and r.headers["content-type"].startswith("image/svg+xml")


def test_standalone_gradio_app_has_no_back_link():
    import app as classic
    import json as _json
    cfg = _json.dumps(classic.demo.get_config_file())
    assert "Back to LudoSensus" not in cfg


def test_footer_links_to_classic_view_not_top_nav():
    html = (ROOT / "frontend" / "index.html").read_text()
    head, footer = html.split('<footer class="footer">')
    assert 'href="/classic/"' not in head
    assert 'href="/classic/"' in footer and "Classic View — Technical Fallback" in footer
