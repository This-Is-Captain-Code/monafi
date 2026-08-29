import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        ink: "#0a0a0b",
        panel: "#111113",
        edge: "#1e1e22",
        muted: "#6f6f7a",
        accent: "#836ef9",
        accentdim: "#5b4bc4",
        ok: "#3ecf8e",
        warn: "#f5a524",
        bad: "#f4436c",
      },
      keyframes: {
        shimmer: { "0%": { backgroundPosition: "-200% 0" }, "100%": { backgroundPosition: "200% 0" } },
        risein: { "0%": { opacity: "0", transform: "translateY(6px)" }, "100%": { opacity: "1", transform: "none" } },
        pulsedot: { "0%,100%": { opacity: "0.35" }, "50%": { opacity: "1" } },
      },
      animation: {
        shimmer: "shimmer 2.2s linear infinite",
        risein: "risein 260ms cubic-bezier(.2,.7,.3,1) both",
        pulsedot: "pulsedot 1.2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
