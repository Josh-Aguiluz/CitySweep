// CitySweep design tokens — from the Figma file. Same values as apps/web/app/globals.css.
export const colors = {
  green: "#2e9e5b",
  greenSoft: "#e6f4ec",
  ink: "#1f2a24",
  muted: "#64726b",
  bg: "#f7f9f7",
  surface: "#ffffff",
  subtle: "#eef2ee",
  border: "#e2e8e2",
  danger: "#dc2626",
  white: "#ffffff",
};

export const status = {
  submitted: { fg: "#64748b", bg: "#eef1f5", label: "Submitted" },
  under_validation: { fg: "#d97706", bg: "#fdf1de", label: "Under Validation" },
  validated: { fg: "#0d9488", bg: "#dcf3f1", label: "Validated" },
  rejected: { fg: "#dc2626", bg: "#fbe6e6", label: "Rejected" },
  duplicate: { fg: "#64748b", bg: "#eef1f5", label: "Duplicate" },
  assigned: { fg: "#6366f1", bg: "#e9eafd", label: "Assigned" },
  in_progress: { fg: "#ea7317", bg: "#fdeede", label: "In Progress" },
  resolved: { fg: "#2e9e5b", bg: "#e6f4ec", label: "Resolved" },
} as const;

export const fonts = {
  heading: "Poppins_700Bold",
  headingSemi: "Poppins_600SemiBold",
  body: "Inter_400Regular",
  bodySemi: "Inter_600SemiBold",
};

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 9999 };

export const shadow = {
  card: {
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
};
