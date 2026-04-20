// /opt/monitor/static/js/api.js

// -------------------------
// Config: Base API
// -------------------------
const API_BASE = "/api"; // si te falla, cambia a ""

// -------------------------
// Token storage
// -------------------------
const LS_TOKEN = "monitor_token";
const LS_ROLE = "monitor_role";

export function getToken() {
  return localStorage.getItem(LS_TOKEN) || "";
}
export function setToken(token, role = "") {
  if (token) localStorage.setItem(LS_TOKEN, token);
  if (role) localStorage.setItem(LS_ROLE, role);
}
export function clearToken() {
  localStorage.removeItem(LS_TOKEN);
  localStorage.removeItem(LS_ROLE);
}
export function getRole() {
  return localStorage.getItem(LS_ROLE) || "";
}

// -------------------------
// Helpers
// -------------------------
function url(path) {
  return `${API_BASE}${path}`;
}

// -------------------------
// Auth fetch wrapper
// -------------------------
async function authFetch(path, opts = {}) {
  const token = getToken();
  const headers = new Headers(opts.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");

  if (opts.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const r = await fetch(url(path), { ...opts, headers, cache: "no-store" });

  if (r.status === 401) {
    const err = new Error("UNAUTHORIZED");
    err.code = 401;
    throw err;
  }

  if (!r.ok) throw new Error(`${opts.method || "GET"} ${path} ${r.status}`);
  return r;
}

// -------------------------
// API calls
// -------------------------
export async function login(username, password) {
  const r = await fetch(url("/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ username, password }),
    cache: "no-store",
  });

  if (!r.ok) {
    let msg = "Credenciales inválidas";
    try {
      const j = await r.json();
      msg = j?.detail || msg;
    } catch {}
    const err = new Error(msg);
    err.code = r.status;
    throw err;
  }

  const data = await r.json();
  setToken(data.access_token, data.role);
  return data;
}

export async function getMe() {
  const r = await authFetch("/auth/me");
  return await r.json();
}

export async function getReport() {
  const r = await fetch(url("/report"), { cache: "no-store" });
  if (!r.ok) throw new Error(`GET /report ${r.status}`);
  return await r.json();
}

export async function getTempHourly(hours = 24) {
  const r = await authFetch(`/history/temperature?hours=${hours}`);
  return await r.json();
}

export async function getHistory(hours = 24) {
  const r = await authFetch(`/history?hours=${hours}`);
  return await r.json();
}

export async function getAlertsLatest(limit = 50) {
  const r = await authFetch(`/alerts/latest?limit=${limit}`);
  return await r.json();
}

export async function getAlertsSince(sinceId = 0, limit = 200) {
  const r = await authFetch(`/alerts/since?since_id=${sinceId}&limit=${limit}`);
  return await r.json();
}

export async function getAlertNote(alertId) {
  const r = await authFetch(`/alerts/${encodeURIComponent(alertId)}/note`);
  return await r.json();
}

export async function saveAlertNote(alertId, note) {
  const r = await authFetch(`/alerts/${encodeURIComponent(alertId)}/note`, {
    method: "PUT",
    body: JSON.stringify({ note: note || "" }),
  });
  return await r.json();
}

export async function getUsersAdmin(limit = 200) {
  const r = await authFetch(`/admin/users?limit=${limit}`);
  return await r.json();
}

export async function getAdminSessionsRecent(limit = 100, activeWithinMin = 180) {
  const r = await authFetch(
    `/admin/sessions/recent?limit=${encodeURIComponent(limit)}&active_within_min=${encodeURIComponent(activeWithinMin)}`
  );
  return await r.json();
}

export async function createUserAdmin(payload) {
  const r = await authFetch("/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return await r.json();
}

export async function updateUserAdmin(userId, payload) {
  const r = await authFetch(`/admin/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return await r.json();
}

export async function deleteUserAdmin(userId) {
  const r = await authFetch(`/admin/users/${userId}`, {
    method: "DELETE",
  });
  return await r.json();
}

export async function getKpiDailyBusyLatest() {
  const r = await authFetch("/kpi/daily/busy/latest");
  return await r.json();
}
export async function getKpiDailyBusyTable(date = "", source = "") {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (source) params.set("source", source);
  const q = params.toString() ? `?${params.toString()}` : "";
  const r = await authFetch(`/kpi/daily/busy/table${q}`);
  return await r.json();
}

export async function getKpiDailyBusyRange(days = 31, source = "") {
  const params = new URLSearchParams();
  params.set("days", String(days));
  if (source) params.set("source", source);
  const r = await authFetch(`/kpi/daily/busy/range?${params.toString()}`);
  return await r.json();
}

export async function sendManualN8n(payload) {
  const r = await authFetch("/admin/n8n/manual-send", {
    method: "POST",
    body: JSON.stringify(payload || {}),
  });
  return await r.json();
}
