import { afterEach, describe, expect, it, vi } from "vitest";
import Papa from "papaparse";
import { fetchMsfdRegions, summarizeMsfdRegions } from "./msfd";

afterEach(() => vi.unstubAllGlobals());

describe("MSFD geography", () => {
  it("uses polygon geometry, excludes holes and deduplicates locations and regions", async () => {
    const region = {
      region_name: "Mediterranean Sea",
      subregion_name: "Test Sea",
      geom_wkt: "POLYGON ((14 40, 16 40, 16 43, 14 43, 14 40), (14.8 41.8, 15.2 41.8, 15.2 42.2, 14.8 42.2, 14.8 41.8))",
    };
    const text = Papa.unparse([region, region]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => text }));
    const regions = await fetchMsfdRegions();
    expect(regions).toHaveLength(1);
    expect(summarizeMsfdRegions([
      { latitude: "41", longitude: "15" },
      { latitude: "41.00", longitude: "15" },
      { latitude: "42", longitude: "15" },
      { latitude: "60", longitude: "15" },
      { latitude: "0", longitude: "0" },
      { latitude: "", longitude: "15" },
    ], regions)).toEqual({ regions: ["Mediterranean Sea — Test Sea"], matched: 1, total: 3 });
  });

  it("keeps all overlapping regions and handles multiple polygons", async () => {
    const rows = [
      { region_name: "Sea", subregion_name: "First", geom_wkt: "MULTIPOLYGON (((14 40,16 40,16 42,14 42,14 40)))" },
      { region_name: "Sea", subregion_name: "Second", geom_wkt: "POLYGON ((14 40,16 40,16 42,14 42,14 40))" },
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => Papa.unparse(rows) }));
    const regions = await fetchMsfdRegions();
    expect(summarizeMsfdRegions([{ latitude: 41, longitude: 15 }], regions)).toEqual({
      regions: ["Sea — First", "Sea — Second"], matched: 1, total: 1,
    });
  });

  it("reports failed requests, malformed CSV and invalid geometry", async () => {
    const invalid = Papa.unparse([{ region_name: "Sea", subregion_name: "Test", geom_wkt: "POINT (15 41)" }]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, text: async () => "invalid\nrow" })
      .mockResolvedValueOnce({ ok: true, text: async () => invalid }));
    await expect(fetchMsfdRegions()).rejects.toThrow("503");
    await expect(fetchMsfdRegions()).rejects.toThrow("invalid format");
    await expect(fetchMsfdRegions()).rejects.toThrow("invalid region geometry");
  });
});
