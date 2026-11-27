"""Build data/explorer_stats.json: aggregate statistics for the Data Explorer ("Game Galaxy").

Only aggregates are written: counts of games and counts of Popular games. No individual game
rows, names or review ratios exist in, or are derived from, the cleaned data.

Contents
- cube: for all games and for each of the model's 60 labels, a release-year x price-bucket grid
  of {n games, n Popular}. The website sums cells to apply price / year filters.
- pairs: label co-occurrence over ALL games (unfiltered): games having both labels, how many of
  them were Popular, and lift = P(both) / (P(a) * P(b)). Only pairs with lift >= 1.5 and
  >= 30 shared games are kept.
- label_totals: overall n, Popular share and its 95% Wilson interval per label.
- percentiles: 0..100th percentiles of numeric inputs and of labels-per-game, for the
  Prediction Lab's "how typical is this profile" radar (descriptive, not a prediction).

Games carry several labels each, so label counts overlap and do not sum to the number of games.

Usage:
    .venv/bin/python scripts/build_explorer_stats.py ../ICT336_131_Data.csv
"""
import hashlib
import json
import math
import sys
from itertools import combinations
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from src.labels import group_vocabulary  # noqa: E402

MODEL_PATH = ROOT / "model" / "model.joblib"
OUT_PATH = ROOT / "data" / "explorer_stats.json"

PRICE_BINS = [-0.01, 0, 5, 10, 20, 40, 1e6]           # same as notebook Figure 3
PRICE_LABELS = ["Free", "$0-5", "$5-10", "$10-20", "$20-40", "$40+"]
FIRST_YEAR = 2005                                       # earlier years pooled (few games)
MIN_N = 30                                              # low-sample threshold for shares
MIN_PAIR_N, MIN_LIFT, LINK_LOW_SAMPLE_N = 30, 1.5, 100
PERCENTILE_COLS = ["price", "release_year", "achievements", "dlc_count", "n_languages"]


def wilson(k, n, z=1.959963984540054):
    """95% Wilson score interval for a proportion k/n."""
    if n == 0:
        return None, None
    p = k / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return centre - half, centre + half


def grid(sub, years, year_key, price_key):
    """Year x price grid of [n, n_popular] for a subset of rows."""
    g = sub.groupby([year_key, price_key], observed=False)["popular"].agg(["count", "sum"])
    n = np.zeros((len(years), len(PRICE_LABELS)), dtype=int)
    k = np.zeros_like(n)
    for (y, p), row in g.iterrows():
        n[years.index(y), PRICE_LABELS.index(p)] = int(row["count"])
        k[years.index(y), PRICE_LABELS.index(p)] = int(row["sum"])
    return {"n": n.tolist(), "pop": k.tolist()}


def main(csv_path: Path):
    df = pd.read_csv(csv_path)
    vec = joblib.load(MODEL_PATH).named_steps["prep"].named_transformers_["labels"]
    vocab = sorted(vec.vocabulary_, key=vec.vocabulary_.get)
    groups = group_vocabulary(vocab)
    group_of = {t: g for g, toks in groups.items() for t in toks}

    max_year = int(df["release_year"].max())
    years = [f"<={FIRST_YEAR - 1}"] + list(range(FIRST_YEAR, max_year + 1))
    df["year_key"] = df["release_year"].apply(lambda y: years[0] if y < FIRST_YEAR else int(y))
    df["price_key"] = pd.cut(df["price"], PRICE_BINS, labels=PRICE_LABELS).astype(str)

    # Exact tokenisation used by the model: split on commas, no case/space changes.
    tokens = df["labels"].fillna("").str.split(",").apply(set)
    has = pd.DataFrame({t: tokens.apply(lambda s, t=t: t in s) for t in vocab})

    cube = {"__all__": grid(df, years, "year_key", "price_key")}
    label_totals = {}
    for t in vocab:
        sub = df[has[t]]
        cube[t] = grid(sub, years, "year_key", "price_key")
        n, k = int(len(sub)), int(sub["popular"].sum())
        lo, hi = wilson(k, n)
        label_totals[t] = {"group": group_of[t], "n": n, "n_popular": k,
                           "popular_share": k / n if n else None, "wilson_low": lo, "wilson_high": hi}

    n_games = len(df)
    pairs = []
    H = has.to_numpy(dtype=np.int32)
    pop = df["popular"].to_numpy()
    both = H.T @ H                                   # games having both labels
    both_pop = H.T @ (H * pop[:, None])              # ... of which Popular
    p = H.mean(axis=0)
    for i, j in combinations(range(len(vocab)), 2):
        n_ij = int(both[i, j])
        if n_ij < MIN_PAIR_N:
            continue
        lift = (n_ij / n_games) / (p[i] * p[j])
        if lift < MIN_LIFT:
            continue
        k_ij = int(both_pop[i, j])
        lo, hi = wilson(k_ij, n_ij)
        pairs.append({"a": vocab[i], "b": vocab[j], "n": n_ij, "n_popular": k_ij,
                      "popular_share": k_ij / n_ij, "wilson_low": lo, "wilson_high": hi,
                      "lift": float(lift), "low_sample": n_ij < LINK_LOW_SAMPLE_N})
    pairs.sort(key=lambda r: -r["lift"])

    labels_per_game = H.sum(axis=1)
    pct = list(range(101))
    percentiles = {c: [float(v) for v in np.percentile(df[c], pct)] for c in PERCENTILE_COLS}
    percentiles["label_count"] = [float(v) for v in np.percentile(labels_per_game, pct)]

    out = {
        "source_csv_sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
        "n_games": int(n_games),
        "popular_share": float(df["popular"].mean()),
        "years": years,
        "price_buckets": PRICE_LABELS,
        "thresholds": {"min_n": MIN_N, "min_pair_n": MIN_PAIR_N, "min_lift": MIN_LIFT,
                       "link_low_sample_n": LINK_LOW_SAMPLE_N},
        "groups": groups,
        "cube": cube,
        "label_totals": label_totals,
        "pairs": pairs,
        "labels_per_game": {"median": float(np.median(labels_per_game)),
                            "max": int(labels_per_game.max()),
                            "games_with_none": int((labels_per_game == 0).sum())},
        "percentiles": percentiles,
    }
    OUT_PATH.write_text(json.dumps(out, separators=(",", ":")))
    size = OUT_PATH.stat().st_size
    print(f"Wrote {OUT_PATH.relative_to(ROOT)} ({size:,} bytes): {len(vocab)} labels, "
          f"{len(years)} year groups, {len(pairs)} pairs kept "
          f"({sum(p['low_sample'] for p in pairs)} marked low-sample)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: build_explorer_stats.py <path to cleaned CSV>")
    main(Path(sys.argv[1]))
