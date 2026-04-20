// /js/utils.js

function toDate(x){
  if(!x) return null;
  if(x instanceof Date) return x;
  const d = new Date(x);
  return isNaN(d) ? null : d;
}

export function toBool(v){
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (["true", "1", "yes", "y", "on"].includes(s)) return true;
    if (["false", "0", "no", "n", "off", ""].includes(s)) return false;
  }
  return Boolean(v);
}

export function fmtLocal(x){
  const d = toDate(x);
  if(!d) return "-";

  return new Intl.DateTimeFormat("es-CL", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(d);
}

/* 🆕 Para labels por hora: "05-02 14:00" */
export function fmtHourLabel(x){
  const d = toDate(x);
  if(!d) return "-";

  const ddmm = new Intl.DateTimeFormat("es-CL", {
    day: "2-digit",
    month: "2-digit"
  }).format(d);

  const hhmm = new Intl.DateTimeFormat("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(d);

  return `${ddmm} ${hhmm}`;
}

/* 🆕 tiempo relativo (hace X) */
export function timeAgo(x){
  const d = toDate(x);
  if(!d) return "-";

  const diffMs = Date.now() - d.getTime();
  const sec = Math.floor(diffMs / 1000);

  if (sec < 0) return "recién";
  if (sec < 10) return "recién";
  if (sec < 60) return `${sec}s`;

  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;

  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;

  const days = Math.floor(hr / 24);
  return `${days}d`;
}

export function clamp(n, a, b){
  return Math.max(a, Math.min(b, n));
}

export function countOnline(obj){
  const keys = Object.keys(obj || {});
  let on = 0;
  for(const k of keys) if(toBool(obj[k])) on++;
  return { on, total: keys.length };
}

export function flattenRepeaters(repeaters){
  // repeaters: { Site: {RPT1:true,...}, ... }
  const rows = [];
  for(const site of Object.keys(repeaters || {})){
    const rpts = repeaters[site] || {};
    for(const rpt of Object.keys(rpts)){
      rows.push({ site, rpt, ok: toBool(rpts[rpt]) });
    }
  }
  return rows;
}

export function minDiskDays(server_storage){
  if(!Array.isArray(server_storage) || server_storage.length === 0) return null;
  let min = Infinity;

  for(const d of server_storage){
    if(typeof d?.dias_restantes === "number") min = Math.min(min, d.dias_restantes);
    else if(typeof d?.DD === "number") min = Math.min(min, d.DD); // compat
  }

  return isFinite(min) ? min : null;
}
