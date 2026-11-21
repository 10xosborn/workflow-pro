// Distances and bearings on the phone, for the check-in screen's live drawing, and the site lead's
// pin capture (PLAN.md sections 5.10 and 14; R3-46; P3 build sheet, step 5). The server measures
// every check-in again on the WGS 84 spheroid; these use a sphere of the Earth's mean radius, which
// differs from it by well under 1% at a site's distances, enough to draw the ring and say "18 m".

export type LatLng = { lat: number; lng: number };

const earthRadiusM = 6_371_008.8;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** A point the phone may report: a latitude and longitude within range. */
export function isLatLng(point: LatLng): boolean {
  return Number.isFinite(point.lat) && Number.isFinite(point.lng) && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;
}

/** The great-circle distance between two points, in metres. */
export function distanceMetres(a: LatLng, b: LatLng): number {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The bearing from one point to another, in degrees clockwise from north (0 up to 360). */
export function bearingDegrees(from: LatLng, to: LatLng): number {
  const lat1 = radians(from.lat);
  const lat2 = radians(to.lat);
  const dLng = radians(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** One location reading, with its accuracy in metres as the phone reports it. */
export type Fix = LatLng & { accuracy: number };

/** The pin capture's rule (section 5.10; R3-46), the same as propose_site_pin's: readings of 10 m or better, at least 3 of them. */
export const pinFixLimitM = 10;
export const pinFixesNeeded = 3;

export type PinCapture =
  /** The pin: the good readings averaged, and their median accuracy, to a tenth of a metre as the server keeps it. */
  | { ok: true; point: LatLng; medianAccuracy: number; fixes: number }
  /** Too few good readings: how many there were and the best accuracy seen, which `record_failed_pin_capture` records. */
  | { ok: false; goodFixes: number; bestAccuracy: number | null };

const tenths = (metres: number) => Math.round(metres * 10) / 10;

/**
 * The site pin from up to 60 seconds of readings (section 5.10): those at 10 m or better, at least
 * 3, averaged weighted by accuracy, with their median accuracy. Each reading counts by the inverse
 * square of its accuracy, as for independent measurements, so a 3 m reading outweighs a 9 m one
 * ninefold; an accuracy under half a metre counts as half a metre.
 */
export function pinCapture(fixes: readonly Fix[]): PinCapture {
  const readable = fixes.filter((fix) => isLatLng(fix) && Number.isFinite(fix.accuracy) && fix.accuracy >= 0);
  const good = readable.filter((fix) => fix.accuracy <= pinFixLimitM);
  if (good.length < pinFixesNeeded) {
    const best = readable.length === 0 ? null : tenths(Math.min(...readable.map((fix) => fix.accuracy)));
    return { ok: false, goodFixes: good.length, bestAccuracy: best };
  }
  const weights = good.map((fix) => 1 / Math.max(fix.accuracy, 0.5) ** 2);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const weighted = (pick: (fix: Fix) => number) => good.reduce((sum, fix, index) => sum + pick(fix) * weights[index], 0) / total;
  const accuracies = good.map((fix) => fix.accuracy).sort((a, b) => a - b);
  const middle = Math.floor(accuracies.length / 2);
  const median = accuracies.length % 2 === 1 ? accuracies[middle] : (accuracies[middle - 1] + accuracies[middle]) / 2;
  return { ok: true, point: { lat: weighted((fix) => fix.lat), lng: weighted((fix) => fix.lng) }, medianAccuracy: tenths(median), fixes: good.length };
}
