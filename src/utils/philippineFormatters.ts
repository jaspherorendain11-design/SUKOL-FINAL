/**
 * Philippine Geodetic Engineering formatters
 * Following DENR/LMB/LRA standards for survey returns and technical descriptions.
 */

export function toDMS(val: number, isLat: boolean): string {
  const dir = isLat ? (val >= 0 ? 'N' : 'S') : val >= 0 ? 'E' : 'W';
  const abs = Math.abs(val);
  const d = Math.floor(abs);
  const mFull = (abs - d) * 60;
  const m = Math.floor(mFull);
  const s = ((mFull - m) * 60).toFixed(2);
  return `${d}°${m.toString().padStart(2, '0')}'${s.padStart(5, '0')}"${dir}`;
}

export function toDMSParts(val: number): { deg: number; min: number; sec: number } {
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const mFull = (abs - deg) * 60;
  const min = Math.floor(mFull);
  const sec = parseFloat(((mFull - min) * 60).toFixed(4));
  return { deg, min, sec };
}

export function haversineDistance(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function bearingDeg(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

/**
 * Converts a forward bearing (0–360°) to Philippine quadrant bearing notation.
 * e.g. 45° → "N45°00'00\"E", 225° → "S45°00'00\"W"
 */
export function formatQuadrantBearing(deg: number): string {
  let ns: string;
  let ew: string;
  let angle: number;

  if (deg <= 90) {
    ns = 'N'; ew = 'E'; angle = deg;
  } else if (deg <= 180) {
    ns = 'S'; ew = 'E'; angle = 180 - deg;
  } else if (deg <= 270) {
    ns = 'S'; ew = 'W'; angle = deg - 180;
  } else {
    ns = 'N'; ew = 'W'; angle = 360 - deg;
  }

  const d = Math.floor(angle);
  const mFull = (angle - d) * 60;
  const m = Math.floor(mFull);
  const s = ((mFull - m) * 60).toFixed(0).padStart(2, '0');
  return `${ns}${d}°${m.toString().padStart(2, '0')}'${s}"${ew}`;
}

export function formatArea(sqm: number): string {
  return `${sqm.toFixed(2)} sq. m. (${(sqm / 10000).toFixed(4)} ha)`;
}

export function formatDistance(m: number): string {
  return `${m.toFixed(3)} m`;
}

export function formatPhilippineDate(dateStr: string | Date): string {
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  return d.toLocaleDateString('en-PH', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function ordinalDay(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function computeClosureError(coords: { lat: number; lng: number }[]): {
  dx: number;
  dy: number;
  linearError: number;
  perimeter: number;
  ratio: string;
} {
  let totalDist = 0;
  for (let i = 0; i < coords.length; i++) {
    const next = coords[(i + 1) % coords.length];
    totalDist += haversineDistance(coords[i], next);
  }
  const first = coords[0];
  const last = coords[coords.length - 1];
  const closingDist = haversineDistance(last, first);
  const ratio =
    closingDist > 0
      ? `1/${Math.round(totalDist / closingDist).toLocaleString()}`
      : '1/∞ (Perfect)';
  return {
    dx: Math.abs(last.lng - first.lng) * 111320,
    dy: Math.abs(last.lat - first.lat) * 110540,
    linearError: closingDist,
    perimeter: totalDist,
    ratio,
  };
}

export interface MetesBoundsLine {
  station: number;
  fromPt: string;
  toPt: string;
  bearing: string;
  distance: number;
  latDD: number;
  lonDD: number;
  latDMS: string;
  lonDMS: string;
}

export function buildMetesAndBounds(
  coords: { lat: number; lng: number }[]
): MetesBoundsLine[] {
  const lines: MetesBoundsLine[] = [];
  for (let i = 0; i < coords.length; i++) {
    const next = coords[(i + 1) % coords.length];
    const brg = bearingDeg(coords[i], next);
    lines.push({
      station: i + 1,
      fromPt: String(i + 1),
      toPt: String((i + 1) % coords.length + 1),
      bearing: formatQuadrantBearing(brg),
      distance: haversineDistance(coords[i], next),
      latDD: coords[i].lat,
      lonDD: coords[i].lng,
      latDMS: toDMS(coords[i].lat, true),
      lonDMS: toDMS(coords[i].lng, false),
    });
  }
  return lines;
}

export function buildNarrativeTechnicalDescription(params: {
  barangay: string;
  municipality: string;
  province: string;
  island: string;
  coords: { lat: number; lng: number }[];
  areaSqm: number;
  gcpReference?: string;
}): string {
  const { barangay, municipality, province, island, coords, areaSqm, gcpReference } = params;
  const ref = gcpReference || 'a known point';
  const pt1 = coords[0];
  const lines = buildMetesAndBounds(coords);

  let desc = `A parcel of land situated in ${barangay}, ${municipality}, ${province}, Island of ${island}, Philippines, bounded as follows:\n\n`;
  desc += `BEGINNING at a point marked "1" on plan, being ${lines[lines.length - 1].bearing}, ${lines[lines.length - 1].distance.toFixed(3)} meters from ${ref}, with geographic position of Lat. ${toDMS(pt1.lat, true)} and Long. ${toDMS(pt1.lng, false)};\n\n`;

  for (let i = 0; i < lines.length - 1; i++) {
    const l = lines[i];
    desc += `THENCE ${l.bearing}, ${l.distance.toFixed(3)} meters to corner ${l.toPt};\n`;
  }

  desc += `\ncontaining an area of ${areaSqm.toFixed(2)} SQUARE METERS or ${(areaSqm / 10000).toFixed(4)} HECTARES, more or less.`;
  return desc;
}
