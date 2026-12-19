import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Modal, Select, Typography } from "antd";
import L from "leaflet";
import "proj4leaflet";
import "leaflet/dist/leaflet.css";
import { coordinates } from "./coordinates";
import { sampleValue, seaName } from "./catalogue";

export function collectStations(samples) {
  const stations = new Map();
  let missing = 0;
  for (const sample of samples) {
    let hasLocation = false;
    for (const record of sample.records) {
      const point = coordinates(record.row);
      if (!point) continue;
      hasLocation = true;
      const name = sampleValue(record.row.station_id) || sampleValue(record.row.station_label) || "Unnamed station";
      const key = JSON.stringify([record.datasetId, name, ...point]);
      if (!stations.has(key)) stations.set(key, { key, name, point, campaign: record.campaign, seas: new Set(), samples: new Map() });
      const station = stations.get(key);
      const sea = seaName(record.row.name_of_sea);
      if (sea) station.seas.add(sea);
      station.samples.set(sample.key, sample.code || "Sample code unavailable");
    }
    if (!hasLocation) missing++;
  }
  return { stations: [...stations.values()], missing };
}

export const isArcticStation = station => station.point[0] >= 66.5;

const arcticProjection = new L.Proj.CRS(
  "EPSG:3413",
  "+proj=stere +lat_0=90 +lat_ts=70 +lon_0=-45 +datum=WGS84 +units=m +no_defs",
  {
    origin: [-4194304, 4194304],
    resolutions: [8192, 4096, 2048, 1024, 512],
    bounds: L.bounds([-4194304, -4194304], [4194304, 4194304]),
  },
);

export function MapCanvas({ stations, onSelect, selected, onTileError, arctic, interactive = true, className = "sample-stations-map" }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  useEffect(() => {
    const map = L.map(container.current, {
      ...(arctic ? { crs: arcticProjection, minZoom: 0, maxZoom: 4 } : {}),
      ...(interactive ? {} : {
        dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false,
        boxZoom: false, keyboard: false, zoomControl: false,
      }),
    });
    mapRef.current = map;
    const url = `https://gibs.earthdata.nasa.gov/wmts/${arctic ? "epsg3413" : "epsg3857"}/best/BlueMarble_ShadedRelief_Bathymetry/default/${arctic ? "500m" : "GoogleMapsCompatible_Level8"}/{z}/{y}/{x}.jpeg`;
    const options = arctic
      ? { tileSize: 512, maxZoom: 4, noWrap: true, attribution: '<a href="https://earthdata.nasa.gov/gibs">NASA GIBS</a>' }
      : { maxZoom: 8, attribution: '<a href="https://earthdata.nasa.gov/gibs">NASA GIBS</a>' };
    L.tileLayer(url, options).on("tileerror", () => onTileError(true)).addTo(map);
    for (const station of stations) {
      const marker = L.circleMarker(station.point, { radius: interactive ? 7 : 3, weight: interactive ? 3 : 1, color: "#2a6ca3", fillOpacity: 0.8, interactive }).addTo(map);
      if (interactive) {
        const tooltip = document.createElement("span");
        tooltip.textContent = `${station.campaign} — ${[...station.seas].join(", ") || "Sea unavailable"}`;
        marker.bindTooltip(tooltip).on("click", () => onSelect(station));
      }
    }
    if (arctic) map.setView([90, -45], 0);
    else if (stations.length === 1) map.setView(stations[0].point, 8);
    else if (stations.length > 1) map.fitBounds(stations.map(station => station.point), { padding: [20, 20], maxZoom: 10 });
    else map.setView([30, 0], 2);
    const timer = setTimeout(() => map.invalidateSize(), 100);
    return () => { clearTimeout(timer); map.remove(); mapRef.current = null; };
  }, [stations, onSelect, onTileError, arctic, interactive]);
  useEffect(() => {
    if (selected && stations.some(station => station.key === selected.key) && mapRef.current) {
      mapRef.current.setView(selected.point, arctic ? 3 : 8);
    }
  }, [selected, stations, arctic]);
  return <div ref={container} className={className} aria-label={arctic ? "Arctic station map" : "Standard station map"} />;
}

export default function StationsMap({ open, onClose, stationData }) {
  const [selected, setSelected] = useState(null);
  const [tileError, setTileError] = useState(false);
  const { stations, missing } = stationData;
  const arcticStations = useMemo(() => stations.filter(isArcticStation), [stations]);
  const standardStations = useMemo(() => stations.filter(station => !isArcticStation(station)), [stations]);
  return (
    <Modal title="Explore stations" open={open} onCancel={onClose} footer={null} width={1000} destroyOnHidden afterOpenChange={visible => { if (!visible) { setSelected(null); setTileError(false); } }}>
      <Typography.Paragraph>{stations.length} stations in the filtered samples. Select a marker for details.</Typography.Paragraph>
      {missing > 0 && <Alert type="info" message={`${missing} samples have no usable station coordinates and are not mapped.`} />}
      {tileError && <Alert type="warning" message="Some map tiles could not be loaded. Station coordinates remain available below." />}
      <div className="sample-stations-maps">
        <section>
          <Typography.Title level={5}>Other stations</Typography.Title>
          {open && <MapCanvas stations={standardStations} onSelect={setSelected} selected={selected} onTileError={setTileError} />}
          {!standardStations.length && <Typography.Text type="secondary">No other stations in the filtered samples.</Typography.Text>}
        </section>
        {arcticStations.length > 0 && <section>
          <Typography.Title level={5}>Arctic stations</Typography.Title>
          {open && <MapCanvas stations={arcticStations} onSelect={setSelected} selected={selected} onTileError={setTileError} arctic />}
        </section>}
      </div>
      <Select
        aria-label="Select station"
        showSearch
        allowClear
        placeholder="Search stations"
        style={{ width: "100%" }}
        optionFilterProp="label"
        value={selected?.key}
        onChange={key => setSelected(stations.find(station => station.key === key) || null)}
        options={stations.map(station => ({ value: station.key, label: `${station.name} — ${station.campaign} (${station.point.join(", ")})` }))}
      />
      {selected && <>
        <Typography.Paragraph><strong>{selected.name}</strong> — {selected.campaign}; {selected.samples.size} {selected.samples.size === 1 ? "sample" : "samples"}; {selected.point.join(", ")}</Typography.Paragraph>
        <details><summary>View sample codes</summary><ul>{[...selected.samples].map(([key, code]) => <li key={key}>{code}</li>)}</ul></details>
      </>}
    </Modal>
  );
}
