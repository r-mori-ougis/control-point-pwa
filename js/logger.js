const LOG_KEY = "debugLog";

export function logInfo(message, detail = "") {
  writeLog("INFO", message, detail);
}

export function logError(message, error = "") {
  const detail = error instanceof Error ? error.message : String(error || "");
  writeLog("ERROR", message, detail);
}

export function getLogs() {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
  } catch {
    return [];
  }
}

export function clearLogs() {
  localStorage.removeItem(LOG_KEY);
  window.dispatchEvent(new CustomEvent("debug-log-change"));
}

export function bindDebugLog() {
  const panel = document.getElementById("debugLog");
  if (!panel) return;
  const render = () => {
    const rows = getLogs().slice(-80).reverse();
    panel.innerHTML = rows.length
      ? rows.map((row) => `<div class="log-row ${row.level.toLowerCase()}"><b>${row.time}</b> [${row.level}] ${escapeHtml(row.message)}${row.detail ? `<br><span>${escapeHtml(row.detail)}</span>` : ""}</div>`).join("")
      : '<div class="log-row">ログはまだありません。</div>';
  };
  document.getElementById("clearLogBtn")?.addEventListener("click", clearLogs);
  window.addEventListener("debug-log-change", render);
  render();
}

function writeLog(level, message, detail) {
  const rows = getLogs();
  rows.push({
    level,
    message,
    detail,
    time: new Date().toLocaleTimeString("ja-JP")
  });
  localStorage.setItem(LOG_KEY, JSON.stringify(rows.slice(-200)));
  window.dispatchEvent(new CustomEvent("debug-log-change"));
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}
