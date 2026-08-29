"use client";

/**
 * A little metro running along a line, with a wave underneath it. Pure line
 * art so it stays crisp at any size and needs no assets.
 */
export function MetroArt() {
  return (
    <div className="animate-risein select-none" aria-hidden>
      <svg
        viewBox="0 0 560 200"
        className="h-[200px] w-full"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <linearGradient id="rail" x1="0" x2="1">
            <stop offset="0" stopColor="#836ef9" stopOpacity="0" />
            <stop offset="0.2" stopColor="#836ef9" stopOpacity="0.7" />
            <stop offset="0.8" stopColor="#836ef9" stopOpacity="0.7" />
            <stop offset="1" stopColor="#836ef9" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="wave" x1="0" x2="1">
            <stop offset="0" stopColor="#836ef9" stopOpacity="0" />
            <stop offset="0.5" stopColor="#836ef9" stopOpacity="0.55" />
            <stop offset="1" stopColor="#3ecf8e" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="wave2" x1="0" x2="1">
            <stop offset="0" stopColor="#3ecf8e" stopOpacity="0" />
            <stop offset="0.5" stopColor="#836ef9" stopOpacity="0.22" />
            <stop offset="1" stopColor="#836ef9" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* the line, with stations along it */}
        <path d="M40 96h480" stroke="url(#rail)" strokeWidth="2" />
        {[
          [96, "#eab308"],
          [176, "#3b82f6"],
          [384, "#ec4899"],
          [464, "#22c55e"],
        ].map(([x, color]) => (
          <g key={x as number}>
            <circle cx={x as number} cy="96" r="5.5" fill="#0a0a0b" stroke={color as string} strokeWidth="2" />
          </g>
        ))}

        {/* the train */}
        <g transform="translate(228 42)">
          {/* body */}
          <rect
            x="0"
            y="8"
            width="104"
            height="46"
            rx="16"
            stroke="#836ef9"
            strokeWidth="2.2"
          />
          {/* roof line */}
          <path d="M22 8v-6a6 6 0 0 1 6-6h48a6 6 0 0 1 6 6v6" stroke="#836ef9" strokeWidth="2.2" opacity="0.75" />
          {/* windscreen */}
          <rect x="12" y="18" width="34" height="18" rx="6" stroke="#c9c9d2" strokeWidth="1.8" opacity="0.75" />
          <rect x="58" y="18" width="34" height="18" rx="6" stroke="#c9c9d2" strokeWidth="1.8" opacity="0.75" />
          {/* door seam */}
          <path d="M52 12v38" stroke="#c9c9d2" strokeWidth="1.5" opacity="0.35" />
          {/* headlights */}
          <circle cx="14" cy="46" r="2.6" fill="#3ecf8e" />
          <circle cx="90" cy="46" r="2.6" fill="#3ecf8e" />
          {/* wheels */}
          <circle cx="30" cy="58" r="5" stroke="#836ef9" strokeWidth="2" />
          <circle cx="74" cy="58" r="5" stroke="#836ef9" strokeWidth="2" />
          {/* motion ticks */}
          <g stroke="#836ef9" strokeWidth="2" opacity="0.5">
            <path d="M-16 22h-14" />
            <path d="M-10 34h-22" />
            <path d="M-16 46h-14" />
          </g>
        </g>

        {/* the wave underneath */}
        <path
          d="M20 150c40 0 40-26 80-26s40 26 80 26 40-26 80-26 40 26 80 26 40-26 80-26 40 26 80 26"
          stroke="url(#wave)"
          strokeWidth="2.4"
        />
        <path
          d="M20 168c40 0 40-20 80-20s40 20 80 20 40-20 80-20 40 20 80 20 40-20 80-20 40 20 80 20"
          stroke="url(#wave2)"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}
