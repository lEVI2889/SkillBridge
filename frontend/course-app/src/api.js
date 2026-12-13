import axios from "axios";

const API_URL = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || "http://localhost:5001/api";

export function getToken() {
  return localStorage.getItem("skillbridge_token") || "";
}

export function setToken(value) {
  if (value) localStorage.setItem("skillbridge_token", value.trim());
  else localStorage.removeItem("skillbridge_token");
}

const client = axios.create({ baseURL: API_URL });

client.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  try {
    const devUser = JSON.parse(localStorage.getItem("skillbridge_dev_role"));
    if (devUser?._id) config.headers["x-dev-user-id"] = devUser._id;
  } catch {}
  return config;
});

export async function api(path, options = {}) {
  try {
    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    const response = await client.request({
      url: path,
      method: options.method || "GET",
      data: isFormData || typeof options.body === "string" ? options.body : options.body ? JSON.parse(options.body) : undefined,
      headers: options.body && !isFormData ? { "Content-Type": "application/json", ...options.headers } : options.headers,
      responseType: options.responseType,
    });
    return response.data;
  } catch (error) {
    if (error.code === "ERR_NETWORK") {
      throw new Error(`Cannot reach the SkillBridge API at ${API_URL}. Start the backend and check its MongoDB connection.`);
    }
    let body = error.response?.data || {};
    if (typeof Blob !== "undefined" && body instanceof Blob) {
      try { body = JSON.parse(await body.text()); } catch { body = {}; }
    }
    const details = Array.isArray(body.errors)
      ? body.errors.map((item) => typeof item === "string" ? item : item.field ? `${item.field}: ${item.message}` : item.message).filter(Boolean)
      : [];
    const message = body.message || `Request failed (${error.response?.status || "unknown"}).`;
    throw new Error(details.length ? `${message} ${details.join(" ")}` : message);
  }
}

export function jsonBody(value) {
  return JSON.stringify(value);
}
