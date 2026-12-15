import csv
import json
import math
import os
import subprocess
import tempfile
import flint

flint.ctx.dps = 120
PI = flint.arb.pi()
LN_PI = PI.log()

TEST_POINTS = [
    {"label": "zeta(2)", "re": 2.0, "im": 0.0},
    {"label": "zeta(-1.5 + 12i) [reflection]", "re": -1.5, "im": 12.0},
    {"label": "zeta(0.5 + 14.1347i)", "re": 0.5, "im": 14.1347},
    {"label": "zeta(0.5 + gamma_1)", "re": 0.5, "im": 14.134725141734694},
    {"label": "zeta(0.5 + gamma_2)", "re": 0.5, "im": 21.022039638771555},
    {"label": "zeta(0.75 + 25i) [off-line EM]", "re": 0.75, "im": 25.0},
    {"label": "zeta(0.5 + 200i)", "re": 0.5, "im": 200.0},
    {"label": "zeta(0.5 + 1000i)", "re": 0.5, "im": 1000.0},
    {"label": "zeta(0.5 + 1400i)", "re": 0.5, "im": 1400.0},
    {"label": "zeta(0.75 + 2000i) [off-line AFE]", "re": 0.75, "im": 2000.0},
    {"label": "zeta(0.5 + 10000i)", "re": 0.5, "im": 10000.0},
    {"label": "zeta(0.5 + 50000i)", "re": 0.5, "im": 50000.0},
    {"label": "zeta(0.5 + 100000i)", "re": 0.5, "im": 100000.0},
    {"label": "zeta(0.5 + 1000000i)", "re": 0.5, "im": 1000000.0},
    {"label": "zeta(0.5 + 10000000i)", "re": 0.5, "im": 10000000.0},
]


def arb_theta(t_val: float) -> flint.arb:
    t_arb = flint.arb(repr(t_val))
    lg = flint.acb(flint.arb("0.25"), t_arb / 2).lgamma()
    return lg.imag - (t_arb / 2) * LN_PI


def main() -> None:
    os.makedirs("audit", exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tmp:
        json.dump(TEST_POINTS, tmp)
        tmp_path = tmp.name

    try:
        npx_cmd = "npx.cmd" if os.name == "nt" else "npx"
        proc = subprocess.run(
            [npx_cmd, "tsx", "scripts/eval-zeta-points.ts", tmp_path],
            capture_output=True,
            text=True,
            check=True,
        )
        js_rows = json.loads(proc.stdout)
    finally:
        os.remove(tmp_path)

    csv_path = os.path.join("audit", "arb-benchmark.csv")
    fieldnames = [
        "label",
        "re",
        "im",
        "js_method",
        "arb_dps",
        "js_zeta_re",
        "js_zeta_im",
        "arb_zeta_re_mid",
        "arb_zeta_im_mid",
        "arb_zeta_rad",
        "abs_error_zeta",
        "rel_error_zeta",
        "js_estimated_error",
        "heuristic_bound_holds",
        "js_hardy_z",
        "arb_hardy_z_mid",
        "arb_hardy_z_rad",
        "abs_error_hardy_z",
        "rel_error_hardy_z",
        "arb_hardy_imag_leak",
    ]

    rows_out = []
    for row in js_rows:
        s_arb = flint.acb(flint.arb(repr(row["re"])), flint.arb(repr(row["im"])))
        z_arb = s_arb.zeta()

        js_c = complex(row["jsZetaRe"], row["jsZetaIm"])
        arb_c_mid = complex(float(z_arb.real.mid()), float(z_arb.imag.mid()))
        diff_acb = z_arb - flint.acb(flint.arb(repr(js_c.real)), flint.arb(repr(js_c.imag)))
        abs_err_zeta = float(abs(diff_acb).upper())
        arb_mag_upper = float(abs(z_arb).upper())
        arb_rad = max(float(z_arb.real.rad()), float(z_arb.imag.rad()))
        rel_err_zeta = abs_err_zeta / max(1e-30, float(abs(z_arb).mid()))

        est_err = float(row["jsEstimatedError"])
        bound_holds = abs_err_zeta <= est_err

        js_hz = row["jsHardyZ"]
        arb_hz_mid = ""
        arb_hz_rad = ""
        abs_err_hz = ""
        rel_err_hz = ""
        imag_leak = ""

        if js_hz is not None:
            th_arb = arb_theta(row["im"])
            rot = flint.acb(0, th_arb).exp() * z_arb
            hz_arb = rot.real
            imag_leak = f"{float(abs(rot.imag).upper()):.3e}"
            diff_hz = hz_arb - flint.arb(repr(js_hz))
            err_hz = float(abs(diff_hz).upper())
            mag_hz = max(1e-30, float(abs(hz_arb).mid()))
            arb_hz_mid = f"{float(hz_arb.mid()):.17g}"
            arb_hz_rad = f"{float(hz_arb.rad()):.3e}"
            abs_err_hz = f"{err_hz:.3e}"
            rel_err_hz = f"{err_hz / mag_hz:.3e}"

        out = {
            "label": row["label"],
            "re": row["re"],
            "im": row["im"],
            "js_method": row["method"],
            "arb_dps": flint.ctx.dps,
            "js_zeta_re": f"{js_c.real:.17g}",
            "js_zeta_im": f"{js_c.imag:.17g}",
            "arb_zeta_re_mid": f"{float(z_arb.real.mid()):.17g}",
            "arb_zeta_im_mid": f"{float(z_arb.imag.mid()):.17g}",
            "arb_zeta_rad": f"{arb_rad:.3e}",
            "abs_error_zeta": f"{abs_err_zeta:.3e}",
            "rel_error_zeta": f"{rel_err_zeta:.3e}",
            "js_estimated_error": f"{est_err:.3e}",
            "heuristic_bound_holds": str(bound_holds),
            "js_hardy_z": "" if js_hz is None else f"{js_hz:.17g}",
            "arb_hardy_z_mid": arb_hz_mid,
            "arb_hardy_z_rad": arb_hz_rad,
            "abs_error_hardy_z": abs_err_hz,
            "rel_error_hardy_z": rel_err_hz,
            "arb_hardy_imag_leak": imag_leak,
        }
        rows_out.append(out)

    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows_out)

    print(f"Wrote {csv_path} ({len(rows_out)} rows, Arb dps={flint.ctx.dps})\n")
    header = f"{'Test':34} {'Method':28} {'AbsErr(zeta)':13} {'EstErr':11} {'Holds?':7} {'AbsErr(Z)':11}"
    print(header)
    print("-" * len(header))
    for r in rows_out:
        print(
            f"{r['label'][:34]:34} "
            f"{r['js_method'][:28]:28} "
            f"{r['abs_error_zeta']:13} "
            f"{r['js_estimated_error']:11} "
            f"{r['heuristic_bound_holds']:7} "
            f"{(r['abs_error_hardy_z'] or '-'):11}"
        )


if __name__ == "__main__":
    main()