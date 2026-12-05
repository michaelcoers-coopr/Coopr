const EARTH_RADIUS_M = 6_371_000;

export interface AffineGeo {
  center: { lat: number; lng: number };
  widthPx: number;
  heightPx: number;
  matrix: { m00: number; m01: number; m10: number; m11: number };
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Image pixels from a local equirectangular affine. Same formula as the High Cedars plate. */
export function projectAffinePx(geo: AffineGeo, lat: number, lng: number): { x: number; y: number } {
  const meanLat = radians((geo.center.lat + lat) / 2);
  const north = radians(lat - geo.center.lat) * EARTH_RADIUS_M;
  const east = radians(lng - geo.center.lng) * EARTH_RADIUS_M * Math.cos(meanLat);
  return {
    x: geo.matrix.m00 * east + geo.matrix.m01 * north + geo.widthPx / 2,
    y: geo.matrix.m10 * east + geo.matrix.m11 * north + geo.heightPx / 2,
  };
}

export function metersPerPixel(matrix: AffineGeo['matrix']): number {
  const scale = Math.hypot(matrix.m00, matrix.m10);
  return scale === 0 ? Infinity : 1 / scale;
}

export function headingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const mean = radians((lat1 + lat2) / 2);
  const north = radians(lat2 - lat1) * EARTH_RADIUS_M;
  const east = radians(lng2 - lng1) * EARTH_RADIUS_M * Math.cos(mean);
  const deg = (Math.atan2(east, north) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function angleDelta(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}
