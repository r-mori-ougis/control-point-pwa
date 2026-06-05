export const SUPPORTED_DRAWING_EXTENSIONS = ["pdf", "tif", "tiff", "jpg", "jpeg", "png", "dxf", "sfc", "p21"];

export async function inspectDrawingFile(file) {
  const extension = getExtension(file.name);
  if (!SUPPORTED_DRAWING_EXTENSIONS.includes(extension)) {
    throw new Error(`未対応のファイル形式です: .${extension || "unknown"}`);
  }
  const info = {
    name: file.name,
    type: file.type || guessMime(file.name),
    extension,
    size: file.size,
    sizeText: formatBytes(file.size),
    width: null,
    height: null,
    pageCount: null,
    previewKind: previewKind(extension),
    inspectedAt: new Date().toISOString()
  };

  if (["jpg", "jpeg", "png"].includes(extension)) {
    const bitmap = await createImageBitmap(file);
    info.width = bitmap.width;
    info.height = bitmap.height;
    bitmap.close?.();
  }

  if (extension === "pdf") {
    info.pageCount = await inspectPdf(file);
  }

  if (["dxf", "sfc", "p21"].includes(extension)) {
    const text = await file.slice(0, 4096).text();
    if (!text.trim()) throw new Error("図面ファイルの内容を読み取れません。");
    info.previewText = text.slice(0, 1200);
  }

  return info;
}

export function drawingDisplaySize(info) {
  if (!info) return "-";
  if (info.width && info.height) return `${info.width} x ${info.height} px`;
  if (info.pageCount) return `${info.pageCount}ページ`;
  if (["dxf", "sfc", "p21"].includes(info.extension)) return "CADデータ";
  return "サイズ未取得";
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "-";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function getExtension(name) {
  return String(name || "").toLowerCase().split(".").pop() || "";
}

export function guessMime(name) {
  const ext = getExtension(name);
  if (ext === "pdf") return "application/pdf";
  if (ext === "tif" || ext === "tiff") return "image/tiff";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "dxf") return "application/dxf";
  if (ext === "sfc" || ext === "p21") return "application/octet-stream";
  return "application/octet-stream";
}

function previewKind(extension) {
  if (["jpg", "jpeg", "png"].includes(extension)) return "image";
  if (extension === "pdf") return "pdf";
  if (["tif", "tiff"].includes(extension)) return "tiff";
  if (["dxf", "sfc", "p21"].includes(extension)) return "cad";
  return "unknown";
}

async function inspectPdf(file) {
  if (!window.pdfjsLib?.getDocument) return null;
  const buffer = await file.arrayBuffer();
  const task = window.pdfjsLib.getDocument({ data: buffer });
  const pdf = await task.promise;
  return pdf.numPages;
}
