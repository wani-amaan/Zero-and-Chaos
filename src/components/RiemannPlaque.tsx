export function RiemannPlaque() {
  return (
    <div className="rounded-lg border border-stone-200 bg-gradient-to-br from-[#FAF7F0] to-white p-3 flex items-center gap-3 shadow-2xs">
      <div className="shrink-0 w-16 h-[74px] rounded-md border border-stone-300 bg-[#F4EFE6] overflow-hidden shadow-inner flex items-center justify-center">
        <svg
          viewBox="0 0 96 112"
          className="w-full h-full"
          role="img"
          aria-label="Engraved portrait of Bernhard Riemann"
        >
          <defs>
            <radialGradient id="riemannPaper" cx="50%" cy="42%" r="60%">
              <stop offset="0%" stopColor="#FCF9F2" />
              <stop offset="100%" stopColor="#E7DEC9" />
            </radialGradient>
            <clipPath id="ovalClip">
              <ellipse cx="48" cy="56" rx="40" ry="48" />
            </clipPath>
          </defs>

          <rect width="96" height="112" fill="url(#riemannPaper)" />
          <ellipse
            cx="48"
            cy="56"
            rx="41"
            ry="49"
            fill="none"
            stroke="#78716C"
            strokeWidth="1.2"
          />

          <g clipPath="url(#ovalClip)">
            {/* Fine engraving hatch backdrop */}
            <g stroke="#B6AB96" strokeWidth="0.45" opacity="0.45">
              <line x1="8" y1="22" x2="88" y2="22" />
              <line x1="8" y1="28" x2="88" y2="28" />
              <line x1="8" y1="34" x2="88" y2="34" />
              <line x1="8" y1="40" x2="88" y2="40" />
              <line x1="8" y1="46" x2="88" y2="46" />
              <line x1="8" y1="52" x2="88" y2="52" />
            </g>

            {/* 19th-century coat & high collar */}
            <path d="M12 112 C16 88, 30 82, 48 82 C66 82, 80 88, 84 112 Z" fill="#1E293B" />
            <path d="M36 82 L48 97 L60 82 Z" fill="#F8FAFC" stroke="#475569" strokeWidth="0.9" />
            <path d="M44 88 L48 103 L52 88 Z" fill="#334155" />
            <path d="M34 82 L42 104" stroke="#0F172A" strokeWidth="1.2" />
            <path d="M62 82 L54 104" stroke="#0F172A" strokeWidth="1.2" />

            {/* Neck & face contour */}
            <path d="M40 72 L40 84 L56 84 L56 72 Z" fill="#E6D5B8" />
            <path
              d="M31 44 C31 28, 65 28, 65 44 C65 61, 58 76, 48 77 C38 76, 31 61, 31 44 Z"
              fill="#F3E6CE"
              stroke="#334155"
              strokeWidth="1.25"
            />

            {/* Ears */}
            <path d="M31 47 C28 47, 28 56, 31 57" fill="#E6D5B8" stroke="#334155" strokeWidth="1.1" />
            <path d="M65 47 C68 47, 68 56, 65 57" fill="#E6D5B8" stroke="#334155" strokeWidth="1.1" />

            {/* Swept wavy hair & broad forehead */}
            <path
              d="M29 47 C27 32, 34 21, 48 21 C62 21, 69 32, 67 47 C65 37, 58 32, 48 32 C38 32, 31 37, 29 47 Z"
              fill="#292524"
            />
            <path
              d="M33 34 C39 27, 56 26, 63 34"
              fill="none"
              stroke="#57534E"
              strokeWidth="0.9"
            />

            {/* Expressive brow, thoughtful eyes & spectacles */}
            <path d="M36 44 Q41 42 45 44" fill="none" stroke="#1C1917" strokeWidth="1.2" />
            <path d="M51 44 Q55 42 60 44" fill="none" stroke="#1C1917" strokeWidth="1.2" />
            <circle cx="40.5" cy="47.5" r="1.4" fill="#1C1917" />
            <circle cx="55.5" cy="47.5" r="1.4" fill="#1C1917" />
            <ellipse cx="40.5" cy="47.5" rx="5.2" ry="3.7" fill="none" stroke="#475569" strokeWidth="0.9" />
            <ellipse cx="55.5" cy="47.5" rx="5.2" ry="3.7" fill="none" stroke="#475569" strokeWidth="0.9" />
            <line x1="45.7" y1="47.5" x2="50.3" y2="47.5" stroke="#475569" strokeWidth="0.9" />

            {/* Nose */}
            <path d="M48 46 L46.5 56.5 L50 57.5" fill="none" stroke="#44403C" strokeWidth="1.05" strokeLinecap="round" />

            {/* Classic full Riemann beard & mustache */}
            <path
              d="M31 54 C31 70, 38 82, 48 83 C58 82, 65 70, 65 54 C61 61, 56 62, 48 62 C40 62, 35 61, 31 54 Z"
              fill="#292524"
            />
            <path
              d="M39 59 C43 57, 53 57, 57 59 C54 62, 42 62, 39 59 Z"
              fill="#1C1917"
            />
            <path
              d="M44 63 Q48 64.5 52 63"
              fill="none"
              stroke="#D6D3D1"
              strokeWidth="0.8"
              opacity="0.7"
            />
            {/* Beard crosshatch detail */}
            <g stroke="#57534E" strokeWidth="0.6" opacity="0.65">
              <line x1="39" y1="67" x2="41" y2="78" />
              <line x1="44" y1="68" x2="45" y2="80" />
              <line x1="48" y1="68" x2="48" y2="81" />
              <line x1="52" y1="68" x2="51" y2="80" />
              <line x1="57" y1="67" x2="55" y2="78" />
            </g>
          </g>
        </svg>
      </div>

      <div className="min-w-0 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-bold text-slate-900">
            Bernhard Riemann (1826–1866)
          </span>
          <span className="font-mono text-[10px] text-amber-800 bg-amber-100/80 border border-amber-200 px-1.5 py-0.5 rounded">
            1859 Note
          </span>
        </div>
        <p className="text-[11px] italic text-slate-700 leading-snug">
          “Dropped an 8-page paper, wrote ‘one would wish for a stricter proof,’ and left computer scientists debugging zeros for the next 167 years.”
        </p>
        <p className="text-[10px] text-slate-500">
          Satirical lab caption • Dedicated to why smooth ζ(s) waves lock onto every prime.
        </p>
      </div>
    </div>
  );
}