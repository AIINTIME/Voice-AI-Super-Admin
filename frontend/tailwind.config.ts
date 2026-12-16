import type { Config } from "tailwindcss";

// Design tokens for the Super Admin dashboard. The CSS itself is in app/styles.css.
const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      screens: {
        xs: "420px",
      },
      colors: {
        base: {
          DEFAULT: "#F2F8F4",
        },
        surface: {
          DEFAULT: "#FFFFFF",
        },
        accent: {
          blue: {
            50: "#E9F8F1",
            100: "#D3F0E2",
            200: "#A7E2C6",
            300: "#53D495",
            400: "#2DB672",
            500: "#2B9561",
            600: "#2F815A",
            700: "#26674A",
          },
          violet: {
            50: "#E8F7F0",
            100: "#D5F1E4",
            200: "#A8E2C7",
            300: "#47CB8E",
            400: "#31A36E",
            500: "#297B55",
            600: "#26674A",
            700: "#22543E",
          },
          teal: {
            50: "#EFFCFA",
            100: "#D8F6F0",
            200: "#B3ECE1",
            300: "#84DECD",
            400: "#5EEAD4",
            500: "#14B8A6",
            600: "#0D9488",
            700: "#0B7A70",
          },
          purple: {
            50: "#F5F3FF",
            100: "#EDE9FE",
            200: "#DDD6FE",
            300: "#C4B5FD",
            400: "#A78BFA",
            500: "#8B5CF6",
            600: "#7C3AED",
            700: "#6D28D9",
          },
          amber: {
            50: "#FFFBEB",
            100: "#FEF3C7",
            200: "#FDE68A",
            300: "#FCD34D",
            400: "#FBBF24",
            500: "#F59E0B",
            600: "#D97706",
            700: "#B45309",
          },
          cyan: {
            50: "#ECFEFF",
            100: "#E6F6ED",
            200: "#C7EFD9",
            300: "#A3E5C0",
            400: "#77D39F",
            500: "#34BD70",
            600: "#2C975C",
            700: "#29794D",
          },
          fuchsia: {
            50: "#FDF4FF",
            100: "#FAE8FF",
            200: "#F5D0FE",
            300: "#F0ABFC",
            400: "#E879F9",
            500: "#D946EF",
            600: "#C026D3",
            700: "#A21CAF",
          },
          orange: {
            50: "#FFF7ED",
            100: "#FFEDD5",
            200: "#FED7AA",
            300: "#FDBA74",
            400: "#FB923C",
            500: "#F97316",
            600: "#EA580C",
            700: "#C2410C",
          },
          deepblue: {
            50: "#E5F6EE",
            100: "#CEEFE0",
            200: "#A6E0C6",
            300: "#4ECD96",
            400: "#29895F",
            500: "#2A684D",
            600: "#225740",
            700: "#204835",
          },
        },
        graphite: {
          DEFAULT: "#1D2C25",
          light: "#32443b",
          dark: "#0E1A15",
        },
        status: {
          success: "#4ADE80",
          "success-bg": "#E9FBEF",
          "success-text": "#1E9152",
          warning: "#FBBF24",
          "warning-bg": "#FEF6E4",
          "warning-text": "#B4780A",
          danger: "#F87171",
          "danger-bg": "#FDEDED",
          "danger-text": "#C13A3A",
        },
        ink: {
          DEFAULT: "#132B20",
          muted: "#638976",
          dark: "#DCF3E8",
          "dark-muted": "#80AF99",
        },
      },
      fontFamily: {
        display: ["var(--font-automat)", "Arial", "system-ui", "sans-serif"],
        sans: ["var(--font-automat)", "Arial", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl2: "1.125rem",
        xl3: "1.75rem",
      },
      boxShadow: {
        "neu-raised":
          "0 10px 24px rgba(41,123,85,0.14), inset 0 1px 0 rgba(255,255,255,0.95)",
        "neu-raised-sm":
          "0 4px 12px rgba(41,123,85,0.10), inset 0 1px 0 rgba(255,255,255,0.95)",
        "neu-pressed":
          "inset 0 2px 6px rgba(41,123,85,0.14), inset 0 0 0 1px rgba(41,123,85,0.06)",
        glass:
          "0 8px 32px rgba(41,123,85,0.08), 0 1px 3px rgba(41,123,85,0.05), inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -1px 0 rgba(255,255,255,0.25)",
        "glass-lg":
          "0 24px 56px rgba(41,123,85,0.20), 0 6px 16px rgba(41,123,85,0.09), inset 0 1px 0 rgba(255,255,255,0.95)",
      },
      backgroundImage: {
        "gradient-accent": "linear-gradient(135deg, #297B55 0%, #2B9561 55%, #2DB46E 100%)",
      },
      transitionTimingFunction: {
        soft: "cubic-bezier(0.4, 0, 0.2, 1)",
      },
      keyframes: {
        // Dropdown menus: drop in from just above the trigger (grows from the top edge), leave a little faster.
        dropdownIn: {
          "0%": { opacity: "0", transform: "translateY(-8px) scale(0.97)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        dropdownOut: {
          "0%": { opacity: "1", transform: "translateY(0) scale(1)" },
          "100%": { opacity: "0", transform: "translateY(-6px) scale(0.98)" },
        },
        dropdownItem: {
          "0%": { opacity: "0", transform: "translateY(-4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        // A bottom sheet on a phone (the tenant picker's list): slides up from the bottom edge, leaves a little faster. The backdrop fades.
        sheetIn: {
          "0%": { transform: "translateY(100%)" },
          "100%": { transform: "translateY(0)" },
        },
        sheetOut: {
          "0%": { transform: "translateY(0)" },
          "100%": { transform: "translateY(100%)" },
        },
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        fadeOut: {
          "0%": { opacity: "1" },
          "100%": { opacity: "0" },
        },
        // Enable Modules: an outer card grows in from its top left corner, and the cards inside rise one after another.
        panelIn: {
          "0%": { opacity: "0", transform: "translateY(10px) scale(0.965)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        cardRise: {
          "0%": { opacity: "0", transform: "translateY(14px) scale(0.96)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
      },
      animation: {
        "dropdown-in": "dropdownIn 180ms cubic-bezier(0.16, 1, 0.3, 1) both",
        "dropdown-out": "dropdownOut 130ms cubic-bezier(0.4, 0, 1, 1) both",
        "dropdown-item": "dropdownItem 170ms cubic-bezier(0.16, 1, 0.3, 1) both",
        "sheet-in": "sheetIn 260ms cubic-bezier(0.16, 1, 0.3, 1) both",
        "sheet-out": "sheetOut 130ms cubic-bezier(0.4, 0, 1, 1) both",
        "fade-in": "fadeIn 200ms ease-out both",
        "fade-out": "fadeOut 130ms ease-in both",
        "panel-in": "panelIn 380ms cubic-bezier(0.16, 1, 0.3, 1) both",
        "card-rise": "cardRise 420ms cubic-bezier(0.16, 1, 0.3, 1) both",
      },
    },
  },
  plugins: [],
};

export default config;
