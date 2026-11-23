import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: "#0B1F3A",
        amber: "#F5A623",
        ink: "#10223D",
        muted: "#6B7280",
        card: "#EEF2F7",
        charcoal: "#2C2C2C",
      },
      fontFamily: {
        sans: ["var(--font-ibm-plex-mono)", "ui-monospace", "monospace"],
        display: ["var(--font-ibm-plex-mono)", "ui-monospace", "monospace"],
        mono: ["var(--font-ibm-plex-mono)", "ui-monospace", "monospace"],
      },
      borderRadius: {
        card: "1.25rem",
      },
    },
  },
  plugins: [],
};

export default config;
