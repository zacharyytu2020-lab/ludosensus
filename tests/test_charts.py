"""Charts plot exactly the numbers they are given (from the model, model_info.json or the stats file)."""
import numpy as np
import pandas as pd
import plotly.graph_objects as go
import pytest

from src import charts, content
from src.model_service import BASELINE_KEY


def test_price_grid_contains_user_price():
    assert 12.345 in charts.price_grid(12.345)
    assert charts.price_grid(9.99) == sorted(set(charts.price_grid(9.99)))


def test_sensitivity_chart_is_labelled_as_model_sensitivity():
    fig = charts.price_sensitivity_figure([0, 5, 10], [0.4, 0.5, 0.6], 5, 0.5, 29.99)
    assert isinstance(fig, go.Figure)
    assert "sensitivity" in fig.layout.title.text.lower() and "held fixed" in fig.layout.title.text
    assert list(fig.data[0].y) == [0.4, 0.5, 0.6]
    assert list(fig.data[1].x) == [5] and list(fig.data[1].y) == [0.5]
    assert "uncalibrated" in fig.layout.yaxis.title.text.lower()


def test_bucket_chart_uses_stats_and_highlights_user_bucket(service):
    by_bucket = service.stats["by_price_bucket"]
    fig = charts.price_bucket_figure(by_bucket, "$5-10", service.stats["popular_share"])
    bar = fig.data[0]
    assert list(bar.y) == [b["popular_share"] for b in by_bucket]
    assert list(bar.customdata) == [b["n_games"] for b in by_bucket]
    highlighted = [x for x, c in zip(bar.x, bar.marker.color) if c == charts.ORANGE]
    assert highlighted == ["$5-10"]


@pytest.mark.parametrize("price", [0, 0.01, 4.99, 5, 5.01, 10, 19.99, 20, 39.99, 40, 40.01, 299.9, 999])
def test_bucket_rule_matches_pandas_cut_used_in_notebook(service, price):
    b = service.stats["price_buckets"]
    expected = str(pd.cut([price], b["bins"], labels=b["labels"])[0])
    assert content.bucket_for(price, b["bins"], b["labels"]) == expected


def test_model_info_charts_show_json_values(service):
    fig = charts.test_metrics_figure(service.test_results, service.tuned_test_key, BASELINE_KEY)
    for trace in fig.data:
        assert list(trace.y) == [service.test_results[trace.name][m] for m in trace.x]
    cv = charts.cv_figure(service.cv_results)
    assert {y: x for x, y in zip(cv.data[0].x, cv.data[0].y)} == \
           {k: v["F1"] for k, v in service.cv_results.items()}
    fair = charts.fairness_figure(service.fairness_results)
    assert list(fair.data[0].y) == [v["F1"] for v in service.fairness_results.values()]


def test_charts_serialise_to_json(service):
    # Gradio sends Plotly figures to the browser as JSON; this must not fail.
    for fig in [charts.cv_figure(service.cv_results), charts.fairness_figure(service.fairness_results)]:
        assert fig.to_json()
