"""Build data/evaluation_extras.json: the test-set confusion matrix of the FROZEN model.

This REPRODUCES notebook Figure 4 (an existing result). It is not a new evaluation: nothing
is tuned, selected or changed based on it. The script stops if the reproduced numbers do not
match model_info.json exactly.

Usage:
    .venv/bin/python scripts/build_evaluation_extras.py ../ICT336_131_Data.csv
"""
import hashlib
import json
import sys
from pathlib import Path

import joblib
import pandas as pd
from sklearn.metrics import confusion_matrix, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = ROOT / "model" / "model.joblib"
INFO_PATH = ROOT / "model" / "model_info.json"
OUT_PATH = ROOT / "data" / "evaluation_extras.json"


def main(csv_path: Path):
    pipe = joblib.load(MODEL_PATH)
    pipe.named_steps["model"].set_params(n_jobs=1)      # runtime only; file unchanged
    info = json.loads(INFO_PATH.read_text())
    df = pd.read_csv(csv_path)
    features = list(pipe.feature_names_in_)
    _, X_test, _, y_test = train_test_split(df[features], df["popular"], test_size=0.2,
                                            stratify=df["popular"], random_state=info["random_seed"])
    assert len(X_test) == info["testing_rows"]
    pred = pipe.predict(X_test)

    tuned_key = next(k for k in info["test_results"] if k != "Dummy (baseline)")
    expected = info["test_results"][tuned_key]
    for name, fn in [("F1", f1_score), ("Precision", precision_score), ("Recall", recall_score)]:
        if abs(fn(y_test, pred) - expected[name]) > 1e-12:
            sys.exit(f"Reproduced {name} does not match model_info.json; nothing written.")

    tn, fp, fn_, tp = (int(v) for v in confusion_matrix(y_test, pred, labels=[0, 1]).ravel())
    out = {
        "description": "Confusion matrix of the frozen tuned model on the held-out test set "
                       "(reproduction of notebook Figure 4; test set used for reproduction only).",
        "model_sha256": hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest(),
        "source_csv_sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
        "model_key": tuned_key,
        "class_labels": info["class_labels"],
        "confusion_matrix": {"true_negative": tn, "false_positive": fp,
                             "false_negative": fn_, "true_positive": tp},
        "n_test": int(len(y_test)),
    }
    OUT_PATH.write_text(json.dumps(out, indent=2))
    print(f"Wrote {OUT_PATH.relative_to(ROOT)}: TN={tn} FP={fp} FN={fn_} TP={tp} (n={len(y_test)})")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: build_evaluation_extras.py <path to cleaned CSV>")
    main(Path(sys.argv[1]))
