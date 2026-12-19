import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, ConfigProvider, Empty, Spin, Tag, Typography } from "antd";
import Layout from "../../components/Layout";
import config from "../../assets/config";
import "./data-dictionaries.scss";

async function fetchDictionaries(apiURL, signal) {
  const response = await fetch(`${apiURL}/metastore/schemas/data-dictionary/items`, { signal });
  if (!response.ok) throw new Error(`Dictionary request failed (${response.status}).`);
  const items = await response.json();
  if (!Array.isArray(items) || items.some(item => !item?.identifier || !item.data?.title || !Array.isArray(item.data.fields))) {
    throw new Error("The data dictionaries response is invalid.");
  }
  return items;
}

function displayValue(value) {
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function DataDictionaries() {
  const [selectedId, setSelectedId] = useState();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ["data-dictionaries", import.meta.env.VITE_REACT_APP_ROOT_URL],
    queryFn: ({ signal }) => fetchDictionaries(import.meta.env.VITE_REACT_APP_ROOT_URL, signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const selected = data?.find(item => item.identifier === selectedId) || data?.[0];
  return (
    <ConfigProvider theme={{ token: { fontFamily: "inherit", colorPrimary: "#2a6ca3" } }}>
      <Layout title="Data dictionaries">
        <div className={`dc-page ${config.container} data-dictionaries`}>
          <h1>Data dictionaries</h1>
          <Typography.Paragraph>Explore the published data dictionaries and the fields used to describe ONE-BLUE data.</Typography.Paragraph>
          {isPending && <div className="dictionary-loading"><Spin aria-label="Loading data dictionaries" /></div>}
          {isError && <Alert type="error" showIcon message="Unable to load data dictionaries" description={error.message} action={<Button onClick={() => refetch()}>Retry</Button>} />}
          {data && !data.length && <Empty description="No data dictionaries are published." />}
          {selected && <div className="dictionary-layout">
            <nav className="dictionary-navigation" aria-label="Data dictionaries">
              {data.map(item => <button key={item.identifier} type="button" aria-current={item.identifier === selected.identifier ? "true" : undefined} onClick={() => setSelectedId(item.identifier)}>{item.data.title}</button>)}
            </nav>
            <section className="dictionary-content" aria-labelledby="dictionary-title">
              <h2 id="dictionary-title">{selected.data.title}</h2>
              {selected.data.description && <Typography.Paragraph>{selected.data.description}</Typography.Paragraph>}
              {!selected.data.fields.length && <Empty description="No fields are published for this dictionary." />}
              {selected.data.fields.map((field, index) => <article className="dictionary-field" key={`${field.name}-${index}`}>
                <div className="dictionary-field-heading">
                  <div><code>{field.name || "Unnamed field"}</code>{field.type && <Typography.Text type="secondary"> {field.type}</Typography.Text>}</div>
                  {field.constraints?.required === true && <Tag color="orange">Required</Tag>}
                </div>
                {field.title && <Typography.Text strong>{field.title}</Typography.Text>}
                {field.description && <Typography.Paragraph>{field.description}</Typography.Paragraph>}
                <div className="dictionary-constraints">
                  {field.format && field.format !== "default" && <Tag>Format: {field.format}</Tag>}
                  {field.format_other && field.format_other !== field.format && <Tag>Format: {field.format_other}</Tag>}
                  {field.constraints && Object.entries(field.constraints).filter(([key]) => key !== "required").map(([key, value]) => <Tag key={key}>{key}: {Array.isArray(value) ? value.map(displayValue).join(", ") : displayValue(value)}</Tag>)}
                </div>
              </article>)}
            </section>
          </div>}
        </div>
      </Layout>
    </ConfigProvider>
  );
}
