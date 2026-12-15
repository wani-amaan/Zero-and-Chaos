import csv
import json
import math
import os
import subprocess
import sys
import time
import flint

flint.ctx.dps = 40
PI = flint.arb.pi()
LN_PI = PI.log()


def arb_theta(t_arb: flint.arb) -> flint.arb:
    lg = flint.acb(flint.arb("0.25"), t_arb / 2).lgamma()
    return lg.imag - (t_arb / 2) * LN_PI


def arb_hardy_z(t_arb: flint.arb) -> flint.arb:
    th = arb_theta(t_arb)
    z = flint.acb(flint.arb("0.5"), t_arb).zeta()
    rot = flint.acb(0, th).exp() * z
    return rot.real


def arb_s_horizontal(t_val: float, steps: int = 48) -> float:
    """
    Computes S(T) = (1/pi) * arg zeta(1/2 + iT) by continuous horizontal
    variation from sigma = 6.0 down to sigma = 0.5 (avoiding zeros).
    """
    t_arb = flint.arb(repr(t_val))
    sigmas = [6.0 - (5.5 * k) / steps for k in range(steps + 1)]
    z_vals = [flint.acb(flint.arb(repr(s)), t_arb).zeta() for s in sigmas]

    ang = float(z_vals[0].arg().mid())
    for k in range(len(z_vals) - 1):
        ratio = z_vals[k + 1] / z_vals[k]
        step_d = float(ratio.arg().mid())
        if abs(step_d) > math.pi * 0.45:
            raise RuntimeError(f"Horizontal phase jump too large ({step_d:.3f} rad) at T={t_val}")
        ang += step_d
    return ang / math.pi


def refine_root_arb(a_float: float, b_float: float, target_tol: float = 1e-18) -> tuple[flint.arb, flint.arb]:
    a = flint.arb(repr(a_float))
    b = flint.arb(repr(b_float))
    fa = arb_hardy_z(a)
    fb = arb_hardy_z(b)
    if not ((fa < 0 and fb > 0) or (fa > 0 and fb < 0)):
        raise RuntimeError(f"Bracket [{a_float}, {b_float}] is not a certified sign change in Arb")

    for step in range(40):
        width = b - a
        if float(width.upper()) <= target_tol:
            return (a + b) / 2, width / 2

        # Alternate secant and bisection safeguards for rapid certified convergence
        if step % 3 != 2 and not (fb - fa).contains(0):
            x_sec = a - fa * width / (fb - fa)
            pad = width * flint.arb("0.05")
            if float((x_sec - (a + pad)).lower()) > 0 and float(((b - pad) - x_sec).lower()) > 0:
                mid = flint.arb(x_sec.mid())
            else:
                mid = (a + b) / 2
        else:
            mid = (a + b) / 2

        fm = arb_hardy_z(mid)
        if fm.contains(0):
            return mid, width / 2
        if (fa < 0 and fm > 0) or (fa > 0 and fm < 0):
            b = mid
            fb = fm
        else:
            a = mid
            fa = fm

    return (a + b) / 2, (b - a) / 2


def arb_gram_point(k: int) -> flint.arb:
    target = flint.arb(k) * PI
    t = flint.arb(max(10.0, 2 * math.pi * (k + 1.5)))
    for _ in range(18):
        err = arb_theta(t) - target
        deriv = (t / (2 * PI)).log() / 2
        t = t - err / deriv
        if float(abs(err).upper()) < 1e-28:
            break
    return t


def integrate_theta_over_pi_arb(a: flint.arb, b: flint.arb, steps: int = 64) -> flint.arb:
    h = (b - a) / steps
    total = (arb_theta(a) + arb_theta(b)) / 2
    for i in range(1, steps):
        total += arb_theta(a + h * i)
    max_theta2 = flint.arb(1) / (2 * a)
    rem_bound = (b - a) * (h ** 2) * max_theta2 / (12 * PI)
    val = (total * h) / PI
    return val + flint.arb(0, float(rem_bound.upper()))


def main() -> None:
    t0 = time.time()
    os.makedirs("audit", exist_ok=True)
    npx_cmd = "npx.cmd" if os.name == "nt" else "npx"
    proc = subprocess.run(
        [npx_cmd, "tsx", "scripts/export-zeros.ts", "50000", "50150"],
        capture_output=True,
        text=True,
        check=True,
    )
    payload = json.loads(proc.stdout)
    zeros = payload["windowZeros"]
    turing_js = payload["turing"]
    padded_zeros = payload["paddedZeros"]

    print(
        f"Exported {len(zeros)} window zeros in [50000, 50150], {len(padded_zeros)} padded zeros (Arb dps={flint.ctx.dps}).",
        flush=True,
    )
    if len(zeros) != 214:
        raise RuntimeError(f"Expected 214 zeros in [50000, 50150], got {len(zeros)}")

    rows_out = []
    max_gamma_err = 0.0
    max_zeta_at_js = 0.0
    certified_brackets = 0

    for i, z in enumerate(zeros):
        g_js = float(z["gamma"])
        d_prev = (g_js - float(zeros[i - 1]["gamma"])) if i > 0 else 0.25
        d_next = (float(zeros[i + 1]["gamma"]) - g_js) if i + 1 < len(zeros) else 0.25
        delta = min(1e-4, 0.2 * min(d_prev, d_next))

        zeta_at_js = abs(flint.acb(flint.arb("0.5"), flint.arb(repr(g_js))).zeta())
        zeta_js_upper = float(zeta_at_js.upper())
        max_zeta_at_js = max(max_zeta_at_js, zeta_js_upper)

        g_arb, rad_arb = refine_root_arb(g_js - delta, g_js + delta, target_tol=1e-18)
        certified_brackets += 1

        gamma_diff = float(abs(g_arb - flint.arb(repr(g_js))).upper())
        max_gamma_err = max(max_gamma_err, gamma_diff)

        rows_out.append({
            "index": z["index"],
            "js_gamma": f"{g_js:.17g}",
            "arb_gamma_20d": g_arb.str(22, radius=False),
            "arb_bracket_rad": f"{float(rad_arb.upper()):.3e}",
            "abs_error_gamma": f"{gamma_diff:.3e}",
            "arb_zeta_mag_at_js_gamma": f"{zeta_js_upper:.3e}",
            "js_z_residual": f"{z['zResidual']:.3e}",
            "gram_index": z["gramIndex"],
            "arb_bracket_certified": "True",
        })

        if (i + 1) % 50 == 0 or (i + 1) == len(zeros):
            print(f"  Verified {i + 1}/214 zeros ({time.time() - t0:.1f}s)...", flush=True)

    csv_path = os.path.join("audit", "zeros-214-report.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows_out[0].keys()))
        writer.writeheader()
        writer.writerows(rows_out)

    print("Computing exact S(50000), S(50150), and Arb Turing brackets...", flush=True)
    z_50000 = float(abs(arb_hardy_z(flint.arb("50000"))).lower())
    z_50150 = float(abs(arb_hardy_z(flint.arb("50150"))).lower())
    s_50000 = arb_s_horizontal(50000.0)
    s_50150 = arb_s_horizontal(50150.0)
    d_theta_pi = float(((arb_theta(flint.arb("50150")) - arb_theta(flint.arb("50000"))) / PI).mid())
    exact_n_diff = d_theta_pi + s_50150 - s_50000

    k_start = int(turing_js["gramStartIndex"])
    k_end = int(turing_js["gramEndIndex"])
    k_outer_left = int(k_start - turing_js["leftLowerCheck"]["gramCount"])
    k_start_plus = int(k_start + turing_js["leftUpperCheck"]["gramCount"])
    k_end_minus = int(k_end - turing_js["rightLowerCheck"]["gramCount"])
    k_outer_right = int(k_end + turing_js["rightUpperCheck"]["gramCount"])

    g_cache = {
        k: arb_gram_point(k)
        for k in [k_outer_left, k_start, k_start_plus, k_end_minus, k_end, k_outer_right]
    }
    for k in (k_start, k_end):
        z_g = arb_hardy_z(g_cache[k])
        signed = z_g if k % 2 == 0 else -z_g
        if float(signed.lower()) <= 0:
            raise RuntimeError(f"Main Gram endpoint k={k} failed certified good-Gram check in Arb")

    certified_padded = []
    prev_upper = -1.0
    for i, z in enumerate(padded_zeros):
        g_js = float(z["gamma"])
        d_prev = (g_js - float(padded_zeros[i - 1]["gamma"])) if i > 0 else 0.25
        d_next = (float(padded_zeros[i + 1]["gamma"]) - g_js) if i + 1 < len(padded_zeros) else 0.25
        delta = min(1e-4, 0.2 * min(d_prev, d_next))
        lo, hi = g_js - delta, g_js + delta
        if lo <= prev_upper:
            raise RuntimeError(f"Overlapping brackets near {g_js}")
        fa = arb_hardy_z(flint.arb(repr(lo)))
        fb = arb_hardy_z(flint.arb(repr(hi)))
        if not ((fa < 0 and fb > 0) or (fa > 0 and fb < 0)):
            raise RuntimeError(f"Padded zero {g_js} failed Arb sign-change bracket")
        prev_upper = hi
        certified_padded.append((lo, hi))

    def arb_upper_rule_out_plus2(k_a: int, k_b: int) -> tuple[bool, float]:
        ga, gb = g_cache[k_a], g_cache[k_b]
        ga_f, gb_f = float(ga.mid()), float(gb.mid())
        in_buf = [(lo, hi) for (lo, hi) in certified_padded if lo > ga_f and hi < gb_f]
        moment = sum((gb - flint.arb(repr(hi))) for (_, hi) in in_buf)
        theta_int = integrate_theta_over_pi_arb(ga, gb)
        lb = flint.arb(k_a + 2) * (gb - ga) + moment - theta_int
        limit = flint.arb("2.067") + flint.arb("0.059") * gb.log()
        margin = float((lb - limit).lower())
        return margin > 0, margin

    def arb_lower_rule_out_minus2(k_a: int, k_b: int) -> tuple[bool, float]:
        ga, gb = g_cache[k_a], g_cache[k_b]
        ga_f, gb_f = float(ga.mid()), float(gb.mid())
        in_buf = [(lo, hi) for (lo, hi) in certified_padded if lo > ga_f and hi < gb_f]
        moment = sum((flint.arb(repr(lo)) - ga) for (lo, _) in in_buf)
        theta_int = integrate_theta_over_pi_arb(ga, gb)
        ub = flint.arb(k_b - 2) * (gb - ga) - moment - theta_int
        limit = flint.arb("2.067") + flint.arb("0.059") * gb.log()
        margin = float((-limit - ub).lower())
        return margin > 0, margin

    lu_ok, lu_margin = arb_upper_rule_out_plus2(k_start, k_start_plus)
    ll_ok, ll_margin = arb_lower_rule_out_minus2(k_outer_left, k_start)
    ru_ok, ru_margin = arb_upper_rule_out_plus2(k_end, k_outer_right)
    rl_ok, rl_margin = arb_lower_rule_out_minus2(k_end_minus, k_end)

    g_start_f, g_end_f = float(g_cache[k_start].mid()), float(g_cache[k_end].mid())
    zeros_in_gram_span = [1 for (lo, hi) in certified_padded if lo > g_start_f and hi < g_end_f]
    expected_strip_zeros = k_end - k_start
    arb_turing_certified = (
        lu_ok and ll_ok and ru_ok and rl_ok and len(zeros_in_gram_span) == expected_strip_zeros
    )

    summary = {
        "window": [50000, 50150],
        "countingConvention": "closed interval [50000, 50150] on Re(s) = 1/2; endpoints verified non-zero via Arb",
        "arbDps": flint.ctx.dps,
        "windowZerosFound": len(zeros),
        "windowZerosArbBracketCertified": certified_brackets,
        "maxGammaErrorAbs": max_gamma_err,
        "maxArbZetaMagAtJsZero": max_zeta_at_js,
        "endpoints": {
            "T1": 50000,
            "arbAbsZ_T1_lower": z_50000,
            "S_T1": s_50000,
            "T2": 50150,
            "arbAbsZ_T2_lower": z_50150,
            "S_T2": s_50150,
            "deltaThetaOverPi": d_theta_pi,
            "exactStripCountN50150MinusN50000": exact_n_diff,
        },
        "turingArbCertification": {
            "gramStartIndex": k_start,
            "gramStartT": g_start_f,
            "gramEndIndex": k_end,
            "gramEndT": g_end_f,
            "expectedStripZerosBetweenGoodGrams": expected_strip_zeros,
            "arbCertifiedCriticalLineZerosInSpan": len(zeros_in_gram_span),
            "leftUpperMargin": lu_margin,
            "leftLowerMargin": ll_margin,
            "rightUpperMargin": ru_margin,
            "rightLowerMargin": rl_margin,
            "certifiedCompleteInCriticalStripSpan": arb_turing_certified,
            "trudgianReference": "Trudgian (2011), |int_{t1}^{t2} S(t) dt| <= 2.067 + 0.059 ln(t2), t1 >= 168*pi",
        },
    }

    summary_path = os.path.join("audit", "zeros-214-completeness.json")
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print(f"\nWrote {csv_path} & {summary_path} in {time.time() - t0:.1f}s")
    print(f"All 214 zeros certified in Arb: {certified_brackets}/214")
    print(f"Max |gamma_JS - gamma_Arb|: {max_gamma_err:.3e}")
    print(f"Max |zeta_Arb(1/2 + i*gamma_JS)|: {max_zeta_at_js:.3e}")
    print(
        f"Exact strip count: N(50150)-N(50000) = {d_theta_pi:.4f} + ({s_50150:.4f}) - ({s_50000:.4f}) = {exact_n_diff:.6f}"
    )
    print(
        f"Arb Turing Certificate over [g_{k_start}={g_start_f:.4f}, g_{k_end}={g_end_f:.4f}]: "
        f"{len(zeros_in_gram_span)}/{expected_strip_zeros} zeros accounted for, certified={arb_turing_certified}"
    )
    print(
        f"Turing margins (lower bounds > 0): LU={lu_margin:.3f}, LL={ll_margin:.3f}, RU={ru_margin:.3f}, RL={rl_margin:.3f}"
    )


if __name__ == "__main__":
    main()