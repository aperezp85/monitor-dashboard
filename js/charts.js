// /var/www/monitor-dashboard/js/charts.js
import { fmtHourLabel } from "./utils.js";

let chartVoltages = null;
let chartTempHourly = null;
let chartDiskDD = null;
let chartBusyMini = null;
let chartSensorsDay = null;

function getOrCreateDiskTooltip(chart) {
  const host = chart.canvas.closest(".kpiD") || chart.canvas.parentNode;
  let tooltipEl = host.querySelector(".diskTooltip");
  if (tooltipEl) return tooltipEl;

  tooltipEl = document.createElement("div");
  tooltipEl.className = "diskTooltip";
  tooltipEl.style.background = "rgba(17, 24, 39, 0.95)";
  tooltipEl.style.border = "1px solid #374151";
  tooltipEl.style.borderRadius = "8px";
  tooltipEl.style.color = "#e5e7eb";
  tooltipEl.style.opacity = "0";
  tooltipEl.style.pointerEvents = "none";
  tooltipEl.style.position = "absolute";
  tooltipEl.style.transform = "translate(-50%, -100%)";
  tooltipEl.style.transition = "all .08s ease";
  tooltipEl.style.padding = "8px 10px";
  tooltipEl.style.font = '600 12px "IBM Plex Sans", sans-serif';
  tooltipEl.style.whiteSpace = "nowrap";
  tooltipEl.style.zIndex = "60";
  if (window.getComputedStyle(host).position === "static") {
    host.style.position = "relative";
  }
  host.appendChild(tooltipEl);
  return tooltipEl;
}

/* =========================
   VOLTAJES AC / DC
========================= */
export function renderVoltagesBar(ctx, { ac, dc }) {
  if (!ctx) return;
  if (chartVoltages) chartVoltages.destroy();

  chartVoltages = new Chart(ctx, {
    type: "bar",
    data: {
      labels: ["AC (V)", "DC (V)"],
      datasets: [
        {
          label: "Voltaje",
          data: [ac ?? null, dc ?? null]
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          title: { display: true, text: "Volts (V)" }
        }
      }
    }
  });
}

/* =========================
   TEMPERATURA POR HORA
========================= */
export function renderTempHourlyLine(canvas, points) {
  if (!canvas) return;
  if (chartTempHourly) chartTempHourly.destroy();

  const rows = Array.isArray(points) ? points : [];
  const labels = rows.map((p) => fmtHourLabel(p.ts));

  chartTempHourly = new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Temp promedio (°C)",
          data: rows.map((p) => p.avg),
          tension: 0.3
        },
        {
          label: "Temp mín (°C)",
          data: rows.map((p) => p.min),
          tension: 0.3,
          borderDash: [5, 5]
        },
        {
          label: "Temp máx (°C)",
          data: rows.map((p) => p.max),
          tension: 0.3,
          borderDash: [5, 5]
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { ticks: { maxTicksLimit: 10 } },
        y: { title: { display: true, text: "°C" } }
      }
    }
  });
}

/* =========================
   DISCO DD (DONUT)
========================= */
export function renderDiskDonut(canvas, serverStorage = []) {
  if (!canvas) return;
  if (chartDiskDD) chartDiskDD.destroy();

  const rows = Array.isArray(serverStorage) ? serverStorage : [];
  if (!rows.length) return;

  let worst = null;
  let worstDD = Infinity;

  for (const r of rows) {
    const ddRaw = r?.dias_restantes ?? r?.DD;
    const dd = Number(ddRaw);
    if (Number.isFinite(dd) && dd < worstDD) {
      worstDD = dd;
      worst = r;
    }
  }

  if (!worst) return;

  const free = Number(worst?.espacio_libre_gb);
  const total = Number(worst?.tamano_total_gb);
  if (!Number.isFinite(free) || !Number.isFinite(total) || total <= 0) return;

  const used = Math.max(0, total - free);
  const freeSafe = Math.max(0, free);
  const pct = Math.max(0, Math.min(100, (freeSafe / total) * 100));
  const unit = String(worst?.unidad || "DISK");
  const ddLeft = Number(worst?.dias_restantes ?? worst?.DD);

  chartDiskDD = new Chart(canvas, {
    type: "doughnut",
    data: {
      labels: ["Usado (GB)", "Libre (GB)"],
      datasets: [
        {
          data: [used, freeSafe],
          backgroundColor: ["#d93e44", "#1c9f63"],
          borderColor: ["#d93e44", "#1c9f63"],
          borderWidth: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "72%",
      interaction: { mode: "nearest", intersect: true },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: false,
          external: (context) => {
            const { chart, tooltip } = context;
            const tooltipEl = getOrCreateDiskTooltip(chart);

            if (tooltip.opacity === 0) {
              tooltipEl.style.opacity = "0";
              return;
            }

            const p = tooltip.dataPoints?.[0];
            if (!p) return;
            const value = Number(p.raw) || 0;
            const percent = total > 0 ? (value / total) * 100 : 0;
            const ddTxt = Number.isFinite(ddLeft) ? ddLeft : "-";

            tooltipEl.innerHTML =
              `<div style="font-weight:700;color:#fff;margin-bottom:4px">Unidad ${unit}</div>` +
              `<div>${p.label}: ${value.toFixed(1)} GB (${percent.toFixed(1)}%)</div>` +
              `<div>Total: ${total.toFixed(1)} GB | DD: ${ddTxt}</div>`;

            const host = chart.canvas.closest(".kpiD") || chart.canvas.parentNode;
            const hostRect = host.getBoundingClientRect();
            const canvasRect = chart.canvas.getBoundingClientRect();
            const rawLeft = (canvasRect.left - hostRect.left) + tooltip.caretX;
            const tw = tooltipEl.offsetWidth || 140;
            const left = Math.max((tw / 2) + 6, Math.min(rawLeft, host.clientWidth - (tw / 2) - 6));
            const top = Math.max(
              18,
              (canvasRect.top - hostRect.top) + tooltip.caretY - 12
            );
            tooltipEl.style.left = `${left}px`;
            tooltipEl.style.top = `${top}px`;
            tooltipEl.style.opacity = "1";
          }
        }
      }
    }
  });
}

/* =========================
   BUSYS MINI (BARRAS)
========================= */
export function renderBusyMiniLine(canvas, items = []) {
  if (!canvas) return;
  if (chartBusyMini) chartBusyMini.destroy();

  const rows = Array.isArray(items) ? items : [];
  const sorted = [...rows]
    .filter((r) => r?.kpi_date)
    .sort((a, b) => String(a.kpi_date).localeCompare(String(b.kpi_date)))
    .slice(-10);

  if (!sorted.length) return;

  const labels = sorted.map((r) => {
    const s = String(r.kpi_date || "");
    return s.length >= 10 ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : s;
  });
  const values = sorted.map((r) => Number(r?.total_busys || 0));

  chartBusyMini = new Chart(canvas, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Busys",
          data: values,
          borderColor: "rgba(217,62,68,.9)",
          backgroundColor: "rgba(217,62,68,.45)",
          borderWidth: 1.2,
          borderRadius: 4,
          maxBarThickness: 14,
          barPercentage: 0.8,
          categoryPercentage: 0.9
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (ctx) => `Fecha ${sorted[ctx[0].dataIndex]?.kpi_date || ""}`,
            label: (ctx) => `Busys: ${Number(ctx.raw || 0)}`
          }
        }
      },
      scales: {
        x: { display: false },
        y: { display: false, beginAtZero: true }
      },
      animation: { duration: 300 }
    }
  });
}

/* =========================
   ENERGIA POR HORA (DIA)
========================= */
export function renderSensorsDayBars(canvas, points = []) {
  if (!canvas) return;
  if (chartSensorsDay) chartSensorsDay.destroy();

  const rows = Array.isArray(points) ? points : [];
  if (!rows.length) return;

  chartSensorsDay = new Chart(canvas, {
    data: {
      labels: rows.map((p) => p.hour),
      datasets: [
        {
          type: "bar",
          label: "AC (V)",
          data: rows.map((p) => p.ac),
          backgroundColor: "rgba(52, 152, 219, .75)",
          borderColor: "rgba(52, 152, 219, 1)",
          borderWidth: 1,
          borderRadius: 5,
          yAxisID: "yVolt"
        },
        {
          type: "bar",
          label: "DC (V)",
          data: rows.map((p) => p.dc),
          backgroundColor: "rgba(26, 188, 156, .75)",
          borderColor: "rgba(26, 188, 156, 1)",
          borderWidth: 1,
          borderRadius: 5,
          yAxisID: "yVolt"
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "top" } },
      scales: {
        x: { ticks: { maxTicksLimit: 12 } },
        yVolt: {
          position: "left",
          beginAtZero: true,
          title: { display: true, text: "Volts (V)" }
        }
      }
    }
  });
}
