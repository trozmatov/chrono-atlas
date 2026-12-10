import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        atlas: {
          bg: "#0b1120",
          panel: "#111827",
          border: "#1f2937",
          accent: "#3b82f6",
          gold: "#f59e0b",
        },
      },
    },
  },
  plugins: [],
};

export default config;
