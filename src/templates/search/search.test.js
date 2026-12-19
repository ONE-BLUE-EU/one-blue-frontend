import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSearchResults } from "./search";

const state = {
  fulltext: "", page: 1, "page-size": 2, sort: "campaign_resources",
  "sort-order": "desc", selectedFacets: [],
};
const dataset = (identifier, theme, count) => ({
  identifier, theme, distribution: Array.from({ length: count }, () => ({})),
});

afterEach(() => vi.unstubAllGlobals());

describe("campaign search ordering", () => {
  it("orders the complete result set before pagination, keeping ties stable", async () => {
    const rows = [
      dataset("other", ["External sources"], 9),
      dataset("small", ["Sampling Campaign"], 1),
      dataset("large", ["sampling campaign"], 4),
      dataset("tie", ["Sampling Campaign"], 4),
      dataset("other-small", [], 2),
      dataset("literature", ["Literature review"], 10),
    ];
    const requests = [];
    vi.stubGlobal("fetch", vi.fn(async url => {
      const params = new URL(url, "https://example.test").searchParams;
      requests.push(params);
      const start = (Number(params.get("page")) - 1) * 2;
      return { ok: true, json: async () => ({ total: "6", results: rows.slice(start, start + 2) }) };
    }));

    const data = await fetchSearchResults("/search", state, {}, undefined);
    expect(data.results.map(item => item.identifier)).toEqual(["large", "tie", "small", "other", "literature", "other-small"]);
    expect(requests.map(params => params.get("page"))).toEqual(["1", "2", "3"]);
    expect(requests[0].get("sort")).toBe("modified");
  });

  it("reports incomplete or inconsistent pages instead of displaying a partial sort", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, json: async () => ({ total: "3", results: [dataset("same", [], 1)] }),
    })));
    await expect(fetchSearchResults("/search", state, {}, undefined)).rejects.toThrow("duplicate");
  });

  it("keeps explicitly selected backend sorts and pages", async () => {
    vi.stubGlobal("fetch", vi.fn(async url => {
      const params = new URL(url, "https://example.test").searchParams;
      expect(params.get("sort")).toBe("title");
      expect(params.get("page")).toBe("2");
      return { ok: true, json: async () => ({ total: "3", results: [dataset("result", [], 0)] }) };
    }));
    const data = await fetchSearchResults("/search", { ...state, sort: "title", page: 2 }, {}, undefined);
    expect(data.results[0].identifier).toBe("result");
  });
});
