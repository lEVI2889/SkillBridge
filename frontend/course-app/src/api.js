const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5001/api";

export function getToken() {
  return localStorage.getItem("skillbridge_token") || "";
}

export function setToken(value) {
  if (value) localStorage.setItem("skillbridge_token", value.trim());
  else localStorage.removeItem("skillbridge_token");
}

export async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Cannot reach the SkillBridge API at ${API_URL}. Start the backend and check its MongoDB connection.`);
    }
    throw error;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const details = Array.isArray(body.errors)
      ? body.errors.map((error) => {
        if (typeof error === "string") return error;
        return error.field ? `${error.field}: ${error.message}` : error.message;
      }).filter(Boolean)
      : [];
    const message = body.message || `Request failed (${response.status}).`;
    throw new Error(details.length ? `${message} ${details.join(" ")}` : message);
  }
  if (response.headers.get("content-type")?.includes("application/pdf")) return response.blob();
  if (response.status === 204) return null;
  return response.json();
}

export function jsonBody(value) {
  return JSON.stringify(value);
}
