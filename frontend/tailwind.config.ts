import type { Config } from "tailwindcss";

// NOTE: Tailwind v4 — most theme config lives in globals.css via @theme {}
// This file is kept for any v3-compat plugins or IDE tooling that reads it.
const config: Config = {
    darkMode: "class",
    content: [
        "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    ],
    theme: {
        extend: {},
    },
    plugins: [],
};

export default config;
