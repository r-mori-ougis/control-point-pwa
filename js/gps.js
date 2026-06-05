export function getCurrentPosition(options = {}) {
  if (!("geolocation" in navigator)) {
    return Promise.reject(new Error("この端末ではGPSを利用できません。"));
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 2000,
      ...options
    });
  });
}

export async function gpsToPlane(position) {
  const { latitude, longitude, altitude, accuracy } = position.coords;
  const proj4 = window.proj4;
  if (proj4) {
    const wgs84 = "EPSG:4326";
    const jgd2011I = "+proj=tmerc +lat_0=33 +lon_0=129.5 +k=0.9999 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs";
    const [y, x] = proj4(wgs84, jgd2011I, [longitude, latitude]);
    return { x, y, altitude, accuracy, latitude, longitude };
  }
  const fallback = roughPlane(latitude, longitude);
  return { ...fallback, altitude, accuracy, latitude, longitude, fallback: true };
}

function roughPlane(latitude, longitude) {
  const lat0 = 33 * Math.PI / 180;
  const lon0 = 129.5 * Math.PI / 180;
  const lat = latitude * Math.PI / 180;
  const lon = longitude * Math.PI / 180;
  const radius = 6378137;
  return {
    x: (lat - lat0) * radius,
    y: (lon - lon0) * Math.cos(lat0) * radius
  };
}

export function formatGps(point) {
  if (!point) return "GPS 未取得";
  return `緯度 ${point.latitude.toFixed(7)} 経度 ${point.longitude.toFixed(7)} 精度 ±${point.accuracy.toFixed(1)}m`;
}
