describe('Campaign ecotoxicology', () => {
  const sampleCode = 'ONE-BLUE_C01_ESP25_ST01_SW_000001';
  const bioassays = [
    { bioassay_name: 'Microtox assay', analysis_id: 'A1', sample_code: sampleCode, result_value: '≥242.4', main_determinand: 'NOEC', contributing_samples: 'P1, P2' },
    { analysis_id: 'A1', bioassay_name: 'Microtox assay', sample_code: sampleCode, result_value: '15.2000', main_determinand: 'NOEC', contributing_samples: 'P1, P2' },
    { analysis_id: 'A2', bioassay_name: 'Microtox assay', sample_code: sampleCode, result_value: '0', main_determinand: 'LOEC', contributing_samples: 'P3' },
    { analysis_id: 'A2', bioassay_name: 'Microtox assay', sample_code: 'S2', result_value: '≤15.2', main_determinand: 'LOEC', contributing_samples: 'P4' },
  ];
  const dataset = files => ({
    identifier: 'bioassay-test',
    title: 'Bioassay campaign',
    theme: [{ identifier: 'campaign', data: 'Sampling Campaign' }],
    distribution: files.map(id => ({
      identifier: id,
      data: { title: `bioassays_${id}.csv`, format: 'csv', downloadURL: `https://example.test/${id}.csv` },
    })),
  });
  const response = rows => ({ count: rows.length, results: rows });

  it('explores and downloads available bioassay results without a generic preview', () => {
    cy.intercept('**/metastore/schemas/dataset/items/bioassay-test?*', dataset(['eco']));
    cy.intercept('**/datastore/query/eco?*', response(bioassays));
    cy.visit('/dataset/bioassay-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-ecotoxicology').should('contain', '4 results across 2 bioassays').within(() => {
      cy.findByRole('button', { name: 'Explore' }).click();
    });
    cy.findByRole('dialog').within(() => {
      cy.contains('th', 'bioassay_name').should('exist');
      cy.get('thead th').first().should('have.text', 'analysis_id');
      cy.contains('th', sampleCode).should('exist');
      cy.contains('th', 'S2').should('exist');
      cy.contains('th', 'contributing_samples').should('not.exist');
      cy.contains('th', 'result_value').should('not.exist');
      cy.get('tbody tr.ant-table-row').should('have.length', 2);
      cy.contains('td', '≥242.4').should('exist');
      cy.contains('td', '15.2').should('exist');
      cy.contains('td', '≤15.2').should('exist');
      cy.findByRole('button', { name: `Contributing samples for ${sampleCode}` }).click();
    });
    cy.get('.ant-popover:visible').should('contain', 'A1:').and('contain', 'P1, P2').and('contain', 'A2:').and('contain', 'P3');
    cy.findByRole('dialog').within(() => {
      cy.findByRole('button', { name: 'Close' }).click();
    });
    cy.get('.campaign-ecotoxicology').findByRole('button', { name: 'Download' }).click();
    cy.findByRole('menuitem', { name: 'All results' }).find('a').should('have.attr', 'href', 'https://example.test/eco.csv');
    cy.get('#resource_eco').should('not.exist');
  });

  it('keeps downloads available on loading errors and retries', () => {
    cy.intercept('**/metastore/schemas/dataset/items/bioassay-test?*', dataset(['eco']));
    cy.intercept('**/datastore/query/eco?*', response(bioassays)).as('retry');
    cy.intercept({ url: '**/datastore/query/eco?*', times: 1 }, { statusCode: 503 });
    cy.visit('/dataset/bioassay-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-ecotoxicology').within(() => {
      cy.findByRole('alert').should('contain', 'Unable to load ecotoxicology');
      cy.findByRole('button', { name: 'Explore' }).should('be.disabled');
      cy.findByRole('button', { name: 'Download' }).should('be.enabled').click();
    });
    cy.findByRole('menuitem', { name: 'All results' }).find('a').should('have.attr', 'href', 'https://example.test/eco.csv');
    cy.get('.campaign-ecotoxicology').findByRole('button', { name: 'Retry' }).click();
    cy.get('.campaign-ecotoxicology').should('contain', '4 results across 2 bioassays');
  });

  it('leaves the card disabled if no bioassay file exists', () => {
    cy.intercept('**/metastore/schemas/dataset/items/bioassay-test?*', dataset([]));
    cy.visit('/dataset/bioassay-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').should('have.class', 'campaign-coming-soon').and('not.contain', 'File not available');
    cy.get('.campaign-ecotoxicology').should('have.class', 'campaign-coming-soon').within(() => {
      cy.findByRole('button', { name: 'Explore' }).should('be.disabled');
      cy.findByRole('button', { name: 'Download' }).should('be.disabled');
    });
  });

  it('places analyses CSV downloads in the Samples menu without loading their data', () => {
    const data = dataset([]);
    data.distribution.push(
      { identifier: 'analysis', data: { title: 'analyses_campaign.csv', format: 'csv', downloadURL: 'https://example.test/analyses.csv' } },
      { identifier: 'other', data: { title: 'analyses_notes.pdf', format: 'pdf', downloadURL: 'https://example.test/notes.pdf' } },
    );
    cy.intercept('**/metastore/schemas/dataset/items/bioassay-test?*', data);
    cy.intercept('**/datastore/query/analysis?*').as('analysisData');
    cy.visit('/dataset/bioassay-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('#resource_analysis').should('not.exist');
    cy.get('#resource_other a').should('have.attr', 'href', 'https://example.test/notes.pdf');
    cy.get('.campaign-samples').findByRole('button', { name: 'Download' }).should('be.enabled').click();
    cy.findByRole('menuitem', { name: 'Analysis information' }).find('a').should('have.attr', 'href', 'https://example.test/analyses.csv');
    cy.get('@analysisData.all').should('have.length', 0);
  });
});
