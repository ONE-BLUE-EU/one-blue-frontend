import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Col, ConfigProvider, Input, Row, Select, Space, Spin, Table, Typography } from "antd";
import { RotateCcw, Search } from "lucide-react";
import { Link } from "react-router-dom";
import Layout from "../../components/Layout";
import { compareTableValues } from "../../components/Resource/summary";
import config from "../../assets/config";
import { displayResultValue, fetchResultsCatalogue } from "./catalogue";
import "./results-catalogue.scss";

const display = value => value === null || value === undefined || /^unavailable$/i.test(String(value).trim()) ? "" : String(value);

const columns = [
  { title: "Result type", dataIndex: "type", key: "type" },
  { title: "Endpoint or measurement", key: "measurement", render: (_, result) => <>{display(result.measurement)}{display(result.statistic) && <div><Typography.Text type="secondary">Statistic: {result.statistic}</Typography.Text></div>}</> },
  { title: "Subject", dataIndex: "subject", key: "subject", render: display },
  { title: "Value", dataIndex: "value", key: "value", render: displayResultValue },
  { title: "Unit", dataIndex: "unit", key: "unit", render: display },
  { title: "Sample or group", dataIndex: "sample", key: "sample", render: (sample, result) => <>{display(result.sampleCode) && <div><Typography.Text type="secondary" className="results-sample-code">{result.sampleCode}</Typography.Text></div>}{display(sample)}</> },
  { title: "Analysis", dataIndex: "analysis", key: "analysis", render: display },
  { title: "Campaign / dataset", key: "dataset", render: (_, result) => <Link to={`/dataset/${encodeURIComponent(result.datasetId)}`}>{result.dataset}</Link> },
];

export default function ResultsCatalogue() {
  const [sea, setSea] = useState();
  const [area, setArea] = useState();
  const [campaign, setCampaign] = useState();
  const [type, setType] = useState();
  const [keyword, setKeyword] = useState("");
  const apiURL = import.meta.env.VITE_REACT_APP_ROOT_URL;
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ["results-catalogue", apiURL],
    queryFn: ({ signal }) => fetchResultsCatalogue(apiURL, signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const { filtered, facets } = useMemo(() => {
    const search = keyword.trim().toLowerCase();
    const selected = { sea, area, campaign, type };
    const keys = Object.keys(selected);
    const all = Object.fromEntries(keys.map(key => [key, new Map()]));
    const available = Object.fromEntries(keys.map(key => [key, new Set()]));
    const filtered = [];
    for (const result of data?.results || []) {
      const matchesSearch = !search || [result.dataset, result.type, result.measurement, result.subject, result.analysis, result.sampleCode, displayResultValue(result.value), ...Object.values(result.row)]
        .some(value => String(value ?? "").toLowerCase().includes(search));
      let matches = false;
      for (const location of result.locations?.length ? result.locations : [{}]) {
        const values = { sea: location.sea, area: location.area, campaign: result.datasetId, type: result.type };
        keys.forEach(key => { if (values[key]) all[key].set(values[key], key === "campaign" ? result.dataset : values[key]); });
        if (!matchesSearch) continue;
        const mismatches = keys.filter(key => selected[key] && values[key] !== selected[key]);
        if (!mismatches.length) matches = true;
        keys.forEach(key => {
          if (values[key] && (!mismatches.length || (mismatches.length === 1 && mismatches[0] === key))) available[key].add(values[key]);
        });
      }
      if (matches) filtered.push(result);
    }
    const facets = Object.fromEntries(keys.map(key => [key, [...all[key]]
      .map(([value, label]) => ({ value, label, disabled: !available[key].has(value) }))
      .sort((a, b) => a.label.localeCompare(b.label))]));
    return { filtered, facets };
  }, [data, sea, area, campaign, type, keyword]);
  return (
    <ConfigProvider theme={{ token: { fontFamily: "inherit", colorPrimary: "#2a6ca3" } }}>
      <Layout title="Result catalogue">
        <div className={`dc-page ${config.container} results-catalogue`}>
          <h1>Result catalogue</h1>
          <Typography.Paragraph>Explore published chemistry, biodiversity and ecotoxicology result files across ONE-BLUE datasets.</Typography.Paragraph>
          <Card className="results-catalogue-filters" title={<Space><Search size={18} aria-hidden="true" />Filter results</Space>}>
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12} lg={8}><label htmlFor="results-sea">Sea</label><Select id="results-sea" showSearch allowClear placeholder="All seas" value={sea} onChange={setSea} options={facets.sea} optionFilterProp="label" /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="results-area">Area</label><Select id="results-area" showSearch allowClear placeholder="Search areas" value={area} onChange={setArea} options={facets.area} optionFilterProp="label" /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="results-campaign">Campaign</label><Select id="results-campaign" showSearch allowClear placeholder="All campaigns" value={campaign} onChange={setCampaign} options={facets.campaign} optionFilterProp="label" /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="results-type">Result type</label><Select id="results-type" allowClear placeholder="All result types" value={type} onChange={setType} options={facets.type} /></Col>
              <Col xs={24} sm={12} lg={8}><label htmlFor="results-keyword">Search results</label><Input id="results-keyword" allowClear placeholder="Endpoint, subject, sample or analysis" value={keyword} onChange={event => setKeyword(event.target.value)} /></Col>
              <Col xs={24} lg={6} className="results-catalogue-reset"><Button icon={<RotateCcw size={16} aria-hidden="true" />} onClick={() => { setSea(undefined); setArea(undefined); setCampaign(undefined); setType(undefined); setKeyword(""); }}>Clear filters</Button></Col>
            </Row>
          </Card>
          {isPending && <div className="results-catalogue-loading"><Spin aria-label="Loading results" /></div>}
          {isError && <Alert type="error" showIcon message="Unable to load the result catalogue" description={error.message} action={<Button onClick={() => refetch()}>Retry</Button>} />}
          {data && <>
            {data.failures.length > 0 && <Alert type="warning" showIcon message="Some result files could not be loaded; the catalogue is incomplete" description={<><p>{data.failures.join("; ")}</p><Button size="small" onClick={() => refetch()}>Retry</Button></>} />}
            {data.sampleFailures.length > 0 && <Alert type="warning" showIcon message="Some sample information could not be loaded" description={<><p>{data.sampleFailures.join("; ")}</p><Button size="small" onClick={() => refetch()}>Retry</Button></>} />}
            <div className="results-catalogue-count">{filtered.length.toLocaleString()} {filtered.length === 1 ? "result" : "results"} found</div>
            <Table
              columns={columns.map(column => ({ ...column, sorter: (a, b) => compareTableValues(a[column.key], b[column.key]) }))}
              dataSource={filtered}
              scroll={{ x: 1500 }}
              pagination={{ defaultPageSize: 20, showSizeChanger: true }}
              expandable={{
                expandedRowRender: result => <div className="results-catalogue-details">
                  <Typography.Text strong>Source record</Typography.Text>
                  {(result.resource.data?.downloadURL || result.resource.data?.accessURL) && <> — <a href={result.resource.data.downloadURL || result.resource.data.accessURL}>Download source file</a></>}
                  <dl>{Object.entries(result.row).map(([field, value]) => <React.Fragment key={field}><dt>{field}</dt><dd>{["concentration", "measurement_value", "effect_value_ug_l", "limit_of_detection", "limit_of_quantification", "uncertainty_%", "purity_percent", "ph"].includes(field) ? displayResultValue(value) : display(value)}</dd></React.Fragment>)}</dl>
                </div>,
              }}
            />
          </>}
        </div>
      </Layout>
    </ConfigProvider>
  );
}
