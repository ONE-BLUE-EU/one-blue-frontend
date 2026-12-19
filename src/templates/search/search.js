import { isSamplingCampaign } from "../../components/Resource/summary";

export const campaignSort = "campaign_resources";

export const serializeParams = params => params.toString().replace(/\+/g, "%20").replace(/%2C/gi, ",");

function datasetType(dataset) {
  if (isSamplingCampaign(dataset.theme)) return "";
  const themes = Array.isArray(dataset.theme) ? dataset.theme : [];
  return themes.map(theme => String(typeof theme === "string" ? theme : theme?.data || "").trim().toLowerCase())
    .filter(Boolean).sort()[0] || "\uffff";
}

export function searchParams(state, facets, overrides = {}) {
  const params = new URLSearchParams();
  const values = { ...state, ...overrides };
  for (const key of ["fulltext", "page", "page-size", "sort", "sort-order"]) {
    params.set(key, values[key]);
  }
  for (const key of Object.keys(facets)) {
    const selected = state.selectedFacets.filter(([facet]) => facet.toLowerCase() === key.toLowerCase());
    if (selected.length) params.set(key, selected.map(([, value]) => value).join(","));
  }
  return params;
}

async function fetchPage(endpoint, params, signal) {
  const response = await fetch(`${endpoint}?${serializeParams(params)}`, { signal });
  if (!response.ok) throw new Error(`Dataset search failed (${response.status}).`);
  const data = await response.json();
  const total = Number(data.total);
  if (!Number.isInteger(total) || total < 0 || !data.results || typeof data.results !== "object") {
    throw new Error("The dataset search returned an invalid response.");
  }
  return { data, total, results: Object.values(data.results) };
}

export async function fetchSearchResults(endpoint, state, facets, signal) {
  const campaignOrder = state.sort === campaignSort;
  const params = searchParams(state, facets, campaignOrder
    ? { page: 1, sort: "modified", "sort-order": "desc" }
    : {});
  params.set("facets", "0");
  const first = await fetchPage(endpoint, params, signal);
  if (!campaignOrder) return first.data;

  const results = [...first.results];
  const size = Number(state["page-size"]);
  for (let page = 2; results.length < first.total; page++) {
    if (!results.length || !Number.isInteger(size) || size <= 0) {
      throw new Error("The dataset search returned incomplete data.");
    }
    params.set("page", page);
    const next = await fetchPage(endpoint, params, signal);
    if (next.total !== first.total || !next.results.length) {
      throw new Error("The dataset search changed or returned incomplete data. Please retry.");
    }
    results.push(...next.results);
  }
  if (results.length !== first.total || new Set(results.map(item => item.identifier)).size !== first.total) {
    throw new Error("The dataset search changed or returned duplicate data. Please retry.");
  }
  results.sort((a, b) =>
    datasetType(a).localeCompare(datasetType(b)) ||
    (Array.isArray(b.distribution) ? b.distribution.length : 0) -
      (Array.isArray(a.distribution) ? a.distribution.length : 0)
  );
  return { ...first.data, results };
}
