import { afterEach, describe, expect, it, vi } from "vitest";
import { annotateSamples, caseStudy, fetchCatalogue, groupSamples } from "./catalogue";
import { coordinates } from "./coordinates";

const resource = (identifier, title) => ({ identifier, data: { title, format: "csv" } });

afterEach(() => vi.unstubAllGlobals());

describe("sample catalogue", () => {
  it("extracts case-study codes only from the expected sample-code format", () => {
    expect(caseStudy({ sample_code: "ONE-BLUE_C02_IRS24_A" })).toBe("C02");
    expect(caseStudy({ sample_code: "other_C02_A" })).toBe("");
  });

  it("matches source identifiers, without claiming ambiguous or missing matches", () => {
    const samples = [
      { sample_code: "ONE-BLUE_C01_A", sample_tag: "A", source_sample_code: "source-A" },
      { sample_tag: "shared" },
      { sample_tag: "shared" },
      { sample_tag: "unmatched" },
      {},
    ];
    const annotated = annotateSamples(
      { identifier: "dataset", title: "Campaign" },
      [{ resource: resource("samples", "sample.csv"), rows: samples }],
      [{ sample_tag: "source-A" }, { sample_tag: "shared" }],
      true,
    );
    expect(annotated.map(sample => sample.chemistry)).toEqual(["Available", "Unavailable", "Unavailable", "No match", "Unavailable"]);
    expect(annotateSamples({ identifier: "d" }, [{ resource: resource("s", "sample.csv"), rows: [samples[3]] }], [], false)[0].chemistry).toBe("Unavailable");
  });

  it("groups shared codes across resources, keeping missing codes separate and matching their chemistry", () => {
    const annotated = annotateSamples(
      { identifier: "d", title: "Campaign" },
      [
        { resource: resource("a", "sample.csv"), rows: [{ sample_code: "S1", sample_tag: "A" }, { sample_code: "S1", sample_tag: "B" }, {}] },
        { resource: resource("b", "sample.csv"), rows: [{ sample_code: "S1", sample_tag: "C" }, {}] },
      ],
      [{ sample_code: "S1" }],
      true,
    );
    const groups = groupSamples(annotated);
    expect(groups.map(group => group.records.length)).toEqual([3, 1, 1]);
    expect(groups[0].records.map(record => record.chemistry)).toEqual(["Available", "Available", "Available"]);
  });

  it("matches biodiversity results to grouped samples without treating ambiguous identifiers as matches", () => {
    const annotated = annotateSamples(
      { identifier: "d", title: "Campaign" },
      [{ resource: resource("samples", "sample.csv"), rows: [
        { sample_code: "S1", sample_tag: "A" },
        { sample_code: "S1", sample_tag: "B" },
        { sample_tag: "shared" },
        { sample_tag: "shared" },
        { sample_tag: "unmatched" },
        {},
      ] }],
      [], false,
      [{ sample_tag: "B" }, { sample_tag: "shared" }], true,
    );
    expect(annotated.map(sample => sample.biodiversity)).toEqual([
      "Available", "Available", "Unavailable", "Unavailable", "No match", "Unavailable",
    ]);
  });

  it("rejects missing and invalid station coordinates", () => {
    expect(coordinates({ latitude: "5", longitude: "10" })).toEqual([5, 10]);
    expect(coordinates({ latitude: "0", longitude: "0" })).toBeNull();
    expect(coordinates({ latitude: "", longitude: "2" })).toBeNull();
    expect(coordinates({ latitude: "91", longitude: "2" })).toBeNull();
  });

  it("loads every search and datastore page, and excludes non-sample resources and themes", async () => {
    const dataset = (id, theme, distributions) => ({ identifier: id, title: id, theme: [theme], "%Ref:distribution": distributions });
    const samples = resource("samples", "sample_2025.csv");
    const results = resource("results", "analytical_results_2025.csv");
    const fetch = vi.fn(async url => {
      const parsed = new URL(url, "https://example.test");
      if (parsed.pathname.endsWith("/search")) {
        const page = Number(parsed.searchParams.get("page"));
        const records = page === 1
          ? Array.from({ length: 100 }, (_, i) => dataset(`empty-${i}`, "Sampling Campaign", []))
          : [dataset("campaign", "Sampling Campaign", [samples, results, resource("test", "test.csv")]), dataset("other", "Other", [resource("other", "sample.csv")])];
        return { ok: true, json: async () => ({ total: 102, results: Object.fromEntries(records.map(item => [item.identifier, item])) }) };
      }
      const id = parsed.pathname.split("/").pop();
      const offset = Number(parsed.searchParams.get("offset"));
      if (id === "samples") {
        const rows = offset === 0 ? Array.from({ length: 500 }, (_, i) => ({ sample_tag: `S${i}` })) : [{ sample_tag: "last" }];
        return { ok: true, json: async () => ({ count: 501, results: rows }) };
      }
      if (id === "results") return { ok: true, json: async () => ({ count: 1, results: [{ sample_tag: "last" }] }) };
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetch);
    const data = await fetchCatalogue("/api/1");
    expect(data.samples).toHaveLength(501);
    expect(data.samples[500].chemistry).toBe("Available");
    expect(data.failedResults).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it("reports failed result requests and does not report unmatched samples as absent", async () => {
    const dataset = { identifier: "d", title: "Campaign", theme: ["Sampling Campaign"], "%Ref:distribution": [resource("samples", "sample.csv"), resource("results", "analytical_results.csv")] };
    vi.stubGlobal("fetch", vi.fn(async url => {
      if (url.includes("/search?")) return { ok: true, json: async () => ({ total: 1, results: { d: dataset } }) };
      if (url.includes("/samples?")) return { ok: true, json: async () => ({ count: 1, results: [{ sample_tag: "A" }] }) };
      return { ok: false, status: 503 };
    }));
    const data = await fetchCatalogue("/api/1");
    expect(data.samples[0].chemistry).toBe("Unavailable");
    expect(data.failedResults[0]).toContain("503");
  });

  it("loads biodiversity result files, excludes summaries, and reports partial failures", async () => {
    const dataset = { identifier: "d", title: "Campaign", theme: ["Sampling Campaign"], "%Ref:distribution": [
      resource("samples", "sample.csv"), resource("bio", "biodiversity_results.csv"),
      resource("failed", "biodiversity_results_second.csv"), resource("summary", "biodiversity_summary_results.csv"),
    ] };
    const fetch = vi.fn(async url => {
      if (url.includes("/search?")) return { ok: true, json: async () => ({ total: 1, results: { d: dataset } }) };
      if (url.includes("/samples?")) return { ok: true, json: async () => ({ count: 2, results: [{ sample_tag: "A" }, { sample_tag: "B" }] }) };
      if (url.includes("/bio?")) return { ok: true, json: async () => ({ count: 1, results: [{ sample_tag: "A" }] }) };
      if (url.includes("/failed?")) return { ok: false, status: 503 };
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetch);
    const data = await fetchCatalogue("/api/1");
    expect(data.samples.map(sample => sample.biodiversity)).toEqual(["Available", "Unavailable"]);
    expect(data.failedBiodiversityResults[0]).toContain("503");
    expect(data.failedResults).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("matches bioassay and ecotoxicology result files within a campaign and reports partial failures", async () => {
    const datasets = [
      { identifier: "d", title: "Campaign", theme: ["Sampling Campaign"], "%Ref:distribution": [
        resource("samples", "sample.csv"),
        { identifier: "bioassay", data: { title: "Uploaded file", downloadURL: "https://example.test/bioassays_2026.csv", format: "csv" } },
        resource("eco", "ecotoxicology_results_2026.csv"),
        resource("failed", "bioassays_second.csv"),
        { identifier: "wrong-format", data: { title: "bioassays.json", format: "json" } },
      ] },
      { identifier: "other", title: "Other campaign", theme: ["Sampling Campaign"], "%Ref:distribution": [resource("other-samples", "sample.csv")] },
    ];
    vi.stubGlobal("fetch", vi.fn(async url => {
      if (url.includes("/search?")) return { ok: true, json: async () => ({ total: 2, results: Object.fromEntries(datasets.map(dataset => [dataset.identifier, dataset])) }) };
      if (url.includes("/samples?")) return { ok: true, json: async () => ({ count: 6, results: [
        { sample_code: "S1", sample_tag: "A" }, { sample_code: "S1", sample_tag: "B" },
        { sample_code: "S2", sample_tag: "C" }, { sample_code: "S3" },
        { sample_tag: "shared" }, { sample_tag: "shared" },
      ] }) };
      if (url.includes("/other-samples?")) return { ok: true, json: async () => ({ count: 1, results: [{ sample_code: "S1" }] }) };
      if (url.includes("/bioassay?")) return { ok: true, json: async () => ({ count: 2, results: [{ sample_code: "S1" }, { sample_tag: "shared" }] }) };
      if (url.includes("/eco?")) return { ok: true, json: async () => ({ count: 1, results: [{ sample_tag: "C" }] }) };
      if (url.includes("/failed?")) return { ok: false, status: 503 };
      throw new Error(`Unexpected request: ${url}`);
    }));
    const data = await fetchCatalogue("/api/1");
    expect(data.samples.map(sample => sample.ecotoxicology)).toEqual([
      "Available", "Available", "Available", "Unavailable", "Unavailable", "Unavailable", "Unavailable",
    ]);
    expect(data.failedEcotoxicologyResults).toHaveLength(1);
    expect(data.failedEcotoxicologyResults[0]).toContain("503");
  });

  it("loads biota names by unambiguous campaign sample identifiers, retaining distinct names and reporting failures", async () => {
    const datasets = [
      { identifier: "d", title: "Campaign", theme: ["Sampling Campaign"], "%Ref:distribution": [
        resource("samples", "sample.csv"),
        { identifier: "biota", data: { title: "Uploaded", downloadURL: "https://example.test/biota_parameters_2026.csv", format: "csv" } },
        resource("failed", "biota_parameters_more.csv"),
      ] },
      { identifier: "other", title: "Other campaign", theme: ["Sampling Campaign"], "%Ref:distribution": [resource("other-samples", "sample.csv")] },
    ];
    vi.stubGlobal("fetch", vi.fn(async url => {
      if (url.includes("/search?")) return { ok: true, json: async () => ({ total: 2, results: Object.fromEntries(datasets.map(dataset => [dataset.identifier, dataset])) }) };
      if (url.includes("/samples?")) return { ok: true, json: async () => ({ count: 6, results: [
        { sample_code: "S1", sample_tag: "A", sample_matrix: "Biota" },
        { sample_code: "S1", sample_tag: "B", sample_matrix: "BIOTA" },
        { sample_code: "S2", sample_matrix: "Seawater" },
        { sample_tag: "shared", sample_matrix: "Biota" },
        { sample_tag: "shared", sample_matrix: "Biota" },
        { sample_code: "S3", source_sample_code: "source-3", sample_matrix: "Biota" },
      ] }) };
      if (url.includes("/other-samples?")) return { ok: true, json: async () => ({ count: 1, results: [{ sample_code: "S1", sample_matrix: "Biota" }] }) };
      if (url.includes("/biota?")) return { ok: true, json: async () => ({ count: 7, results: [
        { sample_code: "S1", common_name: "Anchovy" }, { sample_tag: "B", common_name: "Anchovy" },
        { sample_tag: "A", common_name: "Sardine" }, { sample_code: "S2", common_name: "Wrong matrix" },
        { sample_tag: "shared", common_name: "Ambiguous" }, { sample_code: "S3", common_name: "N/A" },
        { source_sample_code: "source-3", common_name: "Mussel" },
      ] }) };
      if (url.includes("/failed?")) return { ok: false, status: 503 };
      throw new Error(`Unexpected request: ${url}`);
    }));
    const data = await fetchCatalogue("/api/1");
    expect(data.samples.map(sample => sample.commonNames)).toEqual([
      ["Anchovy", "Sardine"], ["Anchovy", "Sardine"], [], [], [], ["Mussel"], [],
    ]);
    expect(data.failedBiotaParameters).toHaveLength(1);
    expect(data.failedBiotaParameters[0]).toContain("503");
  });
});
