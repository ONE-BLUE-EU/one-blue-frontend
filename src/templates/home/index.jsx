import React from "react";
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Database, FlaskConical, Map, Microscope, TestTubes } from "lucide-react";
import { Link } from "react-router-dom";
import Layout from '../../components/Layout';
import FeaturedDatasets from '../../components/FeaturedDatasets';
import { fetchCampaigns } from "../sample-catalogue/catalogue";
import { fetchResultCount, fetchSampleCount } from "./statistics";
import copy from "../../assets/copy.json";
import config from "../../assets/config";
import oceanImage from "../../theme/images/one-blue-bck.jpg";
import "./home.scss";

const Home = () => {
  const apiURL = import.meta.env.VITE_REACT_APP_ROOT_URL;
  const campaigns = useQuery({
    queryKey: ["home-campaigns", apiURL],
    queryFn: ({ signal }) => fetchCampaigns(apiURL, signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const samples = useQuery({
    queryKey: ["home-sample-count", apiURL, campaigns.data],
    queryFn: ({ signal }) => fetchSampleCount(apiURL, campaigns.data, signal),
    enabled: !!campaigns.data,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const results = useQuery({
    queryKey: ["home-result-count", apiURL],
    queryFn: ({ signal }) => fetchResultCount(apiURL, signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const datasets = useQuery({
    queryKey: ['datasets'],
    queryFn: () => {
      return fetch(`${import.meta.env.VITE_REACT_APP_ROOT_URL}/metastore/schemas/dataset/items?show-reference-ids`).then(
        (res) => res.json(),
      )
    }
  }).data;

  const orderedDatasets = (datasets && datasets.length) ? datasets.sort(function(a,b) {
    return a.title - b.title;
  }): [];

  const fDatasets = orderedDatasets.length > 3 ? orderedDatasets.slice(orderedDatasets.length -3, orderedDatasets.length) : orderedDatasets;

  return (
    <Layout title="Home" home>
      {({ openDataMenu }) => (
        <div className="home-page">
          <section className="home-hero">
            <div className="home-hero-image">
              <img src={oceanImage} alt="" />
            </div>
            <div className={`home-hero-inner ${config.container}`}>
              <div className="home-hero-content">
                <h1>{copy.hero[0].title}</h1>
                <p>{copy.hero[0].intro}</p>
                <div className="home-hero-actions">
                  <button type="button" className="home-hero-action home-hero-primary" onClick={openDataMenu}><Database size={19} aria-hidden="true" /> Browse data <ArrowRight size={17} aria-hidden="true" /></button>
                  <a className="home-hero-action home-hero-secondary" href="https://map.one-blue.eu" target="_blank" rel="noopener noreferrer"><Map size={19} aria-hidden="true" /> Explore the ONE-BLUE Atlas <ArrowRight size={17} aria-hidden="true" /></a>
                </div>
              </div>
            </div>
          </section>
          <div className="home-featured">
            <section className="home-statistics" aria-labelledby="home-statistics-heading">
              <div className={config.container}>
                <h2 id="home-statistics-heading">At a glance</h2>
                <div className="home-statistics-grid">
                  {[
                    { label: "Campaign datasets", icon: FlaskConical, url: "/search?theme=Sampling%20Campaign", query: campaigns, count: campaigns.data?.length },
                    { label: "Sample records", icon: TestTubes, url: "/search/samples", query: campaigns.isError ? campaigns : samples, count: samples.data },
                    { label: "Result records", icon: Microscope, url: "/search/results", query: results, count: results.data },
                  ].map(({ label, icon: Icon, url, query, count }) => (
                    <div className="home-statistic" key={label}>
                      <span className="home-statistic-icon"><Icon size={24} aria-hidden="true" /></span>
                      <div className="home-statistic-content">
                        <Link to={url}>{label}</Link>
                        <div className="home-statistic-value" aria-live="polite">
                          {query.isError ? <><span>Unavailable</span><button type="button" onClick={() => query.refetch()}>Retry</button></> :
                            count === undefined ? "Loading…" : count.toLocaleString()}
                        </div>
                        {query.isError && <p className="home-statistic-error">{query.error.message}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
            <FeaturedDatasets datasets={fDatasets} />
          </div>
        </div>
      )}
    </Layout>
  );
}

export default Home;
