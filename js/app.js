import "../libs/proj4.js";
import { drawingDisplaySize, guessMime, inspectDrawingFile } from "./drawing.js";
import { bindDebugLog, logError, logInfo } from "./logger.js";
import {
  all,
  byProject,
  createProject,
  currentProjectId,
  deleteProject,
  duplicateProject,
  get,
  latestForProject,
  put,
  remove,
  setCurrentProject,
  uid,
  updateProject
} from "./storage.js";
import { saveSima, buildSima } from "./sima.js";
import { escapeHtml, fillProjectSelect, fmt, toast } from "./ui.js";

initPwa();
initPage();

function initPwa() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register(new URL("../service-worker.js", import.meta.url)).catch(() => {});
  }
}

async function initPage() {
  bindDebugLog();
  const page = location.pathname.split("/").pop() || "index.html";
  if (page === "index.html") await initProjects();
  if (page === "project.html") await initProjectDashboard();
  if (page === "points.html") await initPoints();
  if (page === "export.html") await initExport();
}

async function initProjects() {
  const list = document.getElementById("projectList");
  const dialog = document.getElementById("projectDialog");
  document.getElementById("newProjectBtn")?.addEventListener("click", () => dialog.showModal());
  document.getElementById("refreshBtn")?.addEventListener("click", render);
  document.getElementById("saveProjectBtn")?.addEventListener("click", async () => {
    try {
      logInfo("保存開始", "新規プロジェクト作成");
      const form = readProjectForm();
      if (!form.siteName) throw new Error("現場名を入力してください。");
      await createProject(form);
      dialog.close();
      toast("プロジェクトを保存しました");
      logInfo("保存完了", form.siteName);
      await render();
    } catch (error) {
      logError("エラー内容", error);
      alert(`保存に失敗しました。\n${error.message}`);
    }
  });
  await currentProjectId({ createIfMissing: false });
  await render();

  async function render() {
    const projects = (await all("projects")).sort((a, b) => String(b.lastOpenedAt || b.updatedAt).localeCompare(String(a.lastOpenedAt || a.updatedAt)));
    list.innerHTML = projects.length ? projects.map(projectCard).join("") : '<p class="empty-text">プロジェクトがありません。新規作成から開始してください。</p>';
    list.querySelectorAll("[data-open]").forEach((button) => {
      button.addEventListener("click", async () => {
        await setCurrentProject(button.dataset.open);
        location.href = "./pages/project.html";
      });
    });
    list.querySelectorAll("[data-copy]").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          const clone = await duplicateProject(button.dataset.copy);
          toast("プロジェクトを複製しました");
          logInfo("保存完了", `複製: ${clone.siteName}`);
          await render();
        } catch (error) {
          logError("エラー内容", error);
          alert(`複製に失敗しました。\n${error.message}`);
        }
      });
    });
    list.querySelectorAll("[data-delete]").forEach((button) => {
      button.addEventListener("click", async () => {
        if (!confirm("このプロジェクトと保存データを削除しますか。")) return;
        await deleteProject(button.dataset.delete);
        toast("プロジェクトを削除しました");
        logInfo("保存完了", "プロジェクト削除");
        await render();
      });
    });
  }
}

async function initProjectDashboard() {
  const select = document.getElementById("projectSelect");
  const projectId = await fillProjectSelect(select);
  select.addEventListener("change", render);
  document.getElementById("drawingInput")?.addEventListener("change", previewSelectedDrawing);
  document.getElementById("saveDrawingBtn")?.addEventListener("click", saveDrawing);
  document.getElementById("saveProjectMetaBtn")?.addEventListener("click", saveProjectMeta);
  await render();

  async function render() {
    const project = await get("projects", select.value || projectId);
    renderProjectMeta(project);
    const drawing = await latestForProject("drawings", select.value || projectId);
    renderDrawingInfo(drawing);
    await renderDrawingPreview(drawing);
  }

  async function saveProjectMeta() {
    try {
      logInfo("保存開始", "プロジェクト情報");
      const project = await get("projects", select.value);
      const next = {
        ...project,
        siteName: document.getElementById("siteName").value,
        district: document.getElementById("district").value,
        client: document.getElementById("client").value,
        fiscalYear: document.getElementById("fiscalYear").value,
        note: document.getElementById("projectNote").value
      };
      await updateProject(next);
      toast("プロジェクトを保存しました");
      logInfo("保存完了", next.siteName);
      await fillProjectSelect(select);
    } catch (error) {
      logError("エラー内容", error);
      alert(`保存に失敗しました。\n${error.message}`);
    }
  }

  async function previewSelectedDrawing() {
    const file = document.getElementById("drawingInput").files[0];
    if (!file) return;
    try {
      logInfo("図面読込開始", file.name);
      const info = await inspectDrawingFile(file);
      renderDrawingInfo({ ...info, transient: true });
      await renderDrawingPreview({ ...info, blob: file });
      document.getElementById("statusText").textContent = `読込完了: ${file.name}`;
      logInfo("図面読込完了", `${file.name} / ${drawingDisplaySize(info)} / ${info.sizeText}`);
    } catch (error) {
      document.getElementById("statusText").textContent = "読込失敗";
      logError("エラー内容", error);
      alert(`図面読込に失敗しました。\n${error.message}`);
    }
  }

  async function saveDrawing() {
    try {
      const file = document.getElementById("drawingInput").files[0];
      if (!file) throw new Error("図面ファイルを選択してください。");
      logInfo("保存開始", file.name);
      const info = await inspectDrawingFile(file);
      const record = {
        id: uid("drawing"),
        projectId: select.value,
        name: file.name,
        type: file.type || guessMime(file.name),
        blob: file,
        info,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      await put("drawings", record);
      document.getElementById("statusText").textContent = `保存完了: ${file.name}`;
      toast("プロジェクトを保存しました");
      logInfo("保存完了", `${file.name} / ${drawingDisplaySize(info)} / ${info.sizeText}`);
      await render();
    } catch (error) {
      document.getElementById("statusText").textContent = "保存失敗";
      logError("エラー内容", error);
      alert(`保存に失敗しました。\n${error.message}`);
    }
  }
}

async function initPoints() {
  const select = document.getElementById("projectSelect");
  await fillProjectSelect(select);
  const body = document.getElementById("pointsBody");
  select.addEventListener("change", render);
  await render();

  async function render() {
    const points = await byProject("points", select.value);
    body.innerHTML = points.map((point) => `
      <tr data-id="${point.id}">
        <td><input data-field="name" value="${escapeHtml(point.name)}"></td>
        <td><input data-field="x" type="number" step="0.001" value="${fmt(point.x)}"></td>
        <td><input data-field="y" type="number" step="0.001" value="${fmt(point.y)}"></td>
        <td>${methodLabel(point.method)}</td>
        <td><textarea data-field="note">${escapeHtml(point.note || "")}</textarea></td>
        <td>${new Date(point.createdAt).toLocaleString("ja-JP")}</td>
        <td><button class="secondary-btn save-row" type="button">保存</button> <button class="secondary-btn danger-btn delete-row" type="button">削除</button></td>
      </tr>
    `).join("");
    body.querySelectorAll("tr").forEach((row) => bindPointRow(row, points.find((point) => point.id === row.dataset.id), render));
  }
}

function bindPointRow(row, point, render) {
  row.querySelector(".save-row").addEventListener("click", async () => {
    const next = { ...point, updatedAt: new Date().toISOString() };
    row.querySelectorAll("[data-field]").forEach((input) => {
      next[input.dataset.field] = input.type === "number" ? Number(input.value) : input.value;
    });
    await put("points", next);
    toast("点を保存しました。");
    logInfo("保存完了", `点: ${next.name}`);
  });
  row.querySelector(".delete-row").addEventListener("click", async () => {
    if (!confirm(`${point.name} を削除しますか。`)) return;
    await remove("points", point.id);
    logInfo("保存完了", `点削除: ${point.name}`);
    await render();
  });
}

async function initExport() {
  const select = document.getElementById("projectSelect");
  await fillProjectSelect(select);
  const preview = document.getElementById("simaPreview");
  const history = document.getElementById("historyList");
  select.addEventListener("change", render);
  document.getElementById("makeSimaBtn")?.addEventListener("click", async () => {
    try {
      logInfo("保存開始", "SIMA出力");
      const points = await byProject("points", select.value);
      const record = await saveSima(select.value, points);
      toast(`${record.name} を保存しました。`);
      logInfo("保存完了", record.name);
      await render();
    } catch (error) {
      logError("エラー内容", error);
      alert(`SIMA出力に失敗しました。\n${error.message}`);
    }
  });
  await render();

  async function render() {
    const points = await byProject("points", select.value);
    preview.value = buildSima(points);
    const rows = (await byProject("exports", select.value)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    history.innerHTML = rows.map((row) => `<div class="list-item">${escapeHtml(row.name)}<br>${new Date(row.createdAt).toLocaleString("ja-JP")}</div>`).join("");
  }
}

function projectCard(project) {
  const title = project.siteName || project.name || "無題の現場";
  return `
    <article class="project-card">
      <h2>${escapeHtml(title)}</h2>
      <p>${escapeHtml(project.district || "地区未設定")} / ${escapeHtml(project.fiscalYear || "年度未設定")}</p>
      <p>発注者: ${escapeHtml(project.client || "-")}<br>更新: ${new Date(project.updatedAt).toLocaleString("ja-JP")}</p>
      <div class="toolbar">
        <button class="primary-btn" type="button" data-open="${project.id}">開く</button>
        <button class="secondary-btn" type="button" data-copy="${project.id}">複製</button>
        <button class="secondary-btn danger-btn" type="button" data-delete="${project.id}">削除</button>
      </div>
    </article>
  `;
}

function readProjectForm() {
  return {
    siteName: document.getElementById("newSiteName").value,
    district: document.getElementById("newDistrict").value,
    client: document.getElementById("newClient").value,
    fiscalYear: document.getElementById("newFiscalYear").value,
    note: document.getElementById("newProjectNote").value
  };
}

function renderProjectMeta(project) {
  if (!project) return;
  document.getElementById("siteName").value = project.siteName || project.name || "";
  document.getElementById("district").value = project.district || "";
  document.getElementById("client").value = project.client || "";
  document.getElementById("fiscalYear").value = project.fiscalYear || "";
  document.getElementById("projectNote").value = project.note || "";
}

function renderDrawingInfo(drawing) {
  const panel = document.getElementById("drawingInfo");
  if (!panel) return;
  if (!drawing) {
    panel.innerHTML = '<div class="empty-text">現在読み込まれている図面はありません。</div>';
    setWorkflowLinks(false);
    return;
  }
  const info = drawing.info || drawing;
  panel.innerHTML = `
    <dl class="info-grid">
      <dt>ファイル名</dt><dd>${escapeHtml(info.name || drawing.name)}</dd>
      <dt>形式</dt><dd>${escapeHtml((info.extension || "").toUpperCase())}</dd>
      <dt>図面サイズ</dt><dd>${drawingDisplaySize(info)}</dd>
      <dt>ファイル容量</dt><dd>${escapeHtml(info.sizeText || "-")}</dd>
      <dt>状態</dt><dd>${drawing.transient ? "読込成功（未保存）" : "保存済み"}</dd>
    </dl>
  `;
  setWorkflowLinks(!drawing.transient);
}

async function renderDrawingPreview(drawing) {
  const preview = document.getElementById("drawingPreview");
  if (!preview) return;
  preview.innerHTML = "";
  if (!drawing?.blob) {
    preview.innerHTML = '<div class="preview-placeholder">図面を選択するとプレビューを表示します。</div>';
    return;
  }
  const info = drawing.info || drawing;
  const url = URL.createObjectURL(drawing.blob);
  if (info.previewKind === "image") {
    preview.innerHTML = `<img src="${url}" alt="図面プレビュー">`;
  } else if (info.previewKind === "pdf") {
    preview.innerHTML = `<object data="${url}" type="application/pdf"><p>PDFプレビューを表示できません。保存後、標定画面でファイル名を確認してください。</p></object>`;
  } else if (info.previewKind === "cad") {
    preview.innerHTML = `<pre>${escapeHtml(info.previewText || "CADファイルを読み込みました。図面描画は今後のDXF/SFCレンダラ追加対象です。")}</pre>`;
  } else {
    preview.innerHTML = '<div class="preview-placeholder">この形式のプレビュー表示には追加ライブラリが必要です。</div>';
  }
}

function setWorkflowLinks(hasDrawing) {
  document.querySelectorAll("[data-requires-drawing]").forEach((link) => {
    link.classList.toggle("is-disabled", !hasDrawing);
    link.setAttribute("aria-disabled", String(!hasDrawing));
    link.onclick = (event) => {
      if (link.getAttribute("aria-disabled") === "true") {
        event.preventDefault();
        alert("図面未読込のため、この機能へ移行できません。先に図面を保存してください。");
      }
    };
  });
}

function methodLabel(method) {
  return { gps: "GPS", manual: "任意位置", coordinate: "座標入力" }[method] || method;
}
