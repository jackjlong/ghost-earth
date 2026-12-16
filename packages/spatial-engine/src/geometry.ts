import type {
  BBox,
  GeoJSONLineString,
  GeoJSONMultiPolygon,
  GeoJSONPolygon,
  LonLat,
} from "@ghost-earth/domain";

type Point2D = [number, number];
type Triangle2D = [Point2D, Point2D, Point2D];

const EARTH_RADIUS_M = 6_371_008.8;
const DEG_TO_RAD = Math.PI / 180;

function metersPerDegreeAtLat(latDeg: number): { mPerLon: number; mPerLat: number } {
  const phi = latDeg * DEG_TO_RAD;
  const mPerLat =
    111132.92 -
    559.82 * Math.cos(2 * phi) +
    1.175 * Math.cos(4 * phi) -
    0.0023 * Math.cos(6 * phi);
  const mPerLon =
    111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi) + 0.118 * Math.cos(5 * phi);
  return { mPerLon, mPerLat };
}

/**
 * Projects a WGS84 [lon, lat] point into local tangent-plane meters [eastMeters, northMeters]
 * relative to a city centroid or local origin.
 */
export function projectToLocalMeters(point: LonLat, origin: LonLat): Point2D {
  const { mPerLon, mPerLat } = metersPerDegreeAtLat(origin[1]);
  return [(point[0] - origin[0]) * mPerLon, (point[1] - origin[1]) * mPerLat];
}

/**
 * Unprojects local tangent-plane meters [eastMeters, northMeters] back into WGS84 [lon, lat].
 */
export function unprojectFromLocalMeters(xy: Point2D, origin: LonLat): LonLat {
  const { mPerLon, mPerLat } = metersPerDegreeAtLat(origin[1]);
  return [origin[0] + xy[0] / mPerLon, origin[1] + xy[1] / mPerLat];
}

/** Great-circle Haversine distance in meters between two WGS84 points. */
export function distanceMeters(a: LonLat, b: LonLat): number {
  const dLat = (b[1] - a[1]) * DEG_TO_RAD;
  const dLon = (b[0] - a[0]) * DEG_TO_RAD;
  const lat1 = a[1] * DEG_TO_RAD;
  const lat2 = b[1] * DEG_TO_RAD;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pointOnSegment2D(p: Point2D, a: Point2D, b: Point2D, eps = 1e-12): boolean {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const sqLen = dx * dx + dy * dy;
  if (sqLen <= eps * eps) {
    return Math.hypot(p[0] - a[0], p[1] - a[1]) <= eps;
  }
  const cross = dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
  if (Math.abs(cross) > eps * Math.sqrt(sqLen)) return false;
  const dot = (p[0] - a[0]) * dx + (p[1] - a[1]) * dy;
  if (dot < -eps) return false;
  return dot <= sqLen + eps;
}

/** Ray-casting point-in-ring test (boundary-inclusive) in WGS84 degrees. */
export function pointInRing(point: LonLat, ring: readonly LonLat[]): boolean {
  if (ring.length < 4) return false;
  const [px, py] = point;
  let inside = false;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    if (pointOnSegment2D(point, a, b, 1e-11)) {
      return true;
    }
    const intersects =
      a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0];
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Tests whether a WGS84 point lies inside a GeoJSON Polygon or MultiPolygon (respecting holes). */
export function pointInPolygon(
  point: LonLat,
  polygon: GeoJSONPolygon | GeoJSONMultiPolygon,
): boolean {
  if (polygon.type === "Polygon") {
    const exterior = polygon.coordinates[0];
    if (!exterior || !pointInRing(point, exterior)) return false;
    for (let h = 1; h < polygon.coordinates.length; h++) {
      const hole = polygon.coordinates[h]!;
      // Point strictly inside a hole is outside the polygon
      if (pointInRing(point, hole)) {
        // Check if on hole boundary (still considered boundary) vs strictly inside
        let onHoleBoundary = false;
        for (let i = 0; i < hole.length - 1; i++) {
          if (pointOnSegment2D(point, hole[i]!, hole[i + 1]!, 1e-11)) {
            onHoleBoundary = true;
            break;
          }
        }
        if (!onHoleBoundary) return false;
      }
    }
    return true;
  }

  for (const polyCoords of polygon.coordinates) {
    if (pointInPolygon(point, { type: "Polygon", coordinates: polyCoords })) {
      return true;
    }
  }
  return false;
}

function distancePointToSegment2D(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  const projX = a[0] + t * dx;
  const projY = a[1] + t * dy;
  return Math.hypot(p[0] - projX, p[1] - projY);
}

/**
 * Computes minimum Euclidean distance in local tangent meters from a WGS84 point
 * to a GeoJSON Polygon or MultiPolygon (returns 0 if inside).
 */
export function distancePointToPolygonMeters(
  point: LonLat,
  polygon: GeoJSONPolygon | GeoJSONMultiPolygon,
  origin: LonLat = point,
): number {
  if (pointInPolygon(point, polygon)) return 0;

  const p2 = projectToLocalMeters(point, origin);
  let minDist = Number.POSITIVE_INFINITY;

  const checkRings = (rings: readonly (readonly LonLat[])[]): void => {
    for (const ring of rings) {
      for (let i = 0; i < ring.length - 1; i++) {
        const a = projectToLocalMeters(ring[i]!, origin);
        const b = projectToLocalMeters(ring[i + 1]!, origin);
        const d = distancePointToSegment2D(p2, a, b);
        if (d < minDist) minDist = d;
      }
    }
  };

  if (polygon.type === "Polygon") {
    checkRings(polygon.coordinates);
  } else {
    for (const polyCoords of polygon.coordinates) {
      checkRings(polyCoords);
    }
  }

  return Number.isFinite(minDist) ? minDist : Number.POSITIVE_INFINITY;
}

/** Computes minimum distance in meters from a WGS84 point to a GeoJSON LineString. */
export function distancePointToLineStringMeters(
  point: LonLat,
  line: GeoJSONLineString,
  origin: LonLat = point,
): number {
  const p2 = projectToLocalMeters(point, origin);
  let minDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < line.coordinates.length - 1; i++) {
    const a = projectToLocalMeters(line.coordinates[i]!, origin);
    const b = projectToLocalMeters(line.coordinates[i + 1]!, origin);
    const d = distancePointToSegment2D(p2, a, b);
    if (d < minDist) minDist = d;
  }
  return Number.isFinite(minDist) ? minDist : Number.POSITIVE_INFINITY;
}

function signedArea2D(ring: readonly Point2D[]): number {
  let sum = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function ringToOpen2D(ring: readonly LonLat[], origin: LonLat): Point2D[] {
  const pts: Point2D[] = [];
  for (const coord of ring) {
    const p = projectToLocalMeters(coord, origin);
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-9) {
      pts.push(p);
    }
  }
  if (pts.length > 1) {
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-9) {
      pts.pop();
    }
  }
  return pts;
}

function defaultPolygonOrigin(polygon: GeoJSONPolygon | GeoJSONMultiPolygon): LonLat {
  const firstRing =
    polygon.type === "Polygon" ? polygon.coordinates[0] : polygon.coordinates[0]?.[0];
  if (!firstRing || firstRing.length === 0) return [0, 0];
  let sumLon = 0;
  let sumLat = 0;
  const count = firstRing.length > 1 ? firstRing.length - 1 : firstRing.length;
  for (let i = 0; i < count; i++) {
    sumLon += firstRing[i]![0];
    sumLat += firstRing[i]![1];
  }
  return [sumLon / count, sumLat / count];
}

/** Computes exact metric area in square meters for a GeoJSON Polygon or MultiPolygon (subtracting holes). */
export function polygonAreaM2(
  polygon: GeoJSONPolygon | GeoJSONMultiPolygon,
  origin?: LonLat,
): number {
  const ref = origin ?? defaultPolygonOrigin(polygon);
  if (polygon.type === "MultiPolygon") {
    let total = 0;
    for (const polyCoords of polygon.coordinates) {
      total += polygonAreaM2({ type: "Polygon", coordinates: polyCoords }, ref);
    }
    return total;
  }

  const exterior = polygon.coordinates[0];
  if (!exterior) return 0;
  let area = Math.abs(signedArea2D(ringToOpen2D(exterior, ref)));
  for (let h = 1; h < polygon.coordinates.length; h++) {
    area -= Math.abs(signedArea2D(ringToOpen2D(polygon.coordinates[h]!, ref)));
  }
  return Math.max(0, area);
}

/** Computes the area-weighted centroid of a GeoJSON Polygon in WGS84 lon/lat. */
export function polygonCentroid(polygon: GeoJSONPolygon, origin?: LonLat): LonLat {
  const ref = origin ?? defaultPolygonOrigin(polygon);
  const exterior = polygon.coordinates[0];
  if (!exterior || exterior.length < 3) return ref;
  const pts = ringToOpen2D(exterior, ref);
  if (pts.length < 3) return ref;

  let signedA = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const cross = a[0] * b[1] - b[0] * a[1];
    signedA += cross;
    cx += (a[0] + b[0]) * cross;
    cy += (a[1] + b[1]) * cross;
  }

  if (Math.abs(signedA) < 1e-9) {
    let sx = 0;
    let sy = 0;
    for (const p of pts) {
      sx += p[0];
      sy += p[1];
    }
    return unprojectFromLocalMeters([sx / pts.length, sy / pts.length], ref);
  }

  const factor = 1 / (3 * signedA);
  return unprojectFromLocalMeters([cx * factor, cy * factor], ref);
}

/** Computes metric area in square meters for a WGS84 bounding box. */
export function bboxAreaM2(bbox: BBox): number {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const origin: LonLat = [(minLon + maxLon) / 2, (minLat + maxLat) / 2];
  const sw = projectToLocalMeters([minLon, minLat], origin);
  const ne = projectToLocalMeters([maxLon, maxLat], origin);
  return Math.max(0, (ne[0] - sw[0]) * (ne[1] - sw[1]));
}

// ---------------------------------------------------------------------------
// Exact Polygon Intersection & IoU (Ear-Clipping + Sutherland-Hodgman)
// ---------------------------------------------------------------------------

function cross2D(o: Point2D, a: Point2D, b: Point2D): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

function pointInTriangle2D(p: Point2D, a: Point2D, b: Point2D, c: Point2D): boolean {
  const c1 = cross2D(a, b, p);
  const c2 = cross2D(b, c, p);
  const c3 = cross2D(c, a, p);
  return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9;
}

function ensureCCW(pts: Point2D[]): Point2D[] {
  return signedArea2D(pts) < 0 ? [...pts].reverse() : [...pts];
}

function triangulateSimplePolygon2D(rawPts: Point2D[]): Triangle2D[] {
  if (rawPts.length < 3) return [];
  const pts = ensureCCW(rawPts);
  if (pts.length === 3) return [[pts[0]!, pts[1]!, pts[2]!]];

  const indices = pts.map((_, i) => i);
  const triangles: Triangle2D[] = [];
  let guard = 0;
  const maxSteps = pts.length * pts.length + 10;

  while (indices.length > 3 && guard < maxSteps) {
    guard += 1;
    let earFound = false;
    const len = indices.length;
    for (let i = 0; i < len; i++) {
      const prevIdx = indices[(i - 1 + len) % len]!;
      const currIdx = indices[i]!;
      const nextIdx = indices[(i + 1) % len]!;
      const a = pts[prevIdx]!;
      const b = pts[currIdx]!;
      const c = pts[nextIdx]!;

      if (cross2D(a, b, c) <= 1e-9) continue;

      let containsOther = false;
      for (let j = 0; j < len; j++) {
        const testIdx = indices[j]!;
        if (testIdx === prevIdx || testIdx === currIdx || testIdx === nextIdx) continue;
        if (pointInTriangle2D(pts[testIdx]!, a, b, c)) {
          containsOther = true;
          break;
        }
      }

      if (!containsOther) {
        triangles.push([a, b, c]);
        indices.splice(i, 1);
        earFound = true;
        break;
      }
    }

    if (!earFound) {
      // Degenerate collinear vertex fallback: remove flat vertex with smallest |cross|
      let flatIdx = -1;
      let minAbsCross = Number.POSITIVE_INFINITY;
      const lenNow = indices.length;
      for (let i = 0; i < lenNow; i++) {
        const a = pts[indices[(i - 1 + lenNow) % lenNow]!]!;
        const b = pts[indices[i]!]!;
        const c = pts[indices[(i + 1) % lenNow]!]!;
        const absC = Math.abs(cross2D(a, b, c));
        if (absC < minAbsCross) {
          minAbsCross = absC;
          flatIdx = i;
        }
      }
      if (flatIdx >= 0 && minAbsCross < 1e-6) {
        indices.splice(flatIdx, 1);
      } else {
        break;
      }
    }
  }

  if (indices.length === 3) {
    triangles.push([pts[indices[0]!]!, pts[indices[1]!]!, pts[indices[2]!]!]);
  }
  return triangles;
}

function lineSegmentIntersection2D(
  s: Point2D,
  e: Point2D,
  clipA: Point2D,
  clipB: Point2D,
): Point2D {
  const dcX = clipA[0] - clipB[0];
  const dcY = clipA[1] - clipB[1];
  const dpX = s[0] - e[0];
  const dpY = s[1] - e[1];
  const denom = dcX * dpY - dcY * dpX;
  if (Math.abs(denom) < 1e-12) return e;
  const n1 = clipA[0] * clipB[1] - clipA[1] * clipB[0];
  const n2 = s[0] * e[1] - s[1] * e[0];
  return [(n1 * dpX - n2 * dcX) / denom, (n1 * dpY - n2 * dcY) / denom];
}

function triangleIntersectionArea2D(t1: Triangle2D, t2: Triangle2D): number {
  let output: Point2D[] = [t1[0], t1[1], t1[2]];
  for (let i = 0; i < 3; i++) {
    const clipA = t2[i]!;
    const clipB = t2[(i + 1) % 3]!;
    const input = output;
    output = [];
    if (input.length === 0) return 0;

    let s = input[input.length - 1]!;
    for (const e of input) {
      const eInside = cross2D(clipA, clipB, e) >= -1e-9;
      const sInside = cross2D(clipA, clipB, s) >= -1e-9;
      if (eInside) {
        if (!sInside) {
          output.push(lineSegmentIntersection2D(s, e, clipA, clipB));
        }
        output.push(e);
      } else if (sInside) {
        output.push(lineSegmentIntersection2D(s, e, clipA, clipB));
      }
      s = e;
    }
  }
  if (output.length < 3) return 0;
  return Math.abs(signedArea2D(output));
}

interface AABB2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function computeAABB(pts: readonly Point2D[]): AABB2D {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  return { minX, minY, maxX, maxY };
}

function aabbOverlaps(a: AABB2D, b: AABB2D): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

function ringIntersectionArea2D(ptsA: Point2D[], ptsB: Point2D[]): number {
  if (ptsA.length < 3 || ptsB.length < 3) return 0;
  if (!aabbOverlaps(computeAABB(ptsA), computeAABB(ptsB))) return 0;

  const trisA = triangulateSimplePolygon2D(ptsA);
  const trisB = triangulateSimplePolygon2D(ptsB);
  const aabbsB = trisB.map((t) => computeAABB(t));

  let area = 0;
  for (const ta of trisA) {
    const boxA = computeAABB(ta);
    for (let j = 0; j < trisB.length; j++) {
      if (!aabbOverlaps(boxA, aabbsB[j]!)) continue;
      area += triangleIntersectionArea2D(ta, trisB[j]!);
    }
  }
  return area;
}

/**
 * Computes exact intersection area in square meters between two GeoJSON Polygons
 * (supports both convex and concave polygons, as well as interior holes).
 */
export function computePolygonIntersectionAreaM2(
  a: GeoJSONPolygon,
  b: GeoJSONPolygon,
  origin?: LonLat,
): number {
  const ref = origin ?? defaultPolygonOrigin(a);
  const outerA = a.coordinates[0] ? ringToOpen2D(a.coordinates[0], ref) : [];
  const outerB = b.coordinates[0] ? ringToOpen2D(b.coordinates[0], ref) : [];
  if (outerA.length < 3 || outerB.length < 3) return 0;

  let area = ringIntersectionArea2D(outerA, outerB);
  if (area <= 0) return 0;

  const holesA = a.coordinates.slice(1).map((r) => ringToOpen2D(r, ref));
  const holesB = b.coordinates.slice(1).map((r) => ringToOpen2D(r, ref));

  for (const hb of holesB) {
    area -= ringIntersectionArea2D(outerA, hb);
  }
  for (const ha of holesA) {
    area -= ringIntersectionArea2D(ha, outerB);
  }
  for (const ha of holesA) {
    for (const hb of holesB) {
      area += ringIntersectionArea2D(ha, hb);
    }
  }
  return Math.max(0, area);
}

/**
 * Computes exact Intersection-over-Union (IoU in [0, 1]) between two GeoJSON Polygons
 * in local metric coordinates.
 */
export function computePolygonIoU(
  a: GeoJSONPolygon,
  b: GeoJSONPolygon,
  origin?: LonLat,
): number {
  const ref = origin ?? defaultPolygonOrigin(a);
  const areaA = polygonAreaM2(a, ref);
  const areaB = polygonAreaM2(b, ref);
  if (areaA <= 0 || areaB <= 0) return 0;

  const inter = computePolygonIntersectionAreaM2(a, b, ref);
  const union = areaA + areaB - inter;
  if (union <= 0) return 0;
  return Math.max(0, Math.min(1, inter / union));
}
