"""Reproducible Python research companion mirroring Zero & Chaos AI & Validation Lab.
Trains an MLP on Riemann-von Mangoldt zero residuals, runs Isolation Forest
on spacing anomalies, and fits K-Means clustering across GUE vs Poisson vs Zeta.
"""

import json
import math
from dataclasses import dataclass
from typing import List, Dict, Any

try:
    import numpy as np
    from sklearn.neural_network import MLPRegressor
    from sklearn.ensemble import IsolationForest
    from sklearn.cluster import KMeans
    from sklearn.preprocessing import StandardScaler
except ImportError as exc:
    raise SystemExit(
        f"Install research dependencies with: pip install numpy scikit-learn ({exc})"
    )


def riemann_von_mangoldt_count(t: float) -> float:
    if t <= 0:
        return 0.0
    u = t / (2.0 * math.pi)
    return u * (math.log(max(1e-9, u)) - 1.0) + 7.0 / 8.0


def invert_smooth_zero(target_n: float) -> float:
    t = max(10.0, 2.0 * math.pi * max(2.0, target_n))
    for _ in range(14):
        f = riemann_von_mangoldt_count(t) - target_n
        df = max(0.05, math.log(t / (2.0 * math.pi)) / (2.0 * math.pi))
        step = f / df
        t = max(8.0, t - step)
        if abs(step) < 1e-9:
            break
    return t


@dataclass
class ResearchSummary:
    mlp_test_rmse: float
    smooth_test_rmse: float
    anomaly_count: int
    kmeans_gue_purity: float


def run_research_pipeline(gammas: List[float], seed: int = 2025) -> Dict[str, Any]:
    if len(gammas) < 30:
        raise ValueError("Provide at least 30 zero heights for training.")

    arr = np.asarray(sorted(gammas), dtype=np.float64)
    base_n = round(riemann_von_mangoldt_count(float(arr[0])) * 2.0) / 2.0
    smooth = np.array([invert_smooth_zero(base_n + i) for i in range(len(arr))])
    deltas = arr - smooth
    span = max(1.0, float(arr[-1] - arr[0]))

    X_list, y_list = [], []
    for i in range(2, len(arr)):
        pos = (arr[i] - arr[0]) / span
        ln_g = math.log(arr[i])
        X_list.append([
            deltas[i - 1],
            deltas[i - 2],
            math.sin(2.0 * ln_g),
            math.cos(2.0 * ln_g),
            math.sin(2.0 * math.pi * pos),
            pos - 0.5,
        ])
        y_list.append(deltas[i])

    X = np.asarray(X_list, dtype=np.float64)
    y = np.asarray(y_list, dtype=np.float64)
    split = int(0.8 * len(X))

    mlp = MLPRegressor(hidden_layer_sizes=(16, 8), activation="tanh", max_iter=400, random_state=seed)
    mlp.fit(X[:split], y[:split])
    pred_test = mlp.predict(X[split:])
    mlp_rmse = float(np.sqrt(np.mean((pred_test - y[split:]) ** 2)))
    smooth_rmse = float(np.sqrt(np.mean(y[split:] ** 2)))

    unfolded = np.array([riemann_von_mangoldt_count(float(g)) for g in arr])
    gaps = np.diff(unfolded)
    gaps = gaps / np.mean(gaps)
    iso_feats = np.column_stack([
        gaps,
        np.roll(gaps, 1) - gaps,
    ])
    iso = IsolationForest(n_estimators=100, contamination=0.06, random_state=seed)
    preds = iso.fit_predict(iso_feats)
    anomaly_count = int(np.sum(preds == -1))

    # Compare synthetic GUE & Poisson windows via K-Means
    rng = np.random.default_rng(seed)
    windows, sources = [], []
    for _ in range(20):
        a = rng.normal(size=(26, 26)) + 1j * rng.normal(size=(26, 26))
        h = (a + a.conj().T) / math.sqrt(4.0 * 26.0)
        eigs = np.linalg.eigvalsh(h)[2:-2]
        sp = np.diff(eigs)
        sp /= np.mean(sp)
        ratios = np.minimum(sp[:-1], sp[1:]) / np.maximum(sp[:-1], sp[1:])
        windows.append([float(np.mean(sp < 0.35)), float(np.std(sp)), float(np.mean(ratios))])
        sources.append("gue")

    for _ in range(20):
        sp = rng.exponential(scale=1.0, size=22)
        ratios = np.minimum(sp[:-1], sp[1:]) / np.maximum(sp[:-1], sp[1:])
        windows.append([float(np.mean(sp < 0.35)), float(np.std(sp)), float(np.mean(ratios))])
        sources.append("poisson")

    scaled = StandardScaler().fit_transform(np.asarray(windows))
    km = KMeans(n_clusters=2, n_init=10, random_state=seed).fit(scaled)
    gue_c = int(round(np.mean(km.labels_[:20])))
    purity = float(
        (np.sum(km.labels_[:20] == gue_c) + np.sum(km.labels_[20:] != gue_c)) / len(km.labels_)
    )

    summary = ResearchSummary(
        mlp_test_rmse=mlp_rmse,
        smooth_test_rmse=smooth_rmse,
        anomaly_count=anomaly_count,
        kmeans_gue_purity=purity,
    )
    return summary.__dict__


if __name__ == "__main__":
    print(json.dumps({"status": "ready", "note": "Pass hunted gamma array to run_research_pipeline(gammas)"}))