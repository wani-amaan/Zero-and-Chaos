import { useState } from 'react';

export function RiemannPlaque() {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="rounded-xl border border-stone-200 bg-gradient-to-br from-[#FAF7F0] via-white to-[#F5F2EA] p-3.5 flex items-center gap-3.5 shadow-xs">
      <div className="shrink-0 w-20 h-24 rounded-lg border border-stone-300 bg-[#EFE9DA] overflow-hidden shadow-inner relative flex items-center justify-center">
        {!imgFailed ? (
          <img
            src="/riemann.jpg"
            alt="Bernhard Riemann (1863 Göttingen portrait)"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-top sepia-[0.18] contrast-[1.05]"
          />
        ) : (
          <svg
            viewBox="0 0 96 112"
            className="w-full h-full"
            role="img"
            aria-label="Portrait of Bernhard Riemann"
          >
            <rect width="96" height="112" fill="#EFE9DA" />
            <path d="M12 112 C16 88, 30 82, 48 82 C66 82, 80 88, 84 112 Z" fill="#1E293B" />
            <path d="M31 44 C31 28, 65 28, 65 44 C65 61, 58 76, 48 77 C38 76, 31 61, 31 44 Z" fill="#F3E6CE" stroke="#334155" strokeWidth="1.25" />
            <path d="M29 47 C27 32, 34 21, 48 21 C62 21, 69 32, 67 47 C65 37, 58 32, 48 32 C38 32, 31 37, 29 47 Z" fill="#292524" />
            <path d="M31 54 C31 70, 38 82, 48 83 C58 82, 65 70, 65 54 C61 61, 56 62, 48 62 C40 62, 35 61, 31 54 Z" fill="#292524" />
          </svg>
        )}
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/10 rounded-lg" />
      </div>

      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="font-display text-sm font-bold text-slate-900">
            Bernhard Riemann
          </span>
          <span className="font-mono text-[10px] font-semibold text-amber-900 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded">
            1863 Photo
          </span>
        </div>
        <p className="text-[11.5px] italic text-slate-800 leading-snug">
          “Dropped an 8-page paper in 1859, wrote ‘one would wish for a stricter proof,’ and left computer scientists debugging zeros for 167 years.”
        </p>
        <p className="text-[10px] text-slate-500">
          Satirical lab note • Why smooth ζ(s) waves still rule every prime.
        </p>
      </div>
    </div>
  );
}