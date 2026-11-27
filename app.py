"""LudoSensus (temporary name): Gradio website for the ICT336 Group Phoenix model.

Run locally:   .venv/bin/python app.py      then open http://127.0.0.1:7860

Privacy: no database, no login, no logging of inputs, no flagging, Gradio analytics off.
Inputs exist only in memory for the duration of one prediction.
"""
import os

os.environ["GRADIO_ANALYTICS_ENABLED"] = "False"   # must be set before importing gradio

import gradio as gr  # noqa: E402

from src import charts, content  # noqa: E402
from src.labels import group_vocabulary  # noqa: E402
from src.model_service import BASELINE_KEY, ModelService  # noqa: E402
from src.validation import validate  # noqa: E402

service = ModelService()
stats = service.stats
GROUPS = group_vocabulary(service.vocabulary)
RANGES = stats["numeric_ranges"]


def run_prediction(price, release_year, required_age, dlc_count, achievements, n_languages,
                   windows, mac, linux, genres, store_features, tags):
    """Validate -> predict -> build result text and two charts. Nothing is saved."""
    raw = {"price": price, "release_year": release_year, "required_age": required_age,
           "dlc_count": dlc_count, "achievements": achievements, "n_languages": n_languages,
           "windows": windows, "mac": mac, "linux": linux,
           "labels": list(genres or []) + list(store_features or []) + list(tags or [])}
    check = validate(raw, service.vocabulary, RANGES)
    if not check.ok:
        return content.errors_md(check.errors), None, None
    try:
        pred = service.predict(check.values)
        prices = charts.price_grid(check.values["price"])
        scores = service.price_sensitivity(check.values, prices)
    except Exception:  # never show a stack trace to users
        return "## ❌ Something went wrong while predicting. Please check the inputs and try again.", None, None

    text = content.result_md(pred, service.n_trees, check.warnings, stats["popular_share"])
    sens = charts.price_sensitivity_figure(prices, scores, check.values["price"], pred["score"],
                                           RANGES["price"]["p99"])
    bucket = content.bucket_for(check.values["price"], stats["price_buckets"]["bins"],
                                stats["price_buckets"]["labels"])
    hist = charts.price_bucket_figure(stats["by_price_bucket"], bucket, stats["popular_share"])
    return text, sens, hist


def build_demo(back_href=None):
    """back_href: when mounted inside the LudoSensus site, a link back to it (None when run standalone)."""
    with gr.Blocks(title=f"{content.SITE_NAME} · Game reception benchmark", analytics_enabled=False) as demo:
        if back_href:
            gr.HTML(f'<a href="{back_href}" style="display:inline-block;margin:4px 0 8px;padding:8px 14px;border:1px solid #FF7835;border-radius:3px;color:#FF7835;font-weight:600;text-decoration:none">← Back to LudoSensus</a>')
        gr.Markdown(content.header_md())

        with gr.Tab("Predict"):
            with gr.Row():
                with gr.Column(scale=1, min_width=320):
                    gr.Markdown("### 1. Game profile")
                    price = gr.Number(label="Store price in dataset (USD)", value=9.99,
                                      info=content.FIELD_HELP["price"])
                    release_year = gr.Number(label="Release year", value=2024, precision=0,
                                             info=content.FIELD_HELP["release_year"])
                    required_age = gr.Dropdown(label="Minimum age rating", choices=stats["required_age_values"],
                                               value=0, info=content.FIELD_HELP["required_age"])
                    dlc_count = gr.Number(label="Number of DLCs (optional)", value=None, precision=0,
                                          info=content.FIELD_HELP["dlc_count"])
                    achievements = gr.Number(label="Number of Steam achievements (optional)", value=None,
                                             precision=0, info=content.FIELD_HELP["achievements"])
                    n_languages = gr.Number(label="Number of supported languages", value=1, precision=0,
                                            info=content.FIELD_HELP["n_languages"])
                    gr.Markdown("**Platforms** (select at least one)")
                    with gr.Row():
                        windows = gr.Checkbox(label="Windows", value=True)
                        mac = gr.Checkbox(label="macOS", value=False)
                        linux = gr.Checkbox(label="Linux", value=False)

                    gr.Markdown("### 2. Genres, store features and tags\n"
                                "Choose everything that applies. Groups are only for readability: the model treats "
                                "each label separately, and near-duplicates (e.g. *Free To Play* genre vs "
                                "*Free to Play* tag) are separate labels in the data.")
                    genres = gr.CheckboxGroup(label="Genres", choices=GROUPS["Genres"])
                    store_features = gr.CheckboxGroup(label="Store features", choices=GROUPS["Store features"])
                    tags = gr.CheckboxGroup(label="Descriptive tags (partly player-voted after release)",
                                            choices=GROUPS["Descriptive tags"])
                    submit = gr.Button("Benchmark this game", variant="primary")

                with gr.Column(scale=1, min_width=320):
                    gr.Markdown("### 3. Result")
                    result = gr.Markdown("Fill in the profile and press **Benchmark this game**.")
                    sens_plot = gr.Plot(label="Model sensitivity to price")
                    gr.Markdown("*The price chart shows how the **model's score** changes if only the price "
                                "changes. It describes the model's behaviour; it is **not** evidence that changing "
                                "the price would cause better player reception.*")
                    hist_plot = gr.Plot(label="Historical context")
                    gr.Markdown("*Historical chart: share of games in the cleaned dataset rated Popular, "
                                "by price bucket. This is a correlation in past data, not a cause.*")

            inputs = [price, release_year, required_age, dlc_count, achievements, n_languages,
                      windows, mac, linux, genres, store_features, tags]
            submit.click(run_prediction, inputs=inputs, outputs=[result, sens_plot, hist_plot])

            gr.Examples(
                label="Fictional example profiles (not real games)",
                examples=[
                    [14.99, 2024, 0, 2, 40, 8, True, True, True,
                     ["Indie", "Action", "Adventure"], ["Single-player", "Steam Achievements", "Steam Cloud",
                                                        "Full controller support"],
                     ["2D", "Pixel Graphics", "Platformer", "Great Soundtrack", "Difficult"]],
                    [0, 2023, 0, None, None, 3, True, False, False,
                     ["Free To Play", "Action"], ["Multi-player", "Online PvP"], ["Shooter", "PvP", "First-Person"]],
                ],
                inputs=inputs, cache_examples=False,
            )

        with gr.Tab("About the model"):
            gr.Markdown(content.about_md(service.info, service.tuned_test_key))
            gr.Plot(charts.test_metrics_figure(service.test_results, service.tuned_test_key, BASELINE_KEY))
            gr.Plot(charts.cv_figure(service.cv_results))
            if service.importance:
                gr.Markdown(content.importance_md(service.importance))
                gr.Plot(charts.permutation_importance_figure(service.importance["permutation"],
                                                             content.FEATURE_NAMES))
                gr.Plot(charts.mdi_importance_figure(service.importance["mdi"], content.FEATURE_NAMES))

        with gr.Tab("Data, fairness and limits"):
            gr.Markdown(content.data_md(service.info, stats))
            gr.Plot(charts.fairness_figure(service.fairness_results))
    return demo


demo = build_demo()

# Privacy-related launch settings (Gradio 6.31 defaults are changed on purpose):
# - run_history=False: Gradio otherwise saves each run's inputs in the visitor's browser
#   and offers saving runs to a Hugging Face bucket. We store no user inputs anywhere.
# - enable_monitoring=False: disables the /monitoring traffic endpoint.
# - show_error=False: never send Python error details to the browser.
LAUNCH_OPTIONS = dict(theme=gr.themes.Soft(), show_error=False, run_history=False,
                      enable_monitoring=False, footer_links=["api", "gradio"])

if __name__ == "__main__":
    demo.launch(**LAUNCH_OPTIONS)
