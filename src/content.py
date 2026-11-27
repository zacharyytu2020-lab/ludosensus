"""Text shown on the website. Numbers are always passed in from model_info.json or
reference_stats.json; none are typed here."""

SITE_NAME = "LudoSensus"   # temporary working name
# Licence wording (Stage H1, evidence in private/LICENCE_EVIDENCE.md). DECLARED by the uploader, not a legal clearance.
LICENCE_STATUS = ("MIT, as declared by the uploader on Kaggle for version 61 (checked 28 Nov 2026). "
                  "Upstream Steam and SteamSpy redistribution rights are not independently confirmed; "
                  "this site therefore publishes aggregate statistics only, never the dataset itself.")
LICENCE_SHORT = "MIT as declared on Kaggle (v61); upstream rights not independently confirmed"
EDUCATIONAL_NOTE = ("Educational project for ICT336 Machine Learning, Rangsit University. Provided \"as is\", without "
                    "warranty of any kind; not intended for commercial or investment decisions.")

FIELD_HELP = {
    "price": ("Store price in US dollars, as recorded in the dataset when it was collected "
              "(not necessarily the launch price). Enter 0 for a free game."),
    "release_year": "Year the game is (or was) released.",
    "required_age": "Minimum age set on the store page (0 = no age gate).",
    "dlc_count": "Number of downloadable content packs. Leave blank if unknown.",
    "achievements": "Number of Steam achievements. Leave blank if unknown.",
    "n_languages": "Number of interface languages listed on the store page (at least 1).",
}


FEATURE_NAMES = {
    "price": "Store price", "release_year": "Release year", "required_age": "Age rating",
    "dlc_count": "Number of DLCs", "achievements": "Achievements", "n_languages": "Languages",
    "windows": "Windows", "mac": "macOS", "linux": "Linux", "labels": "Genres / features / tags (all 60)",
}


def importance_md(imp):
    p, m = imp["permutation"], imp["mdi"]
    return f"""
## What drives the model's predictions?
Two methods, both applied to the frozen model (nothing retrained):
- **Permutation importance**: each input is shuffled in turn on the **training data**
  ({p['n_rows']:,} games, {p['n_repeats']} repeats) and the drop in F1 is measured
  (training F1 before shuffling: {p['training_f1_reference']:.3f}). The 60 labels are shuffled together.
- **Impurity importance**: read directly from the fitted forest. All 60 labels together account for
  {m['all_labels_combined']:.0%} of it.

**How to read this, and its limits**
- Importance shows what **this model relies on**. It does **not** show what *causes* good player reviews,
  and it does not say in which direction an input pushes the prediction.
- Correlated inputs share or split importance (for example macOS and Linux support, or related labels).
- Impurity importance tends to favour numeric inputs with many distinct values (such as price and achievements).
- Permutation importance on training data includes patterns the model may have partly memorised;
  it is not a measure of accuracy on new games.
- **Release year** ranks highly. This may partly reflect how the dataset was built (only games with ≥ 30 reviews
  were kept, which can favour recent games that already did well), so treat it as a possible sign of
  temporal bias rather than evidence that newer games are received better.
"""


def header_md():
    return (f"# {SITE_NAME}\n"
            "**Game reception benchmarking tool**: *Predicting Steam Game Popularity Using Machine Learning*  \n"
            "ICT336 Machine Learning · Group Phoenix · Section 131, Rangsit University\n\n"
            "Describe a game's store-page profile and see how a model trained on released Steam games rates it: "
            "would games like this usually earn **at least 80% positive player reviews** (\"Popular\")? "
            "This benchmarks a profile against historical patterns. It is **not** a validated pre-release "
            "forecast, and it says nothing about sales, ownership or commercial success.")


def bucket_for(price, bins, labels):
    """Same rule as pandas.cut (right-inclusive) used in the notebook."""
    for lo, hi, lab in zip(bins[:-1], bins[1:], labels):
        if lo < price <= hi:
            return lab
    return labels[-1]


def result_md(pred, n_trees, warnings, threshold_share):
    verdict = "🟢 Popular" if pred["class"] == 1 else "🟠 Not popular"
    lines = [
        f"## Prediction: {verdict}",
        f"**Model score: {pred['score']:.2f}**: the average \"Popular\" estimate of the model's {n_trees} decision trees "
        "(each tree reports the share of Popular training games in the leaf the profile falls into). "
        "Above 0.5 is classed Popular; 0.5 or below, Not popular.",
        "",
        "> The score is an **uncalibrated probability estimate** from the model, not a calibrated probability of real-world success. "
        "\"Popular\" means the model expects ≥ 80% positive Steam user reviews (among games with ≥ 30 reviews). "
        "It does not predict sales, player numbers or revenue. "
        f"For comparison, {threshold_share:.0%} of games in the training data were Popular.",
    ]
    if pred["imputed"]:
        lines += ["", "**Missing values filled in:** the model's built-in median imputation was used for:"]
        lines += [f"- {name.replace('_', ' ')}: treated as **{val:g}** (median of training games)"
                  for name, val in pred["imputed"].items()]
    if warnings:
        lines += ["", "**⚠️ Unusual inputs (prediction is less reliable):**"] + [f"- {w}" for w in warnings]
    return "\n".join(lines)


def errors_md(errors):
    return "## ❌ Please fix the inputs\n" + "\n".join(f"- {e}" for e in errors) + \
           "\n\nNo prediction was made."


def about_md(info, tuned_key):
    t, d = info["test_results"][tuned_key], info["test_results"]["Dummy (baseline)"]
    params = ", ".join(f"{k.replace('model__', '')} = {v}" for k, v in info["best_parameters"].items())
    return f"""
## About the model
- **Task:** binary classification: *Popular* (≥ {info['positive_review_threshold']:.0%} positive reviews) vs *Not popular*,
  for games with at least {info['minimum_reviews']} reviews.
- **Model:** {info['model']} inside a scikit-learn Pipeline (median imputation + scaling for numbers,
  binary bag-of-labels for genres/features/tags). Tuned with GridSearchCV: {params}
  (best CV F1 {info['best_cv_f1']:.3f}).
- **Main metric:** F1 of the Popular class (balances missed Popular games and false alarms).
- **Data split:** {info['training_rows']:,} training / {info['testing_rows']:,} test games (stratified 80/20, seed {info['random_seed']}).
  The test set was used once, in the notebook.
- **Hold-out test result:** F1 **{t['F1']:.3f}** vs Dummy baseline {d['F1']:.3f}
  (gain {t['F1'] - d['F1']:+.3f}); accuracy {t['Accuracy']:.3f} vs {d['Accuracy']:.3f}.
- The model is **frozen**: it does not learn from inputs on this site and is not updated automatically.
"""


def data_md(info, stats):
    f = info["fairness_results"]
    groups = " and ".join(f"{g}: F1 {v['F1']:.3f} on {int(v['n games']):,} test games" for g, v in f.items())
    return f"""
## Data source
- **Dataset:** [{info['dataset_source']}]({info['dataset_url']}) (Kaggle), version {info['dataset_version']} (as recorded by the notebook export; not independently re-verified).
  {info['raw_rows']:,} raw rows → {info['cleaned_rows']:,} games after cleaning and keeping games with ≥ {info['minimum_reviews']} reviews.
- **Licence:** {LICENCE_STATUS}
- **Use:** {EDUCATIONAL_NOTE}
- Charts on this site use aggregate statistics computed from the cleaned data ({stats['n_games']:,} games).
  The dataset itself is not published here.

## Fairness check
{groups}. The model works noticeably less well for free games, so treat results for free games with extra caution.

## Potential temporal leakage
Some inputs were recorded when the data was collected, **after** many games were released:
- **DLC count and achievements** can grow after launch, especially for successful games.
- **Tags** (part of the labels) are partly voted by players after release. Some store features
  (e.g. *Steam Trading Cards*) may only be added after launch.
- **Price** is the price at collection time, which may differ from the launch price.
- **Release year:** training data ends in {stats['numeric_ranges']['release_year']['max']:g}, and keeping only games with ≥ {info['minimum_reviews']} reviews
  favours recent games that already succeeded.

For these reasons the tool is a **benchmark against released games**, not a validated pre-release forecaster.

## Limitations
- Only store-page metadata is used. Quality, marketing, developer reputation and content are invisible to the model.
- "Popular" is defined by an 80% positive-review threshold; a different threshold would change every result.
- Number of languages was derived by counting entries in a text field, and a few values look noisy.
- No user inputs are stored: there is no database, login or logging of what you type.

*Not affiliated with or endorsed by Valve Corporation. Steam is a trademark of Valve Corporation.*
"""


# ---------------------------------------------------------------------------------------------
# Model & Methodology section (new website). Facts that exist only in the notebook's code or
# markdown (not in model_info.json) are written here WITH their notebook source, and
# tests/test_method_content.py checks them against the notebook when it is available locally.
# Results (scores) are never written here; they come from model_info.json / evaluation_extras.json.
# ---------------------------------------------------------------------------------------------
METHOD = {
    "targets": {
        "f1_min": 0.65,
        "gain_over_dummy_min": 0.10,
        "source": "Notebook cell 0: 'Targets (not results): F1 ≥ 0.65 and at least +0.10 over the Dummy baseline.'",
    },
    "cv": {
        "folds": 5,
        "subsample_rows": 10000,
        "source": "Notebook cells 2, 14: CV_ROWS = 10000; StratifiedKFold(n_splits=5, shuffle=True, random_state=42)",
        "note": "Cross-validation and tuning used a stratified 10,000-row subsample of the training set "
                "to keep run time manageable; the tuned model was then refit on the full training set.",
    },
    "candidates": [
        {"name": "Dummy (baseline)", "setup": "DummyClassifier(strategy='stratified'): random guesses in class proportions"},
        {"name": "Logistic Regression", "setup": "LogisticRegression(max_iter=1000)"},
        {"name": "Random Forest", "setup": "RandomForestClassifier(n_estimators=100, max_depth=12, min_samples_leaf=10)"},
        {"name": "Gradient Boosting", "setup": "HistGradientBoostingClassifier(max_iter=100, learning_rate=0.1)"},
    ],
    "tuning_grid": {
        "model__max_depth": [8, 12],
        "model__min_samples_leaf": [5, 20],
        "source": "Notebook cell 16: GridSearchCV grid for Random Forest, scoring='f1'",
    },
    "target_definition": "Popular = at least 80% of a game's Steam user reviews are positive, among games with at "
                         "least 30 reviews. Only this yes/no label is used; review ratios are not shown on this site.",
    "leakage": [
        {"columns": "Positive, Negative", "decision": "Removed", "reason": "They define the target."},
        {"columns": "User score, Score rank, Reviews, Recommendations", "decision": "Removed",
         "reason": "Created by players after release; carry the same information as the target."},
        {"columns": "Estimated owners, Peak CCU, playtime (4 columns)", "decision": "Removed",
         "reason": "Sales and play statistics only exist after launch."},
        {"columns": "Metacritic score, Metacritic URL", "decision": "Removed",
         "reason": "Critic scores appear around release and are missing for most games."},
        {"columns": "Discount", "decision": "Removed", "reason": "Sale state when the data was collected."},
        {"columns": "AppID, Name, URLs, images, e-mail, notes, media, descriptions", "decision": "Removed",
         "reason": "Identifiers, links, media or free text (AppID also reveals release order)."},
        {"columns": "Developers, Publishers", "decision": "Removed",
         "reason": "Known at launch but thousands of values; encoding them safely is future work."},
        {"columns": "Price, Required age, DLC count, Achievements, Languages, Platforms, Release date",
         "decision": "Kept", "reason": "Set by the developer, but recorded at collection time (see temporal risks)."},
        {"columns": "Genres, Categories, Tags", "decision": "Kept",
         "reason": "Chosen on the store page; Tags are partly voted by players after release."},
    ],
    "leakage_source": "Notebook cell 10 (leakage check table)",
    # kind: "confirmed" = documented in the notebook or measured; "possible" = plausible explanation, not tested.
    "temporal_risks": [
        {"kind": "confirmed", "text": "Price, DLC count and achievements are the values when the data was collected, "
                                      "not at launch (noted in the notebook's leakage check)."},
        {"kind": "possible", "text": "DLC count and achievements can grow after a successful launch, so they may partly "
                                     "reflect success rather than anticipate it."},
        {"kind": "confirmed", "text": "Tags are partly voted by players after release (noted in the notebook)."},
        {"kind": "possible", "text": "Some store features (e.g. Steam Trading Cards) may only be added after launch; "
                                     "not verified for this dataset."},
        {"kind": "confirmed", "text": "Only games with at least 30 reviews were kept, and release year is the strongest "
                                      "single input by impurity importance (measured)."},
        {"kind": "possible", "text": "The review filter may favour recent games that already did well. This could partly "
                                     "explain higher Popular shares in recent years and the importance of release year. Not tested."},
    ],
    "privacy": [
        "The dataset contains game metadata only; names, IDs, e-mails and URLs were removed before modelling.",
        "The website stores nothing you type: no database, no login, no cookies, no analytics, and the app keeps no request logs. "
        "The hosting platform may keep standard technical request logs (such as IP address and time).",
        "All fonts and scripts are served from this site; the browser makes no third-party requests.",
        "The cleaned dataset itself is not published here; charts use aggregate counts only.",
    ],
    "limitations": [
        "Benchmark against released games, not a validated pre-release forecast (temporal leakage risk).",
        "Predicts positive player reception only: not sales, revenue, player numbers or commercial success.",
        "The score is an uncalibrated probability estimate (the average of the trees' Popular estimates), not a calibrated probability of real-world success.",
        "Lower F1 for free games than for paid games: treat free-game results with extra caution.",
        "Only store metadata is used: quality, marketing and developer reputation are invisible to the model.",
        "The 80% threshold is a choice; a different threshold would change every result.",
        "The model is frozen: it does not learn from inputs and is not updated automatically.",
    ],
}


def pipeline_summary(service):
    """Describe the fitted pipeline by reading the loaded model object (no hand-typed settings)."""
    prep = service.pipeline.named_steps["prep"]
    num = prep.named_transformers_["num"]
    vec = prep.named_transformers_["labels"]
    rf = service.model
    return {
        "numeric_features": list(num.feature_names_in_),
        "imputer": num.named_steps["impute"].strategy,
        "scaler": type(num.named_steps["scale"]).__name__,
        "label_encoder": type(vec).__name__,
        "label_vocabulary_size": len(vec.vocabulary_),
        "label_binary": bool(vec.binary),
        "model": type(rf).__name__,
        "n_estimators": int(rf.n_estimators),
        "max_depth": rf.max_depth,
        "min_samples_leaf": rf.min_samples_leaf,
        "random_state": rf.random_state,
        "model_input_width": int(rf.n_features_in_),
    }
