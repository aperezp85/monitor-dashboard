// /js/ui.js

import { fmtLocal, timeAgo, countOnline, flattenRepeaters, minDiskDays, toBool } from "./utils.js";

function normSiteKey(s){
  return String(s || "").replaceAll("_", "").replaceAll(" ", "").toLowerCase();
}

function getWorstDisk(serverStorage){
  const rows = Array.isArray(serverStorage) ? serverStorage : [];
  let worst = null;
  let minDD = Infinity;
  for (const d of rows) {
    const raw = d?.dias_restantes ?? d?.DD;
    const dd = Number(raw);
    if (Number.isFinite(dd) && dd < minDD) {
      minDD = dd;
      worst = d;
    }
  }
  return worst;
}

export function setClock(el){
  const tick = () => el.textContent = "Hora local: " + fmtLocal(new Date());
  tick();
  setInterval(tick, 1000);
}

export function fillSiteFilter(select, sitesObj){
  const sites = Object.keys(sitesObj || {});
  const current = select.value || "Todos";

  select.innerHTML = "";
  const optAll = document.createElement("option");
  optAll.value = "Todos"; optAll.textContent = "Seleccionar Sitio";
  select.appendChild(optAll);

  for(const s of sites.sort()){
    const o = document.createElement("option");
    o.value = s; o.textContent = s;
    select.appendChild(o);
  }
  select.value = sites.includes(current) ? current : "Todos";
}

export function applyKPIs(report, tempTh, ddTh){
  const { on:sitesOn, total:sitesTotal } = countOnline(report.sites);

  const rptRows = flattenRepeaters(report.repeaters);
  const rptsTotal = rptRows.length;
  const rptsOn = rptRows.filter(r => r.ok).length;

  const temp = report?.sensors?.temperatura;
  const minDD = minDiskDays(report.server_storage);
  const worstDisk = getWorstDisk(report.server_storage);

  document.getElementById("kpiSites").textContent = `${sitesOn}/${sitesTotal}`;
  document.getElementById("kpiRpts").textContent = `${rptsOn}/${rptsTotal}`;
  document.getElementById("kpiTemp").textContent = (typeof temp === "number") ? `${temp.toFixed(1)} °C` : "Sin conexión";
  document.getElementById("kpiDD").textContent = (typeof minDD === "number") ? `${minDD} DD` : "Sin conexión";

  document.getElementById("kpiTempNote").textContent =
    (typeof temp === "number" && temp >= tempTh) ? `⚠ Sobre umbral (${tempTh}°C)` : "";

  const kpiDDNote = document.getElementById("kpiDDNote");
  const noteParts = [];
  const free = Number(worstDisk?.espacio_libre_gb);
  const total = Number(worstDisk?.tamano_total_gb);
  const unit = worstDisk?.unidad ? `${worstDisk.unidad}` : "";
  if (Number.isFinite(free) && Number.isFinite(total) && total > 0) {
    const pct = (free / total) * 100;
    noteParts.push(`${unit ? `${unit} ` : ""}Libre ${free.toFixed(1)} GB (${pct.toFixed(1)}%)`);
  }
  if (typeof minDD === "number" && minDD <= ddTh) {
    noteParts.push(`⚠ Bajo umbral (${ddTh} días)`);
  }
  kpiDDNote.textContent = noteParts.join(" | ");

  const offlineCount = (sitesTotal - sitesOn) + (rptsTotal - rptsOn);
  const pill = document.getElementById("pillStatus");
  pill.classList.remove("ok","warn","bad");

  if(offlineCount === 0 && !(typeof temp === "number" && temp >= tempTh) && !(typeof minDD === "number" && minDD <= ddTh)){
    pill.classList.add("ok");
    pill.textContent = "OK";
  } else if(offlineCount > 0){
    pill.classList.add("bad");
    pill.textContent = `ALERTA (${offlineCount} offline)`;
  } else {
    pill.classList.add("warn");
    pill.textContent = "ATENCIÓN";
  }
}

export function renderStatusTable(report, siteFilterValue){
const antennaSVG = (cls) => `
  <svg width="18" height="18" class="antennaIcon ${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 13a2 2 0 1 0 0-4a2 2 0 0 0 0 4Z" stroke="currentColor" stroke-width="2"/>
    <path d="M7.5 7.5a6.36 6.36 0 0 0 0 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M16.5 7.5a6.36 6.36 0 0 1 0 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M5 5a9.9 9.9 0 0 0 0 14" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.9"/>
    <path d="M19 5a9.9 9.9 0 0 1 0 14" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.9"/>
    <path d="M12 13v8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M9 21h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  </svg>
`;

  const rows = [];

  const showOnlySites = (siteFilterValue === "Todos");

  // 1) SITIOS (siempre)
  for(const [site, ok] of Object.entries(report.sites || {})){
    if(!showOnlySites && site !== siteFilterValue) continue;
    const rptMap = report.repeaters || {};
    let rpts = rptMap[site] || null;
    if (!rpts) {
      const target = normSiteKey(site);
      const matchKey = Object.keys(rptMap).find(k => normSiteKey(k) === target);
      rpts = matchKey ? rptMap[matchKey] : {};
    }
    const rptVals = Object.values(rpts);
    const hasRptDown = rptVals.some(v => !toBool(v));

    let status = "ok";
    if (!toBool(ok)) status = "bad";
    else if (hasRptDown) status = "warn";

    rows.push({ tipo:"SITE", site, equipo:"-", status });
  }

  // 2) REPETIDORES (solo cuando eliges un sitio)
  if(!showOnlySites){
    for(const [site, rpts] of Object.entries(report.repeaters || {})){
      if(site !== siteFilterValue) continue;
      for(const [rpt, ok] of Object.entries(rpts || {})){
        rows.push({ tipo:"RPT", site, equipo:rpt, status: toBool(ok) ? "ok" : "bad" });
      }
    }
  }

  const tbl = document.getElementById("tblStatus");
  tbl.innerHTML = `
    <thead>
      <tr>
        <th>Tipo</th><th>Sitio</th><th>Equipo</th><th>Status</th>
      </tr>
    </thead>
    <tbody>
      ${rows.map(r => {
        const cls = r.status || "ok";
        const label = cls === "bad" ? "OFFLINE" : (cls === "warn" ? "DEGRADADO" : "ONLINE");
        return `
          <tr>
            <td>${r.tipo}</td>
            <td>${r.site}</td>
            <td>${r.equipo}</td>
            <td>
              <span class="statusCell">
                ${antennaSVG(cls)}
                <span class="badge ${cls}">
                  <span class="dot"></span>
                  ${label}
                </span>
              </span>
            </td>
          </tr>
        `;
      }).join("")}
    </tbody>
  `;
}

export function setLastUpdated(el, iso){
  if(!iso){
    el.textContent = "Actualizado hace: -";
    return;
  }
  el.textContent = `Actualizado hace: ${timeAgo(iso)}`;
}
