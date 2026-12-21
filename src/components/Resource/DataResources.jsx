import React, { useMemo, useState } from "react";
import { Alert, Button, Card, Dropdown, Empty, Input, message, Modal, Space, Spin, Statistic, Table, Tooltip, Typography } from "antd";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Compass, Download, FlaskConical, Microscope, TestTubes, Germ } from "lucide-react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBacterium } from "@fortawesome/free-solid-svg-icons";
import ResourceTemplate from "./index";
import { MapCanvas, isArcticStation } from "../../templates/sample-catalogue/StationsMap";
import { coordinates } from "../../templates/sample-catalogue/coordinates";
import { fetchMsfdRegions, summarizeMsfdRegions } from "./msfd";
import { biodiversityAnalysisType, biodiversityDescription, biodiversitySummaryGroups, buildBiodiversityMatrix, buildConcentrationMatrix, campaignStatistics, chemicalGroupDownloadLabel, chemicalGroupSummary, compareTableValues, concentrationLimitTooltip, countCompounds, exportCsv, fetchChemicalClassification, formatConcentration, formatTableValue, getResourceFormat, getResourceName, sampleMatrixGroups } from "./summary";
import "./resource.scss";

const displayCount = count => count === null || count === undefined ? "Unavailable" : count;

const fileMenuItem = (file, label, className) => {
  const url = file.data.downloadURL || file.data.accessURL;
  const text = label || file.data.title || file.identifier;
  return { key: `file-${file.identifier}`, className, disabled: !url, label: url ? <a href={url}>{text}</a> : text };
};

const DownloadMenu = ({ files, rows, filename, allLabel, subsets = [], otherFiles = [] }) => {
  const usableFiles = files.filter(file => file.data.downloadURL || file.data.accessURL);
  const all = files.length === 1 && usableFiles.length === 1
    ? { key: "all", className: "campaign-download-parent", label: <a href={usableFiles[0].data.downloadURL || usableFiles[0].data.accessURL}>{allLabel}</a> }
    : { key: "all", className: "campaign-download-parent", label: allLabel, disabled: !rows };
  const names = { "Chemical compounds": "Compounds analysed", "Analytical methods": "Analytical Methods", "Biodiversity summaries": "Biodiversity summary results" };
  const items = [
    all,
    ...subsets.map((subset, index) => ({ key: `subset-${index}`, className: "campaign-download-subset", label: subset.label })),
    ...(files.length > 1 ? files.map(file => fileMenuItem(file, null, "campaign-download-subset")) : []),
    ...(otherFiles.length ? [{ type: "divider" }] : []),
    ...otherFiles.map(file => {
      const type = getResourceName(file);
      const sameType = otherFiles.filter(other => getResourceName(other) === type);
      const label = names[type] || file.data.title || file.identifier;
      return fileMenuItem(file, sameType.length > 1 ? `${label} (${sameType.indexOf(file) + 1})` : label);
    }),
  ];
  const download = ({ key }) => {
    if (key !== "all" && !key.startsWith("subset-")) return;
    if (key === "all" && files.length === 1 && usableFiles.length === 1) return;
    const subset = key === "all" ? { label: "all results", filename, rows } : subsets[Number(key.slice(7))];
    try {
      const url = URL.createObjectURL(new Blob([exportCsv(subset.rows)], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${subset.filename}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      message.error(`Unable to download ${subset.label}: ${error.message}`);
    }
  };
  return (
    <Dropdown overlayClassName="campaign-download-menu" menu={{ items, onClick: download }} trigger={["click"]} disabled={!usableFiles.length && !rows && !subsets.length && !otherFiles.some(file => file.data.downloadURL || file.data.accessURL)}>
      <Button block type="primary" icon={<Download size={16} aria-hidden="true" />}>Download <ChevronDown size={14} aria-hidden="true" /></Button>
    </Dropdown>
  );
};

const textFilter = (label, placeholder) => ({
  filterDropdown: ({ selectedKeys, setSelectedKeys, confirm, clearFilters }) => (
    <Space direction="vertical" style={{ padding: 12 }} onKeyDown={event => event.stopPropagation()}>
      <Input.Search
        aria-label={label}
        placeholder={placeholder}
        value={selectedKeys[0] || ""}
        onChange={event => setSelectedKeys(event.target.value ? [event.target.value] : [])}
        onSearch={() => confirm()}
        enterButton="Search"
        allowClear
      />
      <Button size="small" onClick={() => { clearFilters(); confirm(); }}>Reset</Button>
    </Space>
  ),
});

const LoadError = ({ group }) => group.error && (
  <Alert
    type="error"
    showIcon
    message={`Unable to load ${group.name.toLowerCase()}`}
    description={group.error.message}
    action={<Button size="small" onClick={group.retry}>Retry</Button>}
  />
);

export const CampaignOverview = ({ groups }) => {
  const samples = groups[0];
  const [tileError, setTileError] = useState(false);
  const { standard, arctic, missing } = useMemo(() => {
    const locations = new Map();
    let missing = 0;
    for (const row of samples.rows || []) {
      const point = coordinates(row);
      if (!point) {
        missing++;
        continue;
      }
      const key = JSON.stringify(point);
      locations.set(key, { key, point });
    }
    const stations = [...locations.values()];
    return { standard: stations.filter(station => !isArcticStation(station)), arctic: stations.filter(isArcticStation), missing };
  }, [samples.rows]);
  return (
    <Card title="Campaign overview" size="small" className="campaign-overview">
      {samples.loading && <Spin size="small" aria-label="Loading sample locations" />}
      <LoadError group={samples} />
      {!samples.loading && !samples.error && !samples.rows && <Typography.Text type="secondary">Sample file not available.</Typography.Text>}
      {samples.rows && <>
        {standard.length > 0 && <MapCanvas stations={standard} onTileError={setTileError} interactive={false} className="campaign-overview-map" />}
        {arctic.length > 0 && <MapCanvas stations={arctic} onTileError={setTileError} interactive={false} arctic className="campaign-overview-map" />}
        {!standard.length && !arctic.length && <Typography.Text type="secondary">No usable sample coordinates available.</Typography.Text>}
        {missing > 0 && <Typography.Paragraph type="secondary">{missing} sample {missing === 1 ? "record has" : "records have"} no usable coordinates and {missing === 1 ? "is" : "are"} not mapped.</Typography.Paragraph>}
        {tileError && <Alert type="warning" message="Some map tiles could not be loaded." />}
      </>}
    </Card>
  );
};

const ResultsTable = ({ rows }) => {
  const matrix = useMemo(() => buildConcentrationMatrix(rows), [rows]);
  const columns = [
    {
      title: "norman_substance_name",
      dataIndex: "compound",
      key: "compound",
      fixed: "left",
      width: 220,
      sorter: (a, b) => a.compound.localeCompare(b.compound),
      ...textFilter("Search substances", "Substance name or ID"),
      onFilter: (query, row) => `${row.compound} ${row.identifier || ""}`.toLowerCase().includes(String(query).trim().toLowerCase()),
      render: (name, row) => <><Typography.Text strong>{name}</Typography.Text><br /><Typography.Text type="secondary">{row.identifier}</Typography.Text></>,
    },
    ...matrix.tags.map(tag => ({
      title: tag,
      key: tag,
      width: 200,
      render: (_, row) => {
        const values = (row.cells.get(tag) || []).map(entry => ({
          concentration: formatConcentration(entry),
          tooltip: concentrationLimitTooltip(entry),
        })).filter(entry => entry.concentration !== "-");
        if (!values.length) return <Typography.Text type="secondary">-</Typography.Text>;
        return <Space direction="vertical" size="small">{values.map(({ concentration, tooltip }, index) => (
          <div key={index}>
            {tooltip
              ? <Tooltip title={tooltip} trigger={["hover", "focus"]}><span tabIndex={0}>{concentration}</span></Tooltip>
              : concentration}
          </div>
        ))}</Space>;
      },
    })),
  ];
  return (
    <>
      <Typography.Paragraph type="secondary">
        Only detected concentrations are shown. Multiple results are listed separately.
        A dash indicates a missing or unavailable detected concentration, not zero.
      </Typography.Paragraph>
      {matrix.incomplete > 0 && <Alert type="warning" showIcon message={`${matrix.incomplete} results could not be placed because a compound identifier or sample tag is missing.`} />}
      <Table
        size="small"
        bordered
        columns={columns}
        dataSource={matrix.rows}
        pagination={{ defaultPageSize: 20, showSizeChanger: true }}
        scroll={{ x: 220 + matrix.tags.length * 200, y: 500 }}
      />
    </>
  );
};

const RecordsTable = ({ rows, hideSourceSampleCode }) => {
  const columns = useMemo(() => [...new Set(rows.flatMap(row => Object.keys(row)))].filter(key => !hideSourceSampleCode || key !== "source_sample_code").map(key => ({
    title: key,
    dataIndex: ["record", key],
    key,
    width: 180,
    render: formatTableValue,
    sorter: (a, b) => compareTableValues(a.record[key], b.record[key]),
    ...textFilter(`Search ${key}`, `Search ${key}`),
    onFilter: (query, row) => {
      const search = String(query).trim().toLowerCase();
      const raw = row.record[key];
      return String(raw ?? "").toLowerCase().includes(search) || formatTableValue(raw).toLowerCase().includes(search);
    },
  })), [rows, hideSourceSampleCode]);
  const records = useMemo(() => rows.map((record, key) => ({ key, record })), [rows]);
  return <Table size="small" bordered columns={columns} dataSource={records} pagination={{ defaultPageSize: 20, showSizeChanger: true }} scroll={{ x: columns.length * 180, y: 500 }} />;
};

const biodiversityMetrics = [
  ["nucleic_acid_concentration", "Nucleic acid concentration"],
  ["read_count", "Reads"],
  ["observed_asv_richness", "ASV richness"],
  ["goods_coverage", "Good's coverage"],
];

const BiodiversityTable = ({ group, summary }) => {
  const matrix = useMemo(() => buildBiodiversityMatrix(group.rows || []), [group.rows]);
  const summaries = useMemo(() => biodiversitySummaryGroups(summary.rows || []), [summary.rows]);
  const columns = [
    { title: "Species", dataIndex: "species", key: "species", fixed: "left", width: 220 },
    ...matrix.tags.map(tag => ({
      title: <div><strong>{tag}</strong>{biodiversityMetrics.map(([key, label]) => (
        <div className="biodiversity-header-metric" key={key}>{label}: {[...(matrix.samples.get(tag).get(key) || [])].join("; ") || "Unavailable"}</div>
      ))}</div>,
      key: tag,
      width: 240,
      render: (_, row) => (row.cells.get(tag) || []).join("; ") || "-",
    })),
  ];
  return <>
    {summary.loading && <Spin size="small" aria-label="Loading biodiversity summaries" />}
    <LoadError group={summary} />
    {summary.rows && (summaries.length ? <div className="biodiversity-summary-groups">
      {summaries.map(item => (
        <div className="biodiversity-summary-group" key={item.key}>
          <Typography.Text strong>{item.label}{item.analysis ? ` (${item.analysis})` : ""}</Typography.Text>
          {item.definition && <Typography.Paragraph type="secondary">{item.definition}</Typography.Paragraph>}
          {[["observed_asv_richness", "Observed ASV richness"], ["shannon_index", "Shannon index"]].map(([key, label]) => (
            <Typography.Paragraph key={key}><strong>{label}</strong> (min / median / max): {["minimum", "median", "maximum"].map(stat =>
              [...(item.statistics.get(`${key}:${stat}`) || [])].join("; ") || "Unavailable"
            ).join(" / ")}</Typography.Paragraph>
          ))}
        </div>
      ))}
    </div> : <Typography.Paragraph type="secondary">Biodiversity summary statistics unavailable.</Typography.Paragraph>)}
    {!summary.files.length && <Typography.Paragraph type="secondary">Biodiversity summary file not available.</Typography.Paragraph>}
    {group.loading && <Spin size="small" aria-label="Loading biodiversity results" />}
    <LoadError group={group} />
    {!group.rows && !group.loading && !group.error && <Typography.Paragraph type="secondary">Biodiversity results file not available.</Typography.Paragraph>}
    {group.rows && <>
    {matrix.incomplete > 0 && <Alert type="warning" showIcon message={`${matrix.incomplete} measurements could not be placed because a species or sample tag is missing.`} />}
    <Table size="small" bordered columns={columns} dataSource={matrix.rows} pagination={{ defaultPageSize: 20, showSizeChanger: true }} scroll={{ x: 220 + matrix.tags.length * 240, y: 500 }} />
    </>}
  </>;
};

const BiodiversityCard = ({ group, summary, onExplore }) => {
  const files = [...group.files, ...summary.files];
  const { counts, samples } = biodiversityDescription(group.rows, summary.rows);
  const total = counts?.reduce((sum, entry) => sum + entry.count, 0);
  const subsets = (counts || []).map(({ type }) => ({
    label: `${type[0].toUpperCase()}${type.slice(1)}`,
    filename: `biodiversity-${type.replace(/[^a-z0-9]+/gi, "-")}`,
    rows: group.rows.filter(row => biodiversityAnalysisType(row) === type),
  }));
  return (
    <Card title={<h2><Germ size={16} aria-hidden="true" /> Biodiversity</h2>} size="small" className={`campaign-resource-card campaign-biodiversity${files.length ? "" : " campaign-coming-soon"}`}>
      <div className="campaign-card-summary">
        {(group.loading || summary.loading) && <Spin size="small" aria-label="Loading biodiversity" />}
        <LoadError group={group} />
        <LoadError group={summary} />
        {(group.rows || summary.rows) && <Typography.Paragraph>
          {counts ? counts.length ? counts.map(({ type, count }, index) => (
            <React.Fragment key={type}>
              {index > 0 && (index === counts.length - 1 ? " and " : ", ")}
              <strong>{count.toLocaleString()}</strong> {type}
            </React.Fragment>
          )) : <><strong>0</strong> biodiversity</> : "Biodiversity"} analysis {total === 1 ? "result" : "results"}{samples ? ` for ${samples} samples` : ""}.
        </Typography.Paragraph>}
      </div>
      <Space direction="vertical" className="campaign-card-actions">
        <Button block className="campaign-explore" icon={<Compass size={16} aria-hidden="true" />} disabled={!group.rows && !summary.rows} onClick={onExplore}>Explore</Button>
        <DownloadMenu files={group.files} rows={group.rows} filename="biodiversity-results" allLabel="All results" subsets={subsets} otherFiles={summary.files} />
      </Space>
    </Card>
  );
};

const DataResources = ({ resources, groups }) => {
  const [exploring, setExploring] = useState(null);
  const selected = groups.find(group => group.name === exploring);
  const samples = groups[0];
  const results = groups[3];
  const biodiversity = groups.find(group => group.name === "Biodiversity");
  const biodiversitySummary = groups.find(group => group.name === "Biodiversity summaries");
  const msfd = useQuery({
    queryKey: ["msfd-regions"],
    queryFn: ({ signal }) => fetchMsfdRegions(signal),
    enabled: Boolean(samples.rows?.some(row => coordinates(row))),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const geography = useMemo(() => samples.rows && msfd.data ? summarizeMsfdRegions(samples.rows, msfd.data) : null, [samples.rows, msfd.data]);
  const classification = useQuery({
    queryKey: ["chemical-classification"],
    queryFn: ({ signal }) => fetchChemicalClassification(signal),
    enabled: results.files.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const chemicalGroups = useMemo(() => results.rows && classification.data ? chemicalGroupSummary(results.rows, classification.data) : null, [results.rows, classification.data]);
  const otherResources = resources.filter(resource =>
    getResourceFormat(resource) !== "csv" || !groups.some(group => group.name === getResourceName(resource))
  );
  return (
    <>
      <div className="campaign-resource-grid">
        {[samples, results].map(group => {
          const isSamples = group === samples;
          const statistics = isSamples ? campaignStatistics(group.name, group.rows, samples.rows) : [];
          const compounds = group.rows ? countCompounds(group.rows) : null;
          return (
            <Card key={group.name} title={<h2>{isSamples ? <TestTubes aria-hidden="true" /> : <Microscope aria-hidden="true" />}{isSamples ? "Samples" : "Chemical analysis"}</h2>} size="small" className={`campaign-resource-card ${isSamples ? "campaign-samples" : "campaign-chemistry"}`}>
              <div className="campaign-card-summary">
                {group.loading ? <Spin size="small" aria-label={`Loading ${group.name}`} /> : group.rows ? (
                  isSamples ? statistics.map(statistic => (
                    <Statistic key={statistic.label} title={statistic.label} value={displayCount(statistic.count)} />
                  )) : <Typography.Paragraph><strong>{group.rows.length.toLocaleString()}</strong> chemical analysis {group.rows.length === 1 ? "result" : "results"} across <strong>{displayCount(compounds)}</strong> {compounds === 1 ? "substance" : "substances"}{chemicalGroups?.groups.size > 0 && <> and <strong>{chemicalGroups.groups.size}</strong> chemical {chemicalGroups.groups.size === 1 ? "group" : "groups"}</>}</Typography.Paragraph>
                ) : <Typography.Text type="secondary">{group.files.length ? "Summary unavailable" : "File not available"}</Typography.Text>}
                <LoadError group={group} />
                {isSamples && msfd.isFetching && <Spin size="small" aria-label="Loading MSFD regions" />}
                {isSamples && msfd.isError && <Alert type="error" showIcon message="Unable to load MSFD regions" description={msfd.error.message} action={<Button size="small" onClick={() => msfd.refetch()}>Retry</Button>} />}
                {isSamples && geography?.regions.length > 0 && <div>
                  <Statistic title="MSFD regions" value={geography.regions.join("; ")} />
                </div>}
                
                {!isSamples && classification.isFetching && <Spin size="small" aria-label="Loading chemical classification" />}
                {!isSamples && classification.isError && <Alert type="error" showIcon message="Unable to load chemical classification" description={classification.error.message} action={<Button size="small" onClick={() => classification.refetch()}>Retry</Button>} />}
                {!isSamples && chemicalGroups?.unidentified > 0 && <Typography.Paragraph type="secondary">{chemicalGroups.unidentified} {chemicalGroups.unidentified === 1 ? "record has" : "records have"} no substance identity.</Typography.Paragraph>}
                {isSamples && statistics.some(statistic => statistic.count === null) && <Typography.Text style={{ fontSize: "10px" }} type="secondary">Some counts are unavailable because required values are missing.</Typography.Text>}
              </div>
              <Space direction={isSamples ? "horizontal" : "vertical"} className="campaign-card-actions">
                <Button block className="campaign-explore" icon={<Compass size={16} aria-hidden="true" />} disabled={!group.rows} onClick={() => setExploring(group.name)}>Explore</Button>
                <DownloadMenu files={group.files} rows={group.rows} filename={isSamples ? "samples" : "chemical-results"} allLabel={isSamples ? "All Samples" : "Results for all chemicals"} subsets={isSamples ? sampleMatrixGroups(group.rows).map(({ label, rows }) => ({
                  label, filename: `samples-${label.replace(/[^a-z0-9]+/gi, "-")}`, rows,
                })) : !chemicalGroups ? [] : [
                  ...[...chemicalGroups.groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, rows]) => ({ label: chemicalGroupDownloadLabel(name), filename: `chemical-results-${name.replace(/[^a-z0-9]+/gi, "-")}`, rows })),
                  ...(chemicalGroups.unmatchedRows.length ? [{ label: "Results for other chemicals", filename: "chemical-results-other", rows: chemicalGroups.unmatchedRows }] : []),
                ]} otherFiles={isSamples ? [] : [...groups[1].files, ...groups[2].files]} />
              </Space>
            </Card>
          );
        })}
        <BiodiversityCard group={biodiversity} summary={biodiversitySummary} onExplore={() => setExploring(biodiversity.name)} />
          <Card title={<h2><FlaskConical aria-hidden="true" />Ecotoxicology</h2>} size="small" className="campaign-resource-card campaign-coming-soon">
            <Space direction="vertical" className="campaign-card-actions">
              <Button block disabled icon={<Compass size={16} aria-hidden="true" />}>Explore</Button>
              <Button block disabled icon={<Download size={16} aria-hidden="true" />}>Download</Button>
            </Space>
          </Card>
      </div>
      <Modal title={exploring} open={Boolean(selected)} onCancel={() => setExploring(null)} footer={null} width="95vw" destroyOnHidden>
        {selected?.name === "Biodiversity" ? <BiodiversityTable group={biodiversity} summary={biodiversitySummary} /> : selected?.rows ? selected.name === "Analytical results" ? <ResultsTable rows={selected.rows} /> : <RecordsTable rows={selected.rows} hideSourceSampleCode={selected.name === "Samples"} /> : <Empty />}
      </Modal>
      {otherResources.map(resource => <ResourceTemplate key={resource.identifier} resource={resource} />)}
    </>
  );
};

export default DataResources;
