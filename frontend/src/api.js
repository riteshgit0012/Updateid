const BASE = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "" : "https://updateid.onrender.com")
).replace(/\/$/, "");
export const getToken = () => localStorage.getItem("vidur_token");
export const setToken = (t) =>
  t ? localStorage.setItem("vidur_token", t) : localStorage.removeItem("vidur_token");

export const getCachedUser = () => {
  try {
    const raw = localStorage.getItem("vidur_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setCachedUser = (u) => {
  if (u) localStorage.setItem("vidur_user", JSON.stringify(u));
  else localStorage.removeItem("vidur_user");
};

export function warmBackend() {
  fetch(`${BASE}/api/health`, { method: "GET" }).catch(() => {});
}

export async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the server. Check that the backend is running.");
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    let msg = data?.detail;
    if (Array.isArray(msg)) {
      // FastAPI validation errors
      msg = msg.map((e) => `${e.loc?.slice(-1)[0]}: ${e.msg}`).join(", ");
    }
    if (!data && res.status >= 500) {
      msg = "Backend server is not responding right now. Please try again.";
    }
    const err = new Error(msg || "Something went wrong");
    err.status = res.status;
    throw err;
  }
  return data ?? {};
}
