"""Inspect the frozen trained pipeline (read-only; no training, no data needed).

Usage:  .venv/bin/python scripts/inspect_model.py
"""
import json
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.exceptions import InconsistentVersionWarning

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = ROOT / "model" / "model.joblib"
INFO_PATH = ROOT / "model" / "model_info.json"

# Fail loudly if the model was saved with a different scikit-learn version.
warnings.simplefilter("error", InconsistentVersionWarning)

pipe = joblib.load(MODEL_PATH)
info = json.loads(INFO_PATH.read_text())
checks = []


def check(name, ok, detail=""):
    checks.append(ok)
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f": {detail}" if detail else ""))


print("scikit-learn runtime:", sklearn.__version__)
print("Pipeline steps:", [(n, type(s).__name__) for n, s in pipe.steps])

prep = pipe.named_steps["prep"]
model = pipe.named_steps["model"]

# 1. Input features
features = list(pipe.feature_names_in_)
check("feature_names_in_ == model_info['features']", features == info["features"], str(features))

# 2. Preprocessing
for name, trans, cols in prep.transformers_:
    print(f"  transformer '{name}': {trans if isinstance(trans, str) else type(trans).__name__} on {cols}")
num_pipe = prep.named_transformers_["num"]
imputer = num_pipe.named_steps["impute"]
print("  imputer strategy:", imputer.strategy)
print("  imputer medians (learned on training data):",
      dict(zip(num_pipe.feature_names_in_, np.round(imputer.statistics_, 3))))

vec = prep.named_transformers_["labels"]
vocab = sorted(vec.vocabulary_, key=vec.vocabulary_.get)
print(f"  CountVectorizer: token_pattern={vec.token_pattern!r} lowercase={vec.lowercase} "
      f"binary={vec.binary} max_features={vec.max_features}")
check("label vocabulary size == 60", len(vocab) == 60, str(len(vocab)))
print("  vocabulary (column order):", vocab)

# Tokenization rule: tokens are the exact text between commas (case- and space-sensitive).
analyzer = vec.build_analyzer()
check("'Action,Indie' -> ['Action', 'Indie']", analyzer("Action,Indie") == ["Action", "Indie"])
check("' Action' with a leading space is NOT the vocabulary token 'Action'",
      analyzer(" Action") == [" Action"] and " Action" not in vec.vocabulary_)
check("'action' (lower case) is not in the vocabulary", "action" not in vec.vocabulary_)

# 3. Model
print("Model:", type(model).__name__)
params = {k: model.get_params()[k] for k in
          ["n_estimators", "max_depth", "min_samples_leaf", "random_state", "class_weight"]}
print("  params:", params)
best = {k.replace("model__", ""): v for k, v in info["best_parameters"].items()}
check("tuned params match model_info['best_parameters']",
      all(params[k] == v for k, v in best.items()), str(best))
check("number of fitted trees == n_estimators", len(model.estimators_) == params["n_estimators"])
check("classes_ == [0, 1]", list(model.classes_) == [0, 1], str(model.classes_))
check("class_labels in model_info cover classes_",
      [info["class_labels"][str(c)] for c in model.classes_] == ["Not popular", "Popular"])
print("  model input width after preprocessing:", model.n_features_in_)

# 4. Smoke prediction on one hand-made row (not from the dataset), with one blank value.
row = pd.DataFrame([{
    "price": 9.99, "release_year": 2022, "required_age": 0, "dlc_count": np.nan,
    "achievements": 20, "n_languages": 5, "windows": 1, "mac": 0, "linux": 0,
    "labels": "Indie,Action,Single-player",
}])
pred = pipe.predict(row)
proba = pipe.predict_proba(row)
check("predict works with a missing value (median imputation)", pred.shape == (1,), f"pred={pred}, proba={np.round(proba, 3)}")
check("predict == argmax(predict_proba)", int(pred[0]) == int(model.classes_[proba[0].argmax()]))

print(f"\n{sum(checks)}/{len(checks)} checks passed")
raise SystemExit(0 if all(checks) else 1)
