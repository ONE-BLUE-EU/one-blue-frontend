describe('Biota campaign statistics', () => {
  const dataset = (keywords, files = ['biota']) => ({
    identifier: 'biota-test',
    title: 'Biota campaign',
    theme: [{ identifier: 'campaign', data: 'Sampling Campaign' }],
    keyword: keywords.map((data, index) => ({ identifier: String(index), data })),
    distribution: files.map(identifier => ({
      identifier,
      data: { title: `biota_parameters_${identifier}.csv`, format: 'csv', downloadURL: `https://example.test/${identifier}.csv` },
    })),
  });
  const rows = [
    { common_name: 'Anchovy' }, { common_name: ' anchovy ' }, { common_name: 'Sardine' },
    { common_name: 'N/A' }, { common_name: '' },
  ];

  it('counts unique species across files and exposes source downloads', () => {
    cy.intercept('**/metastore/schemas/dataset/items/biota-test?*', dataset(['Biota'], ['biota', 'second']));
    cy.intercept('**/datastore/query/biota?*', { count: rows.length, results: rows });
    cy.intercept('**/datastore/query/second?*', { count: 1, results: [{ common_name: 'Sardine' }] });
    cy.visit('/dataset/biota-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-samples').contains('.ant-statistic', 'Species').should('contain', '2');
    cy.get('#resource_biota, #resource_second').should('not.exist');
    cy.get('.campaign-samples').findByRole('button', { name: 'Download' }).click();
    cy.findByRole('menuitem', { name: 'Biota parameters (1)' }).find('a').should('have.attr', 'href', 'https://example.test/biota.csv');
    cy.findByRole('menuitem', { name: 'Biota parameters (2)' }).find('a').should('have.attr', 'href', 'https://example.test/second.csv');
  });

  it('shows the count after the temporal range without requiring the Biota keyword', () => {
    const data = dataset(['Fish']);
    data.distribution.push({ identifier: 'sample', data: { title: 'sample_test.csv', format: 'csv', downloadURL: 'https://example.test/sample.csv' } });
    cy.intercept('**/metastore/schemas/dataset/items/biota-test?*', data);
    cy.intercept('**/datastore/query/biota?*', { count: rows.length, results: rows });
    cy.intercept('**/datastore/query/sample?*', { count: 1, results: [{ sample_code: 'S1', date_of_sampling_start: '2025-01-01' }] });
    cy.visit('/dataset/biota-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-samples').contains('.ant-statistic', 'Temporal range').next('.ant-statistic').should('contain', 'Species').and('contain', '2');
    cy.get('.campaign-samples').findByRole('button', { name: 'Download' }).click();
    cy.findByRole('menuitem', { name: 'Biota parameters' }).find('a').should('have.attr', 'href', 'https://example.test/biota.csv');
  });

  it('reports loading failures and retries without hiding downloads', () => {
    cy.intercept('**/metastore/schemas/dataset/items/biota-test?*', dataset(['Biota']));
    cy.intercept('**/datastore/query/biota?*', { count: rows.length, results: rows });
    cy.intercept({ url: '**/datastore/query/biota?*', times: 1 }, { statusCode: 503 });
    cy.visit('/dataset/biota-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-samples').within(() => {
      cy.findByRole('alert').should('contain', 'Unable to load biota parameters');
      cy.findByRole('button', { name: 'Download' }).should('be.enabled');
      cy.findByRole('button', { name: 'Retry' }).click();
      cy.contains('.ant-statistic', 'Species').should('contain', '2');
    });
  });

  it('does not show a species count or GBIF section when no biota file exists', () => {
    cy.intercept('**/metastore/schemas/dataset/items/biota-test?*', dataset(['Biota'], []));
    cy.visit('/dataset/biota-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-samples').contains('.ant-statistic', 'Species').should('not.exist');
    cy.get('.campaign-overview').should('not.contain', 'Species data from GBIF');
  });

  it('shows exact GBIF species links on both tabs without displaying unmatched names', () => {
    cy.intercept('**/metastore/schemas/dataset/items/biota-test?*', dataset(['Fish'])).as('biotaDataset');
    cy.intercept('**/datastore/query/biota?*', { count: 2, results: [
      { common_name: 'Anchovy', scientific_name: 'Engraulis encrasicolus' },
      { common_name: 'Unknown', scientific_name: 'Unknown species' },
    ] }).as('biotaRows');
    cy.intercept('https://api.gbif.org/v1/species/match?*', req => {
      req.reply(req.query.name === 'Engraulis encrasicolus'
        ? { matchType: 'EXACT', rank: 'SPECIES', usageKey: 2414031 }
        : { matchType: 'NONE' });
    });
    cy.intercept('https://api.gbif.org/v1/occurrence/search?*', { results: [{ key: 123, media: [{
      type: 'StillImage', identifier: 'https://example.test/anchovy.png', license: 'https://creativecommons.org/licenses/by/4.0/', creator: 'Photographer',
    }] }] });
    cy.intercept('https://example.test/anchovy.png', {
      statusCode: 200,
      headers: { 'content-type': 'image/svg+xml' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
    });
    cy.visit('/dataset/biota-test');
    cy.wait('@biotaDataset');
    cy.wait('@biotaRows');
    cy.get('.campaign-overview').should('contain', 'Species data from GBIF');
    cy.get('.campaign-overview').within(() => {
      cy.contains('Species data from GBIF').should('exist');
      cy.findByRole('link', { name: 'Engraulis encrasicolus' }).should('have.attr', 'href', 'https://www.gbif.org/species/2414031');
      cy.findByRole('img', { name: 'GBIF observation of Engraulis encrasicolus' })
        .should('have.attr', 'src', 'https://example.test/anchovy.png');
      cy.findByRole('img', { name: 'GBIF observation of Engraulis encrasicolus' }).should($image => expect($image[0].naturalWidth).to.be.greaterThan(0));
      cy.contains('Photographer').should('exist');
      cy.findByRole('link', { name: 'CC BY 4.0' }).should('have.attr', 'href', 'https://creativecommons.org/licenses/by/4.0/');
      cy.findByRole('link', { name: 'GBIF observation' }).should('have.attr', 'href', 'https://www.gbif.org/occurrence/123');
      cy.contains('no exact GBIF species match').should('not.exist');
      cy.contains('Images are GBIF observations').should('not.exist');
    });
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-overview').findByRole('link', { name: 'Engraulis encrasicolus' }).should('exist');
  });

  it('reports GBIF errors and retries', () => {
    cy.intercept('**/metastore/schemas/dataset/items/biota-test?*', dataset(['Fish']));
    cy.intercept('**/datastore/query/biota?*', { count: 1, results: [{ scientific_name: 'Engraulis encrasicolus' }] });
    cy.intercept('https://api.gbif.org/v1/species/match?*', { matchType: 'EXACT', rank: 'SPECIES', usageKey: 2414031 });
    cy.intercept('https://api.gbif.org/v1/occurrence/search?*', { results: [] });
    cy.intercept({ url: 'https://api.gbif.org/v1/species/match?*', times: 1 }, { statusCode: 503 });
    cy.visit('/dataset/biota-test');
    cy.get('.campaign-overview').within(() => {
      cy.findByRole('alert').should('contain', 'Unable to load GBIF species');
      cy.findByRole('button', { name: 'Retry' }).click();
      cy.findByRole('link', { name: 'Engraulis encrasicolus' }).should('exist');
    });
  });

  it('navigates the fixed-size slideshow and overlays each image attribution', () => {
    cy.intercept('**/metastore/schemas/dataset/items/biota-test?*', dataset(['Fish']));
    cy.intercept('**/datastore/query/biota?*', { count: 3, results: [
      { scientific_name: 'Engraulis encrasicolus' }, { scientific_name: 'Sardina pilchardus' }, { scientific_name: 'Thunnus thynnus' },
    ] });
    cy.intercept('https://api.gbif.org/v1/species/match?*', req => {
      const keys = { 'Engraulis encrasicolus': 1, 'Sardina pilchardus': 2, 'Thunnus thynnus': 3 };
      req.reply({ matchType: 'EXACT', rank: 'SPECIES', usageKey: keys[req.query.name] });
    });
    cy.intercept('https://api.gbif.org/v1/occurrence/search?*', req => {
      const id = req.query.taxonKey;
      req.reply({ results: id === '3' ? [] : [{ key: Number(id), media: [{
        type: 'StillImage', identifier: `https://example.test/${id}.svg`, license: 'https://creativecommons.org/licenses/by/4.0/', creator: `Photographer ${id}`,
      }] }] });
    });
    cy.intercept('https://example.test/*.svg', {
      headers: { 'content-type': 'image/svg+xml' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"></svg>',
    });
    cy.visit('/dataset/biota-test');
    cy.findByRole('region', { name: 'GBIF species slideshow' }).within(() => {
      cy.findByRole('img', { name: 'GBIF observation of Engraulis encrasicolus' }).should($image => expect($image[0].naturalWidth).to.be.greaterThan(0));
      cy.get('.campaign-gbif-slide').should('have.css', 'height', '190px');
      cy.get('.campaign-gbif-overlay').should('contain', 'Photographer 1').and('have.css', 'position', 'absolute');
      cy.contains('1 / 3').should('exist');
      cy.findByRole('button', { name: 'Next species' }).click();
      cy.findByRole('img', { name: 'GBIF observation of Sardina pilchardus' }).should('exist');
      cy.get('.campaign-gbif-overlay').should('contain', 'Photographer 2');
      cy.findByRole('button', { name: 'Next species' }).click();
      cy.contains('No suitable image found.').should('exist');
      cy.findByRole('link', { name: 'Thunnus thynnus' }).should('exist');
      cy.findByRole('button', { name: 'Next species' }).click();
      cy.findByRole('link', { name: 'Engraulis encrasicolus' }).should('exist');
      cy.findByRole('button', { name: 'Previous species' }).click();
      cy.findByRole('link', { name: 'Thunnus thynnus' }).should('exist');
    });
  });

  it('keeps the species link available when image lookup fails and retries', () => {
    cy.intercept('**/metastore/schemas/dataset/items/biota-test?*', dataset(['Fish']));
    cy.intercept('**/datastore/query/biota?*', { count: 1, results: [{ scientific_name: 'Engraulis encrasicolus' }] });
    cy.intercept('https://api.gbif.org/v1/species/match?*', { matchType: 'EXACT', rank: 'SPECIES', usageKey: 2414031 });
    cy.intercept('https://api.gbif.org/v1/occurrence/search?*', { results: [] });
    cy.intercept({ url: 'https://api.gbif.org/v1/occurrence/search?*', times: 1 }, { statusCode: 503 });
    cy.visit('/dataset/biota-test');
    cy.get('.campaign-overview').within(() => {
      cy.findByRole('link', { name: 'Engraulis encrasicolus' }).should('exist');
      cy.findByRole('alert').should('contain', 'Unable to load GBIF image');
      cy.findByRole('button', { name: 'Retry' }).click();
      cy.findByRole('alert').should('not.exist');
      cy.findByRole('link', { name: 'Engraulis encrasicolus' }).should('exist');
    });
  });
});
