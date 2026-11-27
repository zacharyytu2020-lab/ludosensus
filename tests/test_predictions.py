"""Predictions: (1) the frozen model reproduces its original test-set results, and
(2) the website's prediction path gives exactly the same output as the raw pipeline."""
import numpy as np
import pandas as pd
import pytest
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score

from src.validation import validate

TOL = 1e-9
# The saved forest has n_jobs=-1: trees are averaged in parallel threads, so the summation
# order (and the last floating-point bit) can vary between calls. Measured spread: 3.3e-16.
# Scores are therefore compared with SCORE_TOL; predicted classes must match exactly.
SCORE_TOL = 1e-12


# ---------- 1. Reproduce the original results (held-out data used for reproduction only) ----------

def test_split_sizes_match_notebook(service, split):
    X_train, X_test, _, _ = split
    assert len(X_train) == service.info["training_rows"]
    assert len(X_test) == service.info["testing_rows"]


def test_frozen_model_reproduces_test_metrics(service, split):
    _, X_test, _, y_test = split
    pred = service.pipeline.predict(X_test)
    expected = service.test_results[service.tuned_test_key]
    got = {"F1": f1_score(y_test, pred), "Precision": precision_score(y_test, pred),
           "Recall": recall_score(y_test, pred), "Accuracy": accuracy_score(y_test, pred)}
    for metric, value in expected.items():
        assert got[metric] == pytest.approx(value, abs=TOL), metric


def test_frozen_model_reproduces_fairness_results(service, split):
    _, X_test, _, y_test = split
    pred = service.pipeline.predict(X_test)
    is_free = (X_test["price"] == 0).to_numpy()
    for group, mask in {"Free": is_free, "Paid": ~is_free}.items():
        expected = service.fairness_results[group]
        assert mask.sum() == expected["n games"]
        assert y_test[mask].mean() == pytest.approx(expected["Popular share"], abs=TOL)
        assert f1_score(y_test[mask], pred[mask]) == pytest.approx(expected["F1"], abs=TOL)


# ---------- 2. Website prediction path == raw pipeline (training rows; no evaluation) ----------

def _form_inputs_from_row(row, vocabulary):
    """Turn a dataset row into what a user would enter in the form."""
    tokens = set(str(row["labels"]).split(","))
    raw = {k: row[k] for k in ["price", "release_year", "required_age", "dlc_count",
                               "achievements", "n_languages"]}
    raw.update({p: bool(row[p]) for p in ["windows", "mac", "linux"]})
    raw["labels"] = [t for t in vocabulary if t in tokens]
    return raw


def test_website_path_matches_raw_pipeline(service, split):
    X_train = split[0]
    sample = X_train.sample(500, random_state=0)
    checked = 0
    for _, row in sample.iterrows():
        res = validate(_form_inputs_from_row(row, service.vocabulary), service.vocabulary,
                       service.stats["numeric_ranges"])
        if not res.ok:            # e.g. a game with 0 listed languages, rejected by the form
            continue
        ours = service.predict(res.values)
        raw_frame = row.to_frame().T.astype({c: "float64" for c in service.features if c != "labels"})
        assert ours["class"] == int(service.pipeline.predict(raw_frame)[0])
        assert ours["score"] == pytest.approx(service.pipeline.predict_proba(raw_frame)[0, 1], abs=SCORE_TOL)
        checked += 1
    assert checked >= 490, f"only {checked}/500 sample rows passed validation"


def test_label_string_activates_exactly_the_selected_tokens(service):
    vec = service.pipeline.named_steps["prep"].named_transformers_["labels"]
    names = vec.get_feature_names_out()
    rng = np.random.default_rng(0)
    for _ in range(50):
        chosen = list(rng.choice(service.vocabulary, size=rng.integers(0, 15), replace=False))
        res = validate({"price": 5, "release_year": 2020, "required_age": 0, "n_languages": 1,
                        "windows": True, "labels": chosen}, service.vocabulary, service.stats["numeric_ranges"])
        active = set(names[vec.transform([res.values["labels"]]).toarray()[0] == 1])
        assert active == set(chosen)


def test_missing_optional_values_are_median_imputed_and_disclosed(service):
    values = {"price": 5.0, "release_year": 2020, "required_age": 0, "dlc_count": np.nan,
              "achievements": np.nan, "n_languages": 2, "windows": 1, "mac": 0, "linux": 0, "labels": "Indie"}
    out = service.predict(values)
    assert out["imputed"] == {"dlc_count": service.medians["dlc_count"],
                              "achievements": service.medians["achievements"]}
    filled = dict(values, dlc_count=service.medians["dlc_count"], achievements=service.medians["achievements"])
    assert service.predict(filled)["score"] == pytest.approx(out["score"], abs=SCORE_TOL)   # same as typing the medians


def test_price_sensitivity_matches_individual_predictions(service):
    base = {"price": 9.99, "release_year": 2022, "required_age": 0, "dlc_count": 1, "achievements": 20,
            "n_languages": 4, "windows": 1, "mac": 1, "linux": 0, "labels": "Action,Indie,Single-player"}
    prices = [0, 4.99, 9.99, 19.99, 59.99]
    curve = service.price_sensitivity(base, prices)
    for p, s in zip(prices, curve):
        assert s == pytest.approx(service.predict(dict(base, price=p))["score"], abs=SCORE_TOL)
    assert service.predict(base)["score"] == pytest.approx(curve[prices.index(9.99)], abs=SCORE_TOL)


def test_scores_are_bit_for_bit_repeatable_with_n_jobs_1(service):
    """Runtime n_jobs=1 (approved) removes the parallel-summation jitter seen with n_jobs=-1."""
    assert service.model.n_jobs == 1
    values = {"price": 9.99, "release_year": 2022, "required_age": 0, "dlc_count": 1, "achievements": 20,
              "n_languages": 4, "windows": 1, "mac": 1, "linux": 0, "labels": "Action,Indie,Single-player"}
    assert len({service.predict(values)["score"] for _ in range(200)}) == 1


def test_n_jobs_change_is_in_memory_only(service):
    import joblib
    from src.model_service import MODEL_PATH
    assert joblib.load(MODEL_PATH).named_steps["model"].n_jobs == -1   # the saved file is unchanged


def test_scores_are_valid_and_consistent_with_class(service, split):
    X_train = split[0].head(300)
    proba = service.pipeline.predict_proba(X_train)[:, 1]
    pred = service.pipeline.predict(X_train)
    assert np.all((proba >= 0) & (proba <= 1))
    assert np.array_equal(pred, (proba > 0.5).astype(int))   # Popular only when score > 0.5
