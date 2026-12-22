import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Col, ConfigProvider, Input, Row, Select, Space, Spin, Table, Tag, Typography } from "antd";
import { FlaskConical, RotateCcw, Search } from "lucide-react";
import { Link } from "react-router-dom";
import Layout from "../../components/Layout";
import config from "../../assets/config";
import { fetchCatalogue, groupSamples, sampleValue, seaName } from "./catalogue";
import StationsMap, { collectStations } from "./StationsMap";
import "./sample-catalogue.scss";

const yearOf = row => sampleValue(row.date_of_sampling_start).match(/^\d{4}(?=-|$)/)?.[0] || "";
const facetValues = {
  sea: row => seaName(row.name_of_sea),
  area: row => sampleValue(row.name_of_area),
  year: yearOf,
  matrix: row => sampleValue(row.sample_matrix),
  layer: row => sampleValue(row.layer),
};
const values = (sample, field, fallback = "Unavailable") => [...new Set(sample.records.map(record => sampleValue(record.row[field])).filter(Boolean))].join(", ") || fallback;
const commonNames = sample => [...new Set(sample.records.flatMap(record => record.commonNames))].join(", ");
const campaignsOf = sample => [...new Map(sample.records.map(record => [record.datasetId, record])).values()];
const tagsOf = sample => new Set(sample.records.map(record => sampleValue(record.row.sample_tag)).filter(Boolean));
const recordsText = sample => {
  const count = tagsOf(sample).size;
  const missing = sample.records.some(record => !sampleValue(record.row.sample_tag));
  return count ? `${count}${missing ? " (some missing)" : ""}` : "Unavailable";
};
const sampledText = sample => [...new Set(sample.records.map(record => sampleValue(record.row.date_of_sampling_start).split(" ")[0].split("T")[0]).filter(Boolean))].join(", ") || "Unavailable";
const chemistryText = sample => sample.records.some(record => record.chemistry === "Available") ? "Available" : "";
const biodiversityText = sample => sample.records.some(record => record.biodiversity === "Available") ? "Available" : "";
const ecotoxicologyText = sample => sample.records.some(record => record.ecotoxicology === "Available") ? "Available" : "";
const searchableColumns = new Set(["sample", "campaign", "matrix", "date"]);
const columnDefinitions = [
  { title: "Sample code", key: "sample", text: sample => sample.code || "Unavailable", render: (_, sample) => <Typography.Text strong>{sample.code || "Unavailable"}</Typography.Text> },
  { title: "Sample records", key: "tags", text: recordsText, sortValue: sample => tagsOf(sample).size, render: (_, sample) => recordsText(sample) },
  { title: "Campaign", key: "campaign", text: sample => campaignsOf(sample).map(record => record.campaign).join(" "), render: (_, sample) =>
    <Space direction="vertical" size={0}>{campaignsOf(sample).map(record => <Link key={record.datasetId} to={`/dataset/${encodeURIComponent(record.datasetId)}`}>{record.campaign}</Link>)}</Space> },
  { title: "Matrix", key: "matrix", text: sample => values(sample, "sample_matrix"), render: (_, sample) => (
    <>{values(sample, "sample_matrix")}{values(sample, "sub_matrix", "") && <div><Typography.Text type="secondary">{values(sample, "sub_matrix", "")}</Typography.Text></div>}{commonNames(sample) && <div><Typography.Text type="secondary">{commonNames(sample)}</Typography.Text></div>}</>
  ) },
  { title: "Sampled", key: "date", text: sampledText, render: (_, sample) => sampledText(sample) },
  { title: "Chemistry", key: "chemistry", text: chemistryText, render: (_, sample) => chemistryText(sample) ? <Tag color="blue">Available</Tag> : null },
  { title: "Biodiversity", key: "biodiversity", text: biodiversityText, render: (_, sample) => biodiversityText(sample) ? <Tag color="blue">Available</Tag> : null },
  { title: "Ecotoxicology", key: "ecotoxicology", text: ecotoxicologyText, render: (_, sample) => ecotoxicologyText(sample) ? <Tag color="blue">Available</Tag> : null },
  { title: "Other", key: "other", text: () => "", render: () => null },
];

export default function SampleCatalogue() {
  const [sea, setSea] = useState();
  const [area, setArea] = useState();
  const [year, setYear] = useState();
  const [matrix, setMatrix] = useState();
  const [layer, setLayer] = useState();
  const [keyword, setKeyword] = useState("");
  const [columnFilters, setColumnFilters] = useState({});
  const [mapOpen, setMapOpen] = useState(false);
  const apiURL = import.meta.env.VITE_REACT_APP_ROOT_URL;
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ["sample-catalogue", apiURL],
    queryFn: ({ signal }) => fetchCatalogue(apiURL, signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const samples = useMemo(() => groupSamples(data?.samples || []), [data]);
  const { filtered, facetOptions } = useMemo(() => {
    const selected = { sea, area, year, matrix, layer };
    const keys = Object.keys(facetValues);
    const all = Object.fromEntries(keys.map(key => [key, new Set()]));
    const available = Object.fromEntries(keys.map(key => [key, new Set()]));
    const filtered = [];
    const search = keyword.trim().toLowerCase();
    for (const sample of samples) {
      const matchesColumns = columnDefinitions.every(column =>
        !columnFilters[column.key] || column.text(sample).toLowerCase().includes(columnFilters[column.key].trim().toLowerCase())
      );
      let matchesSample = false;
      for (const { row } of sample.records) {
        const values = Object.fromEntries(keys.map(key => [key, facetValues[key](row)]));
        keys.forEach(key => { if (values[key]) all[key].add(values[key]); });
        if (!matchesColumns || (search && !["sample_code", "sample_tag", "source_sample_code", "sample_description"].some(field =>
          sampleValue(row[field]).toLowerCase().includes(search)
        ))) continue;
        const mismatches = keys.filter(key => selected[key] && values[key] !== selected[key]);
        if (!mismatches.length) matchesSample = true;
        keys.forEach(key => {
          if (values[key] && (mismatches.length === 0 || (mismatches.length === 1 && mismatches[0] === key))) {
            available[key].add(values[key]);
          }
        });
      }
      if (matchesSample) filtered.push(sample);
    }
    const facetOptions = Object.fromEntries(keys.map(key => [key, [...all[key]]
      .sort((a, b) => a.localeCompare(b))
      .map(value => ({ value, label: value, disabled: !available[key].has(value) }))]));
    return { filtered, facetOptions };
  }, [samples, sea, area, year, matrix, layer, keyword, columnFilters]);
  const stationData = useMemo(() => collectStations(filtered), [filtered]);
  const columns = columnDefinitions.map(({ text, sortValue, ...column }) => ({
    ...column,
    sorter: (a, b) => sortValue ? sortValue(a) - sortValue(b) : text(a).localeCompare(text(b), undefined, { numeric: true, sensitivity: "base" }),
    ...(searchableColumns.has(column.key) ? {
    filteredValue: columnFilters[column.key] ? [columnFilters[column.key]] : null,
    filterIcon: filtered => <button type="button" className="sample-column-search" aria-label={`Search ${column.title} column`}><Search size={15} color={filtered ? "#2a6ca3" : undefined} aria-hidden="true" /></button>,
    filterDropdown: ({ selectedKeys, setSelectedKeys, confirm }) => (
      <Space direction="vertical" style={{ padding: 12 }} onKeyDown={event => event.stopPropagation()}>
        <Input.Search
          aria-label={`Search ${column.title}`}
          placeholder={`Search ${column.title.toLowerCase()}`}
          value={selectedKeys[0] || ""}
          onChange={event => setSelectedKeys(event.target.value ? [event.target.value] : [])}
          onSearch={value => { setColumnFilters(current => ({ ...current, [column.key]: value.trim() })); confirm(); }}
          enterButton="Search"
          allowClear
        />
        <Button size="small" onClick={() => { setSelectedKeys([]); setColumnFilters(current => ({ ...current, [column.key]: "" })); confirm(); }}>Reset</Button>
      </Space>
    ),
    } : {}),
  }));
  const reset = () => { setSea(undefined); setArea(undefined); setYear(undefined); setMatrix(undefined); setLayer(undefined); setKeyword(""); setColumnFilters({}); };
  return (
    <ConfigProvider theme={{ token: { fontFamily: "inherit", colorPrimary: "#2a6ca3" } }}>
      <Layout title="Sample catalogue">
        <div className={`dc-page ${config.container} sample-catalogue`}>
          <h1>Sample catalogue</h1>
          <Typography.Paragraph>Explore samples from sampling campaigns across the ONE-BLUE CECsMarineDB.</Typography.Paragraph>
          <Card className="sample-catalogue-filters" title={<Space><FlaskConical size={18} aria-hidden="true" />Filter samples</Space>}>
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12} lg={8}><label htmlFor="sample-sea">Sea</label><Select id="sample-sea" showSearch allowClear placeholder="All seas" value={sea} onChange={setSea} options={facetOptions.sea} optionFilterProp="label" /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="sample-area">Area</label><Select id="sample-area" showSearch allowClear placeholder="Search areas" value={area} onChange={setArea} options={facetOptions.area} /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="sample-year">Sampling year</label><Select id="sample-year" showSearch allowClear placeholder="All years" value={year} onChange={setYear} options={facetOptions.year} /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="sample-matrix">Matrix</label><Select id="sample-matrix" showSearch allowClear placeholder="All matrices" value={matrix} onChange={setMatrix} options={facetOptions.matrix} /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="sample-layer">Layers</label><Select id="sample-layer" showSearch allowClear placeholder="All layers" value={layer} onChange={setLayer} options={facetOptions.layer} /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="sample-keyword">Search samples</label><Input id="sample-keyword" allowClear placeholder="Sample code, tag or description" value={keyword} onChange={event => setKeyword(event.target.value)} /></Col>
              <Col xs={24} lg={6} className="sample-catalogue-reset"><Button icon={<RotateCcw size={16} aria-hidden="true" />} onClick={reset}>Clear filters</Button></Col>
            </Row>
          </Card>
          {isPending && <div className="sample-catalogue-loading"><Spin aria-label="Loading samples" /></div>}
          {isError && <Alert type="error" showIcon message="Unable to load the sample catalogue" description={error.message} action={<Button onClick={() => refetch()}>Retry</Button>} />}
          {data && <>
            {data.failedResults.length > 0 && <Alert type="warning" showIcon message="Some chemistry results could not be loaded" description={<><p>{data.failedResults.join("; ")}</p><Button size="small" onClick={() => refetch()}>Retry</Button></>} />}
            {data.failedBiodiversityResults.length > 0 && <Alert type="warning" showIcon message="Some biodiversity results could not be loaded" description={<><p>{data.failedBiodiversityResults.join("; ")}</p><Button size="small" onClick={() => refetch()}>Retry</Button></>} />}
            {data.failedEcotoxicologyResults.length > 0 && <Alert type="warning" showIcon message="Some ecotoxicology results could not be loaded" description={<><p>{data.failedEcotoxicologyResults.join("; ")}</p><Button size="small" onClick={() => refetch()}>Retry</Button></>} />}
            {data.failedBiotaParameters.length > 0 && <Alert type="warning" showIcon message="Some biota parameters could not be loaded" description={<><p>{data.failedBiotaParameters.join("; ")}</p><Button size="small" onClick={() => refetch()}>Retry</Button></>} />}
            <div className="sample-catalogue-count"><Typography.Text>{filtered.length} {filtered.length === 1 ? "sample" : "samples"} found</Typography.Text>{" — "}<a href="#stations" onClick={event => { event.preventDefault(); setMapOpen(true); }}>{stationData.stations.length} {stationData.stations.length === 1 ? "station" : "stations"}</a></div>
            <Table columns={columns} dataSource={filtered} scroll={{ x: 1300 }} pagination={{ defaultPageSize: 20, showSizeChanger: true }} />
            <StationsMap open={mapOpen} onClose={() => setMapOpen(false)} stationData={stationData} />
          </>}
        </div>
      </Layout>
    </ConfigProvider>
  );
}
