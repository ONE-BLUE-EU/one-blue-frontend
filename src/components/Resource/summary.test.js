import { afterEach, describe, expect, it, vi } from "vitest";
import Papa from "papaparse";
import { biodiversityDescription, biodiversitySummaryGroups, biotaScientificNames, buildBiodiversityMatrix, buildBioassayMatrix, buildConcentrationMatrix, campaignStatistics, chemicalGroupDownloadLabel, chemicalGroupSummary, compareTableValues, concentrationLimitTooltip, countBiotaSpecies, exportCsv, fetchChemicalClassification, fetchGbifSpecies, fetchGbifSpeciesImage, fetchResourceRows, formatConcentration, formatTableValue, getResourceFormat, getResourceName, isSamplingCampaign, sampleMatrixGroups, summarizeAnalyticalResults, summarizeSamples, temporalRange } from "./summary";

afterEach(() => vi.unstubAllGlobals());

describe("chemical classifications and exports", () => {
  it("uses readable plural labels for known groups, including PFAS", () => {
    expect(chemicalGroupDownloadLabel("Pharmaceutical")).toBe("Results for Pharmaceuticals");
    expect(chemicalGroupDownloadLabel("Industrial chemical")).toBe("Results for Industrial chemicals");
    expect(chemicalGroupDownloadLabel("PFAS")).toBe("Results for PFAS");
    expect(chemicalGroupDownloadLabel("Natural occurring")).toBe("Results for Naturally occurring substances");
    expect(chemicalGroupDownloadLabel("Other")).toBe("Results for Other substances");
  });

  it("parses quoted CSV, Windows-1252 text and conflicting IDs without assigning ambiguous groups", async () => {
    const text = 'NORMAN_ID,Chemical Group,Name\r\nNS1,Pharmaceutical,"A, B"\r\nNS2,"Personal care product",Caf\xe9\r\nNS2,Industrial chemical,C\r\n';
    const bytes = Uint8Array.from(text, character => character.charCodeAt(0));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => bytes.buffer }));
    const classification = await fetchChemicalClassification();
    const rows = [
      { susdat_id: "ns1" }, { susdat_id: "NS1" },
      { susdat_id: "NS2" }, { susdat_id: "NS3" },
      { susdat_id: "", norman_substance_name: "Unlisted" }, {},
    ];
    const result = chemicalGroupSummary(rows, classification);
    expect([...result.groups.keys()]).toEqual(["Pharmaceutical"]);
    expect(result.groups.get("Pharmaceutical")).toHaveLength(2);
    expect(result.unmatched).toBe(3);
    expect(result.unidentified).toBe(1);
  });

  describe("sample matrix downloads", () => {
    it("groups available matrices case-insensitively and ignores missing values", () => {
      const groups = sampleMatrixGroups([
        { sample_matrix: " seawater ", id: 1 }, { sample_matrix: "SEAWATER", id: 2 },
        { sample_matrix: "Sea Ice", id: 3 }, { sample_matrix: "Sediment", id: 4 },
        { sample_matrix: "Air", id: 5 }, { sample_matrix: "Snow", id: 6 },
        { sample_matrix: "Biota", id: 7 }, { sample_matrix: "N/A" }, { sample_matrix: "" },
      ]);
      expect(groups.map(group => group.label)).toEqual(["Seawater", "Sediment", "Sea ice", "Snow", "Air", "Biota"]);
      expect(groups[0].rows.map(row => row.id)).toEqual([1, 2]);
      expect(sampleMatrixGroups(null)).toEqual([]);
    });
  });

  it("reports invalid or unavailable classification files", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new TextEncoder().encode("other\nvalue").buffer }));
    await expect(fetchChemicalClassification()).rejects.toThrow("503");
    await expect(fetchChemicalClassification()).rejects.toThrow("invalid format");
  });

  it("exports filtered records with all source columns and safe quoted values", () => {
    const csv = exportCsv([{ name: 'A, "B"', value: "1.200" }, { name: "=formula", extra: "line\nbreak" }]);
    const parsed = Papa.parse(csv, { header: true });
    expect(parsed.meta.fields).toEqual(["name", "value", "extra"]);
    expect(parsed.data).toEqual([{ name: 'A, "B"', value: "1.200", extra: "" }, { name: "'=formula", value: "", extra: "line\nbreak" }]);
  });
});

describe("table value formatting", () => {
  it("sorts numeric sample values numerically and dates or codes as text", () => {
    expect(compareTableValues("1.10", "1.2")).toBeLessThan(0);
    expect(compareTableValues("-2", "1")).toBeLessThan(0);
    expect(compareTableValues("2025-01-02", "2025-01-10")).toBeLessThan(0);
    expect(compareTableValues("S2", "S10")).toBeLessThan(0);
  });
  it.each([
    ["0.00000000000000", "0"],
    ["-0.000000", "0"],
    ["1.250000000", "1.25"],
    ["41.00000000", "41"],
    [" 2.5000 ", "2.5"],
    ["0.0000012300", "0.00000123"],
    ["1.2500e-3", "0.00125"],
    ["2025-07-25", "2025-07-25"],
    ["123_ABC", "123_ABC"],
    ["1.25 ng/L", "1.25 ng/L"],
    ["9007199254740993", "9007199254740993"],
    ["Infinity", "Infinity"],
    ["", "-"],
    [null, "-"],
  ])("formats %s as %s without partially parsing text", (input, expected) => {
    expect(formatTableValue(input)).toBe(expected);
  });

  it.each(["<LOD", "<LOQ", "< LOD", "<loq"])("does not append units to %s", concentration => {
    expect(formatConcentration({ concentration, units: "ng/L" })).toBe(concentration);
  });

  it("formats numeric concentrations without losing units or zero values", () => {
    expect(formatConcentration({ concentration: "0.000000", units: "ng/L" })).toBe("0 ng/L");
    expect(formatConcentration({ concentration: "1.25000", units: "ug/L" })).toBe("1.25 ug/L");
    expect(formatConcentration({ concentration: null, units: "ng/L" })).toBe("-");
  });

  it.each([null, undefined, "", "   ", "NS", " ns ", "Concentration unavailable", "N/A", "n/a", "NA", "unknown", "-"])("shows a dash without units for unavailable concentration %s", concentration => {
    expect(formatConcentration({ concentration, units: "ng/L" })).toBe("-");
  });

  it("uses the matching row-specific threshold for LOD and LOQ tooltips", () => {
    const entry = { units: "ng/L", limit_of_detection: "0.010000", limit_of_quantification: "0.050000" };
    expect(concentrationLimitTooltip({ ...entry, concentration: "<LOD" })).toBe("Limit of detection: 0.01 ng/L");
    expect(concentrationLimitTooltip({ ...entry, concentration: " < loq " })).toBe("Limit of quantification: 0.05 ng/L");
    expect(concentrationLimitTooltip({ concentration: "<LOD", limit_of_detection: "0.000", units: "ng/L" })).toBe("Limit of detection: 0 ng/L");
  });

  it.each([undefined, null, "", "N/A", "NS"])("explicitly reports unavailable limit %s without units", limit => {
    expect(concentrationLimitTooltip({ concentration: "<LOQ", limit_of_quantification: limit, units: "ng/L" })).toBe("Limit of quantification: Unavailable");
  });

  it.each(["1.25", "0", "NS", null, "<LOD extra"])("does not add limit tooltips to %s", concentration => {
    expect(concentrationLimitTooltip({ concentration })).toBeNull();
  });
});

const sample = (overrides = {}) => ({
  sample_tag: "A",
  date_of_sampling_start: "2025-07-25 00:00:00",
  latitude: "41.394500",
  longitude: "15.727000",
  sample_matrix: "Seawater",
  ...overrides,
});

describe("resource labels", () => {
  it("only enables campaigns for the explicit theme, ignoring case", () => {
    expect(isSamplingCampaign([{ data: "Sampling Campaign" }])).toBe(true);
    expect(isSamplingCampaign([{ data: "Sampling campaign" }])).toBe(true);
    expect(isSamplingCampaign([{ data: "Chemical compounds" }])).toBe(false);
    expect(isSamplingCampaign([{ data: "Sampling campaigns" }])).toBe(false);
    expect(isSamplingCampaign(undefined)).toBe(false);
  });
  it.each([
    ["chemical_compounds_2025-12-22_uuid.csv", "Chemical compounds"],
    ["sample_2025-12-22_uuid.csv", "Samples"],
    ["analytical_results_2025-12-22_uuid.csv", "Analytical results"],
    ["analytical_methods_2025-12-22_uuid.csv", "Analytical methods"],
    ["biodiversity_results_uuid.csv", "Biodiversity"],
    ["biodiversity_summary_results_uuid.csv", "Biodiversity summaries"],
    ["test", "Samples"],
    ["other_data_2025-12-22_uuid.csv", "Other data"],
  ])("labels %s", (title, expected) => {
    expect(getResourceName({ data: { title } })).toBe(expected);
  });

  describe("campaign cards", () => {
    it("counts distinct sample codes separately from merged sidebar samples", () => {
      const rows = [sample({ sample_code: "CODE1" }), sample({ sample_tag: "B", sample_code: "CODE1" }), sample({ sample_code: "CODE2", date_of_sampling_start: "2025-07-26" })];
      expect(campaignStatistics("Samples", rows).map(item => item.count)).toEqual([2, 1, "2025-07-25 to 2025-07-26"]);
      expect(summarizeSamples(rows)[1].count).toBe(2);
    });

    it("reports an unavailable code count when any code is missing, and zero for no records", () => {
      expect(campaignStatistics("Samples", [sample({ sample_code: "A" }), sample({ sample_code: "" })])[0].count).toBeNull();
      expect(campaignStatistics("Samples", [sample({ sample_code: "N/A" })])[0].count).toBeNull();
      expect(campaignStatistics("Samples", [])[0].count).toBe(0);
    });
    it("counts unique chemical and method IDs, not rows", () => {
      expect(campaignStatistics("Chemical compounds", [{ susdat_id: "NS1" }, { susdat_id: "NS1" }, { susdat_id: "NS2" }])[0].count).toBe(2);
      expect(campaignStatistics("Analytical methods", [{ anal_method_serial_no: "1" }, { anal_method_serial_no: "1" }, { anal_method_serial_no: "2" }])[0].count).toBe(2);
      expect(campaignStatistics("Analytical methods", [{}])[0].count).toBeNull();
    });

    it("counts analytical rows and distinct detected compounds, including non-detections only in row totals", () => {
      const rows = [
        { sample_tag: "A", susdat_id: "NS1", detection_characterisation: "detected quantitatively" },
        { sample_tag: "A", susdat_id: "NS1", detection_characterisation: "detected qualitatively" },
        { sample_tag: "A", susdat_id: "NS2", detection_characterisation: "not detected" },
      ];
      expect(campaignStatistics("Analytical results", rows, [sample()]).map(item => item.count)).toEqual([3, 1, 1]);
      expect(campaignStatistics("Analytical results", [{ susdat_id: "NS1" }], [sample()])[2].count).toBeNull();
    });

    it("handles absent, empty, single-day and invalid dates explicitly", () => {
      expect(campaignStatistics("Samples", null)).toEqual([]);
      expect(temporalRange([])).toBe("No samples");
      expect(temporalRange([sample()])).toBe("2025-07-25");
      expect(temporalRange([sample({ date_of_sampling_start: "" })])).toBeNull();
      expect(temporalRange([sample({ date_of_sampling_start: "2025-02-30" })])).toBeNull();
    });
  });

  describe("compound/sample concentration matrix", () => {
    it("retains every detected concentration with its units and method, without counting non-detections as zero", () => {
      const matrix = buildConcentrationMatrix([
        { susdat_id: "NS1", norman_substance_name: "Caffeine", sample_tag: "B", concentration: "0", concentration_units: "ng/L", anal_method_serial_no: "1", detection_characterisation: "detected quantitatively" },
        { susdat_id: "NS1", norman_substance_name: "Caffeine", sample_tag: "B", concentration: "1.25", concentration_units: "ug/L", anal_method_serial_no: "2", detection_characterisation: "detected qualitatively" },
        { susdat_id: "NS1", sample_tag: "A", concentration: "0", detection_characterisation: "not detected" },
        { susdat_id: "NS2", sample_tag: "A", concentration: "", detection_characterisation: "detected quantitatively" },
        { susdat_id: "NS3" },
      ]);
      expect(matrix.tags).toEqual(["A", "B"]);
      expect(matrix.rows).toHaveLength(2);
      expect(matrix.rows[0].cells.get("B")).toEqual([
        { concentration: "0", units: "ng/L", method: "1", limit_of_detection: null, limit_of_quantification: null },
        { concentration: "1.25", units: "ug/L", method: "2", limit_of_detection: null, limit_of_quantification: null },
      ]);
      expect(matrix.rows[0].cells.get("A")).toEqual([]);
      expect(matrix.rows[1].cells.get("B")).toBeUndefined();
      expect(matrix.rows[1].cells.get("A")[0].concentration).toBeNull();
      expect(matrix.incomplete).toBe(1);
    });

    it("supports compound names without IDs and safe arbitrary sample tags", () => {
      const matrix = buildConcentrationMatrix([{ norman_substance_name: "Caffeine", sample_tag: "__proto__", concentration: 0, detection_characterisation: "detected" }]);
      expect(matrix.rows[0].cells.get("__proto__")[0].concentration).toBe("0");
      expect(buildConcentrationMatrix([])).toEqual({ rows: [], tags: [], incomplete: 0 });
    });

    it("retains separate CSV limits for multiple results in the same compound/sample cell", () => {
      const base = { susdat_id: "NS1", sample_tag: "A", concentration: "<LOD", detection_characterisation: "detected qualitatively", concentration_units: "ng/L" };
      const matrix = buildConcentrationMatrix([
        { ...base, limit_of_detection: "0.01", limit_of_quantification: "0.05" },
        { ...base, limit_of_detection: "0.02", limit_of_quantification: "0.1" },
      ]);
      expect(matrix.rows[0].cells.get("A").map(concentrationLimitTooltip)).toEqual([
        "Limit of detection: 0.01 ng/L",
        "Limit of detection: 0.02 ng/L",
      ]);
    });
  });

  it("uses the filename when the title does not identify a known resource", () => {
    expect(getResourceName({ data: { title: "Uploaded file", downloadURL: "https://example.test/sample_2025.csv" } })).toBe("Samples");
    expect(getResourceName({ data: { title: "bioassays_2026-12-21.csv" } })).toBe("Ecotoxicology");
    expect(getResourceName({ data: { title: "Uploaded file", downloadURL: "https://example.test/bioassays_2026.csv" } })).toBe("Ecotoxicology");
    expect(getResourceName({ data: { title: "analyses_campaign.csv" } })).toBe("Analysis information");
    expect(getResourceName({ data: { title: "Uploaded file", downloadURL: "https://example.test/analyses_campaign.csv" } })).toBe("Analysis information");
    expect(getResourceName({ data: { title: "Uploaded file", downloadURL: "https://example.test/biota_parameters_campaign.csv" } })).toBe("Biota parameters");
    expect(getResourceFormat({ data: { mediaType: "text/csv" } })).toBe("csv");
    expect(getResourceFormat({ data: { format: "CSV" } })).toBe("csv");
  });
});

describe("biota campaign statistics", () => {
  it("counts distinct nonempty common names", () => {
    expect(countBiotaSpecies([{ common_name: "Anchovy" }, { common_name: " anchovy " }, { common_name: "Sardine" }, { common_name: "N/A" }, { common_name: null }])).toBe(2);
    expect(countBiotaSpecies([])).toBe(0);
  });

  it("deduplicates scientific names and only links exact GBIF species matches", async () => {
    expect(biotaScientificNames([{ scientific_name: " Engraulis encrasicolus " }, { scientific_name: "engraulis encrasicolus" }, { scientific_name: "N/A" }])).toEqual(["Engraulis encrasicolus"]);
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ matchType: "EXACT", rank: "SPECIES", usageKey: 2414031 }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ matchType: "HIGHERRANK", rank: "GENUS", usageKey: 123 }) });
    vi.stubGlobal("fetch", fetch);
    expect(await fetchGbifSpecies(["Engraulis encrasicolus", "Unknown species"])).toEqual([
      { name: "Engraulis encrasicolus", key: 2414031 }, { name: "Unknown species", key: null },
    ]);
    expect(fetch.mock.calls[0][0]).toContain("strict=true");
    expect(fetch.mock.calls[0][0]).toContain("name=Engraulis+encrasicolus");
  });

  it("reports GBIF request failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(fetchGbifSpecies(["Engraulis encrasicolus"])).rejects.toThrow("503");
  });

  it("uses only attributable openly licensed GBIF images", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{
      key: 123,
      media: [
        { type: "StillImage", identifier: "https://example.test/nc.jpg", license: "https://creativecommons.org/licenses/by-nc/4.0/", creator: "A" },
        { type: "StillImage", identifier: "https://example.test/no-credit.jpg", license: "https://creativecommons.org/licenses/by/4.0/" },
        { type: "StillImage", identifier: "https://example.test/fish.jpg", license: "http://creativecommons.org/licenses/by/4.0/", creator: "A", rightsHolder: "B" },
      ],
    }] }) });
    vi.stubGlobal("fetch", fetch);
    expect(await fetchGbifSpeciesImage(2414031)).toEqual({
      url: "https://example.test/fish.jpg", credit: "A / B",
      license: "https://creativecommons.org/licenses/by/4.0/", licenseLabel: "CC BY 4.0",
      source: "https://www.gbif.org/occurrence/123",
    });
    expect(fetch.mock.calls[0][0]).toContain("taxonKey=2414031");
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ key: 1, media: [{ type: "StillImage", identifier: "https://example.test/fish.jpg", license: "https://creativecommons.org/publicdomain/zero/1.0/" }] }] }) });
    expect((await fetchGbifSpeciesImage(1)).licenseLabel).toBe("CC0 1.0");
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ key: 1, media: [{ type: "StillImage", identifier: "https://example.test/fish.jpg", license: "unknown" }] }] }) });
    expect(await fetchGbifSpeciesImage(1)).toBeNull();
  });

  it("reports unavailable and malformed GBIF image responses", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) }));
    await expect(fetchGbifSpeciesImage(1)).rejects.toThrow("503");
    await expect(fetchGbifSpeciesImage(1)).rejects.toThrow("Invalid GBIF image response");
  });
});

describe("bioassay data", () => {
  it("pivots by analysis and sample without dropping repeated or conflicting values", () => {
    const matrix = buildBioassayMatrix([
      { bioassay_name: "Test", analysis_id: "A", sample_code: "S1", result_value: "≥2", contributing_samples: "P1" },
      { analysis_id: "A", bioassay_name: "Other", sample_code: "S1", result_value: "1.200", contributing_samples: "P2" },
      { analysis_id: "B", bioassay_name: "Test", sample_code: "S1", result_value: 0, contributing_samples: "P3" },
      { analysis_id: "A", sample_code: "S2", result_value: null },
      { analysis_id: "B", sample_code: "", result_value: "3" },
      { analysis_id: "", sample_code: "S3", result_value: "4" },
    ]);
    expect(matrix.rows).toHaveLength(2);
    expect(matrix.fields[0]).toBe("analysis_id");
    expect(matrix.samples).toEqual(["S1", "S2"]);
    expect(matrix.fields).not.toContain("contributing_samples");
    expect([...matrix.rows[0].fields.get("bioassay_name")]).toEqual(["Test", "Other"]);
    expect(matrix.rows[0].cells.get("S1")).toEqual(["≥2", "1.200"]);
    expect(matrix.rows[1].cells.get("S1")).toEqual([0]);
    expect([...matrix.contributions.get("S1").get("A")]).toEqual(["P1", "P2"]);
    expect([...matrix.contributions.get("S1").get("B")]).toEqual(["P3"]);
    expect(matrix.incomplete).toBe(2);
  });
});

describe("biodiversity data", () => {
  it("counts rows by normalized analysis type and describes available summary matrices", () => {
    const analyses = [{ analysis_type: "metabarcoding" }, { analysis_type: "METABARCODING" }, { analysis_type: "metagenomics" }, {}, { analysis_type: "N/A" }];
    const water = { group_id: "north-adriatic-water", group_label: "North Adriatic - water" };
    const sediment = { group_id: "north-adriatic-sediment", group_label: "North Adriatic - sediment" };
    expect(biodiversityDescription(analyses, [water, sediment])).toEqual({
      counts: [{ type: "metabarcoding", count: 2 }, { type: "metagenomics", count: 1 }, { type: "unclassified", count: 2 }],
      samples: "water and sediment",
    });
    expect(biodiversityDescription(analyses, [water]).samples).toBe("water");
    expect(biodiversityDescription([analyses[0]], []).counts).toEqual([{ type: "metabarcoding", count: 1 }]);
    expect(biodiversityDescription(null, [sediment])).toEqual({ counts: null, samples: "sediment" });
    expect(biodiversityDescription([], [{ group_label: "Wastewater treatment" }])).toEqual({ counts: [], samples: "" });
  });

  it("pivots abundance and preserves multiple measurements and incomplete rows", () => {
    const matrix = buildBiodiversityMatrix([
      { sample_tag: "B", feature_name: "Pseudomonadota", measurement_type: "relative_abundance", measurement_value: "69.8000", measurement_unit: "percent" },
      { sample_tag: "B", feature_name: "Pseudomonadota", measurement_type: "relative_abundance", measurement_value: "2", measurement_unit: "percent" },
      { sample_tag: "B", measurement_type: "read_count", measurement_value: "123.00", measurement_unit: "reads" },
      { sample_tag: "B", measurement_type: "read_count", measurement_value: "124", measurement_unit: "reads" },
      { sample_tag: "A", measurement_type: "goods_coverage", measurement_value: "N/A" },
      { sample_tag: "A", measurement_type: "relative_abundance", feature_name: "", measurement_value: "4" },
    ]);
    expect(matrix.tags).toEqual(["A", "B"]);
    expect(matrix.rows[0].cells.get("B")).toEqual(["69.8 %", "2 %"]);
    expect([...matrix.samples.get("B").get("read_count")]).toEqual(["123 reads", "124 reads"]);
    expect([...matrix.samples.get("A").get("goods_coverage")]).toEqual(["Unavailable"]);
    expect(matrix.incomplete).toBe(1);
  });

  it("keeps grouped source statistics and conflicting values separate without computing a campaign median", () => {
    const base = { analysis_id: "MB-16S", group_id: "water", group_label: "Water", group_definition: "Pooled across campaigns", measurement_type: "shannon_index" };
    const groups = biodiversitySummaryGroups([
      { ...base, statistic: "minimum", measurement_value: "6.00" },
      { ...base, statistic: "median", measurement_value: "7.20" },
      { ...base, statistic: "median", measurement_value: "7.30" },
      { ...base, group_id: "sediment", group_label: "Sediment", statistic: "median", measurement_value: "8" },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].definition).toBe("Pooled across campaigns");
    expect([...groups[0].statistics.get("shannon_index:median")]).toEqual(["7.2", "7.3"]);
    expect(groups[0].statistics.has("shannon_index:maximum")).toBe(false);
  });
});

describe("sample summary", () => {
  it("merges coordinates and dates regardless of tag, time, matrix or numeric formatting", () => {
    expect(summarizeSamples([
      sample(),
      sample({ sample_tag: "B", latitude: "41.3945", date_of_sampling_start: "2025-07-25 12:00:00", sample_matrix: "seawater" }),
      sample({ sample_tag: "C", date_of_sampling_start: "2025-07-26", sample_matrix: "Sediment" }),
      sample({ sample_tag: "D", latitude: "42", sample_matrix: "N/A" }),
    ]).map(statistic => statistic.count)).toEqual([2, 3, 2]);
  });

  it("does not merge missing or invalid coordinates into a fabricated station", () => {
    expect(summarizeSamples([sample({ latitude: "" })]).map(statistic => statistic.count)).toEqual([null, null, 1]);
    expect(summarizeSamples([sample({ latitude: "100" })])[0].count).toBeNull();
    expect(summarizeSamples([]).map(statistic => statistic.count)).toEqual([0, 0, 0]);
  });
});

describe("analytical summary", () => {
  const result = (overrides = {}) => ({
    sample_tag: "A", susdat_id: "NS1", detection_characterisation: "detected quantitatively", ...overrides,
  });

  it("counts detected rows, unique substances and merged analyzed samples", () => {
    const rows = [
      result(),
      result({ sample_tag: "B", detection_characterisation: "detected qualitatively" }),
      result({ sample_tag: "C", susdat_id: "NS2", detection_characterisation: "not detected" }),
    ];
    const samples = [sample(), sample({ sample_tag: "B" }), sample({ sample_tag: "C", date_of_sampling_start: "2025-07-26" })];
    expect(summarizeAnalyticalResults(rows, samples).map(statistic => statistic.count)).toEqual([2, 2, 2]);
  });

  it("reports missing matches or ambiguous sample tags as unavailable", () => {
    expect(summarizeAnalyticalResults([result()], null)[2].count).toBeNull();
    expect(summarizeAnalyticalResults([result({ sample_tag: "missing" })], [sample()])[2].count).toBeNull();
    expect(summarizeAnalyticalResults([result()], [sample(), sample({ latitude: "42" })])[2].count).toBeNull();
    expect(summarizeAnalyticalResults([result({ detection_characterisation: "" })], [sample()])[0].count).toBeNull();
  });

  it("supports substance names and sample codes when IDs and tags are absent", () => {
    expect(summarizeAnalyticalResults([
      result({ susdat_id: "", norman_substance_name: "Caffeine", sample_tag: "", sample_code: "CODE" }),
    ], [sample({ sample_tag: "", sample_code: "CODE" })]).map(statistic => statistic.count)).toEqual([1, 1, 1]);
  });

  it("reports zero analyzed samples for an empty results file even without a Samples file", () => {
    expect(summarizeAnalyticalResults([], null).map(statistic => statistic.count)).toEqual([0, 0, 0]);
  });
});

describe("complete datastore loading", () => {
  it("uses actual returned page sizes until all rows have been loaded", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ count: 3, results: [{ id: 1 }, { id: 2 }] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ count: 3, results: [{ id: 3 }] }) });
    vi.stubGlobal("fetch", fetch);
    expect(await fetchResourceRows("/api/1", "abc")).toHaveLength(3);
    expect(fetch.mock.calls[1][0]).toBe("/api/1/datastore/query/abc?limit=500&offset=2");
  });

  it.each([
    { ok: false, status: 500 },
    { ok: true, json: async () => ({ count: 2, results: [] }) },
    { ok: true, json: async () => ({ results: [] }) },
  ])("rejects unsuccessful or incomplete responses", async response => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(fetchResourceRows("/api/1", "abc")).rejects.toThrow();
  });

  it("rejects data that changes during pagination", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ count: 2, results: [{ id: 1 }] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ count: 3, results: [{ id: 2 }] }) }));
    await expect(fetchResourceRows("/api/1", "abc")).rejects.toThrow("data changed");
  });
});
