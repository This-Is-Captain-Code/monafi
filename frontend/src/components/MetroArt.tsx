"use client";

/**
 * Side-view metro on a track, drawn in monafi's palette. Original line art in
 * the flat two-tone style — outline in the accent, translucent fills, rounded
 * nose, rolling stock on sleepers — with the wave running underneath it.
 */
export function MetroArt() {
  return (
    <div className="animate-risein select-none py-2" aria-hidden>
      <svg
        viewBox="0 0 560 200"
        className="h-[200px] w-full"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <linearGradient id="body" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#836ef9" stopOpacity="0.20" />
            <stop offset="1" stopColor="#836ef9" stopOpacity="0.08" />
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
          <linearGradient id="rail" x1="0" x2="1">
            <stop offset="0" stopColor="#836ef9" stopOpacity="0" />
            <stop offset="0.15" stopColor="#836ef9" stopOpacity="0.6" />
            <stop offset="0.85" stopColor="#836ef9" stopOpacity="0.6" />
            <stop offset="1" stopColor="#836ef9" stopOpacity="0" />
          </linearGradient>
        </defs>

        <g transform="translate(122 40)">
          {/* carriage: flat tail, nose rounded into the direction of travel */}
          <path
            d="M3 3 H240 C286 3 322 26 325 47 C326 59 317 70 301 70 H3 Z"
            fill="url(#body)"
            stroke="#836ef9"
            strokeWidth="3"
          />

          {/* section divider */}
          <path d="M78 4 V69" stroke="#836ef9" strokeWidth="2.4" opacity="0.55" />

          {/* windows */}
          {[26, 96].map((x) => (
            <g key={x}>
              <rect
                x={x}
                y="15"
                width="34"
                height="27"
                rx="4"
                fill="#836ef9"
                fillOpacity="0.26"
                stroke="#836ef9"
                strokeWidth="2.6"
              />
              <path d={`M${x + 17} 24 v9`} stroke="#836ef9" strokeWidth="2.4" opacity="0.85" />
            </g>
          ))}

          {/* door, rounded at the top */}
          <path
            d="M156 70 V44 a17 17 0 0 1 34 0 V70"
            fill="#836ef9"
            fillOpacity="0.20"
            stroke="#836ef9"
            strokeWidth="2.8"
          />
          <path d="M173 48 v14" stroke="#836ef9" strokeWidth="2.4" opacity="0.85" />

          {/* windscreen tucked into the nose */}
          <path
            d="M258 18 V44 a4 4 0 0 0 4 4 H309"
            stroke="#836ef9"
            strokeWidth="2.8"
            opacity="0.9"
          />

          {/* skirt */}
          <path d="M3 58 H299" stroke="#836ef9" strokeWidth="2.4" opacity="0.5" />
          <path d="M3 64 H296" stroke="#836ef9" strokeWidth="2.4" opacity="0.3" />

          {/* bogies */}
          {[58, 168, 258].map((x) => (
            <circle
              key={x}
              cx={x}
              cy="78"
              r="9"
              fill="#0a0a0b"
              stroke="#836ef9"
              strokeWidth="3"
            />
          ))}
        </g>

        {/* rail and sleepers */}
        <path d="M40 131 H520" stroke="url(#rail)" strokeWidth="4" />
        <g fill="#836ef9" fillOpacity="0.22">
          {Array.from({ length: 13 }, (_, i) => (
            <rect key={i} x={58 + i * 36} y="136" width="17" height="9" rx="2.5" />
          ))}
        </g>

        {/* the wave underneath */}
        <path
          d="M20 172c40 0 40-22 80-22s40 22 80 22 40-22 80-22 40 22 80 22 40-22 80-22 40 22 80 22"
          stroke="url(#wave)"
          strokeWidth="2.6"
        />
        <path
          d="M20 188c40 0 40-17 80-17s40 17 80 17 40-17 80-17 40 17 80 17 40-17 80-17 40 17 80 17"
          stroke="url(#wave2)"
          strokeWidth="2.2"
        />
      </svg>
    </div>
  );
}
