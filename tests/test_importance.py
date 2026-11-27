"""Feature importance file: generated from the shipped frozen model, training split only."""
import hashlib

import numpy as np
import pytest

from src import charts, content
from conftest import ROOT


@pytest.fixture(scope="module")
def imp(service):
    if service.importance is None:
        pytest.skip("data/feature_importance.json not generated")
    return service.importance


def test_importance_was_computed_from_the_shipped_model(imp):
    assert imp["model_sha256"] == hashlib.sha256((ROOT / "model" / "model.joblib").read_bytes()).hexdigest()


def test_mdi_values_equal_the_fitted_forest(imp, service):
    names = service.pipeline.named_steps["prep"].get_feature_names_out()
    expected = dict(zip([n.split("__", 1)[1] for n in names], service.model.feature_importances_))
    got = {r["feature"]: r["importance"] for r in imp["mdi"]["features"]}
    assert got.keys() == expected.keys() and len(got) == 69
    for k in got:
        assert got[k] == pytest.approx(expected[k], abs=1e-15)
    assert sum(got.values()) == pytest.approx(1.0)


def test_permutation_uses_training_split_only(imp, service):
    p = imp["permutation"]
    assert p["data_used"] == "training split only"
    assert p["n_rows"] == service.info["training_rows"]           # not the test set (7,566 rows)
    assert sorted(r["feature"] for r in p["features"]) == sorted(service.features)


def test_importance_charts_and_text(imp):
    fig = charts.permutation_importance_figure(imp["permutation"], content.FEATURE_NAMES)
    assert len(fig.data[0].x) == 10
    fig2 = charts.mdi_importance_figure(imp["mdi"], content.FEATURE_NAMES, top=15)
    assert len(fig2.data[0].x) == 15
    text = content.importance_md(imp).lower()
    assert "does **not** show what *causes*" in text and "training data" in text
