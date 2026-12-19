import Papa from "papaparse";
import wellknown from "wellknown";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { coordinates } from "../../templates/sample-catalogue/coordinates";

export async function fetchMsfdRegions(signal) {
  const response = await fetch("/sites/default/files/uploaded_resources/msfd_regions_202609.csv", { signal });
  if (!response.ok) throw new Error(`MSFD request failed (${response.status}).`);
  const parsed = Papa.parse(await response.text(), { header: true, skipEmptyLines: "greedy" });
  const required = ["region_name", "subregion_name", "geom_wkt"];
  if (parsed.errors.length || required.some(field => !parsed.meta.fields?.includes(field))) {
    throw new Error("The MSFD CSV has an invalid format.");
  }
  const geometries = new Map();
  const regions = new Map();
  for (const row of parsed.data) {
    const region = row.region_name.trim();
    const subregion = row.subregion_name.trim();
    const wkt = row.geom_wkt.trim();
    if (!region || !subregion || !wkt) throw new Error("The MSFD CSV contains an incomplete region.");
    if (!geometries.has(wkt)) {
      const geometry = wellknown.parse(wkt);
      if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type) || !geometry.coordinates.length) {
        throw new Error("The MSFD CSV contains an invalid region geometry.");
      }
      geometries.set(wkt, geometry);
    }
    const key = JSON.stringify([region, subregion, wkt]);
    if (!regions.has(key)) regions.set(key, { region, subregion, geometry: geometries.get(wkt) });
  }
  if (!regions.size) throw new Error("The MSFD CSV contains no regions.");
  return [...regions.values()];
}

export function summarizeMsfdRegions(rows, regions) {
  const locations = new Map();
  for (const row of rows) {
    const point = coordinates(row);
    if (point) locations.set(JSON.stringify(point), point);
  }
  const matches = new Map();
  let matched = 0;
  for (const [lat, lon] of locations.values()) {
    let found = false;
    for (const region of regions) {
      if (!booleanPointInPolygon([lon, lat], region.geometry)) continue;
      found = true;
      const key = JSON.stringify([region.region, region.subregion]);
      matches.set(key, `${region.region} — ${region.subregion}`);
    }
    if (found) matched++;
  }
  return { regions: [...matches.values()].sort(), matched, total: locations.size };
}
