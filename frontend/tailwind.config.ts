import type { Config } from "tailwindcss";

/**
 * Design tokens follow UI/DESIGN.md ("The Cognitive Architect"):
 * Material-3 style surface tiers + navy primary, ocean secondary, teal "AI" tertiary.
 * shadcn/ui tokens (background, card, muted …) are mapped onto the same palette in globals.css.
 */
const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "#1e1b4b",
          foreground: "#ffffff",
        },
        secondary: {
          DEFAULT: "#4f46e5",
          foreground: "#ffffff",
        },
        error: {
          DEFAULT: "#ba1a1a",
          foreground: "#ffffff",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        "on-primary": "#ffffff",
        "primary-container": "#312e81",
        "on-primary-container": "#c7d2fe",
        "primary-fixed": "#e0e7ff",
        "primary-fixed-dim": "#c7d2fe",
        "on-primary-fixed": "#1e1b4b",
        "on-primary-fixed-variant": "#3730a3",
        "on-secondary": "#ffffff",
        "secondary-container": "#a5b4fc",
        "on-secondary-container": "#312e81",
        "secondary-fixed": "#e0e7ff",
        "secondary-fixed-dim": "#c7d2fe",
        "on-secondary-fixed": "#1e1b4b",
        "on-secondary-fixed-variant": "#4338ca",
        "tertiary": "#042f2e",
        "on-tertiary": "#ffffff",
        "tertiary-container": "#134e4a",
        "on-tertiary-container": "#0d9488",
        "tertiary-fixed": "#ccfbf1",
        "tertiary-fixed-dim": "#5eead4",
        "on-tertiary-fixed": "#134e4a",
        "on-tertiary-fixed-variant": "#0f766e",
        "on-error": "#ffffff",
        "error-container": "#fee2e2",
        "on-error-container": "#b91c1c",
        "surface": "#f5f6fb",
        "surface-dim": "#d9deea",
        "surface-bright": "#f5f6fb",
        "surface-container-lowest": "#ffffff",
        "surface-container-low": "#eef1f9",
        "surface-container": "#e8ecf5",
        "surface-container-high": "#e2e7f1",
        "surface-container-highest": "#dfe5f0",
        "surface-variant": "#dfe5f0",
        "on-surface": "#0f172a",
        "on-surface-variant": "#475569",
        "outline": "#64748b",
        "outline-variant": "#cbd5e1",
        "inverse-surface": "#1e1b4b",
        "inverse-on-surface": "#e0e7ff",
        "inverse-primary": "#a5b4fc",
        "surface-tint": "#4f46e5",
        "on-background": "#0f172a",
        success: {
          DEFAULT: "#059669",
          light: "#d1fae5",
        },
        warning: {
          DEFAULT: "#b45309",
          light: "#fef3c7",
        },
        info: {
          DEFAULT: "#4f46e5",
          light: "#cae6ff",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        body: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        label: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        headline: ["var(--font-manrope)", "Manrope", "system-ui", "sans-serif"],
      },
      boxShadow: {
        ambient: "0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px rgba(79, 70, 229, 0.06)",
        float: "0 12px 32px rgba(79, 70, 229, 0.16)",
      },
      backgroundImage: {
        "cta-gradient": "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
        "ai-gradient": "linear-gradient(135deg, #0891b2 0%, #6366f1 100%)",
        "sidebar-gradient": "linear-gradient(180deg, #1e1b4b 0%, #312e81 100%)",
      },
      keyframes: {
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in-right": {
          "0%": { transform: "translateX(100%)" },
          "100%": { transform: "translateX(0)" },
        },
        "scale-in": {
          "0%": { opacity: "0", transform: "scale(0.95)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.3s ease-out",
        "slide-in-right": "slide-in-right 0.3s ease-out",
        "scale-in": "scale-in 0.2s ease-out",
        shimmer: "shimmer 2s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
