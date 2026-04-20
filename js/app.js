import {
  getReport,
  getHistory,
  getTempHourly,
  getAlertsLatest,
  login,
  getToken,
  clearToken,
  getRole,
  getMe,
  getUsersAdmin,
  getAdminSessionsRecent,
  createUserAdmin,
  deleteUserAdmin,
  updateUserAdmin,
  saveAlertNote,
  sendManualN8n,
  getKpiDailyBusyLatest,
  getKpiDailyBusyTable,
  getKpiDailyBusyRange
} from "./api.js";

import {
  fillSiteFilter,
  applyKPIs,
  renderStatusTable,
  setLastUpdated,
  setClock
} from "./ui.js";

import { renderTempHourlyLine, renderDiskDonut, renderBusyMiniLine, renderSensorsDayBars } from "./charts.js";

const REFRESH_MS = 30000;

const appRoot = document.getElementById("appRoot");

const elUpdated = document.getElementById("pillUpdated");
const elClock = document.getElementById("clockLocal");
const elClockTb = document.getElementById("clockLocalToolbar");
const pillStatus = document.getElementById("pillStatus");
const btnThemeToggle = document.getElementById("btnThemeToggle");
const btnUsersPopup = document.getElementById("btnUsersPopup");
const btnManualN8n = document.getElementById("btnManualN8n");

const siteFilter = document.getElementById("siteFilter");
const btnRefresh = document.getElementById("btnRefresh");
const tempThEl = document.getElementById("tempTh");
const ddThEl = document.getElementById("ddTh");
const rangeTempEl = document.getElementById("rangeTemp");

const elTempChart = document.getElementById("chartTemp");
const elHistoryChart = document.getElementById("chartHistory");
const elDiskDonut = document.getElementById("chartDiskDD");

const pillAlerts = document.getElementById("pillAlerts");
const tblAlerts = document.getElementById("tblAlerts");
const alertsQuick = document.getElementById("alertsQuick");
const alertsLimit = document.getElementById("alertsLimit");
const alertsNoteFilter = document.getElementById("alertsNoteFilter");
const alertsConsolidate = document.getElementById("alertsConsolidate");
const btnAlertsCsv = document.getElementById("btnAlertsCsv");
const btnAlertsCopy = document.getElementById("btnAlertsCopy");
const alertsCards = document.getElementById("alertsCards");

const loginModal = document.getElementById("loginModal");
const loginUser = document.getElementById("loginUser");
const loginPass = document.getElementById("loginPass");
const btnLogin = document.getElementById("btnLogin");
const btnLogout = document.getElementById("btnLogout");
const btnLogoutTop = document.getElementById("btnLogoutTop");
const loginErr = document.getElementById("loginErr");

const kpiBusyDaily = document.getElementById("kpiBusyDaily");
const kpiBusyDailyNote = document.getElementById("kpiBusyDailyNote");
const kpiBusyCard = document.querySelector(".kpiE");
const elBusyMini = document.getElementById("chartBusyMini");
const kpiVacTmf = document.getElementById("kpiVacTmf");
const kpiVdcTmf = document.getElementById("kpiVdcTmf");
const kpiVacState = document.getElementById("kpiVacState");
const kpiVdcState = document.getElementById("kpiVdcState");
const kpiEnergyNote = document.getElementById("kpiEnergyNote");
const kpiRptsCard = document.querySelector(".kpiB");

if (elClock) setClock(elClock);
if (elClockTb) setClock(elClockTb);

const TZ_CL = "America/Santiago";
const THEME_STORAGE_KEY = "monitor_ui_theme";

function applyTheme(theme) {
  const normalized = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", normalized);
  if (btnThemeToggle) {
    btnThemeToggle.textContent = normalized === "dark" ? "Modo: Dark" : "Modo: Claro";
    btnThemeToggle.title = normalized === "dark" ? "Cambiar a tema claro" : "Cambiar a tema dark";
  }
}

function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "dark" || saved === "light") {
    applyTheme(saved);
    return;
  }
  applyTheme("light");
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  const next = current === "dark" ? "light" : "dark";
  applyTheme(next);
  localStorage.setItem(THEME_STORAGE_KEY, next);
}

function fmtChile(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: TZ_CL,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  }).format(d);
}

function fmtChileHM(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: TZ_CL,
    hour: "2-digit", minute: "2-digit",
    hour12: true
  }).format(d);
}

function msToHuman(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "-";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d ${h % 24}h ${m % 60}m`;
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

function parseTime(iso) {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

async function openAlertNoteDialog(alertItem) {
  const current = String(alertItem?.note || "");
  const alertLabel = `${alertItem?.kind || ""} ${alertItem?.name || ""} ${alertItem?.state || ""}`.trim();
  const result = await Swal.fire({
    title: "Nota de solución",
    html: `
      <div style="text-align:left;font-size:12px;color:#5f6c85;margin:0 0 8px 0;">
        Alerta: <b>${escapeHtml(alertLabel || "-")}</b>
      </div>
      <textarea id="swAlertNote" class="swal2-textarea" placeholder="Ej: Se reinició RPT2, validado por NOC a las 10:35">${escapeHtml(current)}</textarea>
    `,
    showCancelButton: true,
    confirmButtonText: "Guardar",
    cancelButtonText: "Cancelar",
    showDenyButton: true,
    denyButtonText: "Borrar nota",
    preConfirm: () => {
      const txt = document.getElementById("swAlertNote")?.value || "";
      return txt;
    }
  });

  if (result.isConfirmed) {
    return { changed: true, note: String(result.value || "") };
  }
  if (result.isDenied) {
    return { changed: true, note: "" };
  }
  return { changed: false };
}

function renderEnergyTMF(report) {
  const ac = Number(report?.sensors?.voltaje_ac);
  const dc = Number(report?.sensors?.voltaje_dc);
  const AC_MIN = 210;
  const DC_MIN = 24;

  if (kpiVacTmf) kpiVacTmf.textContent = Number.isFinite(ac) ? `${ac.toFixed(1)} V` : "-";
  if (kpiVdcTmf) kpiVdcTmf.textContent = Number.isFinite(dc) ? `${dc.toFixed(1)} V` : "-";

  if (kpiVacState) {
    const vacOk = Number.isFinite(ac) && ac >= AC_MIN;
    kpiVacState.className = `tmfState ${vacOk ? "ok" : "bad"}`;
    kpiVacState.textContent = vacOk ? "Normal" : `Bajo (< ${AC_MIN}V)`;
  }
  if (kpiVdcState) {
    const vdcOk = Number.isFinite(dc) && dc >= DC_MIN;
    kpiVdcState.className = `tmfState ${vdcOk ? "ok" : "bad"}`;
    kpiVdcState.textContent = vdcOk ? "Normal" : `Bajo (< ${DC_MIN}V)`;
  }
  if (kpiEnergyNote) {
    kpiEnergyNote.textContent = "Sitio TMF";
  }
}

function buildTodaySensorHourly(historyItems = []) {
  const rows = Array.isArray(historyItems) ? historyItems : [];
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  const buckets = new Map();
  for (const it of rows) {
    const ts = new Date(it?.received_at || it?.timestamp || "");
    if (Number.isNaN(ts.getTime())) continue;
    if (ts.getFullYear() !== y || ts.getMonth() !== m || ts.getDate() !== d) continue;

    const h = ts.getHours();
    if (!buckets.has(h)) buckets.set(h, { ac: [], dc: [], temp: [] });
    const b = buckets.get(h);
    const ac = Number(it?.sensors?.voltaje_ac);
    const dc = Number(it?.sensors?.voltaje_dc);
    const temp = Number(it?.sensors?.temperatura);
    if (Number.isFinite(ac)) b.ac.push(ac);
    if (Number.isFinite(dc)) b.dc.push(dc);
    if (Number.isFinite(temp)) b.temp.push(temp);
  }

  const avg = (arr) => (arr.length ? (arr.reduce((a, c) => a + c, 0) / arr.length) : null);

  const hoursWithData = [...buckets.keys()].sort((a, b) => a - b);
  if (!hoursWithData.length) return [];

  // Muestra continuo desde la primera hora con datos para evitar horas vacías (00:00-...)
  const startHour = hoursWithData[0];
  const endHour = now.getHours();
  const out = [];

  for (let h = startHour; h <= endHour; h++) {
    const b = buckets.get(h) || { ac: [], dc: [], temp: [] };
    out.push({
      hour: `${String(h).padStart(2, "0")}:00`,
      ac: avg(b.ac),
      dc: avg(b.dc),
      temp: avg(b.temp),
    });
  }

  return out;
}

function showLogin(msg = "") {
  appRoot?.classList.add("hidden");
  loginModal?.classList.remove("hidden");
  if (loginErr) loginErr.textContent = msg;
  if (loginPass) loginPass.value = "";
  setTimeout(() => loginUser?.focus(), 50);
}

function hideLogin() {
  loginModal?.classList.add("hidden");
  appRoot?.classList.remove("hidden");
  if (loginErr) loginErr.textContent = "";
}

async function doLogin() {
  const u = (loginUser?.value || "").trim();
  const p = (loginPass?.value || "");
  if (!u || !p) return showLogin("Ingresa usuario y contraseña");
  try {
    await login(u, p);
    await syncRoleFromApi();
    hideLogin();
    refresh();
  } catch (e) {
    showLogin(e?.message || "Error de autenticación");
  }
}

function doLogout() {
  clearToken();
  currentRole = "viewer";
  setRoleUI();
  showLogin("Sesion cerrada");
}

btnLogin?.addEventListener("click", doLogin);
btnLogout?.addEventListener("click", doLogout);
btnLogoutTop?.addEventListener("click", doLogout);

[loginUser, loginPass].forEach(el => {
  el?.addEventListener("keydown", ev => {
    if (ev.key === "Enter") doLogin();
  });
});

let lastReportSnapshot = null;
let currentRole = getRole() || "viewer";
let busyDetailChart = null;
let currentAlertsRendered = [];

if (!getToken()) {
  showLogin();
} else {
  hideLogin();
  syncRoleFromApi();
}

function setRoleUI() {
  const isAdmin = currentRole === "admin";
  const canSendN8n = currentRole === "admin" || currentRole === "n8n_sender";
  btnUsersPopup?.classList.toggle("hidden", !isAdmin);
  btnManualN8n?.classList.toggle("hidden", !canSendN8n);
}

async function syncRoleFromApi() {
  if (!getToken()) {
    currentRole = "viewer";
    setRoleUI();
    return;
  }
  try {
    const me = await getMe();
    currentRole = me?.role || getRole() || "viewer";
  } catch {
    currentRole = getRole() || "viewer";
  }
  setRoleUI();
}

function hasData(report) {
  if (!report || typeof report !== "object") return false;
  if (report.msg && String(report.msg).toLowerCase().includes("no data")) return false;
  return true;
}

function safeNum(x) {
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getMinDiskDays(serverStorage) {
  if (!Array.isArray(serverStorage) || serverStorage.length === 0) return null;
  let min = Infinity;
  for (const d of serverStorage) {
    if (typeof d?.dias_restantes === "number") min = Math.min(min, d.dias_restantes);
    else if (typeof d?.DD === "number") min = Math.min(min, d.DD);
  }
  return Number.isFinite(min) ? min : null;
}

function toSitesLines(sitesObj = {}) {
  return Object.entries(sitesObj || {})
    .map(([k, v]) => `${k}=${v ? "true" : "false"}`)
    .join("\n");
}

function toRepeatersLines(repeatersObj = {}) {
  const lines = [];
  for (const [site, reps] of Object.entries(repeatersObj || {})) {
    if (!reps || typeof reps !== "object") continue;
    for (const [rpt, ok] of Object.entries(reps)) {
      lines.push(`${site}:${rpt}=${ok ? "true" : "false"}`);
    }
  }
  return lines.join("\n");
}

function toStorageLines(storageArr = []) {
  return (Array.isArray(storageArr) ? storageArr : [])
    .map((d) => {
      const unidad = d?.unidad ?? "C:";
      const libre = d?.espacio_libre_gb ?? "";
      const total = d?.tamano_total_gb ?? "";
      const dd = d?.dias_restantes ?? d?.DD ?? "";
      return `${unidad},${libre},${total},${dd}`;
    })
    .join("\n");
}

function parseBool(v) {
  return ["1", "true", "t", "yes", "y", "on", "si", "sí"].includes(String(v || "").trim().toLowerCase());
}

function parseSitesLines(raw = "") {
  const out = {};
  const lines = String(raw).split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    if (!line.includes("=")) throw new Error(`Sites línea ${i + 1} inválida (usa Sitio=true)`);
    const [k, v] = line.split("=", 2);
    out[k.trim()] = parseBool(v);
  }
  return out;
}

function parseRepeatersLines(raw = "") {
  const out = {};
  const lines = String(raw).split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    if (!line.includes("=") || !line.includes(":")) {
      throw new Error(`Repetidores línea ${i + 1} inválida (usa Sitio:RPT=true)`);
    }
    const [left, val] = line.split("=", 2);
    const [site, rpt] = left.split(":", 2);
    const s = site.trim();
    const r = rpt.trim();
    if (!s || !r) throw new Error(`Repetidores línea ${i + 1} inválida`);
    if (!out[s]) out[s] = {};
    out[s][r] = parseBool(val);
  }
  return out;
}

function parseStorageLines(raw = "") {
  const out = [];
  const lines = String(raw).split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const parts = line.split(",").map((x) => x.trim());
    if (parts.length < 4) {
      throw new Error(`Disco línea ${i + 1} inválida (usa Unidad,LibreGB,TotalGB,DD)`);
    }
    const [unidad, libreTxt, totalTxt, ddTxt] = parts;
    const libre = libreTxt === "" ? null : Number(libreTxt);
    const total = totalTxt === "" ? null : Number(totalTxt);
    const dd = ddTxt === "" ? null : Number(ddTxt);
    out.push({
      unidad: unidad || "N/A",
      espacio_libre_gb: Number.isFinite(libre) ? libre : null,
      tamano_total_gb: Number.isFinite(total) ? total : null,
      dias_restantes: Number.isFinite(dd) ? Math.trunc(dd) : null,
      DD: Number.isFinite(dd) ? Math.trunc(dd) : null,
      estado: "OK",
    });
  }
  return out;
}

async function openManualN8nDialog() {
  if (!(currentRole === "admin" || currentRole === "n8n_sender")) return;

  const base = lastReportSnapshot || {};
  const defaultSource = String(base?.source || "MANUAL_WEB");
  const defaultAc = Number.isFinite(Number(base?.sensors?.voltaje_ac)) ? Number(base?.sensors?.voltaje_ac) : "";
  const defaultDc = Number.isFinite(Number(base?.sensors?.voltaje_dc)) ? Number(base?.sensors?.voltaje_dc) : "";
  const defaultTemp = Number.isFinite(Number(base?.sensors?.temperatura)) ? Number(base?.sensors?.temperatura) : "";
  const defaultSites = toSitesLines(base?.sites || {});
  const defaultReps = toRepeatersLines(base?.repeaters || {});
  const defaultStorage = toStorageLines(base?.server_storage || []);
  const cmss = base?.cmss_controllers || {};
  const defaultCmssP = cmss?.CMSS_principal_trunking_controller ? "true" : "false";
  const defaultCmssS = cmss?.CMSS_secundario_trunking_controller ? "true" : "false";

  const formResult = await Swal.fire({
    title: "Envío manual a n8n",
    width: 980,
    showCancelButton: true,
    confirmButtonText: "Continuar",
    cancelButtonText: "Cancelar",
    html: `
      <div style="text-align:left;font-size:13px;">
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px;">
          <div><label>Source</label><input id="n8nSource" class="swal2-input" style="margin:4px 0" value="${escapeHtml(defaultSource)}"></div>
          <div><label>AC</label><input id="n8nAC" class="swal2-input" style="margin:4px 0" value="${escapeHtml(defaultAc)}"></div>
          <div><label>DC</label><input id="n8nDC" class="swal2-input" style="margin:4px 0" value="${escapeHtml(defaultDc)}"></div>
          <div><label>Temp</label><input id="n8nTemp" class="swal2-input" style="margin:4px 0" value="${escapeHtml(defaultTemp)}"></div>
        </div>
        <label style="display:block;margin-top:6px;">Sites (Sitio=true)</label>
        <textarea id="n8nSites" class="swal2-textarea" style="margin:4px 0;min-height:90px;">${escapeHtml(defaultSites)}</textarea>
        <label style="display:block;margin-top:6px;">Repetidores (Sitio:RPT=true)</label>
        <textarea id="n8nRepeaters" class="swal2-textarea" style="margin:4px 0;min-height:90px;">${escapeHtml(defaultReps)}</textarea>
        <label style="display:block;margin-top:6px;">Discos (Unidad,LibreGB,TotalGB,DD)</label>
        <textarea id="n8nStorage" class="swal2-textarea" style="margin:4px 0;min-height:90px;">${escapeHtml(defaultStorage)}</textarea>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div><label>CMSS principal</label>
            <select id="n8nCmssP" class="swal2-input" style="margin:4px 0">
              <option value="true" ${defaultCmssP === "true" ? "selected" : ""}>true</option>
              <option value="false" ${defaultCmssP === "false" ? "selected" : ""}>false</option>
            </select>
          </div>
          <div><label>CMSS secundario</label>
            <select id="n8nCmssS" class="swal2-input" style="margin:4px 0">
              <option value="true" ${defaultCmssS === "true" ? "selected" : ""}>true</option>
              <option value="false" ${defaultCmssS === "false" ? "selected" : ""}>false</option>
            </select>
          </div>
        </div>
      </div>
    `,
    preConfirm: () => {
      try {
        const source = (document.getElementById("n8nSource")?.value || "").trim() || "MANUAL_WEB";
        const acTxt = (document.getElementById("n8nAC")?.value || "").trim();
        const dcTxt = (document.getElementById("n8nDC")?.value || "").trim();
        const tempTxt = (document.getElementById("n8nTemp")?.value || "").trim();

        const payload = {
          success: true,
          timestamp: new Date().toISOString(),
          source,
          sites: parseSitesLines(document.getElementById("n8nSites")?.value || ""),
          repeaters: parseRepeatersLines(document.getElementById("n8nRepeaters")?.value || ""),
          sensors: {
            voltaje_ac: acTxt === "" ? "Sin conexión" : Number(acTxt),
            voltaje_dc: dcTxt === "" ? "Sin conexión" : Number(dcTxt),
            temperatura: tempTxt === "" ? "Sin conexión" : Number(tempTxt),
          },
          server_storage: parseStorageLines(document.getElementById("n8nStorage")?.value || ""),
          cmss_controllers: {
            CMSS_principal_trunking_controller: parseBool(document.getElementById("n8nCmssP")?.value || "false"),
            CMSS_secundario_trunking_controller: parseBool(document.getElementById("n8nCmssS")?.value || "false"),
          },
        };
        return payload;
      } catch (e) {
        Swal.showValidationMessage(String(e?.message || e || "Formulario inválido"));
        return false;
      }
    }
  });

  if (!formResult.isConfirmed || !formResult.value) return;

  const payload = formResult.value;
  const preview = await Swal.fire({
    title: "Confirmar envío a n8n",
    width: 900,
    html: `<pre style="text-align:left;max-height:380px;overflow:auto;">${escapeHtml(JSON.stringify(payload, null, 2))}</pre>`,
    showCancelButton: true,
    showDenyButton: true,
    confirmButtonText: "Enviar ahora",
    denyButtonText: "Probar sin enviar",
    cancelButtonText: "Cancelar",
  });
  if (preview.isDenied) {
    try {
      const res = await sendManualN8n({ ...payload, dry_run: true });
      Swal.fire({
        icon: "success",
        title: "Prueba guardada",
        text: res?.log_path
          ? `Se validó sin enviar a n8n. Log: ${res.log_path}`
          : "Se validó sin enviar a n8n.",
      });
    } catch (e) {
      Swal.fire({
        icon: "error",
        title: "No se pudo guardar la prueba",
        text: String(e?.message || e || "Error desconocido"),
      });
    }
    return;
  }
  if (!preview.isConfirmed) return;

  try {
    const res = await sendManualN8n(payload);
    if (res?.ok) {
      Swal.fire({
        icon: "success",
        title: "Enviado a n8n",
        text: `HTTP ${res?.n8n_status ?? "-"}`,
      });
    } else {
      Swal.fire({
        icon: "warning",
        title: "n8n respondió con error",
        text: `HTTP ${res?.n8n_status ?? "-"} | ${(res?.n8n_body || "").slice(0, 180)}`,
      });
    }
  } catch (e) {
    Swal.fire({
      icon: "error",
      title: "No se pudo enviar a n8n",
      text: String(e?.message || e || "Error desconocido"),
    });
  }
}

function buildAlertDetails(report, tempTh, ddTh) {
  const sites = report?.sites || {};
  const repeaters = report?.repeaters || {};

  const offlineSites = Object.entries(sites)
    .filter(([, ok]) => !Boolean(ok))
    .map(([name]) => name);

  const offlineRpts = [];
  for (const [site, rpts] of Object.entries(repeaters)) {
    if (!rpts || typeof rpts !== "object") continue;
    for (const [rpt, ok] of Object.entries(rpts)) {
      if (!Boolean(ok)) offlineRpts.push(`${site}:${rpt}`);
    }
  }

  const temp = safeNum(report?.sensors?.temperatura);
  const minDD = getMinDiskDays(report?.server_storage);

  const items = [];

  if (offlineSites.length > 0) {
    items.push(`<li><b>Sitios offline (${offlineSites.length}):</b> ${offlineSites.map(escapeHtml).join(", ")}</li>`);
  }
  if (offlineRpts.length > 0) {
    items.push(`<li><b>Repetidores offline (${offlineRpts.length}):</b> ${offlineRpts.map(escapeHtml).join(", ")}</li>`);
  }
  if (typeof temp === "number" && temp >= tempTh) {
    items.push(`<li><b>Temperatura:</b> ${temp.toFixed(1)} C (umbral: ${tempTh} C)</li>`);
  }
  if (typeof minDD === "number" && minDD <= ddTh) {
    items.push(`<li><b>Dias de disco:</b> ${minDD} DD (umbral: ${ddTh} DD)</li>`);
  }

  return items;
}

function showStatusAlertDetails() {
  if (!lastReportSnapshot) {
    Swal.fire({
      icon: "info",
      title: "Sin datos recientes",
      text: "Aun no hay un reporte cargado para analizar alertas.",
      confirmButtonText: "Entendido"
    });
    return;
  }

  const tempTh = Number(tempThEl?.value || 30);
  const ddTh = Number(ddThEl?.value || 7);
  const items = buildAlertDetails(lastReportSnapshot, tempTh, ddTh);

  if (items.length === 0) {
    Swal.fire({
      icon: "success",
      title: "Sin alertas activas",
      text: "No hay equipos en estado de alerta en este momento.",
      confirmButtonText: "Cerrar"
    });
    return;
  }

  Swal.fire({
    icon: "warning",
    title: "Detalle de alerta",
    html: `<ul style="text-align:left; margin:0; padding-left:1.2rem;">${items.join("")}</ul>`,
    confirmButtonText: "Cerrar"
  });
}

function renderBusyDailyKpi(kpi) {
  if (!kpiBusyDaily || !kpiBusyDailyNote) return;

  if (!kpi || kpi.msg === "no data") {
    kpiBusyDaily.textContent = "-";
    kpiBusyDailyNote.textContent = "Sin KPI diario";
    return;
  }

  kpiBusyDaily.textContent = String(kpi.total_busys ?? 0);
  kpiBusyDailyNote.textContent =
    `Llamadas: ${kpi.total_calls ?? 0} | Sitios: ${kpi.sites_count ?? 0} | Fecha: ${kpi.kpi_date ?? "-"}`;
}

function renderRepeaterAlertBlink(report) {
  if (!kpiRptsCard) return;

  const repeaters = report?.repeaters || {};
  let total = 0;
  let online = 0;
  const offlineItems = [];

  for (const [siteName, site] of Object.entries(repeaters)) {
    if (!site || typeof site !== "object") continue;
    for (const [rptName, ok] of Object.entries(site)) {
      total += 1;
      if (ok === true) {
        online += 1;
      } else {
        offlineItems.push(`${siteName}:${rptName}`);
      }
    }
  }

  const offline = Math.max(0, total - online);
  const h3 = kpiRptsCard.querySelector("h3");
  if (!h3) return;

  let badge = h3.querySelector(".kpiWarnBlink");
  if (offline > 0) {
    const isCritical = total > 0 && online === 0;
    const list = offlineItems.slice(0, 12).join(", ");
    const more = offlineItems.length > 12 ? ` ... (+${offlineItems.length - 12})` : "";
    const tip = isCritical
      ? `Caida total: ${offline} repetidor(es) offline | ${list}${more}`
      : `Degradado: ${offline} repetidor(es) offline | ${list}${more}`;

    if (!badge) {
      badge = document.createElement("span");
      h3.appendChild(badge);
    }
    badge.className = `kpiWarnBlink ${isCritical ? "bad" : "warn"}`;
    badge.textContent = `⚠ ${offline}`;
    badge.title = tip;
    kpiRptsCard.title = tip;
  } else if (badge) {
    badge.remove();
    kpiRptsCard.title = "Sin repetidores offline";
  } else {
    kpiRptsCard.title = "Sin repetidores offline";
  }
}

function busyClass(v) {
  const n = Number(v || 0);
  if (n <= 0) return "busy-0";
  if (n <= 5) return "busy-low";
  if (n <= 15) return "busy-mid";
  return "busy-high";
}

function enrichAlerts(items) {
  const arr = Array.isArray(items) ? [...items] : [];
  arr.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));

  const lastDown = new Map();
  for (const a of arr) {
    const state = String(a?.state || "").toUpperCase();
    const name = a?.name || "";
    const t = parseTime(a?.created_at);
    a._ts = t;

    if (!name || !t) {
      a._timeText = "";
      continue;
    }

    if (state === "DOWN") {
      lastDown.set(name, a);
      a._open = true;
      a._timeText = `Desde ${fmtChileHM(a.created_at)} | En curso`;
      continue;
    }

    if (state === "UP") {
      const d = lastDown.get(name);
      if (d && d._ts) {
        a._timeText = `Inicio ${fmtChileHM(d.created_at)} | Fin ${fmtChileHM(a.created_at)} | Duración ${msToHuman(t - d._ts)}`;
        d._open = false;
        lastDown.delete(name);
      } else {
        a._timeText = `Fin ${fmtChileHM(a.created_at)} | Inicio no registrado`;
      }
      continue;
    }

    a._timeText = "";
  }

  const now = Date.now();
  for (const a of arr) {
    const state = String(a?.state || "").toUpperCase();
    if (state === "DOWN" && a._open && a._ts) {
      a._timeText = `Desde ${fmtChileHM(a.created_at)} | En curso ${msToHuman(now - a._ts)}`;
    }
  }

  arr.sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  return arr;
}

function applyAlertFilters(items) {
  const mode = alertsQuick?.value || "all";
  const noteMode = alertsNoteFilter?.value || "all";
  const now = Date.now();
  const dayAgo = now - 24 * 60 * 60 * 1000;

  return (Array.isArray(items) ? items : []).filter(a => {
    const state = String(a?.state || "").toUpperCase();
    const ts = a?._ts ?? parseTime(a?.created_at);

    const isDown = state === "DOWN";
    const in24 = ts ? ts >= dayAgo : true;

    let passMode = true;
    if (mode === "down") passMode = isDown;
    else if (mode === "24h") passMode = in24;
    else if (mode === "down24") passMode = isDown && in24;
    if (!passMode) return false;
    const noteTxt = String(a?.note || "").trim();
    const hasNote = noteTxt.length > 0;
    if (noteMode === "with_note" && !hasNote) return false;
    if (noteMode === "without_note" && hasNote) return false;
    return true;
  });
}

function consolidateAlertRows(items) {
  const rows = Array.isArray(items) ? items : [];
  const enabled = (alertsConsolidate?.value || "yes") === "yes";
  if (!enabled) return rows;

  const out = [];
  const downOpenByKey = new Map();

  for (const a of rows) {
    const state = String(a?.state || "").toUpperCase();
    const key = `${String(a?.kind || "")}|${String(a?.name || "")}`;

    if (state === "DOWN") {
      if (downOpenByKey.get(key) === true) {
        continue;
      }
      downOpenByKey.set(key, true);
      out.push(a);
      continue;
    }

    if (state === "UP") {
      downOpenByKey.set(key, false);
      out.push(a);
      continue;
    }

    out.push(a);
  }

  return out;
}

function alertsToCsv(rows) {
  const header = [
    "id",
    "fecha",
    "tipo",
    "elemento",
    "estado",
    "tiempo",
    "nota",
    "nota_actualizada_por",
    "nota_actualizada_at",
  ];

  const esc = (v) => {
    const s = String(v ?? "");
    return `"${s.replaceAll('"', '""')}"`;
  };

  const lines = [header.map(esc).join(",")];
  for (const a of rows) {
    lines.push([
      a?.id ?? "",
      fmtChile(a?.created_at),
      a?.kind ?? "",
      a?.name ?? "",
      a?.state ?? "",
      a?._timeText ?? "",
      a?.note ?? "",
      a?.note_updated_by ?? "",
      a?.note_updated_at ?? "",
    ].map(esc).join(","));
  }
  return lines.join("\n");
}

function downloadAlertsCsv() {
  const rows = Array.isArray(currentAlertsRendered) ? currentAlertsRendered : [];
  if (!rows.length) {
    Swal.fire({ icon: "info", title: "No hay alertas para exportar" });
    return;
  }
  const csv = alertsToCsv(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}_${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  a.href = url;
  a.download = `alertas_${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function copyAlertsSummary() {
  const rows = Array.isArray(currentAlertsRendered) ? currentAlertsRendered : [];
  if (!rows.length) {
    Swal.fire({ icon: "info", title: "No hay alertas para resumir" });
    return;
  }

  const downs = rows.filter((a) => String(a?.state || "").toUpperCase() === "DOWN");
  const ups = rows.filter((a) => String(a?.state || "").toUpperCase() === "UP").slice(0, 8);
  const now = fmtChile(new Date().toISOString());

  const lines = [];
  lines.push(`Resumen Monitor (${now})`);
  lines.push(`Alertas visibles: ${rows.length}`);
  lines.push(`DOWN activos: ${downs.length}`);

  if (downs.length) {
    lines.push("");
    lines.push("Activos:");
    downs.slice(0, 12).forEach((a, i) => {
      lines.push(
        `${i + 1}. ${a.kind || "-"} ${a.name || "-"} | ${a._timeText || "-"}${a.note ? ` | Nota: ${a.note}` : ""}`
      );
    });
    if (downs.length > 12) lines.push(`... +${downs.length - 12} más`);
  }

  if (ups.length) {
    lines.push("");
    lines.push("Recuperados recientes:");
    ups.forEach((a, i) => {
      lines.push(`${i + 1}. ${a.kind || "-"} ${a.name || "-"} | ${a._timeText || "-"}`);
    });
  }

  const txt = lines.join("\n");

  try {
    await navigator.clipboard.writeText(txt);
    Swal.fire({ icon: "success", title: "Resumen copiado", timer: 1300, showConfirmButton: false });
  } catch {
    const ta = document.createElement("textarea");
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    Swal.fire({ icon: "success", title: "Resumen copiado", timer: 1300, showConfirmButton: false });
  }
}

function renderAlerts(items) {
  const rows = Array.isArray(items) ? items : [];
  currentAlertsRendered = rows;
  const limit = Number(alertsLimit?.value || 50);
  const rowsShown = rows.slice(0, Math.max(1, limit));

  if (tblAlerts) {
    tblAlerts.innerHTML = `
      <thead>
        <tr>
          <th>Fecha</th>
          <th>Tipo</th>
          <th>Elemento</th>
          <th>Estado</th>
          <th>Tiempo</th>
          <th>Nota solución</th>
          <th>Acción</th>
        </tr>
      </thead>
      <tbody>
        ${rowsShown.map((a, idx) => {
          const state = String(a?.state || "").toUpperCase();
          const kind = String(a?.kind || "-");
          const name = String(a?.name || "-");
          const note = String(a?.note || "");
          const noteMeta = note
            ? `Por ${a?.note_updated_by || "usuario"} | ${fmtChile(a?.note_updated_at)}`
            : "";
          return `
            <tr class="${state === "DOWN" ? "rowDown" : "rowUp"}">
              <td>${fmtChile(a.created_at)}</td>
              <td><span class="alertKindChip">${kind}</span></td>
              <td><span class="alertNameText">${name}</span></td>
              <td><span class="alertStateChip ${state === "DOWN" ? "down" : "up"}">${state || "-"}</span></td>
              <td>${a._timeText || ""}</td>
              <td>
                <div class="alertNoteText">${escapeHtml(note || "-")}</div>
                ${noteMeta ? `<div class="alertNoteMeta">${escapeHtml(noteMeta)}</div>` : ""}
              </td>
              <td><button class="alertNoteBtn" data-idx="${idx}" type="button">Nota</button></td>
            </tr>
          `;
        }).join("")}
      </tbody>`;

    tblAlerts.querySelectorAll(".alertNoteBtn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.getAttribute("data-idx"));
        const item = rowsShown[idx];
        if (!item) return;
        const result = await openAlertNoteDialog(item);
        if (!result?.changed) return;
        try {
          const saved = await saveAlertNote(item.id, result.note || "");
          item.note = String(saved?.note || "");
          item.note_updated_at = saved?.updated_at || null;
          item.note_updated_by = saved?.updated_by || null;
          renderAlerts(items);
        } catch {
          Swal.fire({ icon: "error", title: "No se pudo guardar la nota" });
        }
      });
    });
  }

  if (alertsCards) {
    alertsCards.innerHTML = rowsShown.map((a, idx) => {
      const state = String(a?.state || "").toUpperCase();
      const note = String(a?.note || "");
      const noteMeta = note
        ? `Por ${a?.note_updated_by || "usuario"} | ${fmtChile(a?.note_updated_at)}`
        : "";
      return `
        <div class="alertCard ${state === "DOWN" ? "down" : "up"}">
          <div class="date">${fmtChile(a.created_at)}</div>
          <div class="name">${a.kind || ""} ${a.name || ""} ${state}</div>
          <div class="dur">${a._timeText || ""}</div>
          <div class="alertCardNote">Nota: ${escapeHtml(note || "-")}</div>
          ${noteMeta ? `<div class="alertCardNoteMeta">${escapeHtml(noteMeta)}</div>` : ""}
          <button class="alertNoteBtn" data-idx="${idx}" type="button">Editar nota</button>
        </div>
      `;
    }).join("");

    alertsCards.querySelectorAll(".alertNoteBtn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.getAttribute("data-idx"));
        const item = rowsShown[idx];
        if (!item) return;
        const result = await openAlertNoteDialog(item);
        if (!result?.changed) return;
        try {
          const saved = await saveAlertNote(item.id, result.note || "");
          item.note = String(saved?.note || "");
          item.note_updated_at = saved?.updated_at || null;
          item.note_updated_by = saved?.updated_by || null;
          renderAlerts(items);
        } catch {
          Swal.fire({ icon: "error", title: "No se pudo guardar la nota" });
        }
      });
    });
  }

  if (pillAlerts) {
    pillAlerts.textContent = `Alertas: ${rowsShown.length}/${rows.length}`;
  }
}

async function openCreateUserDialog() {
  const { value: formValues } = await Swal.fire({
    title: "Agregar usuario",
    html: `
      <input id="sw-user" class="swal2-input" placeholder="username">
      <input id="sw-pass" class="swal2-input" placeholder="password" type="password">
      <select id="sw-role" class="swal2-input">
        <option value="viewer">viewer</option>
        <option value="n8n_sender">n8n_sender</option>
        <option value="admin">admin</option>
      </select>
    `,
    showCancelButton: true,
    confirmButtonText: "Crear",
    cancelButtonText: "Cancelar",
    preConfirm: () => {
      const username = document.getElementById("sw-user")?.value?.trim();
      const password = document.getElementById("sw-pass")?.value || "";
      const role = document.getElementById("sw-role")?.value || "viewer";
      if (!username || !password) {
        Swal.showValidationMessage("Completa usuario y password");
        return false;
      }
      return { username, password, role };
    }
  });

  if (!formValues) return;
  await createUserAdmin(formValues);
}

async function openEditUserDialog(user) {
  const { value: formValues } = await Swal.fire({
    title: `Editar ${user.username}`,
    html: `
      <select id="sw-role-edit" class="swal2-input">
        <option value="viewer" ${user.role === "viewer" ? "selected" : ""}>viewer</option>
        <option value="n8n_sender" ${user.role === "n8n_sender" ? "selected" : ""}>n8n_sender</option>
        <option value="admin" ${user.role === "admin" ? "selected" : ""}>admin</option>
      </select>
      <select id="sw-active-edit" class="swal2-input">
        <option value="true" ${user.is_active ? "selected" : ""}>activo</option>
        <option value="false" ${!user.is_active ? "selected" : ""}>inactivo</option>
      </select>
      <input id="sw-pass-edit" class="swal2-input" placeholder="Nueva password (opcional)" type="password">
    `,
    showCancelButton: true,
    confirmButtonText: "Guardar",
    cancelButtonText: "Cancelar",
    preConfirm: () => ({
      role: document.getElementById("sw-role-edit")?.value || "viewer",
      is_active: (document.getElementById("sw-active-edit")?.value || "true") === "true",
      password: document.getElementById("sw-pass-edit")?.value || ""
    })
  });

  if (!formValues) return;
  await updateUserAdmin(user.id, formValues);
}

async function deleteUser(user) {
  const res = await Swal.fire({
    icon: "warning",
    title: `Eliminar ${user.username}?`,
    text: "Se eliminará definitivamente de la base de datos.",
    showCancelButton: true,
    confirmButtonText: "Sí, eliminar",
    cancelButtonText: "Cancelar"
  });

  if (!res.isConfirmed) return;
  await deleteUserAdmin(user.id);
}

async function openUsersPopup() {
  if (currentRole !== "admin") return;

  try {
    const [data, sessions] = await Promise.all([
      getUsersAdmin(300),
      getAdminSessionsRecent(60, 180),
    ]);
    const rows = Array.isArray(data?.items) ? data.items : [];
    const sessionRows = Array.isArray(sessions?.items) ? sessions.items : [];
    const activeIps = Array.isArray(sessions?.active_ips) ? sessions.active_ips : [];

    const html = `
      <div style="margin-bottom:10px; text-align:right;">
        <button id="sw-add-user" class="swal2-confirm swal2-styled" style="margin:0;">Agregar</button>
      </div>
      <div style="max-height:340px; overflow:auto;">
        <table style="width:100%; border-collapse:collapse; font-size:13px;">
          <thead>
            <tr>
              <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Usuario</th>
              <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Rol</th>
              <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Estado</th>
              <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(u => `
              <tr>
                <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${escapeHtml(u.username)}</td>
                <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${escapeHtml(u.role)}</td>
                <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${u.is_active ? "Activo" : "Inactivo"}</td>
                <td style="padding:6px;border-bottom:1px solid #f0f0f0;">
                  <button class="sw-btn-edit" data-id="${u.id}" style="margin-right:6px;">Editar</button>
                  <button class="sw-btn-del" data-id="${u.id}">Eliminar</button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>

      <div style="margin-top:14px; border-top:1px solid #eee; padding-top:12px;">
        <div style="font-weight:700; margin-bottom:6px;">Conexiones recientes</div>
        <div style="font-size:12px; color:#5f6c85; margin-bottom:8px;">
          IPs activas estimadas (${activeIps.length}): ${activeIps.length ? activeIps.join(", ") : "sin actividad"}
        </div>
        <div style="max-height:220px; overflow:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:12px;">
            <thead>
              <tr>
                <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Fecha</th>
                <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Usuario</th>
                <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">IP</th>
                <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Estado</th>
              </tr>
            </thead>
            <tbody>
              ${sessionRows.slice(0, 30).map(s => `
                <tr>
                  <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${fmtChile(s.created_at)}</td>
                  <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${escapeHtml(s.username || "-")} (${escapeHtml(s.role || "-")})</td>
                  <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${escapeHtml(s.ip || "-")}</td>
                  <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${s.active_guess ? "Activa" : "Histórica"}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    await Swal.fire({
      title: "Usuarios disponibles",
      html,
      width: 820,
      showConfirmButton: false,
      didOpen: () => {
        const popup = Swal.getPopup();

        popup.querySelector("#sw-add-user")?.addEventListener("click", async () => {
          await openCreateUserDialog();
          Swal.close();
          openUsersPopup();
        });

        popup.querySelectorAll(".sw-btn-edit").forEach(btn => {
          btn.addEventListener("click", async () => {
            const user = rows.find(x => String(x.id) === btn.dataset.id);
            if (!user) return;
            await openEditUserDialog(user);
            Swal.close();
            openUsersPopup();
          });
        });

        popup.querySelectorAll(".sw-btn-del").forEach(btn => {
          btn.addEventListener("click", async () => {
            const user = rows.find(x => String(x.id) === btn.dataset.id);
            if (!user) return;
            await deleteUser(user);
            Swal.close();
            openUsersPopup();
          });
        });
      }
    });
  } catch (e) {
    console.error(e);
    Swal.fire({ icon: "error", title: "No se pudieron cargar usuarios" });
  }
}

async function openBusyDetail() {
  try {
    const latest = await getKpiDailyBusyLatest();
    const source = latest?.source || "";
    const range = await getKpiDailyBusyRange(31, source);
    const defaultDate = latest?.kpi_date || "";

    const pick = await Swal.fire({
      title: "Selecciona fecha KPI",
      html: `<input id="kpiDatePick" type="date" class="swal2-input" value="${defaultDate}">`,
      showCancelButton: true,
      confirmButtonText: "Ver detalle",
      cancelButtonText: "Cancelar",
      preConfirm: () => {
        const v = document.getElementById("kpiDatePick")?.value || "";
        if (!v) {
          Swal.showValidationMessage("Debes seleccionar una fecha");
          return false;
        }
        return v;
      }
    });

    if (!pick.isConfirmed || !pick.value) return;

    const data = await getKpiDailyBusyTable(pick.value, source);
    const rows = Array.isArray(data?.items) ? data.items : [];
    const daily = Array.isArray(range?.items) ? range.items : [];

    const totalBusysDia = rows.reduce((acc, r) => acc + Number(r?.CantBusys || 0), 0);
    const totalLlamadasDia = rows.reduce((acc, r) => acc + Number(r?.CantLlamadas || 0), 0);

    const bySite = new Map();
    for (const r of rows) {
      const site = String(r?.SiteAlias || "Sin nombre");
      const item = bySite.get(site) || { SiteAlias: site, CantBusys: 0, CantLlamadas: 0 };
      item.CantBusys += Number(r?.CantBusys || 0);
      item.CantLlamadas += Number(r?.CantLlamadas || 0);
      bySite.set(site, item);
    }
    const top = [...bySite.values()]
      .sort((a, b) =>
        Number(b.CantBusys || 0) - Number(a.CantBusys || 0) ||
        Number(b.CantLlamadas || 0) - Number(a.CantLlamadas || 0)
      );

    const dailyRows = [...daily]
      .sort((a, b) => String(b?.kpi_date || "").localeCompare(String(a?.kpi_date || "")))
      .slice(0, 14);

    const html = `
      <style>
        .busy-wrap{display:grid;grid-template-columns:1.2fr 1fr;gap:12px;align-items:start}
        .busy-sum{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px}
        .busy-chip{padding:8px 10px;border-radius:12px;border:1px solid #d7e2ef;background:#f7fbff;font-weight:700}
        .busy-col{max-height:420px;overflow:auto}
        .busy-badge{display:inline-block;min-width:48px;text-align:center;padding:3px 8px;border-radius:999px;font-weight:700}
        .busy-0{background:#eef2f7;color:#5f6c85}
        .busy-low{background:#e9f9f1;color:#1c9f63}
        .busy-mid{background:#fff4e4;color:#d8891a}
        .busy-high{background:#ffeef0;color:#d93e44}
        @media (max-width:960px){.busy-wrap{grid-template-columns:1fr}}
      </style>
      <div class="busy-sum">
        <div class="busy-chip">Total Busys día: <b>${totalBusysDia}</b></div>
        <div class="busy-chip">Total Llamadas día: <b>${totalLlamadasDia}</b></div>
      </div>
      <div style="height:220px;margin:0 0 10px 0;">
        <canvas id="busyDailyTrendChart"></canvas>
      </div>
      <div class="busy-wrap">
        <div class="busy-col">
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead>
              <tr>
                <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Fecha</th>
                <th style="text-align:right;padding:6px;border-bottom:1px solid #ddd;">Busys</th>
                <th style="text-align:right;padding:6px;border-bottom:1px solid #ddd;">Llamadas</th>
              </tr>
            </thead>
            <tbody>
              ${dailyRows.map(r => `
                <tr>
                  <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${r?.kpi_date ?? "-"}</td>
                  <td style="text-align:right;padding:6px;border-bottom:1px solid #f0f0f0;">${Number(r?.total_busys || 0)}</td>
                  <td style="text-align:right;padding:6px;border-bottom:1px solid #f0f0f0;">${Number(r?.total_calls || 0)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
        <div class="busy-col">
      <div style="max-height:420px;overflow:auto">
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead>
            <tr>
              <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Sitio</th>
              <th style="text-align:center;padding:6px;border-bottom:1px solid #ddd;">Busys</th>
              <th style="text-align:right;padding:6px;border-bottom:1px solid #ddd;">Llamadas</th>
            </tr>
          </thead>
          <tbody>
            ${top.map(r => `
              <tr>
                <td style="padding:6px;border-bottom:1px solid #f0f0f0;">${r.SiteAlias ?? "-"}</td>
                <td style="text-align:center;padding:6px;border-bottom:1px solid #f0f0f0;">
                  <span class="busy-badge ${busyClass(r.CantBusys)}">${Number(r.CantBusys || 0)}</span>
                </td>
                <td style="text-align:right;padding:6px;border-bottom:1px solid #f0f0f0;">${Number(r.CantLlamadas || 0)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
        </div>
      </div>
    `;

    Swal.fire({
      title: `Busys del ${data?.kpi_date ?? pick.value}`,
      html,
      width: 1100,
      showCloseButton: true,
      closeButtonAriaLabel: "Cerrar",
      confirmButtonText: "Cerrar",
      didOpen: () => {
        const canvas = document.getElementById("busyDailyTrendChart");
        if (!canvas) return;

        const labels = daily.map(x => x?.kpi_date || "-");
        const busys = daily.map(x => Number(x?.total_busys || 0));
        const calls = daily.map(x => Number(x?.total_calls || 0));

        if (busyDetailChart) {
          busyDetailChart.destroy();
        }

        busyDetailChart = new Chart(canvas, {
          type: "line",
          data: {
            labels,
            datasets: [
              {
                label: "Busys por día",
                data: busys,
                borderColor: "#d93e44",
                backgroundColor: "rgba(217, 62, 68, .18)",
                fill: true,
                tension: 0.25,
                pointRadius: 3
              },
              {
                label: "Llamadas por día",
                data: calls,
                borderColor: "#1f5d99",
                backgroundColor: "rgba(31, 93, 153, .10)",
                fill: false,
                tension: 0.25,
                pointRadius: 2
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: "top" }
            },
            scales: {
              x: { ticks: { maxRotation: 45, minRotation: 45 } },
              y: { beginAtZero: true }
            }
          }
        });
      },
      willClose: () => {
        if (busyDetailChart) {
          busyDetailChart.destroy();
          busyDetailChart = null;
        }
      }
    });
  } catch {
    Swal.fire({ icon: "error", title: "No se pudo cargar detalle de Busys" });
  }
}

async function refresh() {
  try {
    const report = await getReport();
    if (!hasData(report)) return;

    lastReportSnapshot = report;

    fillSiteFilter(siteFilter, report.sites || {});
    applyKPIs(report, Number(tempThEl?.value || 30), Number(ddThEl?.value || 7));
    renderRepeaterAlertBlink(report);
    renderEnergyTMF(report);
    renderStatusTable(report, siteFilter?.value || "Todos");

    renderDiskDonut(elDiskDonut, report?.server_storage || []);

    try {
      const temp = await getTempHourly(Number(rangeTempEl?.value || 24));
      renderTempHourlyLine(elTempChart, temp?.points || []);
    } catch (err) {
      console.error("No se pudo cargar historial de temperatura", err);
      renderTempHourlyLine(elTempChart, []);
    }

    try {
      const history = await getHistory(24);
      const daySensors = buildTodaySensorHourly(history || []);
      renderSensorsDayBars(elHistoryChart, daySensors);
    } catch (err) {
      console.error("No se pudo cargar historial general", err);
      renderSensorsDayBars(elHistoryChart, []);
    }

    const alerts = await getAlertsLatest(200);
    const enriched = enrichAlerts(alerts?.items || []);
    const filtered = applyAlertFilters(enriched);
    const consolidated = consolidateAlertRows(filtered);
    renderAlerts(consolidated);

    setLastUpdated(elUpdated, report.received_at || report.timestamp || null);

    try {
      const kpi = await getKpiDailyBusyLatest();
      renderBusyDailyKpi(kpi);
      const source = kpi?.source || "";
      const range = await getKpiDailyBusyRange(10, source);
      renderBusyMiniLine(elBusyMini, range?.items || []);
    } catch {
      renderBusyDailyKpi(null);
      renderBusyMiniLine(elBusyMini, []);
    }
  } catch (e) {
    console.error(e);
    if (e?.code === 401 || /UNAUTHORIZED/.test(String(e?.message || ""))) {
      doLogout();
    }
  }
}

btnRefresh?.addEventListener("click", refresh);
siteFilter?.addEventListener("change", refresh);
rangeTempEl?.addEventListener("change", refresh);

alertsQuick?.addEventListener("change", refresh);
alertsLimit?.addEventListener("change", refresh);
alertsNoteFilter?.addEventListener("change", refresh);
alertsConsolidate?.addEventListener("change", refresh);
btnAlertsCsv?.addEventListener("click", downloadAlertsCsv);
btnAlertsCopy?.addEventListener("click", copyAlertsSummary);

pillStatus?.addEventListener("click", showStatusAlertDetails);
if (pillStatus) {
  pillStatus.style.cursor = "pointer";
  pillStatus.title = "Ver detalle de alertas";
}

btnUsersPopup?.addEventListener("click", openUsersPopup);
btnManualN8n?.addEventListener("click", openManualN8nDialog);
btnThemeToggle?.addEventListener("click", toggleTheme);

if (kpiBusyCard) {
  kpiBusyCard.style.cursor = "pointer";
  kpiBusyCard.title = "Ver detalle por sitio y hora";
  kpiBusyCard.addEventListener("click", openBusyDetail);
}

initTheme();
refresh();
setInterval(refresh, REFRESH_MS);
