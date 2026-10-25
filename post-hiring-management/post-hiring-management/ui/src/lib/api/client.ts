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
  timeout: 30000,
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
  (response) => response,
  (error) => {
    if (error.response) {
      const status = error.response.status;
      const detail =
        error.response.data?.detail || error.response.statusText;

      if (status === 401) {
        // Token expired / invalid → redirect to login
        if (typeof window !== "undefined") {
          window.location.href = "/login";
        }
      }

      return Promise.reject(new Error(`${status}: ${detail}`));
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
