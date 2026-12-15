# ZETA-LAB ML Research Companion

Standalone Python research script mirroring the browser TypeScript ML validation algorithms in `src/math/aiValidation.ts`.

## Models Included
1. **Residual MLP (`MLPRegressor`)**: Learns local deviations around the smooth Riemann-von Mangoldt asymptotic height.
2. **Spacing Anomaly Detector (`IsolationForest`)**: Flags unusually tight Lehmer-like pairs and wide spectral voids.
3. **Quantum Chaos Clustering (`KMeans`)**: Unsupervised clustering of GUE random matrices, Poisson levels, and Riemann zero windows.

## Setup (Optional Offline Research)

    python -m pip install numpy scikit-learn
    python ml-research/train_zeta_models.py