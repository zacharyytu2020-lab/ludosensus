"""Feature importance for the FROZEN model (nothing is retrained).

Two complementary methods:
1. Impurity-based importance (MDI): read directly from the fitted RandomForest
   (`feature_importances_`). Needs no data. Covers all 69 model inputs (9 numeric + 60 labels).
2. Permutation importance on the TRAINING split only: shuffle one input column at a time and
   measure how much the model's F1 drops. Uses the 10 raw website inputs; "labels" is shuffled
   as one column, so it measures all 60 labels together.

The held-out test set is deliberately NOT used here (it is reserved for reproducing the
notebook's original results).

Limitations (also shown on the website):
- Importance describes what THIS MODEL relies on, not what causes good player reviews.
- Correlated inputs share or split importance (e.g. mac/linux, related labels).
- MDI is biased towards numeric features with many distinct values (price, achievements).
- Permutation on training data shows reliance, including patterns the model may have
  partly memorised; it is not a measure of performance on new games.

Usage:
    .venv/bin/python scripts/feature_importance.py ../ICT336_131_Data.csv
"""
import hashlib
import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.inspection import permutation_importance
from sklearn.metrics import f1_score
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = ROOT / "model" / "model.joblib"
INFO_PATH = ROOT / "model" / "model_info.json"
OUT_PATH = ROOT / "data" / "feature_importance.json"
N_REPEATS = 10


def mdi_importance(pipe):
    names = pipe.named_steps["prep"].get_feature_names_out()          # e.g. num__price, labels__Indie
    values = pipe.named_steps["model"].feature_importances_
    rows = [{"feature": n.split("__", 1)[1], "kind": "label" if n.startswith("labels__") else "numeric",
             "importance": float(v)} for n, v in zip(names, values)]
    rows.sort(key=lambda r: -r["importance"])
    label_total = sum(r["importance"] for r in rows if r["kind"] == "label")
    return rows, float(label_total)


def main(csv_path: Path):
    pipe = joblib.load(MODEL_PATH)
    info = json.loads(INFO_PATH.read_text())
    features = list(pipe.feature_names_in_)

    mdi_rows, mdi_label_total = mdi_importance(pipe)

    df = pd.read_csv(csv_path)
    X_train, _, y_train, _ = train_test_split(df[features], df["popular"], test_size=0.2,
                                              stratify=df["popular"], random_state=info["random_seed"])
    assert len(X_train) == info["training_rows"], "training split does not match the notebook"

    train_f1 = f1_score(y_train, pipe.predict(X_train))
    perm = permutation_importance(pipe, X_train, y_train, scoring="f1", n_repeats=N_REPEATS,
                                  random_state=info["random_seed"])
    perm_rows = sorted(({"feature": f, "mean_f1_drop": float(m), "std": float(s)}
                        for f, m, s in zip(features, perm.importances_mean, perm.importances_std)),
                       key=lambda r: -r["mean_f1_drop"])

    out = {
        "model_sha256": hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest(),
        "source_csv_sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
        "mdi": {"method": "Impurity-based (mean decrease in impurity) from the fitted RandomForest",
                "data_used": "none (read from the fitted model)",
                "features": mdi_rows, "all_labels_combined": mdi_label_total},
        "permutation": {"method": "Permutation importance (drop in F1 when one input column is shuffled)",
                        "data_used": "training split only",
                        "n_rows": int(len(X_train)), "n_repeats": N_REPEATS, "scoring": "f1",
                        "random_state": info["random_seed"], "training_f1_reference": float(train_f1),
                        "features": perm_rows},
    }
    OUT_PATH.write_text(json.dumps(out, indent=2))
    print(f"Wrote {OUT_PATH.relative_to(ROOT)}  (training F1 reference {train_f1:.3f})")
    print("Permutation (training split):")
    for r in perm_rows:
        print(f"  {r['feature']:13s} {r['mean_f1_drop']:+.4f} ± {r['std']:.4f}")
    print(f"MDI: all 60 labels combined = {mdi_label_total:.3f}; top 12 individual inputs:")
    for r in mdi_rows[:12]:
        print(f"  {r['feature']:26s} {r['importance']:.4f} ({r['kind']})")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: feature_importance.py <path to cleaned CSV>")
    main(Path(sys.argv[1]))
