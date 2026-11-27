"""Build data/reference_stats.json: aggregate statistics from the cleaned dataset.

The website ships only these aggregates, never the CSV itself. Every number shown on
the site's dataset charts comes from this file, so nothing is typed in by hand.

These are descriptive statistics over the whole cleaned dataset (like the notebook's
EDA figures). They are not used to train, tune or select the model.

Usage:
    .venv/bin/python scripts/build_reference_stats.py ../ICT336_131_Data.csv
"""
import hashlib
import json
import sys
from pathlib import Path

import joblib
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = ROOT / "model" / "model.joblib"
OUT_PATH = ROOT / "data" / "reference_stats.json"

# Same price buckets as notebook Figure 3.
PRICE_BINS = [-0.01, 0, 5, 10, 20, 40, 1e6]
PRICE_LABELS = ["Free", "$0-5", "$5-10", "$10-20", "$20-40", "$40+"]
# Same year filter as notebook Figure 2.
YEAR_MIN_COUNT, YEAR_FROM = 30, 2005
NUMERIC = ["price", "release_year", "required_age", "dlc_count", "achievements", "n_languages"]


def main(csv_path: Path) -> None:
    df = pd.read_csv(csv_path)
    vocab = list(joblib.load(MODEL_PATH).named_steps["prep"].named_transformers_["labels"].vocabulary_)

    ranges = {}
    for col in NUMERIC:
        q = df[col].quantile([0.01, 0.05, 0.5, 0.95, 0.99])
        ranges[col] = {"min": float(df[col].min()), "p01": float(q[0.01]), "p05": float(q[0.05]),
                       "median": float(q[0.5]), "p95": float(q[0.95]), "p99": float(q[0.99]),
                       "max": float(df[col].max())}

    bucket = pd.cut(df["price"], PRICE_BINS, labels=PRICE_LABELS)
    by_price = df.groupby(bucket, observed=True)["popular"].agg(["mean", "count"])

    by_year = df.groupby("release_year")["popular"].agg(["mean", "count"])
    by_year = by_year[(by_year["count"] >= YEAR_MIN_COUNT) & (by_year.index >= YEAR_FROM)]

    # Split on commas exactly as the model's CountVectorizer does (token_pattern "[^,]+").
    token_sets = df["labels"].fillna("").str.split(",").apply(set)
    labels = {}
    for tok in vocab:
        has = token_sets.apply(lambda s, t=tok: t in s)
        labels[tok] = {"share_of_games": float(has.mean()),
                       "popular_share_with_label": float(df.loc[has, "popular"].mean()),
                       "n_games": int(has.sum())}

    stats = {
        "source_csv_sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
        "n_games": int(len(df)),
        "popular_share": float(df["popular"].mean()),
        "price_buckets": {"bins": PRICE_BINS, "labels": PRICE_LABELS},
        "by_price_bucket": [{"bucket": str(k), "popular_share": float(r["mean"]), "n_games": int(r["count"])}
                            for k, r in by_price.iterrows()],
        "by_release_year": [{"year": int(k), "popular_share": float(r["mean"]), "n_games": int(r["count"])}
                            for k, r in by_year.iterrows()],
        "numeric_ranges": ranges,
        "required_age_values": sorted(int(v) for v in df["required_age"].unique()),
        "platform_share": {p: float(df[p].mean()) for p in ["windows", "mac", "linux"]},
        "labels": labels,
    }
    OUT_PATH.parent.mkdir(exist_ok=True)
    OUT_PATH.write_text(json.dumps(stats, indent=2))
    print(f"Wrote {OUT_PATH.relative_to(ROOT)} from {len(df):,} rows")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: build_reference_stats.py <path to cleaned CSV>")
    main(Path(sys.argv[1]))
