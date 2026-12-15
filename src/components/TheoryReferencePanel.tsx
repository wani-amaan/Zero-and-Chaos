import { useEffect, useRef, useState } from 'react';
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

interface TheoryCard {
  title: string;
  epistemicTag: string;
  plainEnglish: string;
  formulas: string[];
  summary: string;
  symbols: Array<{ sym: string; meaning: string }>;
  links: Array<{ label: string; url: string }>;
}

const THEORY_CARDS: TheoryCard[] = [
  {
    title: '1. The Riemann Hypothesis & Analytic Continuation',
    epistemicTag: 'Theorem (Continuation) + Conjecture (RH)',
    plainEnglish:
      'Think of prime numbers (2, 3, 5, 7, 11…) as hidden frequencies inside a wave landscape. Wherever the wave drops to zero inside the vertical Critical Strip (0 < σ < 1), you hit a non-trivial zero. Riemann conjectured every one lies on σ = 1/2—still unproven.',
    formulas: [
      '\\zeta(s) = \\sum_{n=1}^{\\infty} \\frac{1}{n^s} \\quad (\\operatorname{Re}(s) > 1)',
      '\\zeta(\\rho)=0,\\; 0<\\operatorname{Re}(\\rho)<1',
      '\\implies \\operatorname{Re}(\\rho)=\\tfrac{1}{2} \\quad \\text{(RH Conjecture)}',
    ],
    summary:
      'The Dirichlet series converges for Re(s) > 1. Analytic continuation extends ζ(s) to all s ≠ 1, giving trivial zeros at s = −2, −4, −6, … and non-trivial zeros inside 0 < Re(s) < 1.',
    symbols: [
      { sym: 's = σ + it', meaning: 'Complex input: σ = Re(s) (horizontal axis), t = Im(s) (vertical height).' },
      { sym: 'ρ = β + iγ', meaning: 'Non-trivial zero inside 0 < β < 1; RH conjectures β = 1/2.' },
      { sym: 's = 1 / −2n', meaning: 'Simple pole at s = 1 and trivial zeros at negative even integers.' },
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
    title: '2. Hardy Z(t) & Riemann–Siegel Theta θ(t)',
    epistemicTag: 'Established Theorem & Asymptotic Method',
    plainEnglish:
      'Checking where a 2D complex number hits zero in both real and imaginary directions is delicate. Rotating ζ(1/2 + it) by exp(iθ(t)) makes the value equal its own conjugate—turning it into a crisp 1D real wave.',
    formulas: [
      'Z(t) = e^{i\\theta(t)}\\zeta\\!\\left(\\tfrac{1}{2}+it\\right) \\in \\mathbb{R}',
      '\\theta(t) = \\operatorname{Im}\\ln\\Gamma\\!\\left(\\tfrac{1}{4}+\\tfrac{it}{2}\\right) - \\tfrac{t}{2}\\ln\\pi',
    ],
    summary:
      'By Riemann’s functional equation, Z(t) is strictly real-valued for real t. Sign changes locate simple roots via Brent’s method and are independently verified by closed-contour phase winding (+1).',
    symbols: [
      { sym: 'Z(t)', meaning: 'Real-valued Hardy function; its roots match critical-line zeros of ζ.' },
      { sym: 'θ(t)', meaning: 'Riemann–Siegel phase rotation angle via Lanczos log-Gamma / Stirling.' },
      { sym: 'e^{iθ(t)}', meaning: 'Unit-modulus rotation preserving |Z(t)| = |ζ(1/2 + it)|.' },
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
    title: '3. Gram’s Law & Close-Pair Heuristics',
    epistemicTag: 'Numerical Observation & Heuristic',
    plainEnglish:
      'Gram points are mileposts where θ(t) completes another half-turn (kπ). Usually each block [g_k, g_{k+1}] holds one zero—like one house per street block—but infinitely often one block holds 0 zeros and its neighbor holds 2 (first at k = 125/126).',
    formulas: [
      '\\theta(g_k) = k\\pi \\quad (k \\ge -1)',
      '\\delta_n = \\frac{(\\gamma_{n+1} - \\gamma_n)\\ln(\\gamma_n / 2\\pi)}{2\\pi}',
    ],
    summary:
      'Gram (1903) observed intervals [g_k, g_{k+1}] typically enclose one zero, failing infinitely often (first at t ≈ 282.45). Normalized spacing δ_n < threshold flags tight pairs.',
    symbols: [
      { sym: 'g_k', meaning: 'k-th Gram point solved via Newton–Raphson on θ(t) = kπ.' },
      { sym: 'δ_n', meaning: 'Unfolded spacing normalized by local mean zero density.' },
      { sym: 'δ_n < τ', meaning: 'Configurable heuristic (default 0.15) flagging close zero pairs.' },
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
];

export function TheoryReferencePanel() {
  const [isOpen, setIsOpen] = useState(false);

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
              Riemann Hypothesis, Hardy Z(t) &amp; θ(t) symbol legend, Gram’s Law, and primary research links.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          aria-expanded={isOpen}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-stone-100 border border-stone-200 text-xs font-semibold text-slate-700 transition-colors"
        >
          <span>{isOpen ? 'Collapse Reference' : 'Read Theory & Sources (3)'}</span>
          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="p-4 pt-3 border-t border-stone-200 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {THEORY_CARDS.map((card) => (
              <article
                key={card.title}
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
                      <div key={item.sym} className="text-xs text-slate-700 leading-snug">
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