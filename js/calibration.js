import { solveAffine } from "./transform.js";
import { put, uid } from "./storage.js";

export async function saveSolvedCalibration(projectId, controlPoints) {
  const result = solveAffine(controlPoints);
  const record = {
    id: uid("calibration"),
    projectId,
    controlPoints,
    ...result,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  await put("calibrations", record);
  return record;
}

export function formatResiduals(calibration) {
  if (!calibration) return "標定未計算";
  const lines = [`RMS誤差 ${calibration.rms.toFixed(3)} m`];
  for (const item of calibration.residuals) {
    lines.push(`${item.name}: 残差X ${item.vx.toFixed(3)} / 残差Y ${item.vy.toFixed(3)} / 距離 ${item.distance.toFixed(3)}`);
  }
  return lines.join("\n");
}
