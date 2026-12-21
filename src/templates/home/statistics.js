import { fetchDatasets, resultType } from "../results-catalogue/catalogue";
import { isSampleResource } from "../sample-catalogue/catalogue";

function resourcesOf(dataset) {
  const resources = dataset["%Ref:distribution"] || [];
  if (!Array.isArray(resources)) throw new Error(`Invalid resources for ${dataset.title || dataset.identifier}.`);
  return resources;
}

async function mapFiles(files, load) {
  const values = new Array(files.length);
  let next = 0;
  async function worker() {
    while (next < files.length) {
      const index = next++;
      values[index] = await load(files[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(files.length, 4) }, () => worker()));
  return values;
}

async function countFiles(apiURL, files, signal) {
  const counts = await mapFiles(files, async resource => {
    const response = await fetch(`${apiURL}/datastore/query/${encodeURIComponent(resource.identifier)}?limit=1&offset=0`, { signal });
    if (!response.ok) throw new Error(`Record count request failed (${response.status}).`);
    const page = await response.json();
    const count = typeof page.count === "number" || (typeof page.count === "string" && /^\d+$/.test(page.count))
      ? Number(page.count) : NaN;
    if (!Number.isSafeInteger(count) || count < 0 || !Array.isArray(page.results) ||
      page.results.length > count || (count > 0 && !page.results.length)) {
      throw new Error("The datastore returned an invalid record count.");
    }
    return count;
  });
  return counts.reduce((total, count) => total + count, 0);
}

export async function fetchSampleCount(apiURL, campaigns, signal) {
  const files = campaigns.flatMap(dataset => resourcesOf(dataset).filter(isSampleResource));
  return countFiles(apiURL, files, signal);
}

export async function fetchResultCount(apiURL, signal) {
  const datasets = await fetchDatasets(apiURL, signal);
  const files = datasets.flatMap(dataset => resourcesOf(dataset).filter(resultType));
  return countFiles(apiURL, files, signal);
}
