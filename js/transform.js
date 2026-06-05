export function solveAffine(controlPoints) {
  if (controlPoints.length < 3) {
    throw new Error("標定点は最低3点必要です。");
  }
  const rows = [];
  const values = [];
  for (const point of controlPoints) {
    rows.push([point.screenX, point.screenY, 1, 0, 0, 0]);
    values.push(point.x);
    rows.push([0, 0, 0, point.screenX, point.screenY, 1]);
    values.push(point.y);
  }
  const normal = multiply(transpose(rows), rows);
  const rhs = multiplyVec(transpose(rows), values);
  const params = gaussian(normal, rhs);
  const residuals = controlPoints.map((point) => {
    const calculated = screenToWorld(params, point.screenX, point.screenY);
    const vx = calculated.x - point.x;
    const vy = calculated.y - point.y;
    return { name: point.name, vx, vy, distance: Math.hypot(vx, vy) };
  });
  const rms = Math.sqrt(residuals.reduce((sum, item) => sum + item.distance ** 2, 0) / residuals.length);
  const inverse = invertAffine(params);
  return { params, inverse, residuals, rms, solvedAt: new Date().toISOString() };
}

export function screenToWorld(params, screenX, screenY) {
  const [a, b, c, d, e, f] = params;
  return { x: a * screenX + b * screenY + c, y: d * screenX + e * screenY + f };
}

export function worldToScreen(inverse, x, y) {
  const [a, b, c, d, e, f] = inverse;
  return { screenX: a * x + b * y + c, screenY: d * x + e * y + f };
}

export function measure(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const azimuth = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  return { dx, dy, distance, azimuth };
}

function invertAffine(params) {
  const [a, b, c, d, e, f] = params;
  const det = a * e - b * d;
  if (Math.abs(det) < 1e-12) throw new Error("標定行列を反転できません。点配置を確認してください。");
  const ia = e / det;
  const ib = -b / det;
  const id = -d / det;
  const ie = a / det;
  return [ia, ib, -(ia * c + ib * f), id, ie, -(id * c + ie * f)];
}

function transpose(matrix) {
  return matrix[0].map((_, col) => matrix.map((row) => row[col]));
}

function multiply(a, b) {
  return a.map((row) => b[0].map((_, col) => row.reduce((sum, value, i) => sum + value * b[i][col], 0)));
}

function multiplyVec(a, vector) {
  return a.map((row) => row.reduce((sum, value, i) => sum + value * vector[i], 0));
}

function gaussian(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let i = 0; i < n; i += 1) {
    let pivot = i;
    for (let r = i + 1; r < n; r += 1) {
      if (Math.abs(a[r][i]) > Math.abs(a[pivot][i])) pivot = r;
    }
    [a[i], a[pivot]] = [a[pivot], a[i]];
    if (Math.abs(a[i][i]) < 1e-12) throw new Error("標定点の配置が不安定です。");
    for (let r = i + 1; r < n; r += 1) {
      const factor = a[r][i] / a[i][i];
      for (let c = i; c <= n; c += 1) a[r][c] -= factor * a[i][c];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = a[i][n];
    for (let c = i + 1; c < n; c += 1) sum -= a[i][c] * x[c];
    x[i] = sum / a[i][i];
  }
  return x;
}
