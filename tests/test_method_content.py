"""Methodology facts that are not in model_info.json are traced back to the notebook's own text,
and pipeline facts are read from the loaded model (never typed by hand)."""
import json
import re

import pytest

from conftest import ROOT
from src import content

NOTEBOOK = ROOT.parent / "Notebook_ICT336_131_FinalNotebook.ipynb"


@pytest.fixture(scope="module")
def notebook_source():
    if not NOTEBOOK.exists():
        pytest.skip("Original notebook not present (it is private and not in the public repo)")
    nb = json.loads(NOTEBOOK.read_text())
    return "\n".join("".join(c["source"]) for c in nb["cells"])


def test_targets_match_notebook(notebook_source):
    t = content.METHOD["targets"]
    assert f"F1 ≥ {t['f1_min']}" in notebook_source
    assert f"+{t['gain_over_dummy_min']:.2f} over the Dummy baseline" in notebook_source


def test_cv_setup_matches_notebook(notebook_source):
    cv = content.METHOD["cv"]
    assert f"CV_ROWS = {cv['subsample_rows']}" in notebook_source
    assert f"StratifiedKFold(n_splits={cv['folds']}, shuffle=True, random_state=SEED)" in notebook_source


def test_tuning_grid_matches_notebook(notebook_source):
    g = content.METHOD["tuning_grid"]
    line = re.search(r'"Random Forest":\s*(\{[^}]*\})', notebook_source.split("grids = {")[1]).group(1)
    assert json.loads(line) == {k: v for k, v in g.items() if k.startswith("model__")}


def test_candidate_settings_match_notebook(notebook_source):
    compact = re.sub(r"\s+", "", notebook_source)
    assert "RandomForestClassifier(n_estimators=100,max_depth=12,min_samples_leaf=10" in compact
    assert "HistGradientBoostingClassifier(max_iter=100,learning_rate=0.1" in compact
    assert "LogisticRegression(max_iter=1000)" in compact
    assert 'DummyClassifier(strategy="stratified"' in compact


def test_leakage_rows_follow_notebook_table(notebook_source):
    for phrase in ["They define the target.", "Sale state when the data was scraped",
                   "Tags are partly community-voted after release", "thousands of values"]:
        assert phrase in notebook_source


def test_pipeline_summary_is_read_from_model(service):
    p = content.pipeline_summary(service)
    assert p["numeric_features"] == service.features[:-1]
    assert p["label_vocabulary_size"] == 60 and p["label_binary"] is True
    assert p["n_estimators"] == 100 and p["model_input_width"] == 69
    best = {k.replace("model__", ""): v for k, v in service.info["best_parameters"].items()}
    assert {"max_depth": p["max_depth"], "min_samples_leaf": p["min_samples_leaf"]} == best


def test_method_text_has_no_result_numbers():
    """Scores must come from JSON files, so no metric values may be typed into METHOD."""
    text = json.dumps(content.METHOD)
    for value in ["0.729", "0.728", "0.550", "0.720", "0.638", "0.738", "0.693"]:
        assert value not in text
