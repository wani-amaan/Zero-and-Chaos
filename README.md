# Zero & Chaos (`ZETA-LAB`)

[![Live Observatory](https://img.shields.io/badge/Live_Demo-Render-059669?style=for-the-badge&logo=render&logoColor=white)](https://zero-and-chaos.onrender.com)
[![React 18](https://img.shields.io/badge/React-18-2563EB?style=for-the-badge&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-1D4ED8?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![WebGL2](https://img.shields.io/badge/WebGL2-GLSL_300_es-0D9488?style=for-the-badge&logo=webgl&logoColor=white)](https://registry.khronos.org/webgl/specs/latest/2.0/)
[![Express](https://img.shields.io/badge/Express-v5_API-0F172A?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com)
[![Docker](https://img.shields.io/badge/Docker-Ready-0284C7?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com)

An interactive full-stack mathematical observatory exploring the **Riemann Zeta function $\zeta(s)$**, critical-line zeros, the **Explicit Formula** prime-wave duality, **Quantum Chaos & GUE Random Matrix Theory**, and **ML Validation** — computed dynamically from first principles with zero hardcoded mathematical constants or zeros.

**Live Website:** [https://zero-and-chaos.onrender.com](https://zero-and-chaos.onrender.com)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/wani-amaan/Zero-and-Chaos)

---

## Core Laboratories

1. **Critical Strip Observatory (`3D Surface | 2D Plane` + Hardy $Z(t)$ + Anomaly Inspector):**
   - **3D WebGL2 Landscape:** Adaptive finite-element mesh concentrating triangles around $\sigma = \frac{1}{2}$ and live hunted zeros, with full 360° orbit, pinch-zoom, and derivative surface normals.
   - **2D Domain Coloring:** Real-time WebGL2 phase-wheel (`hsl(arg ζ)`) + magnitude contours across $\mathbb{C}$, highlighting non-trivial zeros (winding $+1$), trivial zeros ($s = -2k$), and the simple pole at $s = 1$.
   - **Hybrid Zero Hunting:** Routes searches up to `span = 400` in browser Web Workers and spans up to `10,000` (height `t ≤ 100,000`) through the Express API (`POST /api/hunt`) using Hardy $Z(t)$, Brent root-finding, and closed-contour winding verification.

2. **Prime Wave & Break-RH Lab (`ψ_K(x) Wave | Error & Break-RH | Prime → Zeros`):**
   - Dynamically sieves primes (`sievePrimes`) and reconstructs Chebyshev's $\psi(x)$ directly from hunted Riemann zeros with optional Lanczos Gibbs-smoothing.
   - **Counterfactual Break-RH Simulator:** Perturbs a zero off $\operatorname{Re}(s) = 0.5$ to demonstrate hypothetical $O(x^\beta)$ prime-error instability vs. von Koch's $O(\sqrt{x}\ln^2 x)$ bound.
   - **Prime → Zeros Fourier Spectrum:** Computes $S(\omega)$ solely from Sieve prime powers to reveal spectral resonance peaks emerging at Riemann zero heights $\gamma_k$.
   - **Web Audio Harmonic Synth:** Synthesizes zero frequencies in real time with dynamic compression and Break-RH harmonic distortion.

3. **Quantum Chaos & GUE Lab (`Spacing P(s) | Pair R₂(u) | Spectrum`):**
   - Generates live complex Hermitian **GUE random matrices** via Box–Muller sampling and diagonalizes them with a pure TypeScript **complex Hermitian Jacobi eigenvalue solver**.
   - Unfolds GUE eigenvalues (Wigner semicircle CDF) and Riemann zeros (Riemann–von Mangoldt $\bar{N}(T)$) to compare empirical $P(s)$ and Montgomery–Odlyzko pair correlation $R_2(u) = 1 - (\frac{\sin \pi u}{\pi u})^2$ against uncorrelated Poisson statistics.

4. **AI Intelligence & Validation Lab (`MLP Predictor | Anomaly Forest | Chaos K-Means`):**
   - **Residual Adam MLP:** Learns zero-height corrections using lag residuals + prime-phase harmonics on an 80/20 split, then strictly verifies held-out guesses against **Hardy $Z(t)$ + Brent root-finding** (`|ζ(½+iγ)| < 5e-5`).
   - **Isolation Forest:** Scores every consecutive zero spacing across 3D local features to flag compressed Lehmer-like near-misses and wide voids.
   - **Unsupervised K-Means:** Clusters spectral windows by Oganesyan–Huse spacing ratio $\langle \tilde{r} \rangle$, variance, and lag-1 correlation across GUE matrices, Poisson levels, and Riemann zeros.
   - Includes a standalone scikit-learn/NumPy research companion in `ml-research/`.

---

## Mathematical & Shader Architecture

| Region | CPU / Node Engine (`float64`) | WebGL2 GPU Shader (`float32`) |
| --- | --- | --- |
| $\sigma < 0$ | Log-space functional equation reflection with overflow-safe Lanczos $\ln\Gamma(s)$ | Asymptotic `clogSinGPU` + Stirling $\ln\Gamma$ reflection (continuous across $\sigma = 0$) |
| $\sigma \ge 0,\; \lvert t \rvert \le 8\text{–}14$ | Exact Borwein alternating acceleration ($n = 16$) | Real-time Borwein complex polynomial summation |
| $\sigma \ge 0,\; 14 < \lvert t \rvert < 400$ | High-precision Borwein / Hardy $Z(t)$ + Brent root-finding + closed-contour winding | Smooth blended Dirichlet / Approximate Functional Equation |
| Critical Line $\lvert t \rvert \ge 400$ | Riemann–Siegel main sum + $C_0$ and $C_1$ correction terms | Approximate Functional Equation $\sum n^{-s} + \chi(s)\sum n^{-(1-s)}$ |

---

## Project Structure

    Zero-and-Chaos/
    ├── server.ts                      # Express v5 API (/api/health, /api/hunt, /api/hardy-curve) + Vite/SPA host
    ├── Dockerfile                     # Multi-stage production container (Vite dist + esbuild server)
    ├── docker-compose.yml             # Local containerized stack on port 3000
    ├── render.yaml                    # Render Blueprint deployment config
    ├── ml-research/
    │   ├── train_zeta_models.py       # Offline Python NumPy/scikit-learn companion pipeline
    │   └── README.md
    ├── scripts/
    │   ├── verify-audit.ts            # Core Zeta, winding, Gram, mesh, and high-t [10000,10025] checks
    │   ├── verify-checkpoint3.ts      # Sieve, explicit formula convergence, Break-RH, Fourier peaks
    │   ├── verify-checkpoint4.ts      # Hermitian Jacobi residual, GUE unfolding, Riemann P(s) & R2(u)
    │   └── verify-checkpoint5.ts      # Adam MLP + Brent verification, Isolation Forest, K-Means purity
    └── src/
        ├── App.tsx                    # Top-level 4-lab observatory layout
        ├── audio/zetaSynth.ts         # Web Audio API harmonic synthesizer with compressor
        ├── store/useZetaStore.ts      # Zustand state + hybrid Worker / Express routing
        ├── utils/devicePerf.ts        # Cross-device adaptive DPR & touch performance tuning
        ├── math/
        │   ├── zetaCore.ts            # Complex Zeta, Hardy Z, Brent root-finding, contour winding, Gram scan
        │   ├── zetaShader.ts          # GLSL ES 3.00 shaders (3D adaptive surface & 2D domain coloring)
        │   ├── explicitFormula.ts     # Dynamic prime sieve, Chebyshev psi(x), explicit wave, Fourier S(w)
        │   ├── quantumChaos.ts        # Complex Hermitian Jacobi solver, GUE/Wigner unfolding, R2(u)
        │   ├── aiValidation.ts        # Adam MLP + Brent verifier, Isolation Forest, K-Means classifier
        │   └── explanationEngine.ts   # Dynamic domain/zero context explanations
        ├── workers/mathWorker.ts      # Background Web Worker for zero hunting & Hardy Z curves
        └── components/
            ├── FormulaHeader.tsx      # Navigation tabs, hunt controls & Theorem/Conjecture badge
            ├── ZetaLandscape3D.tsx    # Interactive 3D WebGL2 surface (mouse + touch orbit/pinch)
            ├── ZetaDomain2D.tsx       # Interactive 2D phase-colored complex plane (mouse + touch)
            ├── HardyWaveformCanvas.tsx# Windowed Hardy Z(t) trace synced with selected zero
            ├── AnomalyInspector.tsx   # Paginated zero catalog, Lehmer/Gram diagnostics & precision
            ├── PrimeWaveLab.tsx       # Explicit formula wave, Break-RH simulator & audio synth UI
            ├── QuantumChaosLab.tsx    # GUE spacing P(s), Montgomery R2(u), Wigner semicircle & ladders
            ├── AILab.tsx              # MLP loss + verification table, Anomaly Forest, K-Means plot
            └── TheoryReferencePanel.tsx

---

## Local Development

    npm install
    npm run dev

Runs both the Express API and Vite frontend together on `http://localhost:3000`.

---

## Verification & Mathematical Audits

Run TypeScript validation, production build, and all 4 automated mathematical test suites:

    npx tsc --noEmit
    npm run build
    npx tsx scripts/verify-audit.ts
    npx tsx scripts/verify-checkpoint3.ts
    npx tsx scripts/verify-checkpoint4.ts
    npx tsx scripts/verify-checkpoint5.ts

---

## Docker & Render Deployment

    docker compose up --build

- `GET /api/health` — Server readiness check
- `POST /api/hunt` — Compute zeros, Gram points, and Lehmer candidates for `[tMin, tMax]` (span up to `10,000`, `t ≤ 100,000`)
- `POST /api/hardy-curve` — Sample Hardy $Z(t)$ curve values over a window