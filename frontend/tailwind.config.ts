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
          DEFAULT: "#041627",
          foreground: "#ffffff",
        },
        secondary: {
          DEFAULT: "#006492",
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
        "primary-container": "#1a2b3c",
        "on-primary-container": "#8192a7",
        "primary-fixed": "#d2e4fb",
        "primary-fixed-dim": "#b7c8de",
        "on-primary-fixed": "#0b1d2d",
        "on-primary-fixed-variant": "#38485a",
        "on-secondary": "#ffffff",
        "secondary-container": "#58bcfd",
        "on-secondary-container": "#004a6d",
        "secondary-fixed": "#cae6ff",
        "secondary-fixed-dim": "#8ccdff",
        "on-secondary-fixed": "#001e2f",
        "on-secondary-fixed-variant": "#004b6f",
        "tertiary": "#001916",
        "on-tertiary": "#ffffff",
        "tertiary-container": "#00302b",
        "on-tertiary-container": "#29a195",
        "tertiary-fixed": "#89f5e7",
        "tertiary-fixed-dim": "#6bd8cb",
        "on-tertiary-fixed": "#00201d",
        "on-tertiary-fixed-variant": "#005049",
        "on-error": "#ffffff",
        "error-container": "#ffdad6",
        "on-error-container": "#93000a",
        "surface": "#f7f9fb",
        "surface-dim": "#d8dadc",
        "surface-bright": "#f7f9fb",
        "surface-container-lowest": "#ffffff",
        "surface-container-low": "#f2f4f6",
        "surface-container": "#eceef0",
        "surface-container-high": "#e6e8ea",
        "surface-container-highest": "#e0e3e5",
        "surface-variant": "#e0e3e5",
        "on-surface": "#191c1e",
        "on-surface-variant": "#44474c",
        "outline": "#74777d",
        "outline-variant": "#c4c6cd",
        "inverse-surface": "#2d3133",
        "inverse-on-surface": "#eff1f3",
        "inverse-primary": "#b7c8de",
        "surface-tint": "#4f6073",
        "on-background": "#191c1e",
        success: {
          DEFAULT: "#0f7a5c",
          light: "#d5f5ea",
        },
        warning: {
          DEFAULT: "#a15c00",
          light: "#ffe9c7",
        },
        info: {
          DEFAULT: "#006492",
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
        ambient: "0 8px 24px rgba(25, 28, 30, 0.04)",
        float: "0 12px 32px rgba(25, 28, 30, 0.08)",
      },
      backgroundImage: {
        "cta-gradient": "linear-gradient(135deg, #041627 0%, #1a2b3c 100%)",
        "ai-gradient": "linear-gradient(135deg, #006492 0%, #58bcfd 100%)",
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
