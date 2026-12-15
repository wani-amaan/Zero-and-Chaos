# Zero & Chaos (`ZETA-LAB`)

<p align="left">
  <a href="https://zero-and-chaos.onrender.com"><img src="https://img.shields.io/badge/Live%20App-zero--and--chaos.onrender.com-059669?style=for-the-badge&logo=render&logoColor=white" alt="Live App" /></a>
  <a href="https://render.com/deploy?repo=https://github.com/wani-amaan/Zero-and-Chaos"><img src="https://img.shields.io/badge/Deploy%20to-Render-46E3B7?style=for-the-badge&logo=render&logoColor=111827" alt="Deploy to Render" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.6%20Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-18%20%2B%20Vite%206-61DAFB?style=for-the-badge&logo=react&logoColor=111827" alt="React and Vite" />
  <img src="https://img.shields.io/badge/WebGL2-GLSL%20ES%203.00-990000?style=for-the-badge&logo=webgl&logoColor=white" alt="WebGL2" />
  <img src="https://img.shields.io/badge/Docker-Node%2020%20Alpine-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
</p>

> **Live Website:** **[https://zero-and-chaos.onrender.com](https://zero-and-chaos.onrender.com)**

**Zero & Chaos** is an interactive, first-principles computational observatory for exploring the **Riemann Zeta function** $\zeta(s)$, locating critical-line zeros without precomputed tables, inspecting Gram's Law violations, and visualizing the complex plane in real time with WebGL2.

---

## Table of Contents

- [Core Capabilities](#core-capabilities)
- [How It Works](#how-it-works)
- [Project Structure](#project-structure)
- [Getting Started Locally](#getting-started-locally)
- [Docker & Render Deployment](#docker--render-deployment)
- [Backend API Reference](#backend-api-reference)
- [Verification & Audits](#verification--audits)
- [Roadmap](#roadmap)

---

## Core Capabilities

### Currently Live (`Critical Strip Observatory`)
- **3D Zeta Magnitude Landscape (`ZetaLandscape3D`):** Real-time WebGL2 surface of $|\zeta(\sigma + it)|$ with an adaptive mesh concentrated along $\sigma = 0.5$, the simple pole at $s = 1$, and detected zeros. Supports unrestricted 360-degree orbit (`Iso | Rear | Side | Top | Under`), `Raw | Log | Asinh` height scaling, and `dFdx x dFdy` screen-space normals.
- **2D Complex Plane Domain Coloring (`ZetaDomain2D`):** Full-plane GPU shader mapping $\arg \zeta(s)$ to phase hue and $\ln(1 + |\zeta(s)|)$ to lightness, revealing trivial zeros ($s = -2, -4, \dots$), the simple pole ($s = 1$), and non-trivial zero phase vortices ($\circlearrowleft +1$ winding).
- **Hardy $Z(t)$ Critical-Line Waveform:** Interactive 2D canvas plotting $Z(t) = e^{i\theta(t)}\zeta(\frac{1}{2} + it)$ alongside Brent-refined roots, Gram points $g_k$, and Gram violation bands.
- **Zero Hunter & Anomaly Inspector:** Isolates zeros across intervals up to **10,000 units wide** and heights up to **$t \le 100{,}000$**, flags empty/multi-zero Gram intervals (such as $k = 125, 126$) and configurable close pairs ($\delta_n$), and paginates large zero lists cleanly.
- **First-Principles Mathematical Rigor:** Zero hardcoded zeros, primes, or eigenvalues. Every root is verified via sign brackets and closed-contour Argument Principle winding checks.

---

## How It Works

### 1. Analytical Evaluation (`src/math/zetaCore.ts` & `src/math/zetaShader.ts`)
Zero & Chaos selects the numerically optimal method across regions of the complex plane:

| Region | CPU / Node Engine (`float64`) | WebGL2 GPU Shader (`float32`) |
|---|---|---|
| **$\sigma < 0$** | Log-space functional equation reflection with overflow-safe Lanczos $\ln \Gamma(s)$ | Asymptotic `clogSinGPU` + Stirling $\ln \Gamma$ reflection (continuous across $\sigma = 0$) |
| **$\sigma \ge 0,\; |t| \le 8\text{–}14$** | Borwein Chebyshev-accelerated alternating series ($N = 20$) with denominator guard | Borwein 8-term GPU evaluator with $\sigma=1, t=0$ pole guard |
| **$\sigma \ge 0,\; 14 < |t| < 400$** | Euler–Maclaurin summation using Akiyama–Tanigawa Bernoulli numbers $B_2 \dots B_{16}$ | Euler–Maclaurin GPU (`t <= 75`) / Approximate Functional Equation (`t > 75`) |
| **Critical Line $t \ge 400$** | Riemann–Siegel main sum + $C_0$ and $C_1$ correction terms | Approximate Functional Equation $\sum n^{-s} + \chi(s)\sum n^{-(1-s)}$ |

### 2. Zero Isolation & Validation
1. **Density-Adaptive Scan:** Steps along $t$ scaled by the local Riemann–von Mangoldt zero density $\frac{1}{2\pi}\ln\frac{t}{2\pi}$, with local-minimum subdivision to catch close pairs.
2. **Brent Root Refinement:** Refines bracketed sign changes in $Z(t)$ down to $10^{-12}$ tolerance with explicit bracket uncertainty bounds.
3. **Closed-Contour Phase Winding:** Integrates $\frac{1}{2\pi}\oint \Delta\arg\zeta(s)$ around roots ($t \le 1500$) to independently confirm simple zeros ($\circlearrowleft +1$) vs. the pole at $s = 1$ ($\circlearrowleft -1$).

### 3. Hybrid Compute Architecture (`Worker` + `Express`)
- **Focused hunts (`span <= 400`):** Execute immediately in the browser inside a dedicated **Web Worker** (`src/workers/mathWorker.ts`) with zero network latency.
- **Wide hunts (`400 < span <= 10,000`, `t <= 100,000`):** Dispatched to the Node.js **Express** backend (`POST /api/hunt`), with automatic **chunked Web Worker fallback** if running offline or in static preview mode.
- **Single-Origin Full-Stack Serving:** In production, `server.ts` serves both the `/api/*` endpoints and the compiled Vite/React SPA (`dist/`) from one Docker container.

---

## Project Structure

    Zero-and-Chaos/
    ├── server.ts                          # Express API (/api/hunt, /api/hardy-curve, /api/health) + Vite/dist host
    ├── Dockerfile                         # Multi-stage Node 20 Alpine build (frontend + compiled server)
    ├── docker-compose.yml                 # Local container orchestration on port 3000
    ├── render.yaml                        # Render Blueprint (Docker Web Service + health check)
    ├── package.json                       # Scripts and dependencies
    ├── tsconfig.json                      # Strict TypeScript config (src, scripts, server.ts)
    ├── vite.config.ts                     # Vite 6 + Tailwind v4 + ES module worker config
    ├── index.html                         # App shell & metadata
    ├── scripts/
    │   ├── verify-checkpoint1.ts          # Core mathematical precision & root tests
    │   └── verify-audit.ts                # 8-point independent mathematical & mesh audit
    └── src/
        ├── main.tsx                       # React 18 entry point
        ├── index.css                      # Tailwind CSS v4 & KaTeX imports
        ├── App.tsx                        # Main layout & toggled 3D/2D observatory shell
        ├── store/
        │   └── useZetaStore.ts            # Zustand state, hybrid worker/API routing, viewport framing
        ├── workers/
        │   └── mathWorker.ts              # Non-blocking Web Worker for Hardy Z, Borwein weights & zero hunts
        ├── math/
        │   ├── zetaCore.ts                # Complex math, Lanczos Log-Gamma, Borwein, E-M, Riemann-Siegel, Brent
        │   ├── zetaShader.ts              # GLSL ES 3.00 Zeta library, 2D/3D shaders & adaptive mesh builder
        │   └── explanationEngine.ts       # Context-aware scientific notes separating theorems & heuristics
        └── components/
            ├── FormulaHeader.tsx          # Header, live metrics & tab navigation
            ├── ZetaLandscape3D.tsx        # 360-deg WebGL2 3D surface with camera presets & lazy hover probe
            ├── ZetaDomain2D.tsx           # Interactive 2D WebGL2 domain coloring & zero/pole overlays
            ├── HardyWaveformCanvas.tsx    # Window-aware Hardy Z(t) canvas with Gram & anomaly bands
            ├── AnomalyInspector.tsx       # Zero Hunter controls, presets & paginated zero/anomaly sidebar
            ├── TheoryReferencePanel.tsx   # Mathematical reference & verification badges
            ├── ScientificExplanationSection.tsx
            └── ScientificNumber.tsx

---

## Getting Started Locally

### Prerequisites
- **Node.js 20+** and **npm**

### Install & Run (Frontend + Backend together)

    git clone https://github.com/wani-amaan/Zero-and-Chaos.git
    cd Zero-and-Chaos
    npm install
    npm run dev

Open **http://localhost:3000**.

### Production Build & Run

    npm run build
    NODE_ENV=production npm start

---

## Docker & Render Deployment

### Run with Docker

    docker compose up --build

The full application (UI + API) runs at **http://localhost:3000**.

### Deploy a Fork on Render (2 Clicks)
Anyone who forks this repository can host their own public website URL (both frontend and backend in one container):
1. Click the **Deploy to Render** badge at the top (or in [Render Dashboard](https://dashboard.render.com): **New +** -> **Blueprint**).
2. Select your forked repository on branch **`main`**.
3. Click **Apply** — Render reads `render.yaml` and `Dockerfile`, builds the app, and publishes a live `https://<your-service>.onrender.com` link.

---

## Backend API Reference

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Returns server status, `maxSpan` (`10000`), and `maxHeight` (`100000`) |
| `/api/hunt` | `POST` | Runs `huntZeros(tMin, tMax, { lehmerThreshold })` and returns verified zeros, Gram points, and anomalies |
| `/api/hardy-curve` | `POST` | Samples Hardy $Z(t)$ and $\theta(t)$ points over `[tMin, tMax]` (up to `4000` samples) |

---

## Verification & Audits

Run the TypeScript check, full build, and mathematical audit scripts:

    npx tsc --noEmit
    npm run build
    npx tsx scripts/verify-checkpoint1.ts
    npx tsx scripts/verify-audit.ts

`verify-audit.ts` checks:
1. All 11 zeros in `[10, 55]` accurate to `< 1e-9` with `+1` closed-contour winding.
2. Conjugate symmetry and $Z(-t) = Z(t)$.
3. Pole winding `-1` at $s = 1$, trivial zeros at $-2, -4, -6$, and Borwein denominator guard.
4. Continuity across $\sigma = 0$ and high-$t$ stability.
5. Gram points $k = -1 \dots 10$ and Gram violation detection at $k = 125 / 126$.
6. Strictly monotone adaptive 3D mesh refinement.
7. High-altitude `[10000, 10025]` zero hunting performance.

---

## Roadmap

- **Checkpoint 3:** Prime Wave & Counterfactual RH Perturbation Laboratory ($\psi_K(x)$ reconstruction, $\sigma_n > 0.5$ perturbation instability, Web Audio harmonic synth)
- **Checkpoint 4:** Quantum Chaos & GUE Random Matrix Laboratory (Complex Hermitian Jacobi solver, Wigner semicircle unfolding, Montgomery pair correlation $R_2(u)$)
- **Checkpoint 5:** AI Intelligence & Mathematical Validation Laboratory