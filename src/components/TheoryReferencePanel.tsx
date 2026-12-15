import { useEffect, useRef, useState, type ReactNode } from 'react';
import katex from 'katex';
import { BookOpen, ChevronDown, ChevronUp, ExternalLink, Lightbulb } from 'lucide-react';

function KatexBlock({ tex }: { tex: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) {
      katex.render(tex, ref.current, { throwOnError: false, displayMode: true });
    }
  }, [tex]);
  return <div ref={ref} className="py-1 text-sm overflow-x-hidden" />;
}

type TopicGroup = 'all' | 'analytic' | 'applications';

interface TheoryCard {
  id: string;
  group: 'analytic' | 'applications';
  title: string;
  epistemicTag: string;
  plainEnglish: ReactNode;
  formulas: string[];
  summary: ReactNode;
  symbols: Array<{ id: string; sym: ReactNode; meaning: ReactNode }>;
  links: Array<{ label: string; url: string }>;
}

const THEORY_CARDS: TheoryCard[] = [
  {
    id: 'rh-continuation',
    group: 'analytic',
    title: '1. The Riemann Hypothesis & Analytic Continuation',
    epistemicTag: 'Theorem (Continuation) + Conjecture (RH)',
    plainEnglish: (
      <>
        Think of prime numbers (2, 3, 5, 7, 11…) as hidden frequencies inside a wave landscape. Wherever the wave
        drops to zero inside the vertical Critical Strip (0 &lt; σ &lt; 1), you hit a non-trivial zero. Riemann
        conjectured every single one lies on the center line σ = ½ — still unproven.
      </>
    ),
    formulas: [
      '\\zeta(s) = \\sum_{n=1}^{\\infty} \\frac{1}{n^s} \\quad (\\operatorname{Re}(s) > 1)',
      '\\zeta(\\rho)=0,\\; 0<\\operatorname{Re}(\\rho)<1',
      '\\implies \\operatorname{Re}(\\rho)=\\tfrac{1}{2} \\quad \\text{(RH Conjecture)}',
    ],
    summary: (
      <>
        The Dirichlet series converges only for Re(s) &gt; 1. Analytic continuation extends ζ(s) to all s ≠ 1, giving
        trivial zeros at s = −2, −4, −6, … and non-trivial zeros inside the critical strip 0 &lt; Re(s) &lt; 1.
      </>
    ),
    symbols: [
      {
        id: 's',
        sym: 's = σ + it',
        meaning: 'Complex input: σ = Re(s) (horizontal axis), t = Im(s) (vertical height).',
      },
      {
        id: 'rho',
        sym: 'ρ = β + iγ',
        meaning: 'Non-trivial zero inside 0 < β < 1; the Riemann Hypothesis conjectures β = ½.',
      },
      {
        id: 'pole',
        sym: 's = 1, −2n',
        meaning: 'Simple pole at s = 1 and trivial zeros at negative even integers.',
      },
    ],
    links: [
      {
        label: 'Riemann (1859) Memoir — English Translation (PDF)',
        url: 'https://www.maths.tcd.ie/pub/HistMath/People/Riemann/Zeta/EZeta.pdf',
      },
      {
        label: 'Clay Mathematics Institute — Millennium Problem',
        url: 'https://www.claymath.org/millennium/riemann-hypothesis/',
      },
    ],
  },
  {
    id: 'hardy-theta',
    group: 'analytic',
    title: '2. Hardy Z(t) & Riemann–Siegel Theta θ(t)',
    epistemicTag: 'Established Theorem & Asymptotic Method',
    plainEnglish: (
      <>
        Checking where a 2D complex number hits zero in both real and imaginary directions is delicate. Rotating ζ(½ +
        it) by e<sup>iθ(t)</sup> makes the value equal its own conjugate — turning it into a crisp 1D real wave whose
        sign flips pinpoint zeros.
      </>
    ),
    formulas: [
      'Z(t) = e^{i\\theta(t)}\\zeta\\!\\left(\\tfrac{1}{2}+it\\right) \\in \\mathbb{R}',
      '\\theta(t) = \\operatorname{Im}\\ln\\Gamma\\!\\left(\\tfrac{1}{4}+\\tfrac{it}{2}\\right) - \\tfrac{t}{2}\\ln\\pi',
    ],
    summary: (
      <>
        By Riemann’s functional equation, Z(t) is strictly real-valued for real t. Sign changes locate simple roots via
        Brent’s method and are independently verified by closed-contour phase winding (+1).
      </>
    ),
    symbols: [
      {
        id: 'z',
        sym: 'Z(t)',
        meaning: 'Real-valued Hardy function; its real roots match critical-line zeros of ζ.',
      },
      {
        id: 'theta',
        sym: 'θ(t)',
        meaning: 'Riemann–Siegel phase rotation angle via Lanczos log-Gamma / Stirling series.',
      },
      {
        id: 'rot',
        sym: (
          <span>
            e<sup>iθ(t)</sup>
          </span>
        ),
        meaning: 'Unit-modulus rotation preserving |Z(t)| = |ζ(½ + it)|.',
      },
    ],
    links: [
      {
        label: 'NIST DLMF §25.10 — Riemann–Siegel Formula & Z(t)',
        url: 'https://dlmf.nist.gov/25.10',
      },
      {
        label: 'Borwein (2000) — Efficient Zeta Evaluation Paper (PDF)',
        url: 'https://www.cecm.sfu.ca/personal/pborwein/PAPERS/P155.pdf',
      },
    ],
  },
  {
    id: 'grams-law',
    group: 'analytic',
    title: '3. Gram’s Law & Close-Pair Heuristics',
    epistemicTag: 'Numerical Observation & Heuristic',
    plainEnglish: (
      <>
        Gram points are mileposts where θ(t) completes another half-turn (kπ). Usually each block [g<sub>k</sub>, g
        <sub>k+1</sub>] holds one zero — like one house per street block — but infinitely often one block holds 0 zeros
        and its neighbor holds 2 (first at k = 125/126).
      </>
    ),
    formulas: [
      '\\theta(g_k) = k\\pi \\quad (k \\ge -1)',
      '\\delta_n = \\frac{(\\gamma_{n+1} - \\gamma_n)\\ln(\\gamma_n / 2\\pi)}{2\\pi}',
    ],
    summary: (
      <>
        Gram (1903) observed intervals [g<sub>k</sub>, g<sub>k+1</sub>] typically enclose one zero, failing infinitely
        often (first at t ≈ 282.45). Normalized spacing δ<sub>n</sub> &lt; threshold flags unusually tight pairs.
      </>
    ),
    symbols: [
      {
        id: 'gk',
        sym: (
          <span>
            g<sub>k</sub>
          </span>
        ),
        meaning: 'k-th Gram point solved via Newton–Raphson on θ(t) = kπ.',
      },
      {
        id: 'dn',
        sym: (
          <span>
            δ<sub>n</sub>
          </span>
        ),
        meaning: 'Unfolded spacing normalized by local mean zero density.',
      },
      {
        id: 'tau',
        sym: (
          <span>
            δ<sub>n</sub> &lt; τ
          </span>
        ),
        meaning: 'Configurable heuristic (default 0.15) flagging compressed Lehmer-like pairs.',
      },
    ],
    links: [
      {
        label: 'Lehmer (1956) — Extended Computation & Lehmer Phenomenon',
        url: 'https://doi.org/10.1112/S0025579300001753',
      },
      {
        label: 'Odlyzko — Zeta Zeros & Spacing Research Archive',
        url: 'https://www-users.cse.umn.edu/~odlyzko/doc/zeta.html',
      },
    ],
  },
  {
    id: 'explicit-formula',
    group: 'applications',
    title: '4. Explicit Formula & Prime-Power Waves',
    epistemicTag: 'Established Theorem (Riemann / von Koch)',
    plainEnglish: (
      <>
        Prime numbers look unpredictable one by one, yet Chebyshev’s prime staircase ψ(x) can be reconstructed directly
        from zeta zeros. Each zero γ adds a cosine ripple over ln x — turning prime counting into wave interference.
      </>
    ),
    formulas: [
      '\\psi(x) = x - \\sum_{\\rho}\\frac{x^\\rho}{\\rho} - \\ln(2\\pi) - \\tfrac{1}{2}\\ln(1 - x^{-2})',
      '|\\psi(x) - x| = O\\!\\left(\\sqrt{x}\\ln^2 x\\right) \\iff \\text{RH}',
    ],
    summary: (
      <>
        Riemann (1859) and von Mangoldt proved that the prime-power sum ψ(x) equals x minus harmonics driven by every
        zero ρ = β + iγ. Von Koch (1901) proved RH holds if and only if the error stays within O(√x ln²x).
      </>
    ),
    symbols: [
      {
        id: 'psi',
        sym: 'ψ(x)',
        meaning: (
          <span>
            Chebyshev function summing ln p over all prime powers p<sup>k</sup> ≤ x.
          </span>
        ),
      },
      {
        id: 'xrho',
        sym: (
          <span>
            x<sup>ρ</sup> / ρ
          </span>
        ),
        meaning: (
          <span>
            Harmonic term of amplitude x<sup>β</sup> and log-frequency γ; any β &gt; ½ causes instability.
          </span>
        ),
      },
      {
        id: 'spec',
        sym: 'S(ω)',
        meaning: 'Prime-power Fourier transform whose peaks emerge at zero heights γ.',
      },
    ],
    links: [
      {
        label: 'von Koch (1901) — Sur la distribution des nombres premiers (RH Bound)',
        url: 'https://doi.org/10.1007/BF02403071',
      },
      {
        label: 'Riemann (1859) — Primes Less Than a Given Magnitude (PDF)',
        url: 'https://www.maths.tcd.ie/pub/HistMath/People/Riemann/Zeta/EZeta.pdf',
      },
    ],
  },
  {
    id: 'quantum-chaos',
    group: 'applications',
    title: '5. Quantum Chaos & GUE Random Matrices',
    epistemicTag: 'Theorem (GUE) + Montgomery–Odlyzko Conjecture',
    plainEnglish: (
      <>
        Purely independent random numbers clump together, whereas heavy atomic nuclei and Riemann zeros push apart like
        repelling charges. Unfolded zero spacings obey the exact laws of eigenvalues from complex Hermitian GUE random
        matrices.
      </>
    ),
    formulas: [
      'P_{\\text{GUE}}(s) \\approx \\frac{32}{\\pi^2}\\,s^2 e^{-4s^2/\\pi}',
      'R_2(u) = 1 - \\left(\\frac{\\sin\\pi u}{\\pi u}\\right)^2',
    ],
    summary: (
      <>
        Montgomery (1973) proved zero pair correlation matches the GUE sine kernel for test functions supported inside
        (−1, 1). Odlyzko (1987–1992) verified this across millions of zeros up to t ≈ 10<sup>20</sup>, though a
        Hilbert–Pólya operator remains open.
      </>
    ),
    symbols: [
      {
        id: 'ps',
        sym: 'P(s)',
        meaning: 'Normalized level spacing density with quadratic repulsion P(s) ~ s² as s → 0.',
      },
      {
        id: 'r2',
        sym: (
          <span>
            R<sub>2</sub>(u)
          </span>
        ),
        meaning: 'Pair correlation measuring density of zero pairs separated by u mean spacings.',
      },
      {
        id: 'ratio',
        sym: '⟨r̃⟩',
        meaning: 'Adjacent spacing ratio (~0.603 for GUE chaos vs. ~0.386 for Poisson).',
      },
    ],
    links: [
      {
        label: 'Montgomery (1973) — Pair Correlation of Zeros of ζ(s) (PDF)',
        url: 'https://www-personal.umich.edu/~hlm/pdf/zeta_zeros/pair_corr.pdf',
      },
      {
        label: 'Keating & Snaith (2000) — Random Matrix Theory & ζ(½ + it)',
        url: 'https://doi.org/10.1007/s002200000261',
      },
      {
        label: 'Odlyzko (1992) — 10²⁰-th Zero & 175 Million Neighbors (PDF)',
        url: 'https://www-users.cse.umn.edu/~odlyzko/unpublished/zeta.10to20.1992.pdf',
      },
    ],
  },
  {
    id: 'verification-ml',
    group: 'applications',
    title: '6. High-t Zero Verification & Statistical ML',
    epistemicTag: 'Numerical Analysis + Empirical Validation',
    plainEnglish: (
      <>
        Machine learning can recognize prime-phase correlations and propose where the next zero sits, yet no statistical
        guess counts as mathematical proof. Every predicted height is strictly verified by bracketing a Hardy Z(t) sign
        change and refining with Brent’s method.
      </>
    ),
    formulas: [
      '\\bar{N}(T) = \\frac{T}{2\\pi}\\ln\\!\\left(\\frac{T}{2\\pi e}\\right) + \\frac{7}{8}',
      'Z(a)\\,Z(b) < 0 \\;\\xrightarrow{\\;\\text{Brent}\\;}\\; |\\zeta(\\tfrac{1}{2}+i\\gamma)| < 5\\times 10^{-5}',
    ],
    summary: (
      <>
        Brent (1979) and Turing’s method established rigorous zero counting via Z(t) sign flips and Riemann–von
        Mangoldt expectations. Odlyzko &amp; Schönhage (1988) introduced FFT-accelerated multi-point evaluation for
        massive high-t searches.
      </>
    ),
    symbols: [
      {
        id: 'nbar',
        sym: 'N̄(T)',
        meaning: 'Riemann–von Mangoldt smooth estimate of total zeros with 0 < γ ≤ T.',
      },
      {
        id: 'gpred',
        sym: (
          <span>
            γ<sub>pred</sub>
          </span>
        ),
        meaning: 'Residual Adam MLP zero-height proposal before analytical root verification.',
      },
      {
        id: 'res',
        sym: '|ζ(½ + iγ)|',
        meaning: 'Exact critical-line residual evaluated via Hardy Z(t) up to t = 100,000.',
      },
    ],
    links: [
      {
        label: 'Brent (1979) — On the Zeros of ζ(s) in the Critical Strip (AMS)',
        url: 'https://www.ams.org/journals/mcom/1979-33-148/S0025-5718-1979-0537983-2/',
      },
      {
        label: 'Odlyzko & Schönhage (1988) — Fast Multiple Evaluations of ζ(s)',
        url: 'https://doi.org/10.2307/2000939',
      },
    ],
  },
];

export function TheoryReferencePanel() {
  const [isOpen, setIsOpen] = useState(false);
  const [topicFilter, setTopicFilter] = useState<TopicGroup>('all');

  const visibleCards =
    topicFilter === 'all' ? THEORY_CARDS : THEORY_CARDS.filter((c) => c.group === topicFilter);

  return (
    <section className="rounded-lg border border-stone-200 bg-white overflow-hidden">
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-stone-50/60">
        <div className="flex items-center gap-2.5">
          <BookOpen className="h-4 w-4 text-blue-600 shrink-0" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Mathematical Foundations, Plain-English Intuition &amp; Primary Sources
            </h2>
            <p className="text-xs text-slate-500">
              Riemann Hypothesis, Hardy Z(t), Gram’s Law, Explicit Formula, Quantum Chaos &amp; Primary Research Papers.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          aria-expanded={isOpen}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-stone-100 border border-stone-200 text-xs font-semibold text-slate-700 transition-colors"
        >
          <span>{isOpen ? 'Collapse Reference' : `Read Theory & Sources (${THEORY_CARDS.length})`}</span>
          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-4 pt-3 pb-1 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500">
              Primary theorems, conjectures, and peer-reviewed papers backing all 4 observatory tabs
            </span>
            <div className="inline-flex flex-wrap rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: `All Topics (${THEORY_CARDS.length})` },
                  { id: 'analytic', label: 'Analytic Zeta & Gram (1–3)' },
                  { id: 'applications', label: 'Primes, GUE Chaos & ML (4–6)' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTopicFilter(tab.id)}
                  className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                    topicFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 pt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleCards.map((card) => (
              <article
                key={card.id}
                className="rounded-lg border border-stone-200 bg-stone-50/50 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <div className="space-y-1">
                    <span className="inline-block text-[10px] font-semibold uppercase tracking-wide text-slate-600 bg-stone-200/70 px-2 py-0.5 rounded">
                      {card.epistemicTag}
                    </span>
                    <h3 className="font-display text-base font-semibold text-slate-900">{card.title}</h3>
                  </div>

                  <div className="rounded-md bg-amber-50/80 border border-amber-200/80 p-3 text-xs leading-relaxed text-amber-950">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-900 mb-1">
                      <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
                      <span>Intuition</span>
                    </div>
                    {card.plainEnglish}
                  </div>

                  <div className="rounded-md bg-white border border-stone-200 px-2.5 py-2 text-slate-900 space-y-0.5">
                    {card.formulas.map((tex, i) => (
                      <KatexBlock key={i} tex={tex} />
                    ))}
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600">{card.summary}</p>

                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Symbol Legend
                    </div>
                    {card.symbols.map((item) => (
                      <div key={item.id} className="text-xs text-slate-700 leading-snug">
                        <span className="font-mono font-semibold text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded mr-1.5">
                          {item.sym}
                        </span>
                        <span>{item.meaning}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-stone-200 space-y-1.5">
                  {card.links.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline"
                    >
                      <span>{link.label}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}