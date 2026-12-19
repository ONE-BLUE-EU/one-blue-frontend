export function coordinates(row) {
  if (row.latitude == null || row.longitude == null || String(row.latitude).trim() === "" || String(row.longitude).trim() === "") return null;
  const lat = Number(row.latitude);
  const lon = Number(row.longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0) ? [lat, lon] : null;
}
