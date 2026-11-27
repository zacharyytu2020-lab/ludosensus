"""Plotly chart builders. Every number plotted is passed in: from the model, model_info.json
or reference_stats.json. Nothing is hard-coded."""
import plotly.graph_objects as go

BLUE, GREY, ORANGE, RED = "#2563eb", "#94a3b8", "#ea580c", "#dc2626"
BASE_PRICES = [0, 0.99, 1.99, 2.99, 4.99, 7.99, 9.99, 14.99, 19.99, 24.99, 29.99, 39.99, 49.99, 59.99]


def _layout(fig, title, ytitle, xtitle):
    fig.update_layout(title=dict(text=title, font=dict(size=15)), template="plotly_white",
                      margin=dict(l=50, r=20, t=60, b=50), height=360,
                      xaxis_title=xtitle, yaxis_title=ytitle,
                      legend=dict(orientation="h", y=-0.25), hovermode="x unified")
    return fig


def price_grid(user_price):
    return sorted(set(BASE_PRICES) | {float(user_price)})


def price_sensitivity_figure(prices, scores, user_price, user_score, p99_price):
    fig = go.Figure()
    fig.add_vrect(x0=p99_price, x1=max(prices), fillcolor=GREY, opacity=0.15, line_width=0,
                  annotation_text="Few training games", annotation_position="top left")
    fig.add_trace(go.Scatter(x=prices, y=scores, mode="lines+markers", name="Model score at this price",
                             line=dict(color=BLUE), hovertemplate="$%{x:.2f}: %{y:.2f}<extra></extra>"))
    fig.add_trace(go.Scatter(x=[user_price], y=[user_score], mode="markers", name="Your input",
                             marker=dict(color=ORANGE, size=13, symbol="diamond"),
                             hovertemplate="Your price $%{x:.2f}: %{y:.2f}<extra></extra>"))
    fig.add_hline(y=0.5, line_dash="dash", line_color=RED,
                  annotation_text="0.5 = Popular / Not popular cut-off", annotation_position="bottom right")
    fig.update_yaxes(range=[0, 1])
    return _layout(fig, "Model sensitivity to price (other inputs held fixed)",
                   "Model score (uncalibrated)", "Store price in dataset (USD)")


def price_bucket_figure(by_bucket, user_bucket, overall_share):
    names = [b["bucket"] for b in by_bucket]
    colors = [ORANGE if n == user_bucket else BLUE for n in names]
    fig = go.Figure(go.Bar(
        x=names, y=[b["popular_share"] for b in by_bucket], marker_color=colors,
        customdata=[b["n_games"] for b in by_bucket],
        text=[f"{b['popular_share']:.0%}" for b in by_bucket], textposition="outside",
        hovertemplate="%{x}: %{y:.1%} Popular (%{customdata:,} games)<extra></extra>"))
    fig.add_hline(y=overall_share, line_dash="dot", line_color=GREY,
                  annotation_text=f"All games: {overall_share:.0%}", annotation_position="top left")
    fig.update_yaxes(range=[0, 1], tickformat=".0%")
    fig.update_layout(hovermode="closest")
    return _layout(fig, "Historical share of Popular games by price (your bucket highlighted)",
                   "Share rated Popular", "Price bucket")


def test_metrics_figure(test_results, tuned_key, baseline_key):
    metrics = ["F1", "Precision", "Recall", "Accuracy"]
    fig = go.Figure()
    for key, color in [(baseline_key, GREY), (tuned_key, BLUE)]:
        vals = [test_results[key][m] for m in metrics]
        fig.add_trace(go.Bar(name=key, x=metrics, y=vals, marker_color=color,
                             text=[f"{v:.3f}" for v in vals], textposition="outside"))
    fig.update_yaxes(range=[0, 1])
    fig.update_layout(barmode="group", hovermode="closest")
    return _layout(fig, "Hold-out test set: tuned model vs Dummy baseline", "Score", "Metric")


def cv_figure(cv_results):
    names = sorted(cv_results, key=lambda k: cv_results[k]["F1"])
    fig = go.Figure(go.Bar(
        x=[cv_results[n]["F1"] for n in names], y=names, orientation="h",
        error_x=dict(type="data", array=[cv_results[n]["F1 std"] for n in names]),
        marker_color=[GREY if "Dummy" in n else BLUE for n in names],
        text=[f"{cv_results[n]['F1']:.3f}" for n in names], textposition="inside",
        hovertemplate="%{y}: F1 %{x:.3f}<extra></extra>"))
    fig.update_xaxes(range=[0, 1])
    fig.update_layout(hovermode="closest")
    return _layout(fig, "5-fold cross-validation F1 (mean ± std)", "", "F1 of the Popular class")


def permutation_importance_figure(perm, display_names):
    rows = sorted(perm["features"], key=lambda r: r["mean_f1_drop"])
    fig = go.Figure(go.Bar(
        x=[r["mean_f1_drop"] for r in rows], y=[display_names.get(r["feature"], r["feature"]) for r in rows],
        orientation="h", marker_color=BLUE, error_x=dict(type="data", array=[r["std"] for r in rows]),
        hovertemplate="%{y}: F1 drops by %{x:.3f} when shuffled<extra></extra>"))
    fig.update_layout(hovermode="closest", height=400)
    return _layout(fig, "What the model relies on: permutation importance (training data)",
                   "", "Drop in F1 when the input is shuffled (higher = relied on more)")


def mdi_importance_figure(mdi, display_names, top=15):
    rows = mdi["features"][:top][::-1]
    fig = go.Figure(go.Bar(
        x=[r["importance"] for r in rows],
        y=[display_names.get(r["feature"], f"Label: {r['feature']}") for r in rows], orientation="h",
        marker_color=[ORANGE if r["kind"] == "label" else BLUE for r in rows],
        hovertemplate="%{y}: %{x:.3f}<extra></extra>"))
    fig.update_layout(hovermode="closest", height=460)
    return _layout(fig, f"Top {top} individual inputs: impurity importance (orange = label)",
                   "", "Share of the forest's total impurity reduction")


def fairness_figure(fairness):
    groups = list(fairness)
    fig = go.Figure(go.Bar(
        x=groups, y=[fairness[g]["F1"] for g in groups], marker_color=[ORANGE, BLUE][:len(groups)],
        customdata=[int(fairness[g]["n games"]) for g in groups],
        text=[f"F1 {fairness[g]['F1']:.3f}<br>n = {int(fairness[g]['n games']):,}" for g in groups],
        textposition="outside", hovertemplate="%{x}: F1 %{y:.3f} (%{customdata:,} test games)<extra></extra>"))
    fig.update_yaxes(range=[0, 1])
    fig.update_layout(hovermode="closest")
    return _layout(fig, "Fairness check: test F1 for free vs paid games", "F1 of the Popular class", "Group")
