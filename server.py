"""LudoSensus web server (FastAPI).

Serves:
  /               the custom frontend (static files in frontend/)
  /api/bootstrap  model metadata + generated aggregate statistics (JSON files)
  /api/predict    validated prediction from the frozen model (POST JSON)
  /classic        the original Gradio app, unchanged, as a fallback
  /healthz        liveness check

Run locally:   .venv/bin/python server.py            -> http://127.0.0.1:7860
Docker/HF:     uvicorn server:app --host 0.0.0.0 --port 7860 --no-access-log

Privacy: inputs are only held in memory for one request. No database, cookies, analytics,
request logging or third-party requests (enforced by the Content-Security-Policy header).
"""
import json
import os

os.environ["GRADIO_ANALYTICS_ENABLED"] = "False"

import gradio as gr  # noqa: E402
from fastapi import FastAPI, Request  # noqa: E402
from fastapi.responses import JSONResponse, PlainTextResponse, Response  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402
from starlette.middleware.gzip import GZipMiddleware  # noqa: E402

import app as classic  # noqa: E402  (builds the Gradio demo and the shared ModelService)
from src.api_schema import ROOT, bootstrap_payload, predict_payload  # noqa: E402

MAX_BODY_BYTES = 16_000
service = classic.service                      # one model instance shared by both front ends
BOOTSTRAP = json.dumps(bootstrap_payload(service), separators=(",", ":")).encode()

CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
       "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'")

api = FastAPI(title="LudoSensus", docs_url=None, redoc_url=None, openapi_url=None)
api.add_middleware(GZipMiddleware, minimum_size=1000)


@api.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if not request.url.path.startswith("/classic"):          # Gradio sets up its own page
        response.headers["Content-Security-Policy"] = CSP
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


# The mounted Gradio page asks for /manifest.json and /favicon.ico at the site root. Serving tiny
# same-origin answers avoids 404 console errors in the Classic View (no third-party requests).
@api.get("/manifest.json")
def manifest():
    return JSONResponse({"name": "LudoSensus", "short_name": "LudoSensus", "start_url": "/", "display": "browser",
                         "background_color": "#090B10", "theme_color": "#090B10", "icons": []})


@api.get("/favicon.ico")
def favicon():
    return Response(content=(ROOT / "frontend" / "favicon.svg").read_bytes(), media_type="image/svg+xml")


@api.get("/healthz")
def healthz():
    return PlainTextResponse("ok")


@api.get("/api/bootstrap")
def bootstrap():
    return Response(content=BOOTSTRAP, media_type="application/json")


@api.post("/api/predict")
async def predict(request: Request):
    body = await request.body()
    if len(body) > MAX_BODY_BYTES:
        return JSONResponse({"ok": False, "errors": ["Request too large."]}, status_code=413)
    try:
        raw = json.loads(body or b"null")
    except (ValueError, UnicodeDecodeError):
        return JSONResponse({"ok": False, "errors": ["Request body must be valid JSON."]}, status_code=422)
    if not isinstance(raw, dict):
        return JSONResponse({"ok": False, "errors": ["Request body must be a JSON object."]}, status_code=422)
    try:
        status, payload = await run_in_threadpool(predict_payload, service, raw)
    except Exception:  # never leak internals
        return JSONResponse({"ok": False, "errors": ["Prediction failed. Please check the inputs."]},
                            status_code=500)
    return JSONResponse(payload, status_code=status)


# Original Gradio app as a fallback, with the same privacy launch options. The mounted copy adds a
# "Back to LudoSensus" link; the standalone app (python app.py) is unchanged and has no such link.
classic_demo = classic.build_demo(back_href="/#overview")
api = gr.mount_gradio_app(api, classic_demo, path="/classic", **classic.LAUNCH_OPTIONS)

# Static frontend last, so /api and /classic take precedence.
api.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
app = api

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "7860")),
                access_log=False)
