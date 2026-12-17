# Zero & Chaos (`ZETA-LAB`)

[![Live Observatory](https://img.shields.io/badge/Live_Demo-Render-059669?style=for-the-badge&logo=render&logoColor=white)](https://zero-and-chaos.onrender.com)
[![DeepWiki](https://img.shields.io/badge/DeepWiki-Docs-4F46E5?style=for-the-badge&logo=readthedocs&logoColor=white)](https://deepwiki.com/wani-amaan/Zero-and-Chaos)
[![React 18](https://img.shields.io/badge/React-18-2563EB?style=for-the-badge&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-1D4ED8?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![WebGL2](https://img.shields.io/badge/WebGL2-GLSL_300_es-0D9488?style=for-the-badge&logo=webgl&logoColor=white)](https://registry.khronos.org/webgl/specs/latest/2.0/)
[![Express](https://img.shields.io/badge/Express-v5_API-0F172A?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com)
[![Docker](https://img.shields.io/badge/Docker-Ready-0284C7?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com)

An interactive full-stack mathematical observatory exploring the **Riemann Zeta function** $\zeta(s)$, critical-line zeros, the **Explicit Formula** prime-wave duality, **Quantum Chaos & GUE Random Matrix Theory**, and **ML Validation** — computed dynamically from first principles with zero hardcoded mathematical constants or zeros.

**Live Website:** [https://zero-and-chaos.onrender.com](https://zero-and-chaos.onrender.com)

---

## Observatory Tabs & How They Connect

All five laboratories share the same live TypeScript numerical engine and Zustand store (`useZetaStore`):

> **Pipeline Loop:** **Tab 1** hunts live $\zeta(s)$ zeros $\rightarrow$ **Tab 5** shows those zeros building real primes (`2, 3, 5, 7…`) $\leftrightarrow$ **Tab 2** stress-tests prime error via Break-RH & audio synthesis $\rightarrow$ **Tab 3** compares zero spacings to quantum chaos (GUE) $\rightarrow$ **Tab 4** uses early prime harmonics (`2, 3, 5`) in a causal ML benchmark.

### Tab 1 — Critical Strip Observatory
*File: `ZetaLandscape3D.tsx`, `ZetaDomain2D.tsx`, `HardyWaveformCanvas.tsx`, `AnomalyInspector.tsx`*
* **What it does:** Serves as the live computational engine and complex-plane inspector for $\zeta(\sigma + it)$ across the critical strip $0 < \mathrm{Re}(s) < 1$.
* **3D WebGL2 Landscape:** Renders an adaptive finite-element mesh concentrating triangles along $\sigma = \frac{1}{2}$ and live hunted zeros, with 360° orbit, pinch-zoom, and derivative surface normals.
* **2D Domain Coloring:** Real-time WebGL2 phase-wheel (`hsl(arg ζ)`) and magnitude contours across $\mathbb{C}$, highlighting non-trivial zeros (winding $+1$), trivial zeros ($s = -2k$), and the simple pole at $s = 1$.
* **Hybrid Zero Hunting & Diagnostics:** Routes intervals up to `span <= 400` in browser Web Workers and spans up to `10,000` ($t \le 100{,}000$) via Express (`POST /api/hunt`), locating zeros via Hardy $Z(t)$ + Brent root-finding, verifying closed-contour winding, and surfacing runtime reliability diagnostics.

### Tab 2 — Prime Wave & Break-RH Lab
*File: `PrimeWaveLab.tsx`, `explicitFormula.ts`, `zetaSynth.ts`*
* **What it does:** Explores the analytical Explicit Formula bridge between hunted zeros and prime numbers, plus counterfactual failure modes.
* **$\psi_K(x)$ Wave & Error vs. von Koch Bound:** Dynamically sieves primes (`sievePrimes`) to compare exact $\psi(x)$ against the zero-sum reconstruction and theoretical bound $O(\sqrt{x}\ln^2 x)$.
* **Counterfactual Break-RH Simulator:** Moves a zero off $\mathrm{Re}(s) = 0.5$ to $\sigma > 0.5$ (synced live with Tab 5 via `useZetaStore`) to demonstrate hypothetical $O(x^\beta)$ prime-error instability.
* **Prime → Zeros Spectrum & Audio Synth:** Computes $S(\omega)$ solely from prime powers so peaks emerge at zero heights $\gamma_k$, alongside a Web Audio API harmonic synthesizer with dynamic compression.

### Tab 3 — Quantum Chaos & GUE Lab
*File: `QuantumChaosLab.tsx`, `quantumChaos.ts`*
* **What it does:** Tests the Montgomery–Odlyzko hypothesis linking Riemann zero statistics to eigenvalues of chaotic quantum systems.
* **Live Random Matrix Solver:** Generates complex Hermitian GUE matrices via Box–Muller sampling and diagonalizes them with a pure TypeScript complex Hermitian Jacobi eigenvalue solver.
* **Unfolding, $P(s)$ & Pair Correlation $R_2(u)$:** Unfolds both GUE eigenvalues (Wigner semicircle CDF) and Tab 1's live Riemann zeros (Riemann–von Mangoldt $\overline{N}(T)$) to compare nearest-neighbor spacing $P(s)$ and $R_2(u) = 1 - \left(\frac{\sin(\pi u)}{\pi u}\right)^2$ against uncorrelated Poisson controls.

### Tab 4 — AI Intelligence & Validation Lab
*File: `AILab.tsx`, `aiValidation.ts`*
* **What it does:** Evaluates machine learning and anomaly-detection algorithms strictly against verified numerical properties rather than black-box claims.
* **Causal Residual Adam MLP:** Predicts zero-height corrections from lag residuals and prime-phase harmonics (`p = 2, 3, 5`) on disjoint train/test splits, strictly verifying held-out guesses via Hardy $Z(t)$ + Brent root-finding.
* **Isolation Forest & Unsupervised K-Means:** Scores consecutive zero spacings to flag compressed Lehmer-like near-misses and wide voids, and clusters spectral windows by Oganesyan–Huse spacing ratio $\langle \tilde{r} \rangle$, variance, and lag-1 correlation across GUE, Poisson, and Zeta windows.

### Tab 5 — Primes vs. Riemann Showcase
*File: `PrimeDualityLab.tsx`, `PrimeEmergence3D.tsx`, `RiemannPlaque.tsx`*
* **What it does:** An accessible visual centerpiece built for both researchers and non-mathematicians, placing **True Primes** (live Sieve of Eratosthenes) directly alongside **Riemann's Zero Wave** (built strictly from $\zeta(s)$ zeros with zero prime data input).
* **2D Prime Spikes & Counter (`2, 3, 5, 7…`):** Highlights exact prime markers with glowing emerald lock-on badges (`✓2, ✓3, ✓5, ✓7…`), composite valleys, a live **Primes Detected** status strip, a **4-Step Guided Tour** (`0 Zeros → 8 Zeros → Full Lock-On → Break Riemann!`), and an animated `0 → N` zero sweep.
* **3D WebGL2 Emergence Surface:** Plots prime-resonance ridges accumulating across zero depth $K$ on a high-contrast observatory stage with glowing gold True Prime beacon pillars.
* **Dual-Source Engine (`Standalone` & `Sync Tab 1`):** Runs independently from $t = 0$ via its own background Web Worker (with free `xMax`/`tMax` inputs or wave-derived Nyquist scaling) without overwriting Tab 1, or syncs live to Tab 1 hunts, Tab 2 Break-RH state, and Tab 3's live $\langle \tilde{r} \rangle$ spacing ratio—paired with an 1863 Bernhard Riemann portrait plaque (`public/riemann.jpg`).

---

## Mathematical & Shader Architecture

| Region | CPU / Node Engine (`float64`) | WebGL2 GPU Shader (`float32`) |
| :--- | :--- | :--- |
| $\sigma < 0$ | Log-space functional equation reflection with overflow-safe Lanczos $\ln\Gamma(s)$ | Asymptotic reflection with Stirling $\ln\Gamma$ continuity across $\sigma = 0$ |
| $\sigma \ge 0,\; \lvert t \rvert \le 14$ | Exact Borwein alternating acceleration ($n = 16$) | Real-time Borwein complex polynomial summation |
| $\sigma \ge 0,\; 14 < \lvert t \rvert < 400$ | Euler–Maclaurin / Hardy $Z(t)$ + Brent root-finding + closed-contour winding | Smooth blended Dirichlet / Approximate Functional Equation |
| Critical Line $\lvert t \rvert \ge 400$ | Riemann–Siegel main sum + $C_0$ and $C_1$ correction terms | Approximate Functional Equation $\sum n^{-s} + \chi(s)\sum n^{-(1-s)}$ |

---

## Project Structure

```	ext
Zero-and-Chaos/
├── server.ts                      # Express v5 API (/api/health, /api/hunt, /api/hardy-curve) + SPA host
├── Dockerfile                     # Multi-stage production container (Vite dist + esbuild server)
├── docker-compose.yml             # Local containerized stack on port 3000
├── render.yaml                    # Render Blueprint deployment config
├── public/
│   └── riemann.jpg                # Public-domain 1863 Göttingen portrait of Bernhard Riemann
├── audit/                         # Machine-readable Arb benchmarks, 214-zero certificate, GUE & AI reports
├── ml-research/                   # Python Arb 120-digit benchmarks & scikit-learn companion scripts
├── scripts/                       # Verification suites (verify-audit, checkpoints 3-5, build-audit-report)
└── src/
    ├── App.tsx                    # Top-level 5-lab observatory layout
    ├── audio/zetaSynth.ts         # Web Audio API harmonic synthesizer with compressor
    ├── store/useZetaStore.ts      # Zustand state, hybrid Worker/Express routing & shared Break-RH state
    ├── utils/                     # Adaptive DPR performance tuning & Canvas 2D helpers
    ├── math/
    │   ├── zetaCore.ts            # Complex Zeta, Hardy Z, Brent root-finding, contour winding, Gram scan
    │   ├── turingVerify.ts        # Turing's-method strip completeness & Trudgian S(t) bounds
    │   ├── zetaShader.ts          # GLSL ES 3.00 shaders (3D adaptive surface & 2D domain coloring)
    │   ├── explicitFormula.ts     # Prime sieve, Chebyshev psi(x), prime-peak resonance psi'(x), S(w)
    │   ├── quantumChaos.ts        # Complex Hermitian Jacobi solver, GUE/Wigner unfolding, R2(u)
    │   ├── aiValidation.ts        # Causal Adam MLP + Brent verifier, Isolation Forest, K-Means
    │   └── explanationEngine.ts   # Dynamic domain/zero context explanations
    ├── workers/mathWorker.ts      # Background Web Worker for zero hunting & Hardy Z curves
    └── components/
        ├── FormulaHeader.tsx      # Navigation tabs, hunt controls & live metrics
        ├── ZetaLandscape3D.tsx    # Interactive 3D WebGL2 zeta surface (mouse + touch orbit/pinch)
        ├── ZetaDomain2D.tsx       # Interactive 2D phase-colored complex plane
        ├── HardyWaveformCanvas.tsx# Windowed Hardy Z(t) trace synced with selected zero
        ├── AnomalyInspector.tsx   # Paginated zero catalog, Lehmer/Gram diagnostics & reliability badge
        ├── PrimeWaveLab.tsx       # Tab 2: Explicit formula wave, Break-RH simulator & audio synth UI
        ├── QuantumChaosLab.tsx    # Tab 3: GUE spacing P(s), Montgomery R2(u), Wigner semicircle & ladders
        ├── AILab.tsx              # Tab 4: MLP loss + verification table, Anomaly Forest, K-Means plot
        ├── PrimeDualityLab.tsx    # Tab 5: Standalone & Linked 2D/3D Primes vs. Riemann showcase
        ├── PrimeEmergence3D.tsx   # WebGL2 3D prime-emergence ridges & gold prime beacon pillars
        ├── RiemannPlaque.tsx      # Bernhard Riemann portrait plaque & satirical 1859 lab caption
        └── TheoryReferencePanel.tsx
```

---

## Mathematical Scope, Precision & Validation

Zero & Chaos separates **proven theorems**, **open conjectures**, **counterfactual simulations**, and **finite-precision numerical diagnostics** across both its interface and verification suite.

### 1. Epistemic Classification
* **Theorem:** Analytic continuation of $\zeta(s)$, functional equation symmetry $\xi(s) = \xi(1-s)$, reality of Hardy $Z(t) = e^{i\vartheta(t)}\zeta(\frac{1}{2}+it)$ on $\mathrm{Re}(s) = \frac{1}{2}$, and the Riemann–von Mangoldt zero-counting law:

$$
N(T) = \frac{T}{2\pi}\log\frac{T}{2\pi} - \frac{T}{2\pi} + \frac{7}{8} + S(T) + O(1/T)
$$

Here $N(T)$ counts non-trivial zeros in $0 < \mathrm{Im}(\rho) < T$ (weighting boundary zeros on $\mathrm{Im}(\rho) = T$ by $\frac{1}{2}$ under symmetric convention), $S(T) = \frac{1}{\pi}\arg\zeta(\frac{1}{2}+iT)$ is defined by continuous variation from $\sigma = +\infty$ along $\mathrm{Im}(s) = T$ avoiding zeros, and $O(1/T)$ captures the smooth Stirling remainder distinct from oscillatory $S(T)$.
* **Conjecture:** The Riemann Hypothesis ($\mathrm{Re}(\rho) = \frac{1}{2}$ for all non-trivial zeros), Hilbert–Pólya spectral correspondence, and Montgomery–Odlyzko GUE universality.
* **Counterfactual Exploration:** The *Break-RH Lab* injects synthetic off-line zero quartets $\{\rho,\, 1-\rho,\, \overline{\rho},\, 1-\overline{\rho}\}$ into the Explicit Formula for $\psi(x) = \sum_{p^k \le x} \ln p$, adding normalized oscillatory terms $-\sum x^\rho/\rho$ (scaling as $x^\beta / \lvert \rho \rvert$ for $\beta > \frac{1}{2}$) to illustrate prime-error growth without asserting any actual RH counterexample.

### 2. Numerical Engine, Reliability Diagnostics & External Arb Validation
* **Precision & Runtime Flags:** Browser/Node computations run in IEEE-754 `binary64` arithmetic (`estimatedError` bounded across Borwein, Euler–Maclaurin, Reflection, and Riemann–Siegel $C_0 + C_1$) and emit runtime reliability flags (`normal`, `reduced-precision`, `truncation-warning`, `contour-resolution-warning`).
* **Independent Ball-Arithmetic Audits (`audit/`):**
  * `audit/arb-benchmark.csv` benchmarks JS evaluations against 120-digit `python-flint` (`Arb`) enclosures across $\zeta(2)$, reflection, Euler–Maclaurin, off-line strip points, and critical-line Riemann–Siegel up to $t = 10^7$ (15/15 heuristic error bounds verified).
  * `audit/zeros-214-report.csv` and `audit/zeros-214-completeness.json` certify all 214/214 zeros in $[50{,}000,\, 50{,}150]$ individually in 40-digit `Arb` ($\max \lvert \gamma_{\text{JS}} - \gamma_{\text{Arb}} \rvert = 6.53 \times 10^{-8}$, $N(50150) - N(50000) = 214.000000$) alongside an `Arb` Turing’s-method certificate (`src/math/turingVerify.ts`, Trudgian 2011 $S(t)$ bound) accounting for 218/218 strip zeros over $[49998.7221,\, 50151.1961]$.

### 3. Random Matrix Theory & Causal ML Benchmarks
* **Seeded GUE Convergence (`audit/gue-convergence.json`):** Sweeps matrix sizes $N \in \{24, 48, 72, 96\}$ and ensemble counts $M \in \{10, 25, 45\}$ (trimming 8% edge tails), reporting Kolmogorov–Smirnov $D_{\text{KS}}$, $R_2(u)$ MSE, and cluster bootstrap 95% CIs alongside finite-$t$ Riemann zero windows and Poisson controls.
* **Causal ML Baseline Package (`audit/ai-repro-package.json`, `audit/ai-test-samples.csv`):** Strictly causal features (no target zero coordinates) benchmarked across 4 disjoint height windows against Global Smooth, Step-Ahead Persistence, $\mathrm{AR}(2)$, and Ridge-10D with moving-block bootstrap CIs.

---

## Local Development

```ash
npm install
npm run dev
```

Runs both the Express API and Vite frontend together on `http://localhost:3000`.

## Verification & Mathematical Audits

Run TypeScript validation, production build, and all automated mathematical test suites:

```ash
npx tsc --noEmit
npm run build
npx tsx scripts/verify-audit.ts
npx tsx scripts/verify-checkpoint3.ts
npx tsx scripts/verify-checkpoint4.ts
npx tsx scripts/verify-checkpoint5.ts
npm run audit:scientific
```

`npm run audit:scientific` regenerates the machine-readable evidence suite in `audit/` (`arb-benchmark.csv`, `zeros-214-report.csv`, `zeros-214-completeness.json`, `ai-repro-package.json`, `ai-test-samples.csv`, `gue-convergence.json`, `gue-convergence.csv`, and `audit-report.json`) via TypeScript and `python-flint` (`Arb`).

## Docker & Render Deployment

```ash
docker compose up --build
```

Server compute endpoints (`/api/hunt`, `/api/hardy-curve`) enforce finite bounds (`span <= 10,000`, `t <= 100,000`, `samples <= 4,000`), `1 MB` payload limits, and a per-IP rate limit (`30 req/min`, returning HTTP `429` with `Retry-After`).

* `GET /api/health` — Server readiness check
* `POST /api/hunt` — Compute zeros, Gram points, and Lehmer candidates for `[tMin, tMax]`
* `POST /api/hardy-curve` — Sample Hardy $Z(t)$ curve values over a window