import { put, uid } from "./storage.js";

export function buildSima(points) {
  const body = points
    .filter((point) => ["gps", "manual", "coordinate"].includes(point.method))
    .map((point, index) => `A01,${index + 1},${point.name},${Number(point.x).toFixed(3)},${Number(point.y).toFixed(3)},,`);
  return ["A00,", ...body, "A99,", ""].join("\n");
}

export async function saveSima(projectId, points) {
  const text = buildSima(points);
  const name = `selection-${new Date().toISOString().replace(/[:.]/g, "-")}.sim`;
  const blob = new Blob([text], { type: "text/plain;charset=shift_jis" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
  const record = { id: uid("export"), projectId, name, text, createdAt: new Date().toISOString() };
  await put("exports", record);
  return record;
}
