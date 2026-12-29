const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

if (import.meta.env.PROD && !configuredApiUrl) {
  throw new Error("VITE_API_URL must be set to the deployed CodeFusion backend URL.");
}

const defaultApiUrl = configuredApiUrl || "http://localhost:5000";
const defaultSocketUrl = import.meta.env.VITE_SOCKET_URL || defaultApiUrl;

export const API_BASE_URL = defaultApiUrl.replace(/\/$/, "");
export const SOCKET_URL = defaultSocketUrl.replace(/\/$/, "");
export const API_PREFIX = `${API_BASE_URL}/api`;
