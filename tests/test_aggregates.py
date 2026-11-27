"""Aggregate files for the redesigned site: internally consistent, consistent with the other
generated files, and (when the private CSV is present) recomputable from it."""
import hashlib
import json
import math
from itertools import combinations

import numpy as np
import pytest

from conftest import CSV_PATH, ROOT

EXPLORER = json.loads((ROOT / "data" / "explorer_stats.json").read_text())
EVAL = json.loads((ROOT / "data" / "evaluation_extras.json").read_text())


# ---------- confusion matrix (reproduction of notebook Figure 4) ----------

def test_confusion_matrix_matches_notebook_printout_and_model_info(service):
    cm = EVAL["confusion_matrix"]
    tp, fp, fn, tn = cm["true_positive"], cm["false_positive"], cm["false_negative"], cm["true_negative"]
    assert tp + fp + fn + tn == service.info["testing_rows"] == EVAL["n_test"]
    # Notebook cell 18 printed: "of 4085 Popular games the model finds 3114 ... 1350 Not-popular games
    # are wrongly flagged as Popular."
    assert (tp + fn, tp, fp) == (4085, 3114, 1350)
    expected = service.test_results[service.tuned_test_key]
    assert tp / (tp + fp) == pytest.approx(expected["Precision"], abs=1e-12)
    assert tp / (tp + fn) == pytest.approx(expected["Recall"], abs=1e-12)
    assert (tp + tn) / EVAL["n_test"] == pytest.approx(expected["Accuracy"], abs=1e-12)
    assert EVAL["model_sha256"] == hashlib.sha256((ROOT / "model" / "model.joblib").read_bytes()).hexdigest()


# ---------- explorer cube ----------

def _sum(grid):
    return int(np.sum(grid))


def test_all_games_cube_sums_to_dataset(service):
    allg = EXPLORER["cube"]["__all__"]
    assert _sum(allg["n"]) == EXPLORER["n_games"] == service.info["cleaned_rows"]
    assert _sum(allg["pop"]) / _sum(allg["n"]) == pytest.approx(service.stats["popular_share"], abs=1e-12)


def test_label_cubes_match_reference_stats_and_totals(service):
    ref = service.stats["labels"]
    assert set(EXPLORER["label_totals"]) == set(service.vocabulary)
    for tok in service.vocabulary:
        g, tot = EXPLORER["cube"][tok], EXPLORER["label_totals"][tok]
        assert _sum(g["n"]) == tot["n"] == ref[tok]["n_games"]
        assert _sum(g["pop"]) == tot["n_popular"]
        assert tot["popular_share"] == pytest.approx(ref[tok]["popular_share_with_label"], abs=1e-12)
        assert np.all(np.array(g["pop"]) <= np.array(g["n"]))


def test_label_counts_overlap_so_they_exceed_game_count():
    total = sum(t["n"] for t in EXPLORER["label_totals"].values())
    assert total > EXPLORER["n_games"]            # why the site must not draw labels as parts of a whole


def test_price_by_bucket_matches_reference(service):
    allg = np.array(EXPLORER["cube"]["__all__"]["n"]).sum(axis=0)
    ref = {b["bucket"]: b["n_games"] for b in service.stats["by_price_bucket"]}
    assert dict(zip(EXPLORER["price_buckets"], allg.tolist())) == ref


def test_wilson_intervals_contain_share_and_are_valid():
    for t in list(EXPLORER["label_totals"].values()) + EXPLORER["pairs"]:
        assert 0 <= t["wilson_low"] <= t["popular_share"] <= t["wilson_high"] <= 1


def test_groups_cover_vocabulary_exactly(service):
    toks = [t for g in EXPLORER["groups"].values() for t in g]
    assert sorted(toks) == sorted(service.vocabulary) and len(toks) == len(set(toks))


def test_pairs_respect_thresholds():
    th = EXPLORER["thresholds"]
    for p in EXPLORER["pairs"]:
        assert p["n"] >= th["min_pair_n"] and p["lift"] >= th["min_lift"]
        assert p["low_sample"] == (p["n"] < th["link_low_sample_n"])
        assert p["n_popular"] <= p["n"]


def test_percentiles_are_monotonic():
    for col, vals in EXPLORER["percentiles"].items():
        assert len(vals) == 101 and all(a <= b for a, b in zip(vals, vals[1:])), col


# ---------- recompute from the private CSV (skipped in public clones) ----------

def test_explorer_stats_recomputable_from_csv(cleaned_df, service):
    import hashlib as h
    assert EXPLORER["source_csv_sha256"] == h.sha256(CSV_PATH.read_bytes()).hexdigest()
    tokens = cleaned_df["labels"].str.split(",").apply(set)
    rng = np.random.default_rng(1)
    pairs = {(p["a"], p["b"]): p for p in EXPLORER["pairs"]}
    n = len(cleaned_df)
    for a, b in [tuple(rng.choice(service.vocabulary, 2, replace=False)) for _ in range(40)] + list(pairs)[:5]:
        has_a, has_b = tokens.apply(lambda s: a in s), tokens.apply(lambda s: b in s)
        both = has_a & has_b
        lift = (both.sum() / n) / (has_a.mean() * has_b.mean())
        key = (a, b) if (a, b) in pairs else (b, a)
        if key in pairs:
            assert pairs[key]["n"] == both.sum()
            assert pairs[key]["n_popular"] == cleaned_df.loc[both, "popular"].sum()
            assert pairs[key]["lift"] == pytest.approx(lift, rel=1e-12)
        else:
            assert both.sum() < 30 or lift < 1.5


def test_evaluation_extras_recomputable_from_csv(split, service):
    from sklearn.metrics import confusion_matrix
    _, X_test, _, y_test = split
    tn, fp, fn, tp = confusion_matrix(y_test, service.pipeline.predict(X_test)).ravel()
    cm = EVAL["confusion_matrix"]
    assert (tn, fp, fn, tp) == (cm["true_negative"], cm["false_positive"], cm["false_negative"], cm["true_positive"])
