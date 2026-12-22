import { fetchResourceRows, getResourceFormat } from "../../components/Resource/summary";
import { isSampleResource, sampleValue, seaName } from "../sample-catalogue/catalogue";

const resourceTypes = [
  [/^analytical_results(?:[_. -]|$)/i, "Chemistry"],
  [/^chemical_results(?:[_. -]|$)/i, "Chemistry"],
  [/^biodiversity_summary_results(?:[_. -]|$)/i, "Biodiversity summary"],
  [/^biodiversity_results(?:[_. -]|$)/i, "Biodiversity"],
  [/^bioassays(?:[_. -]|$)/i, "Ecotoxicology"],
  [/^ecotoxicology_results(?:[_. -]|$)/i, "Ecotoxicology"],
];

function resourceMatches(resource, pattern) {
  const data = resource.data || {};
  const filename = (data.downloadURL || data.accessURL || "").split("/").pop()?.split("?")[0] || "";
  return [data.title || "", filename].some(name => pattern.test(name));
}

export function resultType(resource) {
  if (getResourceFormat(resource) !== "csv") return null;
  return resourceTypes.find(([pattern]) => resourceMatches(resource, pattern))?.[1] || null;
}

const text = value => {
  const result = value === null || value === undefined ? "" : String(value).trim();
  return /^unavailable$/i.test(result) ? "" : result;
};
const first = (...values) => values.map(text).find(Boolean) || "";
const sampleIdentifier = value => text(sampleValue(value));

export function displayResultValue(value) {
  const result = text(value);
  return result.replace(/^([+-]?\d*)\.(\d+)([eE][+-]?\d+)?$/, (_, integer, decimals, exponent = "") => {
    const fraction = decimals.replace(/0+$/, "");
    const whole = integer === "" || integer === "+" || integer === "-" ? `${integer}0` : integer;
    return `${whole}${fraction ? `.${fraction}` : ""}${exponent}`;
  });
}

export function normalizeResult(dataset, resource, type, row, index) {
  const chemistry = type === "Chemistry";
  const ecotoxicology = type === "Ecotoxicology";
  const bioassay = ecotoxicology && resourceMatches(resource, /^bioassays(?:[_. -]|$)/i);
  return {
    key: JSON.stringify([dataset.identifier, resource.identifier, index]),
    datasetId: dataset.identifier,
    dataset: dataset.title || dataset.identifier,
    resource,
    type,
    measurement: chemistry ? "Concentration" : bioassay ? first(row.main_determinand, row.endpoint_molecular_target, row.measured_parameter) : ecotoxicology ? first(row.effect_measurement) : first(row.measurement_type),
    subject: chemistry ? first(row.norman_substance_name, row.susdat_id) : bioassay ? first(row.test_organism, row.cell_line_strain) : ecotoxicology ? first(row.scientific_name, row.taxonomic_group) : first(row.feature_name),
    value: chemistry ? text(row.concentration) : bioassay ? text(row.result_value) : ecotoxicology ? text(row.effect_value_ug_l) : text(row.measurement_value),
    unit: chemistry ? text(row.concentration_units) : bioassay ? text(row.result_unit) : ecotoxicology ? (text(row.effect_value_ug_l) ? "µg/L" : "") : text(row.measurement_unit),
    sample: first(row.sample_tag, row.sample_code, row.group_label, row.group_id),
    sampleCode: type !== "Biodiversity summary" && sampleIdentifier(row.sample_tag) ? sampleIdentifier(row.sample_code) : "",
    analysis: first(row.analysis_id) || (chemistry && text(row.anal_method_serial_no) ? `Method: ${text(row.anal_method_serial_no)}` : ""),
    statistic: text(row.statistic),
    row,
  };
}

export async function fetchDatasets(apiURL, signal) {
  const datasets = [];
  let total;
  for (let page = 1; total === undefined || datasets.length < total; page++) {
    const response = await fetch(`${apiURL}/search?page-size=100&facets=0&page=${page}`, { signal });
    if (!response.ok) throw new Error(`Dataset search failed (${response.status}).`);
    const data = await response.json();
    const count = Number(data.total);
    if (!Number.isInteger(count) || count < 0 || !data.results || Array.isArray(data.results) || typeof data.results !== "object") {
      throw new Error("The dataset search returned an invalid response.");
    }
    if (total !== undefined && total !== count) throw new Error("The dataset search changed while loading. Please retry.");
    total = count;
    const pageResults = Object.values(data.results);
    if (!pageResults.length && datasets.length < total) throw new Error("The dataset search returned incomplete data.");
    datasets.push(...pageResults);
  }
  return datasets;
}

export async function fetchResultsCatalogue(apiURL, signal) {
  const datasets = await fetchDatasets(apiURL, signal);
  const files = datasets.flatMap(dataset => {
    const resources = dataset["%Ref:distribution"] || [];
    if (!Array.isArray(resources)) throw new Error(`Invalid resources for ${dataset.title || dataset.identifier}.`);
    const resultFiles = resources.flatMap(resource => {
      const type = resultType(resource);
      return type ? [{ dataset, resource, type, kind: "result" }] : [];
    });
    const sampleFiles = resultFiles.length ? resources.filter(isSampleResource).map(resource => ({ dataset, resource, kind: "sample" })) : [];
    return [...resultFiles, ...sampleFiles];
  });
  const loaded = new Array(files.length);
  let next = 0;
  async function loadFiles() {
    while (next < files.length) {
      const index = next++;
      const file = files[index];
      try {
        const rows = await fetchResourceRows(apiURL, file.resource.identifier, signal);
        loaded[index] = {
          ...file,
          rows: file.kind === "result" ? rows.map((row, rowIndex) => normalizeResult(file.dataset, file.resource, file.type, row, rowIndex)) : rows,
        };
      } catch (error) {
        if (signal?.aborted) throw error;
        loaded[index] = { ...file, error: `${file.dataset.title || file.dataset.identifier}: ${file.resource.data?.title || file.resource.identifier} (${error.message})` };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(files.length, 4) }, () => loadFiles()));
  const failedSampleDatasets = new Set(loaded.filter(file => file.kind === "sample" && file.error).map(file => file.dataset.identifier));
  const samples = new Map();
  for (const file of loaded.filter(file => file.kind === "sample" && !file.error && !failedSampleDatasets.has(file.dataset.identifier))) {
    if (!samples.has(file.dataset.identifier)) samples.set(file.dataset.identifier, { byTag: new Map(), byCode: new Map() });
    const { byTag, byCode } = samples.get(file.dataset.identifier);
    for (const row of file.rows) {
      const tag = sampleIdentifier(row.sample_tag);
      const code = sampleIdentifier(row.sample_code);
      if (tag) {
        if (!byTag.has(tag)) byTag.set(tag, []);
        byTag.get(tag).push(row);
      }
      if (code) {
        if (!byCode.has(code)) byCode.set(code, []);
        byCode.get(code).push(row);
      }
    }
  }
  const results = loaded.filter(file => file.kind === "result" && file.rows).flatMap(file => file.rows);
  for (const result of results) {
    if (result.type === "Biodiversity summary") continue;
    const tag = sampleIdentifier(result.row.sample_tag);
    const code = sampleIdentifier(result.row.sample_code);
    const index = samples.get(result.datasetId);
    const matches = tag ? index?.byTag.get(tag) : code ? index?.byCode.get(code) : null;
    if (!matches?.length) continue;
    const codes = new Set(matches.map(row => sampleIdentifier(row.sample_code)));
    if (tag && (codes.size !== 1 || (code && !codes.has(code)))) continue;
    if (tag && !result.sampleCode) result.sampleCode = [...codes][0];
    result.locations = matches.map(row => ({ sea: text(seaName(row.name_of_sea)), area: text(sampleValue(row.name_of_area)) }));
  }
  return {
    results,
    failures: loaded.flatMap(file => file.kind === "result" && file.error ? [file.error] : []),
    sampleFailures: loaded.flatMap(file => file.kind === "sample" && file.error ? [file.error] : []),
  };
}
