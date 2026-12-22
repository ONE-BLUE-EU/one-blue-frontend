import Papa from "papaparse";

const resourceNames = {
  sample: "Samples",
  samples: "Samples",
  test: "Samples",
  analytical_results: "Analytical results",
  analytical_methods: "Analytical methods",
  chemical_compounds: "Chemical compounds",
  biodiversity_summary_results: "Biodiversity summaries",
  biodiversity_results: "Biodiversity",
  bioassays: "Ecotoxicology",
  analyses: "Analysis information",
  biota_parameters: "Biota parameters",
};

export const campaignResourceNames = ["Samples", "Chemical compounds", "Analytical methods", "Analytical results", "Biodiversity", "Biodiversity summaries", "Ecotoxicology", "Biota parameters"];

export function countBiotaSpecies(rows) {
  return new Set(rows.map(row => value(row.common_name)?.toLowerCase()).filter(Boolean)).size;
}

export function biotaScientificNames(rows) {
  const names = new Map();
  for (const row of rows) {
    const name = value(row.scientific_name);
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

export async function fetchGbifSpecies(names, signal) {
  const matches = [];
  for (const name of names) {
    const params = new URLSearchParams({ name, strict: "true" });
    const response = await fetch(`https://api.gbif.org/v1/species/match?${params}`, { signal });
    if (!response.ok) throw new Error(`GBIF request failed (${response.status})`);
    const result = await response.json();
    matches.push({
      name,
      key: result.matchType === "EXACT" && result.rank === "SPECIES" && Number.isSafeInteger(result.usageKey) && result.usageKey > 0
        ? result.usageKey : null,
    });
  }
  return matches;
}

export async function fetchGbifSpeciesImage(key, signal) {
  const params = new URLSearchParams({ taxonKey: String(key), mediaType: "StillImage", limit: "10" });
  const response = await fetch(`https://api.gbif.org/v1/occurrence/search?${params}`, { signal });
  if (!response.ok) throw new Error(`GBIF image request failed (${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data.results)) throw new Error("Invalid GBIF image response");
  for (const occurrence of data.results) {
    for (const media of occurrence.media || []) {
      const license = String(media.license || "").match(/^https?:\/\/creativecommons\.org\/(licenses\/by\/(?:1\.0|2\.0|2\.5|3\.0|4\.0)|publicdomain\/zero\/1\.0)\/?$/i);
      const creator = value(media.creator);
      const rightsHolder = value(media.rightsHolder);
      const licensePath = license?.[1].toLowerCase();
      if (media.type !== "StillImage" || !/^https:\/\//i.test(media.identifier || "") || !licensePath || (licensePath.startsWith("licenses/") && !creator && !rightsHolder)) continue;
      if (!Number.isSafeInteger(occurrence.key) || occurrence.key <= 0) continue;
      return {
        url: media.identifier,
        credit: [creator, rightsHolder && rightsHolder !== creator ? rightsHolder : null].filter(Boolean).join(" / "),
        license: `https://creativecommons.org/${licensePath}/`,
        licenseLabel: licensePath.startsWith("licenses/") ? `CC BY ${licensePath.split("/").pop()}` : "CC0 1.0",
        source: `https://www.gbif.org/occurrence/${occurrence.key}`,
      };
    }
  }
  return null;
}

export function isSamplingCampaign(themes) {
  return Array.isArray(themes) && themes.some(theme =>
    String(typeof theme === "string" ? theme : theme?.data || "").trim().toLowerCase() === "sampling campaign"
  );
}

export function getResourceName(resource) {
  const data = resource.data || {};
  const filename = (data.downloadURL || data.accessURL || "").split("/").pop()?.split("?")[0];
  const title = data.title || filename || "Data";
  for (const [prefix, label] of Object.entries(resourceNames)) {
    const matches = value => value && new RegExp(`^${prefix}(?:[_. -]|$)`, "i").test(value);
    if (matches(title) || matches(filename)) return label;
  }
  const name = title.replace(/\.[^.]+$/, "").replace(/_\d{4}-\d{2}-\d{2}.*$/, "").replace(/_/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function getResourceFormat(resource) {
  const data = resource.data || {};
  return (data.format || data.mediaType?.split("/")[1] || "data").toLowerCase();
}

export function formatTableValue(input) {
  if (input === null || input === undefined || input === "") return "-";
  const text = String(input);
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim())) return text;
  const number = Number.parseFloat(text);
  if (!Number.isFinite(number) || (Number.isInteger(number) && !Number.isSafeInteger(number))) return text;
  return String(number);
}

export function compareTableValues(left, right) {
  const a = String(left ?? "").trim();
  const b = String(right ?? "").trim();
  const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  if (numeric.test(a) && numeric.test(b) && Number.isFinite(Number(a)) && Number.isFinite(Number(b))) {
    return Number(a) - Number(b);
  }
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function formatConcentration(entry) {
  if (/^(?:|ns|concentration unavailable|n\/a|na|null|unknown|-)$/i.test(String(entry.concentration ?? "").trim())) return "-";
  const concentration = formatTableValue(entry.concentration);
  const limit = /^<\s*(?:LOD|LOQ)\s*$/i.test(concentration.trim());
  return `${concentration}${entry.units && !limit ? ` ${entry.units}` : ""}`;
}

export function concentrationLimitTooltip(entry) {
  const marker = String(entry.concentration ?? "").trim().match(/^<\s*(LOD|LOQ)$/i);
  if (!marker) return null;
  const detection = marker[1].toUpperCase() === "LOD";
  const limit = formatConcentration({
    concentration: detection ? entry.limit_of_detection : entry.limit_of_quantification,
    units: entry.units,
  });
  return `Limit of ${detection ? "detection" : "quantification"}: ${limit === "-" ? "Unavailable" : limit}`;
}

export async function fetchResourceRows(apiURL, id, signal) {
  const rows = [];
  let total;
  do {
    const response = await fetch(`${apiURL}/datastore/query/${encodeURIComponent(id)}?limit=500&offset=${rows.length}`, { signal });
    if (!response.ok) throw new Error(`Data request failed (${response.status}).`);
    const page = await response.json();
    const count = Number(page.count);
    if (!Array.isArray(page.results) || !Number.isInteger(count) || count < 0) {
      throw new Error("The datastore returned an invalid response.");
    }
    if (total !== undefined && total !== count) throw new Error("The data changed while loading. Please retry.");
    total = count;
    if (!page.results.length && rows.length < total) throw new Error("The datastore returned incomplete data.");
    rows.push(...page.results);
  } while (rows.length < total);
  return rows;
}

function value(input) {
  const text = String(input ?? "").trim();
  return /^(?:|n\/a|na|null|unknown)$/i.test(text) ? null : text;
}

function stationKey(row) {
  const latitude = value(row.latitude);
  const longitude = value(row.longitude);
  if (latitude === null || longitude === null) return null;
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return JSON.stringify([lat, lon]);
}

function sampleKey(row) {
  const station = stationKey(row);
  const date = value(row.date_of_sampling_start)?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  return station && date ? JSON.stringify([date, station]) : null;
}

function uniqueCount(rows, key) {
  const keys = rows.map(key);
  return keys.some(item => item === null) ? null : new Set(keys).size;
}

function compoundKey(row) {
  return value(row.susdat_id) || value(row.norman_substance_name)?.toLowerCase() || null;
}

export async function fetchChemicalClassification(signal) {
  const response = await fetch("/sites/default/files/uploaded_resources/ONE-BLUE%20suspect%20list.csv", { signal });
  if (!response.ok) throw new Error(`Classification request failed (${response.status}).`);
  const bytes = await response.arrayBuffer();
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  const parsed = Papa.parse(text, { header: true, skipEmptyLines: "greedy" });
  if (parsed.errors.length || !parsed.meta.fields?.includes("NORMAN_ID") || !parsed.meta.fields?.includes("Chemical Group")) {
    throw new Error("The classification CSV has an invalid format.");
  }
  const groups = new Map();
  for (const row of parsed.data) {
    const id = value(row.NORMAN_ID)?.toUpperCase();
    const group = value(row["Chemical Group"]);
    if (!id || !group || group === "-") continue;
    if (!groups.has(id)) groups.set(id, new Set());
    groups.get(id).add(group);
  }
  if (!groups.size) throw new Error("The classification CSV contains no usable groups.");
  return groups;
}

export function chemicalGroupSummary(rows, classification) {
  const groups = new Map();
  const unmatched = new Set();
  const unmatchedRows = [];
  let unidentified = 0;
  for (const row of rows) {
    const id = value(row.susdat_id)?.toUpperCase();
    const matches = id ? classification.get(id) : null;
    if (!matches || matches.size !== 1) {
      unmatchedRows.push(row);
      const name = value(row.norman_substance_name)?.toLowerCase();
      if (id) unmatched.add(`id:${id}`);
      else if (name) unmatched.add(`name:${name}`);
      else unidentified++;
      continue;
    }
    const group = [...matches][0];
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(row);
  }
  return { groups, unmatched: unmatched.size, unidentified, unmatchedRows };
}

export function exportCsv(rows) {
  const fields = [...new Set(rows.flatMap(row => Object.keys(row)))];
  return Papa.unparse({ fields, data: rows }, { escapeFormulae: true });
}

export function sampleMatrixGroups(rows) {
  const labels = ["Seawater", "Sediment", "Sea ice", "Snow", "Air", "Biota"];
  const groups = new Map();
  for (const row of rows || []) {
    const matrix = value(row.sample_matrix);
    if (!matrix || /^(?:ns|-)$/i.test(matrix)) continue;
    const key = matrix.toLowerCase().replace(/\s+/g, " ");
    const label = labels.find(item => item.toLowerCase() === key) || `${matrix[0].toUpperCase()}${matrix.slice(1)}`;
    if (!groups.has(key)) groups.set(key, { label, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].sort((a, b) => {
    const left = labels.indexOf(a.label);
    const right = labels.indexOf(b.label);
    return (left < 0 ? labels.length : left) - (right < 0 ? labels.length : right) || a.label.localeCompare(b.label);
  });
}

export function chemicalGroupDownloadLabel(group) {
  const plurals = {
    "industrial chemical": "Industrial chemicals",
    "natural occurring": "Naturally occurring substances",
    "pfas": "PFAS",
    "personal care product": "Personal care products",
    "pharmaceutical": "Pharmaceuticals",
    "plant protection product": "Plant protection products",
    "sweetener": "Sweeteners",
    "tobacco chemical": "Tobacco chemicals",
  };
  return `Results for ${plurals[group.toLowerCase()] || `${group} substances`}`;
}

function isDetected(row) {
  return /^detected(?:\s|$)/i.test(value(row.detection_characterisation) || "");
}

export function countCompounds(rows) {
  return uniqueCount(rows, compoundKey);
}

export function temporalRange(rows) {
  if (!rows.length) return "No samples";
  const dates = rows.map(row => value(row.date_of_sampling_start)?.match(/^\d{4}-\d{2}-\d{2}/)?.[0]);
  if (dates.some(date => !date || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) return null;
  dates.sort();
  return dates[0] === dates[dates.length - 1] ? dates[0] : `${dates[0]} to ${dates[dates.length - 1]}`;
}

export function campaignStatistics(name, rows, samples) {
  if (!rows) return [];
  switch (name) {
    case "Samples":
      return [
        { label: "Total records", count: uniqueCount(rows, row => value(row.sample_code)) },
        { label: "Stations", count: uniqueCount(rows, stationKey) },
        { label: "Temporal range", count: temporalRange(rows) },
      ];
    case "Chemical compounds":
      return [{ label: "Unique compounds", count: countCompounds(rows) }];
    case "Analytical methods":
      return [{ label: "Analytical methods", count: uniqueCount(rows, row => value(row.anal_method_serial_no)) }];
    case "Analytical results":
      return [
        { label: "Total records", count: rows.length },
        { label: "Samples analyzed", count: summarizeAnalyticalResults(rows, samples)[2].count },
        { label: "Detected compounds", count: rows.some(row => value(row.detection_characterisation) === null) ? null : countCompounds(rows.filter(isDetected)) },
      ];
    default:
      return [];
  }
}

export function buildConcentrationMatrix(rows) {
  const compounds = new Map();
  const tags = new Set();
  let incomplete = 0;
  for (const row of rows) {
    const id = compoundKey(row);
    const tag = value(row.sample_tag);
    if (!id || !tag) {
      incomplete++;
      continue;
    }
    tags.add(tag);
    if (!compounds.has(id)) compounds.set(id, {
      key: id,
      compound: value(row.norman_substance_name) || id,
      identifier: value(row.susdat_id),
      cells: new Map(),
    });
    const compound = compounds.get(id);
    if (!compound.cells.has(tag)) compound.cells.set(tag, []);
    if (isDetected(row)) compound.cells.get(tag).push({
      concentration: value(row.concentration),
      units: value(row.concentration_units),
      method: value(row.anal_method_serial_no),
      limit_of_detection: value(row.limit_of_detection),
      limit_of_quantification: value(row.limit_of_quantification),
    });
  }
  return { rows: [...compounds.values()], tags: [...tags].sort(), incomplete };
}

export function buildBioassayMatrix(rows) {
  const excluded = new Set(["sample_code", "contributing_samples", "result_value"]);
  const fieldNames = [...new Set(rows.flatMap(row => Object.keys(row)))].filter(key => !excluded.has(key));
  const fields = fieldNames.includes("analysis_id") ? ["analysis_id", ...fieldNames.filter(key => key !== "analysis_id")] : fieldNames;
  const assays = new Map();
  const samples = new Map();
  let incomplete = 0;
  for (const row of rows) {
    const id = value(row.analysis_id);
    const sample = value(row.sample_code);
    if (!id || !sample) incomplete++;
    if (!id) continue;
    if (!assays.has(id)) assays.set(id, { key: id, fields: new Map(), cells: new Map() });
    const assay = assays.get(id);
    for (const field of fields) {
      const fieldValue = String(row[field] ?? "").trim();
      if (!fieldValue) continue;
      if (!assay.fields.has(field)) assay.fields.set(field, new Set());
      assay.fields.get(field).add(fieldValue);
    }
    if (!sample) continue;
    if (!assay.cells.has(sample)) assay.cells.set(sample, []);
    assay.cells.get(sample).push(row.result_value);
    if (!samples.has(sample)) samples.set(sample, new Map());
    const contributing = value(row.contributing_samples);
    if (contributing) {
      const analyses = samples.get(sample);
      if (!analyses.has(id)) analyses.set(id, new Set());
      analyses.get(id).add(contributing);
    }
  }
  return { fields, rows: [...assays.values()], samples: [...samples.keys()].sort(), contributions: samples, incomplete };
}

export function formatBiodiversityMeasurement(row) {
  const raw = value(row.measurement_value);
  if (raw === null || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(Number(raw))) return "Unavailable";
  const unit = value(row.measurement_unit);
  return `${formatTableValue(raw)}${unit ? ` ${unit === "percent" ? "%" : unit}` : ""}`;
}

export function buildBiodiversityMatrix(rows) {
  const species = new Map();
  const samples = new Map();
  let incomplete = 0;
  const metrics = new Set(["nucleic_acid_concentration", "read_count", "observed_asv_richness", "goods_coverage"]);
  for (const row of rows) {
    if (row.measurement_type !== "relative_abundance" && !metrics.has(row.measurement_type)) continue;
    const tag = value(row.sample_tag);
    const name = value(row.feature_name);
    if (!tag || (row.measurement_type === "relative_abundance" && !name)) {
      incomplete++;
      continue;
    }
    if (!samples.has(tag)) samples.set(tag, new Map());
    if (row.measurement_type !== "relative_abundance") {
      const sample = samples.get(tag);
      if (!sample.has(row.measurement_type)) sample.set(row.measurement_type, new Set());
      sample.get(row.measurement_type).add(formatBiodiversityMeasurement(row));
      continue;
    }
    if (!species.has(name)) species.set(name, { key: name, species: name, cells: new Map() });
    const cells = species.get(name).cells;
    if (!cells.has(tag)) cells.set(tag, []);
    cells.get(tag).push(formatBiodiversityMeasurement(row));
  }
  return { rows: [...species.values()], tags: [...samples.keys()].sort(), samples, incomplete };
}

export function biodiversitySummaryGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!["observed_asv_richness", "shannon_index"].includes(row.measurement_type) ||
        !["minimum", "median", "maximum"].includes(row.statistic)) continue;
    const key = JSON.stringify([value(row.analysis_id), value(row.group_id), value(row.group_label), value(row.group_definition)]);
    if (!groups.has(key)) groups.set(key, {
      key,
      label: value(row.group_label) || value(row.group_id) || "Unidentified group",
      analysis: value(row.analysis_id),
      definition: value(row.group_definition),
      statistics: new Map(),
    });
    const statistics = groups.get(key).statistics;
    const statKey = `${row.measurement_type}:${row.statistic}`;
    if (!statistics.has(statKey)) statistics.set(statKey, new Set());
    statistics.get(statKey).add(formatBiodiversityMeasurement(row));
  }
  return [...groups.values()];
}

export function biodiversityAnalysisType(row) {
  const type = value(row.analysis_type)?.toLowerCase().replace(/_/g, " ");
  return !type || type === "ns" || type === "-" ? "unclassified" : type;
}

export function biodiversityDescription(rows, summaryRows) {
  const counts = rows ? new Map() : null;
  for (const row of rows || []) {
    const name = biodiversityAnalysisType(row);
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  const matrices = new Set();
  for (const row of summaryRows || []) {
    const group = `${value(row.group_id) || ""} ${value(row.group_label) || ""}`;
    if (/(?:^|[^a-z])water(?:$|[^a-z])/i.test(group)) matrices.add("water");
    if (/(?:^|[^a-z])sediments?(?:$|[^a-z])/i.test(group)) matrices.add("sediment");
  }
  const samples = ["water", "sediment"].filter(matrix => matrices.has(matrix));
  return { counts: counts ? [...counts].map(([type, count]) => ({ type, count })) : null, samples: samples.join(" and ") };
}

export function summarizeSamples(rows) {
  return [
    { label: "Sampling stations", count: uniqueCount(rows, stationKey) },
    { label: "Total samples", count: uniqueCount(rows, sampleKey) },
    { label: "Matrices covered", count: new Set(rows.map(row => value(row.sample_matrix)?.toLowerCase()).filter(Boolean)).size },
  ];
}

export function summarizeAnalyticalResults(rows, samples) {
  const sampleMap = new Map();
  for (const sample of samples || []) {
    for (const field of ["sample_tag", "sample_code"]) {
      const id = value(sample[field]);
      if (!id) continue;
      const key = sampleKey(sample);
      if (sampleMap.has(id) && sampleMap.get(id) !== key) sampleMap.set(id, null);
      else if (!sampleMap.has(id)) sampleMap.set(id, key);
    }
  }
  const detections = rows.every(row => value(row.detection_characterisation) !== null)
    ? rows.filter(row => /^detected(?:\s|$)/i.test(value(row.detection_characterisation))).length
    : null;
  return [
    { label: "Detections", count: detections },
    { label: "Unique substances", count: uniqueCount(rows, row => value(row.susdat_id) || value(row.norman_substance_name)?.toLowerCase() || null) },
    { label: "Samples analyzed", count: rows.length === 0 ? 0 : samples ? uniqueCount(rows, row => sampleMap.get(value(row.sample_tag) || value(row.sample_code)) ?? null) : null },
  ];
}
