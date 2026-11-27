"""Builds the JSON the new website needs. Reuses the same validation, model service and chart
helpers as the Gradio app, so both front ends give identical predictions."""
import bisect
import json
import math
from pathlib import Path

from src import charts, content
from src.validation import NUMERIC_FIELDS, validate

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
RADAR_FIELDS = ["price", "release_year", "achievements", "dlc_count", "n_languages", "label_count"]


def load_json(name):
    path = DATA / name
    return json.loads(path.read_text()) if path.exists() else None


def bootstrap_payload(service):
    """Everything the static frontend needs, read from the generated JSON files (no hand-typed numbers)."""
    explorer = load_json("explorer_stats.json")
    return {
        "site": {"name": content.SITE_NAME, "licence_status": content.LICENCE_STATUS,
                 "licence_short": content.LICENCE_SHORT, "educational_note": content.EDUCATIONAL_NOTE},
        "model_info": service.info,
        "tuned_key": service.tuned_test_key,
        "n_trees": service.n_trees,
        "vocabulary": service.vocabulary,
        "label_groups": explorer["groups"] if explorer else None,
        "medians": {k: float(v) for k, v in service.medians.items()},
        "fields": {name: {"label": spec[0], "required": spec[1], "whole_number": spec[2],
                          "min": spec[3], "max": spec[4], "help": content.FIELD_HELP.get(name, "")}
                   for name, spec in NUMERIC_FIELDS.items()},
        "required_age_values": service.stats["required_age_values"],
        "reference_stats": service.stats,
        "feature_importance": service.importance,
        "explorer_stats": explorer,
        "evaluation_extras": load_json("evaluation_extras.json"),
        "method": content.METHOD,
        "pipeline": content.pipeline_summary(service),
    }


def percentile_rank(value, percentiles):
    """Approximate percentile rank (0-100) of a value among cleaned-dataset games.

    `percentiles` holds the 0th..100th percentiles. Ties (e.g. many games with 0 DLC) get the
    middle of the tied range; values between two percentile points are interpolated linearly.
    """
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return None
    p, n = percentiles, len(percentiles) - 1
    if value < p[0]:
        return 0.0
    if value > p[-1]:
        return 100.0
    lo, hi = bisect.bisect_left(p, value), bisect.bisect_right(p, value)
    if hi > lo:                                       # value equals one or more percentile points
        return float((lo + hi - 1) / 2 / n * 100)
    return float(((lo - 1) + (value - p[lo - 1]) / (p[lo] - p[lo - 1])) / n * 100)


def predict_payload(service, raw):
    """Validate raw input and build the prediction response. Returns (status_code, body)."""
    check = validate(raw, service.vocabulary, service.stats["numeric_ranges"])
    if not check.ok:
        return 422, {"ok": False, "errors": check.errors}

    pred = service.predict(check.values)
    prices = charts.price_grid(check.values["price"])
    scores = service.price_sensitivity(check.values, prices)
    buckets = service.stats["price_buckets"]
    labels_used = [t for t in check.values["labels"].split(",") if t]

    explorer = load_json("explorer_stats.json")
    profile = None
    if explorer:
        pct = explorer["percentiles"]
        filled = {k: (pred["imputed"].get(k, check.values.get(k))) for k in RADAR_FIELDS if k != "label_count"}
        filled["label_count"] = len(labels_used)
        profile = {k: {"value": filled[k], "percentile": percentile_rank(filled[k], pct[k]),
                       "imputed": k in pred["imputed"]} for k in RADAR_FIELDS}

    return 200, {
        "ok": True,
        "class": pred["class"],
        "label": pred["label"],
        "score": pred["score"],
        "threshold": 0.5,
        "imputed": pred["imputed"],
        "warnings": check.warnings,
        "labels_used": labels_used,
        "price": check.values["price"],
        "price_bucket": content.bucket_for(check.values["price"], buckets["bins"], buckets["labels"]),
        "sensitivity": {"prices": prices, "scores": scores, "p99_price": service.stats["numeric_ranges"]["price"]["p99"]},
        "profile": profile,
    }
