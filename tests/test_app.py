"""App behaviour and privacy: the callback works for typical and bad input, Gradio's
input-saving features are off, and a real running server writes no user input to disk."""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

import plotly.graph_objects as go
import pytest

from conftest import ROOT

TYPICAL = (14.99, 2024, 0, 2, 40, 8, True, True, True,
           ["Indie", "Action"], ["Single-player", "Steam Achievements"], ["2D", "Pixel Graphics"])


@pytest.fixture(scope="module")
def app_module():
    import app
    return app


def test_typical_input_gives_prediction_and_two_charts(app_module):
    text, sens, hist = app_module.run_prediction(*TYPICAL)
    assert text.startswith("## Prediction:")
    assert "uncalibrated probability estimate" in text and "not a calibrated probability" in text
    assert isinstance(sens, go.Figure) and isinstance(hist, go.Figure)


def test_invalid_input_gives_errors_and_no_charts(app_module):
    bad = (-1, 2024, 0, None, None, 0, False, False, False, [], [], [])
    text, sens, hist = app_module.run_prediction(*bad)
    assert text.startswith("## ❌") and "No prediction was made" in text
    assert sens is None and hist is None


def test_blank_optional_inputs_disclose_imputation(app_module):
    text, _, _ = app_module.run_prediction(0, 2023, 0, None, None, 3, True, False, False, ["Indie"], [], [])
    assert "median imputation" in text and "dlc count" in text and "achievements" in text


def test_privacy_launch_options(app_module):
    opts = app_module.LAUNCH_OPTIONS
    assert opts["run_history"] is False
    assert opts["enable_monitoring"] is False
    assert opts["show_error"] is False
    assert os.environ["GRADIO_ANALYTICS_ENABLED"] == "False"
    assert app_module.demo.analytics_enabled is False


# ---------------- end-to-end privacy check with a real server ----------------

SENTINEL_VALID = 123.4567       # unusual values that would be easy to find if stored
SENTINEL_INVALID = 98765.4321


def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _get(url):
    try:
        with urllib.request.urlopen(url, timeout=5) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""


def _snapshot(folder, skip=(".venv", "__pycache__", ".pytest_cache")):
    return {str(p.relative_to(folder)): (p.stat().st_mtime_ns, p.stat().st_size)
            for p in folder.rglob("*") if p.is_file() and not any(s in p.parts for s in skip)}


def test_running_server_stores_no_user_input(tmp_path):
    from gradio_client import Client

    server_tmp = tmp_path / "server_tmp"          # becomes the server's TMPDIR -> Gradio temp dir lives here
    server_tmp.mkdir()
    port = _free_port()
    env = {k: v for k, v in os.environ.items() if k != "GRADIO_TEMP_DIR"}
    env.update(TMPDIR=str(server_tmp), GRADIO_SERVER_PORT=str(port), GRADIO_ANALYTICS_ENABLED="False")
    before = _snapshot(ROOT)
    log_path = tmp_path / "server.log"

    with open(log_path, "wb") as log:
        proc = subprocess.Popen([sys.executable, "app.py"], cwd=ROOT, env=env, stdout=log, stderr=log)
        try:
            url = f"http://127.0.0.1:{port}/"
            for _ in range(120):
                try:
                    if _get(url)[0] == 200:
                        break
                except OSError:
                    pass
                time.sleep(0.5)
            else:
                pytest.fail("server did not start")

            client = Client(url, verbose=False)
            ok = client.predict(SENTINEL_VALID, 2024, 0, 3, 77, 5, True, False, True,
                                ["Indie"], ["Single-player"], ["Puzzle"], api_name="/run_prediction")
            bad = client.predict(SENTINEL_INVALID, 2024, 0, None, None, 1, True, False, False,
                                 [], [], [], api_name="/run_prediction")
            assert ok[0].startswith("## Prediction:") and ok[1] is not None
            assert bad[0].startswith("## ❌")

            status, body = _get(url + "config")
            assert status == 200 and json.loads(body).get("run_history") is False
            assert _get(url + "monitoring")[0] != 200          # monitoring endpoint disabled
        finally:
            proc.terminate()
            proc.wait(timeout=20)

    written = [p for p in server_tmp.rglob("*") if p.is_file()]
    for p in written:
        data = p.read_bytes()
        for s in (SENTINEL_VALID, SENTINEL_INVALID):
            assert str(s).encode() not in data, f"user input found in temp file {p}"
    log_text = log_path.read_text(errors="replace")
    for s in (SENTINEL_VALID, SENTINEL_INVALID):
        assert str(s) not in log_text, "user input written to server log"
    assert _snapshot(ROOT) == before, "files in the project folder changed while serving"
    print(f"\nserver temp files written: {len(written)} -> "
          f"{sorted(str(p.relative_to(server_tmp)) for p in written)}")
