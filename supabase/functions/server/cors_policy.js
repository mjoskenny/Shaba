export const DEFAULT_ALLOWED_ORIGINS = [
  "https://shabacrafts.store",
  "https://www.shabacrafts.store",
  "http://localhost:8443",
  "http://localhost:8444",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

export function cleanOrigin(origin) {
  if (typeof origin !== "string" || !origin.trim() || origin.trim() === "null") return "";
  try {
    const url = new URL(origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function createAllowedOrigins(extraOrigins = "") {
  return [...new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...String(extraOrigins).split(","),
  ].map(cleanOrigin).filter(Boolean))];
}

export function isAllowedOrigin(origin, allowedOrigins) {
  const cleaned = cleanOrigin(origin);
  return Boolean(cleaned && allowedOrigins.includes(cleaned));
}
