export type OrbitFontSize = "sm" | "md" | "lg";

const FONT_SIZE_KEY = "orbit_font_size";

const SCALE_MAP: Record<OrbitFontSize, string> = {
  sm: "0.9",
  md: "1",
  lg: "1.12",
};

export function readFontSize(): OrbitFontSize {
  if (typeof window === "undefined") return "md";
  try {
    const raw = localStorage.getItem(FONT_SIZE_KEY);
    if (raw === "sm" || raw === "md" || raw === "lg") return raw;
    return "md";
  } catch {
    return "md";
  }
}

export function applyFontSize(size: OrbitFontSize): void {
  if (typeof document !== "undefined") {
    document.documentElement.style.setProperty(
      "--orbit-font-scale",
      SCALE_MAP[size]
    );
  }
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(FONT_SIZE_KEY, size);
    } catch {
      // ignore storage errors
    }
  }
}
