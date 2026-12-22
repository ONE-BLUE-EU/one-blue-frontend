import { fetchResourceRows, getResourceFormat, getResourceName, isSamplingCampaign } from "../../components/Resource/summary";

const text = value => {
  const result = String(value ?? "").trim();
  return /^(?:|n\/a|na|null|unknown)$/i.test(result) ? "" : result;
};

export function caseStudy(sample) {
  return text(sample.sample_code).match(/^ONE-BLUE_(C\d+)_/i)?.[1].toUpperCase() || "";
}

export function caseStudyLabel(code) {
  return { C01: "Mediterranean Sea", C02: "Atlantic Ocean", C03: "Arctic Ocean" }[code] || code || "Unavailable";
}

export function isSampleResource(resource) {
  const data = resource.data || {};
  const filename = (data.downloadURL || data.accessURL || "").split("/").pop()?.split("?")[0] || "";
  return getResourceFormat(resource) === "csv" &&
    [data.title || "", filename].some(name => /^samples?(?:[_. -]|$)/i.test(name));
}

function isEcotoxicologyResource(resource) {
  const data = resource.data || {};
  const filename = (data.downloadURL || data.accessURL || "").split("/").pop()?.split("?")[0] || "";
  return getResourceFormat(resource) === "csv" &&
    [data.title || "", filename].some(name => /^(?:bioassays|ecotoxicology_results)(?:[_. -]|$)/i.test(name));
}

function isBiotaResource(resource) {
  const data = resource.data || {};
  const filename = (data.downloadURL || data.accessURL || "").split("/").pop()?.split("?")[0] || "";
  return getResourceFormat(resource) === "csv" &&
    [data.title || "", filename].some(name => /^biota_parameters(?:[_. -]|$)/i.test(name));
}

export async function fetchCampaigns(apiURL, signal) {
  const datasets = [];
  let total;
  for (let page = 1; total === undefined || datasets.length < total; page++) {
    const response = await fetch(`${apiURL}/search?theme=Sampling%20Campaign&page-size=100&facets=0&page=${page}`, { signal });
    if (!response.ok) throw new Error(`Dataset search failed (${response.status}).`);
    const data = await response.json();
    const count = Number(data.total);
    if (!Number.isInteger(count) || count < 0 || !data.results || Array.isArray(data.results) || typeof data.results !== "object") {
      throw new Error("The dataset search returned an invalid response.");
    }
    if (total !== undefined && total !== count) throw new Error("The dataset search changed while loading. Please retry.");
    total = count;
    const results = Object.values(data.results);
    if (!results.length && datasets.length < total) throw new Error("The dataset search returned incomplete data.");
    datasets.push(...results);
  }
  return datasets.filter(dataset => isSamplingCampaign(dataset.theme));
}

function identifiers(row) {
  return [...new Set(["sample_tag", "sample_code", "source_sample_code"].map(field => text(row[field])).filter(Boolean))];
}

function sampleIdentifiers(samples) {
  const sampleIds = new Map();
  for (const sample of samples) {
    for (const id of identifiers(sample.row)) {
      if (!sampleIds.has(id)) sampleIds.set(id, new Set());
      sampleIds.get(id).add(sample.matchKey);
    }
  }
  return sampleIds;
}

function resultStatuses(samples, resultRows, resultsAvailable) {
  const sampleIds = sampleIdentifiers(samples);
  const matched = new Set();
  const ambiguous = new Set();
  for (const result of resultRows) {
    const candidates = new Set(identifiers(result).flatMap(id => [...(sampleIds.get(id) || [])]));
    if (candidates.size === 1) matched.add([...candidates][0]);
    else for (const key of candidates) ambiguous.add(key);
  }
  return samples.map(sample =>
    matched.has(sample.matchKey) ? "Available"
      : !resultsAvailable || !identifiers(sample.row).length || ambiguous.has(sample.matchKey) ? "Unavailable"
        : "No match"
  );
}

export function annotateSamples(dataset, sampleResources, resultRows, resultsAvailable, biodiversityRows = [], biodiversityAvailable = false, ecotoxicologyRows = [], ecotoxicologyAvailable = false, biotaRows = []) {
  const samples = sampleResources.flatMap(({ resource, rows }) => rows.map((row, index) => ({
    key: `${dataset.identifier}:${resource.identifier}:${index}`,
    matchKey: text(row.sample_code) ? `code:${text(row.sample_code)}` : `missing:${resource.identifier}:${index}`,
    datasetId: dataset.identifier,
    campaign: dataset.title || dataset.identifier,
    caseStudy: caseStudy(row),
    row,
  })));
  const chemistry = resultStatuses(samples, resultRows, resultsAvailable);
  const biodiversity = resultStatuses(samples, biodiversityRows, biodiversityAvailable);
  const ecotoxicology = resultStatuses(samples, ecotoxicologyRows, ecotoxicologyAvailable);
  const sampleIds = sampleIdentifiers(samples);
  const namesBySample = new Map();
  for (const row of biotaRows) {
    const name = text(row.common_name);
    if (!name) continue;
    const candidates = new Set(identifiers(row).flatMap(id => [...(sampleIds.get(id) || [])]));
    if (candidates.size !== 1) continue;
    const key = [...candidates][0];
    if (!namesBySample.has(key)) namesBySample.set(key, new Set());
    namesBySample.get(key).add(name);
  }
  return samples.map((sample, index) => ({
    ...sample, chemistry: chemistry[index], biodiversity: biodiversity[index], ecotoxicology: ecotoxicology[index],
    commonNames: /^biota$/i.test(text(sample.row.sample_matrix)) ? [...(namesBySample.get(sample.matchKey) || [])] : [],
  }));
}

export function groupSamples(records) {
  const groups = new Map();
  for (const record of records) {
    const code = text(record.row.sample_code);
    const key = code ? `code:${code}` : `missing:${record.key}`;
    if (!groups.has(key)) groups.set(key, { key, code, records: [] });
    groups.get(key).records.push(record);
  }
  return [...groups.values()];
}

export async function fetchCatalogue(apiURL, signal) {
  const datasets = await fetchCampaigns(apiURL, signal);
  const campaigns = await Promise.all(datasets.map(async dataset => {
    const resources = dataset["%Ref:distribution"] || [];
    if (!Array.isArray(resources)) throw new Error(`Invalid resources for ${dataset.title || dataset.identifier}.`);
    const sampleFiles = resources.filter(isSampleResource);
    const resultFiles = resources.filter(resource =>
      getResourceFormat(resource) === "csv" && getResourceName(resource) === "Analytical results"
    );
    const biodiversityFiles = resources.filter(resource =>
      getResourceFormat(resource) === "csv" && getResourceName(resource) === "Biodiversity"
    );
    const ecotoxicologyFiles = resources.filter(isEcotoxicologyResource);
    const biotaFiles = resources.filter(isBiotaResource);
    const samples = await Promise.all(sampleFiles.map(async resource => ({
      resource,
      rows: await fetchResourceRows(apiURL, resource.identifier, signal),
    })));
    if (!sampleFiles.length) return { samples: [], failedResults: [], failedBiodiversityResults: [], failedEcotoxicologyResults: [], failedBiotaParameters: [] };
    const [results, biodiversityResults, ecotoxicologyResults, biotaResults] = await Promise.all([
      Promise.allSettled(resultFiles.map(resource => fetchResourceRows(apiURL, resource.identifier, signal))),
      Promise.allSettled(biodiversityFiles.map(resource => fetchResourceRows(apiURL, resource.identifier, signal))),
      Promise.allSettled(ecotoxicologyFiles.map(resource => fetchResourceRows(apiURL, resource.identifier, signal))),
      Promise.allSettled(biotaFiles.map(resource => fetchResourceRows(apiURL, resource.identifier, signal))),
    ]);
    if (signal?.aborted) throw new DOMException("Request aborted", "AbortError");
    const failures = (responses, files) => responses.flatMap((result, index) => result.status === "rejected"
      ? [`${dataset.title || dataset.identifier}: ${files[index].data.title || files[index].identifier} (${result.reason?.message || "request failed"})`]
      : []);
    const failedResults = failures(results, resultFiles);
    const failedBiodiversityResults = failures(biodiversityResults, biodiversityFiles);
    const failedEcotoxicologyResults = failures(ecotoxicologyResults, ecotoxicologyFiles);
    const failedBiotaParameters = failures(biotaResults, biotaFiles);
    const rows = responses => responses.flatMap(result => result.status === "fulfilled" ? result.value : []);
    return {
      samples: annotateSamples(dataset, samples, rows(results), resultFiles.length > 0 && !failedResults.length,
        rows(biodiversityResults), biodiversityFiles.length > 0 && !failedBiodiversityResults.length,
        rows(ecotoxicologyResults), ecotoxicologyFiles.length > 0 && !failedEcotoxicologyResults.length,
        rows(biotaResults)),
      failedResults,
      failedBiodiversityResults,
      failedEcotoxicologyResults,
      failedBiotaParameters,
    };
  }));
  return {
    samples: campaigns.flatMap(campaign => campaign.samples),
    failedResults: campaigns.flatMap(campaign => campaign.failedResults),
    failedBiodiversityResults: campaigns.flatMap(campaign => campaign.failedBiodiversityResults),
    failedEcotoxicologyResults: campaigns.flatMap(campaign => campaign.failedEcotoxicologyResults),
    failedBiotaParameters: campaigns.flatMap(campaign => campaign.failedBiotaParameters),
  };
}

export function sampleValue(value) {
  return text(value);
}

export function seaName(value) {
  const sea = text(value);
  return /^medsp$/i.test(sea) ? "Spanish Coast" : sea;
}
