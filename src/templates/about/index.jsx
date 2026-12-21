import React from "react";
import { Link } from "react-router-dom";
import { Card, CardBody, Row, Col } from "reactstrap";
import { PublisherList } from "@civicactions/data-catalog-components";
import Layout from "../../components/Layout";
import config from "../../assets/config";
import orgs from "../../assets/publishers";

const About = () => (
    <Layout title="About">
        <div className={`dc-page ${config.container}`}>
            <div className="hero-section mb-5 p-4" style={{
                background: "linear-gradient(rgb(42, 108, 163), rgb(14, 6, 6))",
                color: "#fff",
                textAlign: "center"
            }}>
                <h1 className="display-4 mb-3 text-white">About the CECsMarineDB</h1>
                <p className="lead">Research data on contaminants of emerging concern, marine ecosystems and a changing climate.</p>
            </div>

            <div className="dc-page-content">
                <Row>
                    <Col lg={8}>
                        <Card className="mb-4 border-0 shadow-sm">
                            <CardBody>
                                <h2>ONE-BLUE project</h2>
                                <p>
                                    <a href="https://one-blue.eu/" target="_blank" rel="noopener noreferrer">ONE-BLUE</a> is
                                    a European research project investigating the presence and effects of contaminants of
                                    emerging concern in marine environments, and how climate change may influence their
                                    impacts on marine health and biodiversity.
                                </p>
                                <p>
                                    The project combines field observations, laboratory analysis and controlled
                                    experiments to improve understanding of contaminant levels, behaviour and effects.
                                    Its work aims to support environmental monitoring and the assessment of risks to
                                    marine ecosystems.
                                </p>
                            </CardBody>
                        </Card>

                        <Card className="mb-4 border-0 shadow-sm">
                            <CardBody>
                                <h2>Sampling and research</h2>
                                <p>
                                    ONE-BLUE brings together sampling campaigns across three case studies: the
                                    Mediterranean Sea, the Atlantic Ocean and the Arctic Ocean. These cover different
                                    marine environments and provide a basis for comparing contaminants and their effects
                                    across regions.
                                </p>
                                <p>
                                    Campaigns collected water, sediment, biota, microplastics and atmospheric particles;
                                    Arctic sampling also included snow and sea ice. Samples were processed and distributed
                                    among project partners for chemical, ecotoxicological and biodiversity studies, using
                                    harmonised approaches to support comparisons.
                                </p>
                            </CardBody>
                        </Card>

                        <Card className="mb-4 border-0 shadow-sm">
                            <CardBody>
                                <h2>About the data</h2>
                                <p>
                                    The CECsMarineDB makes ONE-BLUE research data discoverable and supports the FAIR
                                    principles of findability, accessibility, interoperability and reuse. Browse campaign
                                    datasets and samples, and consult the data dictionaries for the fields and constraints
                                    used to describe them.
                                </p>
                            </CardBody>
                        </Card>
                    </Col>
                    <Col lg={4}>
                        <Card className="mb-4 border-0 shadow-sm">
                            <CardBody>
                                <h2 className="h4">Explore and contribute</h2>
                                <ul className="pl-3 mb-0">
                                    <li className="mb-2"><Link to="/search">Access datasets</Link></li>
                                    <li className="mb-2"><Link to="/search/samples">Sample catalogue</Link></li>
                                    <li className="mb-2"><Link to="/data-dictionaries">Data dictionaries</Link></li>
                                    <li className="mb-2"><a href="#contributors">Database contributors</a></li>
                                    <li>
                                        <a href="https://data.one-blue.eu/docroot/sites/default/files/Sample_Collection_Template.xlsx">
                                            Download the ONE-BLUE Data Collection Template
                                        </a>
                                    </li>
                                </ul>
                            </CardBody>
                        </Card>
                    </Col>
                </Row>
                <section id="contributors" aria-labelledby="contributors-heading">
                    <h2 id="contributors-heading">Contributors</h2>
                    <p>
                        The organisations below have gathered, consolidated and contributed to the ONE-BLUE CECsMarineDB.
                        Click on each organisation to view the specific (public) datasets they have uploaded.
                    </p>
                    <PublisherList items={orgs} />
                </section>
            </div>
        </div>
    </Layout>
);

export default About;
