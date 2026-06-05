import "../libs/pdf.js";
import "../libs/geotiff.js";
import "../libs/proj4.js";
import { drawingDisplaySize } from "./drawing.js";
import { bindDebugLog, logError, logInfo } from "./logger.js";
import { saveSolvedCalibration, formatResiduals } from "./calibration.js";
import { getCurrentPosition, gpsToPlane, formatGps } from "./gps.js";
import { byProject, latestForProject, put, uid } from "./storage.js";
import { measure, screenToWorld, worldToScreen } from "./transform.js";
import { escapeHtml, fillProjectSelect, fmt, toast } from "./ui.js";

const canvas = document.getElementById("mapCanvas");
const ctx = canvas?.getContext("2d");
const state = {
  projectId: null,
  drawing: null,
  image: null,
  points: [],
  calibration: null,
  mode: "view",
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  pointers: new Map(),
  lastTap: null,
  measurePoints: []
};

if (canvas) initMapPage();

async function initMapPage() {
  bindDebugLog();
  state.projectId = await fillProjectSelect(document.getElementById("projectSelect"));
  await loadProject();
  bindCanvas();
  bindCalibrationControls();
  bindMainControls();
  draw();
  window.addEventListener("resize", draw);
  window.addEventListener("project-change", async (event) => {
    state.projectId = event.detail;
    await loadProject();
    draw();
  });
}

async function loadProject() {
  state.drawing = await latestForProject("drawings", state.projectId);
  state.calibration = await latestForProject("calibrations", state.projectId);
  state.points = await byProject("points", state.projectId);
  state.image = await loadDrawingImage(state.drawing);
  renderDrawingTitle();
  renderPdfEmbed();
  if (!state.drawing) {
    disableCalibrationControls();
  }
}

async function loadDrawingImage(drawing) {
  if (!drawing?.blob) return null;
  const info = drawing.info || {};
  if (info.previewKind === "image" || drawing.type?.startsWith("image/") && !drawing.type.includes("tiff")) {
    return createImageBitmap(drawing.blob);
  }
  return null;
}

function renderDrawingTitle() {
  const title = document.getElementById("drawingTitle");
  if (!title) return;
  if (!state.drawing) {
    title.textContent = "図面未読込です。プロジェクト画面で図面を保存してください。";
    title.classList.add("warning");
    return;
  }
  const info = state.drawing.info || {};
  title.textContent = `対象図面: ${state.drawing.name} / ${drawingDisplaySize(info)} / ${info.sizeText || ""}`;
  title.classList.remove("warning");
}

function renderPdfEmbed() {
  const embed = document.getElementById("drawingEmbed");
  if (!embed) return;
  embed.removeAttribute("data");
  embed.hidden = true;
  if (!state.drawing?.blob) return;
  const info = state.drawing.info || {};
  if (info.previewKind === "pdf") {
    embed.data = URL.createObjectURL(state.drawing.blob);
    embed.type = "application/pdf";
    embed.hidden = false;
    canvas.classList.add("transparent-canvas");
  } else {
    canvas.classList.remove("transparent-canvas");
  }
}

function disableCalibrationControls() {
  for (const id of ["addCalibBtn", "solveCalibBtn", "gpsPointBtn", "manualPointBtn", "coordPointBtn", "measureBtn"]) {
    const button = document.getElementById(id);
    if (button) button.disabled = true;
  }
}

function bindCanvas() {
  canvas.addEventListener("pointerdown", (event) => {
    if (!state.drawing) return;
    canvas.setPointerCapture(event.pointerId);
    state.pointers.set(event.pointerId, pointFromEvent(event));
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!state.pointers.has(event.pointerId)) return;
    const previous = state.pointers.get(event.pointerId);
    const next = pointFromEvent(event);
    if (state.pointers.size === 1) {
      state.offsetX += next.x - previous.x;
      state.offsetY += next.y - previous.y;
    } else if (state.pointers.size === 2) {
      const points = [...state.pointers.values()];
      const other = points.find((point) => point.id !== event.pointerId) || points[0];
      const oldDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const newDistance = Math.hypot(next.x - other.x, next.y - other.y);
      zoomAt((next.x + other.x) / 2, (next.y + other.y) / 2, newDistance / Math.max(oldDistance, 1));
    }
    state.pointers.set(event.pointerId, next);
    draw();
  });
  canvas.addEventListener("pointerup", (event) => {
    const tap = pointFromEvent(event);
    const down = state.pointers.get(event.pointerId);
    state.pointers.delete(event.pointerId);
    if (down && Math.hypot(tap.x - down.x, tap.y - down.y) < 8) handleTap(tap);
  });
  canvas.addEventListener("wheel", (event) => {
    if (!state.drawing) return;
    event.preventDefault();
    const p = pointFromEvent(event);
    zoomAt(p.x, p.y, event.deltaY < 0 ? 1.1 : 0.9);
    draw();
  }, { passive: false });
}

function bindCalibrationControls() {
  const add = document.getElementById("addCalibBtn");
  if (!add) return;
  const list = document.getElementById("calibList");
  const stats = document.getElementById("calibStats");
  const controls = [...(state.calibration?.controlPoints || [])];
  add.addEventListener("click", () => {
    if (!state.drawing) return alert("図面未読込のため標定できません。");
    if (!state.lastTap) return toast("図面上の既知点をタップしてください。");
    const name = document.getElementById("calibName").value.trim();
    const x = Number(document.getElementById("worldX").value);
    const y = Number(document.getElementById("worldY").value);
    if (!name || !Number.isFinite(x) || !Number.isFinite(y)) return toast("点名、X、Yを入力してください。");
    controls.push({ name, x, y, screenX: state.lastTap.mapX, screenY: state.lastTap.mapY });
    renderCalibrationList(list, controls);
  });
  document.getElementById("solveCalibBtn").addEventListener("click", async () => {
    try {
      logInfo("標定開始", state.drawing?.name || "");
      state.calibration = await saveSolvedCalibration(state.projectId, controls);
      stats.textContent = formatResiduals(state.calibration);
      toast("標定情報を保存しました。");
      logInfo("標定完了", `RMS ${state.calibration.rms.toFixed(3)} m`);
      draw();
    } catch (error) {
      logError("エラー内容", error);
      alert(`標定に失敗しました。\n${error.message}`);
    }
  });
  renderCalibrationList(list, controls);
  stats.textContent = state.calibration ? formatResiduals(state.calibration) : "標定点を3点以上登録してください。";
}

function bindMainControls() {
  if (!document.getElementById("gpsPointBtn")) return;
  const dialog = document.getElementById("pointDialog");
  const coordOnly = [...dialog.querySelectorAll(".coord-only")];

  document.getElementById("manualPointBtn").addEventListener("click", () => {
    state.mode = "manual-point";
    toast("登録位置を図面上でタップしてください。");
  });
  document.getElementById("measureBtn").addEventListener("click", () => {
    state.mode = "measure";
    state.measurePoints = [];
    toast("距離計測する2点をタップしてください。");
  });
  document.getElementById("coordPointBtn").addEventListener("click", () => {
    coordOnly.forEach((el) => el.hidden = false);
    openPointDialog(dialog, "coordinate");
  });
  document.getElementById("gpsPointBtn").addEventListener("click", async () => {
    try {
      const position = await getCurrentPosition();
      const plane = await gpsToPlane(position);
      document.getElementById("gpsBadge").textContent = formatGps(plane);
      coordOnly.forEach((el) => el.hidden = true);
      openPointDialog(dialog, "gps", plane);
    } catch (error) {
      logError("エラー内容", error);
      alert(`GPS取得に失敗しました。\n${error.message}`);
    }
  });
}

function handleTap(tap) {
  const map = viewToMap(tap.x, tap.y);
  state.lastTap = { ...tap, mapX: map.x, mapY: map.y };
  document.getElementById("screenX") && (document.getElementById("screenX").textContent = fmt(map.x, 1));
  document.getElementById("screenY") && (document.getElementById("screenY").textContent = fmt(map.y, 1));
  if (state.mode === "manual-point") {
    if (!state.calibration) return toast("任意登録には標定が必要です。");
    const world = screenToWorld(state.calibration.params, map.x, map.y);
    openPointDialog(document.getElementById("pointDialog"), "manual", world);
    state.mode = "view";
  } else if (state.mode === "measure") {
    if (!state.calibration) return toast("距離計測には標定が必要です。");
    state.measurePoints.push(screenToWorld(state.calibration.params, map.x, map.y));
    if (state.measurePoints.length === 2) {
      const result = measure(state.measurePoints[0], state.measurePoints[1]);
      document.getElementById("measureResult").textContent = `距離 ${fmt(result.distance)}m / ΔX ${fmt(result.dx)} / ΔY ${fmt(result.dy)} / 方位角 ${fmt(result.azimuth, 4)}°`;
      state.mode = "view";
    }
  }
  draw();
}

function openPointDialog(dialog, method, world = {}) {
  dialog.querySelector("form").reset();
  document.getElementById("pointX").value = world.x ?? "";
  document.getElementById("pointY").value = world.y ?? "";
  const coordOnly = [...dialog.querySelectorAll(".coord-only")];
  coordOnly.forEach((el) => el.hidden = method !== "coordinate");
  dialog.showModal();
  const save = document.getElementById("savePointBtn");
  save.replaceWith(save.cloneNode(true));
  const freshSave = document.getElementById("savePointBtn");
  freshSave.addEventListener("click", async function handler() {
    freshSave.removeEventListener("click", handler);
    const x = method === "coordinate" ? Number(document.getElementById("pointX").value) : world.x;
    const y = method === "coordinate" ? Number(document.getElementById("pointY").value) : world.y;
    const point = {
      id: uid("point"),
      projectId: state.projectId,
      name: document.getElementById("pointName").value.trim(),
      x,
      y,
      method,
      note: document.getElementById("pointNote").value,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (!point.name || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return toast("点名と座標を確認してください。");
    await put("points", point);
    logInfo("保存完了", `点: ${point.name}`);
    state.points = await byProject("points", state.projectId);
    dialog.close();
    draw();
  });
}

function renderCalibrationList(list, controls) {
  if (!list) return;
  list.innerHTML = controls.map((point) => `
    <div class="list-item">
      <b>${escapeHtml(point.name)}</b><br>
      画面 ${fmt(point.screenX, 1)}, ${fmt(point.screenY, 1)} / X ${fmt(point.x)} Y ${fmt(point.y)}
    </div>
  `).join("");
}

function draw() {
  if (!ctx) return;
  resizeCanvas();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(state.offsetX, state.offsetY);
  ctx.scale(state.scale, state.scale);
  if (state.image) drawImageLayer();
  else drawEmptyDrawing();
  drawControlPoints();
  drawRegisteredPoints();
  ctx.restore();
}

function drawImageLayer() {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, state.image.width, state.image.height);
  ctx.drawImage(state.image, 0, 0);
}

function drawEmptyDrawing() {
  ctx.fillStyle = state.drawing ? "rgba(248,250,248,0.32)" : "#f8faf8";
  ctx.fillRect(0, 0, canvas.width / state.scale, canvas.height / state.scale);
  ctx.strokeStyle = "#ccd7d1";
  ctx.lineWidth = 1 / state.scale;
  for (let x = 0; x < 2400; x += 100) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 1800);
    ctx.stroke();
  }
  for (let y = 0; y < 1800; y += 100) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(2400, y);
    ctx.stroke();
  }
  ctx.fillStyle = "#60716a";
  ctx.font = "24px sans-serif";
  const message = state.drawing
    ? `${state.drawing.name} を読み込みました。PDFは背面プレビュー、DXF/SFC/TIFFはレンダラ追加対象です。`
    : "図面未読込です。プロジェクト画面で図面を保存してください。";
  ctx.fillText(message, 40, 70);
}

function drawControlPoints() {
  const controls = state.calibration?.controlPoints || [];
  for (const point of controls) marker(point.screenX, point.screenY, "#c97c2c", point.name);
}

function drawRegisteredPoints() {
  if (!state.calibration) return;
  for (const point of state.points) {
    const screen = worldToScreen(state.calibration.inverse, point.x, point.y);
    marker(screen.screenX, screen.screenY, "#17604a", point.name);
  }
}

function marker(x, y, color, label) {
  ctx.fillStyle = color;
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3 / state.scale;
  ctx.beginPath();
  ctx.arc(x, y, 8 / state.scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#18231f";
  ctx.font = `${14 / state.scale}px sans-serif`;
  ctx.fillText(label, x + 12 / state.scale, y - 12 / state.scale);
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.floor(rect.width * ratio);
  const height = Math.floor(rect.height * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function pointFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  return { id: event.pointerId, x: (event.clientX - rect.left) * ratio, y: (event.clientY - rect.top) * ratio };
}

function viewToMap(x, y) {
  return { x: (x - state.offsetX) / state.scale, y: (y - state.offsetY) / state.scale };
}

function zoomAt(x, y, factor) {
  const before = viewToMap(x, y);
  state.scale = Math.min(8, Math.max(0.2, state.scale * factor));
  state.offsetX = x - before.x * state.scale;
  state.offsetY = y - before.y * state.scale;
}
