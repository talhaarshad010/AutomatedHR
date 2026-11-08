import axios from "axios";
import { getAccessToken } from "@/lib/supabase";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

/**
 * Pre-configured Axios instance.
 * – Automatically attaches the Supabase JWT as a Bearer token.
 * – Returns meaningful error messages instead of raw AxiosErrors.
 */
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 120000, // ML scoring and Gemini calls can take a while on first use
});

// ── Request interceptor ─────────────────────────────────────────────
apiClient.interceptors.request.use(
  async (config) => {
    const token = await getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Response interceptor ────────────────────────────────────────────
apiClient.interceptors.response.use(
  (response) => {
    const undoId = response.headers?.["x-undo-id"];
    if (undoId && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("recruito:undoable", { detail: { id: undoId, label: response.headers["x-undo-label"] } }));
    }
    return response;
  },
  (error) => {
    if (error.response) {
      const status = error.response.status;
      const raw = error.response.data?.detail ?? error.response.statusText;
      // FastAPI validation errors arrive as [{loc, msg, ...}]
      const detail = Array.isArray(raw)
        ? raw.map((e: { msg?: string }) => (e.msg || "").replace(/^Value error, /, "")).join("; ")
        : String(raw);

      if (status === 401 && typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
        // Token expired / invalid → redirect to login
        window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
      }

      const err = new Error(detail) as Error & { status?: number };
      err.status = status;
      return Promise.reject(err);
    }

    if (error.request) {
      return Promise.reject(
        new Error("Network error — please check your connection.")
      );
    }

    return Promise.reject(error);
  }
);

export default apiClient;
