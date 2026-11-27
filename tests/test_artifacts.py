"""The shipped model files are the exact files exported by the notebook, and they agree with each other."""
import hashlib
import json
import warnings

import joblib
import sklearn
from sklearn.exceptions import InconsistentVersionWarning

from conftest import CSV_PATH, ROOT

# SHA-256 of the notebook's original exports (recorded before any copy was made, 27 Nov 2026).
EXPECTED_SHA256 = {
    "model.joblib": "0c8dffb67362ea2be786302d64f49887e190edadde6015a154014cd515afafc9",
    "model_info.json": "8023816c75d5a162606e3371cb418df497dd18bacb59a33be0705a11736de85c",
}


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_model_files_are_unchanged_copies():
    for name, expected in EXPECTED_SHA256.items():
        assert sha256(ROOT / "model" / name) == expected, f"{name} differs from the notebook export"


def test_runtime_sklearn_matches_training_version():
    info = json.loads((ROOT / "model" / "model_info.json").read_text())
    assert sklearn.__version__ == info["library_versions"]["scikit-learn"]


def test_model_loads_without_version_warning():
    with warnings.catch_warnings():
        warnings.simplefilter("error", InconsistentVersionWarning)
        joblib.load(ROOT / "model" / "model.joblib")


def test_pipeline_agrees_with_model_info(service):
    info = service.info
    assert service.features == info["features"]
    assert list(service.model.classes_) == [0, 1]
    assert service.class_labels == {0: "Not popular", 1: "Popular"}
    for key, value in info["best_parameters"].items():
        assert service.model.get_params()[key.replace("model__", "")] == value
    assert len(service.vocabulary) == 60
    assert service.n_trees == service.model.n_estimators


def test_tuned_model_key_found_dynamically(service):
    assert service.tuned_test_key in service.test_results
    assert service.tuned_test_key != "Dummy (baseline)"


def test_reference_stats_built_from_the_private_csv(service):
    stats = service.stats
    if CSV_PATH.exists():
        assert stats["source_csv_sha256"] == sha256(CSV_PATH)
    assert stats["n_games"] == service.info["cleaned_rows"]
    assert set(stats["labels"]) == set(service.vocabulary)
