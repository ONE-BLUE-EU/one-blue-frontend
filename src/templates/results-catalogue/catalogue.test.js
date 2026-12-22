import { afterEach, describe, expect, it, vi } from "vitest";
import { displayResultValue, fetchResultsCatalogue, normalizeResult, resultType } from "./catalogue";

const resource = (identifier, title) => ({ identifier, data: { title, format: "csv" } });
const dataset = { identifier: "dataset", title: "Test dataset" };

afterEach(() => vi.unstubAllGlobals());

describe("result catalogue", () => {
  it("omits unavailable values and redundant decimal zeroes without losing precision or qualifiers", () => {
    expect([null, "Unavailable", "0.000", "1.230000", "12345678901234567890.0100", ".5000", "1.200e-3", "<LOD"]
      .map(displayResultValue)).toEqual(["", "", "0", "1.23", "12345678901234567890.01", "0.5", "1.2e-3", "<LOD"]);
  });

  it("recognizes result resources without mistaking summaries or methods for sample-level results", () => {
    expect(resultType(resource("a", "analytical_results_2025.csv"))).toBe("Chemistry");
    expect(resultType(resource("b", "biodiversity_results_2025.csv"))).toBe("Biodiversity");
    expect(resultType(resource("c", "biodiversity_summary_results_2025.csv"))).toBe("Biodiversity summary");
    expect(resultType(resource("d", "ecotoxicology_results.csv"))).toBe("Ecotoxicology");
    expect(resultType(resource("f", "bioassays_2025.csv"))).toBe("Ecotoxicology");
    expect(resultType({ identifier: "g", data: { title: "Uploaded file", downloadURL: "https://example.test/bioassays_2025.csv?download=1", format: "csv" } })).toBe("Ecotoxicology");
    expect(resultType({ identifier: "h", data: { title: "bioassays.json", format: "json" } })).toBeNull();
    expect(resultType(resource("i", "bioassaysummary.csv"))).toBeNull();
    expect(resultType(resource("e", "analytical_methods.csv"))).toBeNull();
  });

  it("preserves result-specific values and does not invent an analysis identifier", () => {
    const chemical = normalizeResult(dataset, resource("c", "chemical_results.csv"), "Chemistry",
      { concentration: "<LOD", concentration_units: "ng/L", anal_method_serial_no: "7", detection_characterisation: "not detected" }, 0);
    expect(chemical).toMatchObject({ measurement: "Concentration", value: "<LOD", unit: "ng/L", analysis: "Method: 7" });
    const eco = normalizeResult(dataset, resource("e", "ecotoxicology_results.csv"), "Ecotoxicology",
      { effect_measurement: "NOEC", endpoint: "growth", scientific_name: "Alga", effect_value_ug_l: 0 }, 0);
    expect(eco).toMatchObject({ measurement: "NOEC", subject: "Alga", value: "0", unit: "µg/L", analysis: "" });
    const summary = normalizeResult(dataset, resource("b", "biodiversity_summary_results.csv"), "Biodiversity summary",
      { measurement_type: "shannon_index", measurement_value: "1.20", statistic: "median", group_label: "Water", analysis_id: "MB" }, 0);
    expect(summary).toMatchObject({ type: "Biodiversity summary", statistic: "median", sample: "Water", value: "1.20", unit: "", analysis: "MB" });
  });

  it("maps bioassay metrics and reported units without inferring units or dropping zeroes", () => {
    const file = resource("assay", "bioassays_2025.csv");
    const assay = normalizeResult(dataset, file, "Ecotoxicology", {
      main_determinand: "NOEC", endpoint_molecular_target: "growth", test_organism: "Alga",
      result_value: "≥242.4000", result_unit: "ng/L", sample_code: "S1", analysis_id: "A1",
    }, 0);
    expect(assay).toMatchObject({
      measurement: "NOEC", subject: "Alga", value: "≥242.4000", unit: "ng/L", sample: "S1", analysis: "A1",
    });
    const zero = normalizeResult(dataset, file, "Ecotoxicology", {
      endpoint_molecular_target: "growth", cell_line_strain: "strain", result_value: 0,
    }, 1);
    expect(zero).toMatchObject({ measurement: "growth", subject: "strain", value: "0", unit: "" });
    const missing = normalizeResult(dataset, file, "Ecotoxicology", {
      result_value: "Unavailable", result_unit: "Unavailable", effect_value_ug_l: "1",
    }, 2);
    expect(missing).toMatchObject({ value: "", unit: "" });
  });

  it("loads bioassays and matches sample locations by sample code", async () => {
    vi.stubGlobal("fetch", vi.fn(async url => {
      if (url.includes("/search?")) return { ok: true, json: async () => ({
        total: 1, results: { dataset: { ...dataset, "%Ref:distribution": [
          resource("assay", "bioassays_2025.csv"), resource("samples", "sample.csv"),
        ] } },
      }) };
      const rows = url.includes("/assay?") ? [
        { sample_code: "S1", main_determinand: "NOEC", result_value: "1.200", result_unit: "ng/L" },
        { sample_code: "S1", main_determinand: "NOEC", result_value: "2", result_unit: "ng/L" },
      ] : [{ sample_code: "S1", name_of_sea: "North Sea", name_of_area: "Coast" }];
      return { ok: true, json: async () => ({ count: rows.length, results: rows }) };
    }));
    const data = await fetchResultsCatalogue("/api/1");
    expect(data.results).toHaveLength(2);
    expect(data.results[0]).toMatchObject({
      type: "Ecotoxicology", measurement: "NOEC", value: "1.200", unit: "ng/L",
      locations: [{ sea: "North Sea", area: "Coast" }],
    });
    expect(data.failures).toEqual([]);
  });

  it("loads all search and datastore pages across themes, including files without samples", async () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ identifier: `empty-${i}`, "%Ref:distribution": [] }));
    const fetch = vi.fn(async url => {
      const parsed = new URL(url, "https://example.test");
      if (parsed.pathname.endsWith("/search")) {
        const rows = parsed.searchParams.get("page") === "1" ? many : [
          { ...dataset, theme: ["Other"], "%Ref:distribution": [resource("bio", "biodiversity_results.csv")] },
        ];
        return { ok: true, json: async () => ({ total: 101, results: Object.fromEntries(rows.map(row => [row.identifier, row])) }) };
      }
      const offset = Number(parsed.searchParams.get("offset"));
      return { ok: true, json: async () => ({ count: 501, results: offset === 0
        ? Array.from({ length: 500 }, (_, i) => ({ measurement_value: String(i) })) : [{ measurement_value: "last" }] }) };
    });
    vi.stubGlobal("fetch", fetch);
    const data = await fetchResultsCatalogue("/api/1");
    expect(data.results).toHaveLength(501);
    expect(data.results[500]).toMatchObject({ value: "last", dataset: "Test dataset" });
    expect(data.failures).toEqual([]);
  });

  it("reports failed result files while retaining other records", async () => {
    vi.stubGlobal("fetch", vi.fn(async url => {
      if (url.includes("/search?")) return { ok: true, json: async () => ({
        total: 1, results: { dataset: { ...dataset, "%Ref:distribution": [resource("good", "analytical_results.csv"), resource("bad", "biodiversity_results.csv")] } },
      }) };
      if (url.includes("/bad?")) return { ok: false, status: 503 };
      return { ok: true, json: async () => ({ count: 1, results: [{ concentration: "3" }] }) };
    }));
    const data = await fetchResultsCatalogue("/api/1");
    expect(data.results).toHaveLength(1);
    expect(data.failures).toEqual(["Test dataset: biodiversity_results.csv (Data request failed (503).)"]);
  });

  it("matches sample codes within datasets without assigning ambiguous codes or group results", async () => {
    const datasets = {
      first: { identifier: "first", "%Ref:distribution": [resource("r1", "analytical_results.csv"), resource("s1", "sample.csv"), resource("s2", "samples.csv"), resource("bio", "biodiversity_summary_results.csv")] },
      second: { identifier: "second", "%Ref:distribution": [resource("r2", "analytical_results.csv"), resource("s3", "sample.csv")] },
    };
    const records = {
      r1: [{ sample_tag: "A" }, { sample_tag: "B" }, { sample_tag: "C" }, { sample_tag: "D", sample_code: "DIRECT" }],
      r2: [{ sample_tag: "A" }],
      s1: [{ sample_tag: "A", sample_code: "CODE1", name_of_sea: "MedSP", name_of_area: "North" }, { sample_tag: "B", sample_code: "B1" }, { sample_tag: "C", sample_code: "C1" }],
      s2: [{ sample_tag: "A", sample_code: "CODE1", name_of_sea: "Other Sea", name_of_area: "South" }, { sample_tag: "B", sample_code: "B2" }, { sample_tag: "C" }],
      s3: [{ sample_tag: "A", sample_code: "CODE2" }],
      bio: [{ sample_tag: "A", group_label: "Water" }],
    };
    vi.stubGlobal("fetch", vi.fn(async url => {
      if (url.includes("/search?")) return { ok: true, json: async () => ({ total: 2, results: datasets }) };
      const id = new URL(url, "https://example.test").pathname.split("/").pop();
      return { ok: true, json: async () => ({ count: records[id].length, results: records[id] }) };
    }));
    const data = await fetchResultsCatalogue("/api/1");
    expect(data.results.map(result => result.sampleCode)).toEqual(["CODE1", "", "", "DIRECT", "", "CODE2"]);
    expect(data.results[0].locations).toEqual([{ sea: "Spanish Coast", area: "North" }, { sea: "Other Sea", area: "South" }]);
    expect(data.results[1].locations).toBeUndefined();
    expect(data.results[4].locations).toBeUndefined();
    expect(data.sampleFailures).toEqual([]);
  });

  it("reports failed sample files without guessing from incomplete matches", async () => {
    vi.stubGlobal("fetch", vi.fn(async url => {
      if (url.includes("/search?")) return { ok: true, json: async () => ({
        total: 1, results: { dataset: { ...dataset, "%Ref:distribution": [
          resource("r", "analytical_results.csv"), resource("s1", "sample.csv"), resource("s2", "samples.csv"),
        ] } },
      }) };
      if (url.includes("/s2?")) return { ok: false, status: 503 };
      const rows = url.includes("/r?") ? [{ sample_tag: "A" }] : [{ sample_tag: "A", sample_code: "CODE" }];
      return { ok: true, json: async () => ({ count: rows.length, results: rows }) };
    }));
    const data = await fetchResultsCatalogue("/api/1");
    expect(data.results[0].sampleCode).toBe("");
    expect(data.failures).toEqual([]);
    expect(data.sampleFailures).toEqual(["Test dataset: samples.csv (Data request failed (503).)"]);
  });
});
