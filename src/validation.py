"""Input validation: the single place where every user input is checked.

Rules
- Hard errors (no prediction is made): missing required value, not a number, NaN or
  infinity, non-whole number where a count is expected, negative or impossible values,
  values beyond plausibility limits, no platform selected, unknown label.
- Optional fields (DLC count, achievements) may be left blank. The value is then sent to
  the model as missing, and the pipeline's own SimpleImputer fills it with the training
  median. This is disclosed to the user.
- Soft warnings (prediction still made): values outside the range where 98% of training
  games lie (1st-99th percentile), or a release year after the training data ends.
"""
import math
from dataclasses import dataclass, field

# name: (display label, required?, whole number?, hard min, hard max)
NUMERIC_FIELDS = {
    "price":        ("Store price in dataset (USD)",   True,  False, 0,    1000),
    "release_year": ("Release year",                   True,  True,  1980, 2035),
    "required_age": ("Minimum age rating",             True,  True,  0,    21),
    "dlc_count":    ("Number of DLCs",                 False, True,  0,    5000),
    "achievements": ("Number of Steam achievements",   False, True,  0,    10000),
    "n_languages":  ("Number of supported languages",  True,  True,  1,    120),
}
PLATFORMS = ["windows", "mac", "linux"]


@dataclass
class ValidationResult:
    values: dict = field(default_factory=dict)   # cleaned values, keyed by model feature name
    errors: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    blank_optional: list = field(default_factory=list)  # optional fields left blank -> imputed

    @property
    def ok(self):
        return not self.errors


def _to_number(raw):
    """Return (number, problem). Accepts int/float or numeric strings; rejects bools."""
    if raw is None or (isinstance(raw, str) and raw.strip() == ""):
        return None, "blank"
    if isinstance(raw, bool):
        return None, "not a number"
    try:
        num = float(raw)
    except (TypeError, ValueError):
        return None, "not a number"
    if math.isnan(num):
        return None, "blank"
    if math.isinf(num):
        return None, "infinite"
    return num, None


def validate(raw, vocabulary, ranges):
    """Validate raw form inputs.

    raw:        dict with the six numeric fields, the three platform flags and 'labels'
                (a list of selected label tokens).
    vocabulary: the fitted CountVectorizer's tokens.
    ranges:     reference_stats['numeric_ranges'] (used for soft warnings only).
    """
    res = ValidationResult()

    for name, (label, required, whole, lo, hi) in NUMERIC_FIELDS.items():
        num, problem = _to_number(raw.get(name))
        if problem == "blank":
            if required:
                res.errors.append(f"{label} is required.")
            else:
                res.values[name] = math.nan          # imputed by the model pipeline
                res.blank_optional.append(name)
            continue
        if problem:
            res.errors.append(f"{label} must be a finite number ({problem}).")
            continue
        if whole and not float(num).is_integer():
            res.errors.append(f"{label} must be a whole number.")
            continue
        if num < lo or num > hi:
            res.errors.append(f"{label} must be between {lo:g} and {hi:g}.")
            continue
        res.values[name] = int(num) if whole else num   # no rounding: the model sees exactly what was typed

        r = ranges.get(name)
        if r and (num < r["p01"] or num > r["p99"]):
            res.warnings.append(
                f"{label} = {num:g} is unusual: 98% of training games lie between "
                f"{r['p01']:g} and {r['p99']:g}, so the model has few similar examples.")

    year = res.values.get("release_year")
    if isinstance(year, int) and year > ranges["release_year"]["max"]:
        res.warnings.append(
            f"The training data ends in {ranges['release_year']['max']:g}. For later years the model "
            f"treats the game like a {ranges['release_year']['max']:g} release (extrapolation).")

    for p in PLATFORMS:
        flag = raw.get(p)
        # Only real true/false values (or 1/0) are accepted; e.g. the text "false" is NOT treated as true.
        if flag is None or flag is False or (type(flag) in (int, float) and flag == 0):
            res.values[p] = 0
        elif flag is True or (type(flag) in (int, float) and flag == 1):
            res.values[p] = 1
        else:
            res.values[p] = 0
            res.errors.append(f"Platform '{p}' must be true or false.")
    if not any(res.values[p] for p in PLATFORMS):
        res.errors.append("Select at least one platform (Windows, macOS or Linux).")

    selected = raw.get("labels") or []
    if isinstance(selected, str):
        selected = [selected]
    if not isinstance(selected, (list, tuple)):
        res.errors.append("Labels must be a list of label names.")
        return res
    vocab_set = set(vocabulary)
    unknown = [t for t in selected if not isinstance(t, str) or t not in vocab_set]
    if unknown:
        res.errors.append(f"Unknown label(s): {', '.join(map(str, unknown))}. Choose from the list.")
    else:
        # Canonical order, no duplicates, exact tokens joined by commas without spaces:
        # this matches the vectorizer's token_pattern "[^,]+" and lowercase=False.
        chosen = [t for t in vocabulary if t in set(selected)]
        res.values["labels"] = ",".join(chosen)
        if not chosen:
            res.warnings.append("No genres, features or tags selected. Almost every training game "
                                "had several, so this profile is unusual for the model.")
    return res
