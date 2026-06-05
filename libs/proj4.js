window.proj4 = window.proj4 || function proj4Fallback(from, to, coord) {
  const longitude = coord[0];
  const latitude = coord[1];
  const lat0 = 33 * Math.PI / 180;
  const lon0 = 129.5 * Math.PI / 180;
  const lat = latitude * Math.PI / 180;
  const lon = longitude * Math.PI / 180;
  const radius = 6378137;
  const x = (lat - lat0) * radius;
  const y = (lon - lon0) * Math.cos(lat0) * radius;
  return [y, x];
};

export default window.proj4;
