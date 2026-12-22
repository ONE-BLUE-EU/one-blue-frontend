describe('Result catalogue', () => {
  beforeEach(() => {
    const resource = (identifier, title) => ({ identifier, data: { title, format: 'csv', downloadURL: `https://example.test/${title}` } });
    cy.intercept('**/api/1/search?*', {
      total: 1,
      results: { dataset: { identifier: 'dataset', title: 'Test dataset', theme: ['Other'], '%Ref:distribution': [
        resource('chem', 'analytical_results.csv'), resource('bio', 'biodiversity_summary_results.csv'), resource('eco', 'ecotoxicology_results.csv'), resource('samples', 'sample.csv'),
      ] } },
    });
    cy.intercept('**/datastore/query/chem?*', { count: 1, results: [
      { norman_substance_name: 'Caffeine', concentration: '<LOD', concentration_units: 'ng/L', anal_method_serial_no: '1', sample_tag: 'TAG-A' },
    ] });
    cy.intercept('**/datastore/query/bio?*', { count: 1, results: [
      { measurement_type: 'shannon_index', statistic: 'median', measurement_value: '2.30', group_label: 'Water', analysis_id: 'MB' },
    ] });
    cy.intercept('**/datastore/query/eco?*', { count: 1, results: [
      { scientific_name: 'Alga', effect_measurement: 'NOEC', endpoint: 'growth', effect_value_ug_l: '0.5', duration: '72 h' },
    ] });
    cy.intercept('**/datastore/query/samples?*', { count: 1, results: [{ sample_tag: 'TAG-A', sample_code: 'CODE-A' }] });
  });

  it('shows the sample code above the tag and labels chemical methods without legacy', () => {
    cy.visit('/search/results');
    cy.contains('3 results found').should('be.visible');
    cy.contains('tr', 'Caffeine').within(() => {
      cy.contains('Method: 1').should('be.visible');
      cy.contains('Legacy').should('not.exist');
      cy.contains('TAG-A').parent().within(() => {
        cy.get('.ant-typography-secondary').should('have.text', 'CODE-A').and('have.css', 'font-size', '11px').and('have.css', 'white-space', 'nowrap');
      });
    });
    cy.findByLabelText('Search results').type('CODE-A');
    cy.contains('1 result found').should('be.visible');
    cy.contains('Caffeine').should('be.visible');
  });

  it('reports sample lookup failures while retaining results', () => {
    cy.intercept('**/datastore/query/samples?*', { statusCode: 503 });
    cy.visit('/search/results');
    cy.findByRole('alert').should('contain', 'Some sample information could not be loaded').and('contain', '503');
    cy.contains('3 results found').should('be.visible');
    cy.contains('tr', 'Caffeine').should('contain', 'TAG-A').and('not.contain', 'CODE-A');
  });

  it('searches result records and shows separate value and unit with source details', () => {
    cy.visit('/search/results');
    cy.findByRole('heading', { name: 'Result catalogue' }).should('be.visible');
    cy.contains('3 results found').should('be.visible');
    cy.contains('th', 'Value').should('exist');
    cy.contains('th', 'Unit').should('exist');
    cy.get('thead th').then(headers => expect([...headers].map(header => header.textContent.trim())).not.to.include('Result'));
    cy.findByLabelText('Search results').type('NOEC');
    cy.contains('1 result found').should('be.visible');
    cy.contains('tr', 'NOEC').within(() => {
      cy.contains('Alga').should('be.visible');
      cy.contains('0.5').should('be.visible');
      cy.contains('µg/L').should('be.visible');
      cy.findByRole('link', { name: 'Test dataset' }).should('have.attr', 'href', '/dataset/dataset');
      cy.get('.ant-table-row-expand-icon').click();
    });
    cy.contains('72 h').should('be.visible');
    cy.findByRole('link', { name: 'Download source file' }).should('have.attr', 'href', 'https://example.test/ecotoxicology_results.csv');
    cy.findByRole('button', { name: 'Clear filters' }).click();
    cy.findByRole('combobox', { name: 'Result type' }).click();
    cy.get('.ant-select-item-option').contains('Biodiversity summary').click();
    cy.contains('1 result found').should('be.visible');
    cy.contains('Statistic: median').should('be.visible');
    cy.contains('tr', 'shannon_index').within(() => {
      cy.get('td').eq(3).should('be.empty');
      cy.get('td').eq(4).should('have.text', '2.3');
      cy.get('td').eq(5).should('be.empty');
      cy.get('.ant-table-row-expand-icon').click();
    });
    cy.contains('dt', 'measurement_value').next().should('have.text', '2.3');
    cy.get('.results-catalogue').should('not.contain', 'Unavailable');
  });

  it('filters campaigns and matching sea and area from the same sample record', () => {
    const resource = (identifier, title) => ({ identifier, data: { title, format: 'csv' } });
    cy.intercept('**/api/1/search?*', { total: 2, results: {
      first: { identifier: 'first', title: 'First campaign', '%Ref:distribution': [resource('r1', 'analytical_results.csv'), resource('s1', 'sample.csv')] },
      second: { identifier: 'second', title: 'Second campaign', '%Ref:distribution': [resource('r2', 'analytical_results.csv'), resource('s2', 'sample.csv')] },
    } });
    cy.intercept('**/datastore/query/r1?*', { count: 1, results: [{ sample_tag: 'A', norman_substance_name: 'First substance' }] });
    cy.intercept('**/datastore/query/r2?*', { count: 1, results: [{ sample_tag: 'A', norman_substance_name: 'Second substance' }] });
    cy.intercept('**/datastore/query/s1?*', { count: 2, results: [
      { sample_tag: 'A', sample_code: 'FIRST', name_of_sea: 'North Sea', name_of_area: 'North Coast' },
      { sample_tag: 'A', sample_code: 'FIRST', name_of_sea: 'Other Sea', name_of_area: 'South Coast' },
    ] });
    cy.intercept('**/datastore/query/s2?*', { count: 1, results: [
      { sample_tag: 'A', sample_code: 'SECOND', name_of_sea: 'North Sea', name_of_area: 'South Coast' },
    ] });
    cy.visit('/search/results');
    cy.contains('2 results found').should('be.visible');
    cy.get('.results-catalogue-filters label').then(labels => {
      expect([...labels].map(label => label.textContent)).to.deep.equal(['Sea', 'Area', 'Campaign', 'Result type', 'Search results']);
    });
    cy.findByRole('combobox', { name: 'Campaign' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('First campaign').click();
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('North Sea').click();
    cy.findByRole('combobox', { name: 'Area' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('South Coast').closest('.ant-select-item-option').should('have.class', 'ant-select-item-option-disabled');
    cy.findByRole('button', { name: 'Clear filters' }).click();
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('North Sea').click();
    cy.findByRole('combobox', { name: 'Area' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('South Coast').click();
    cy.contains('1 result found').should('be.visible');
    cy.contains('Second substance').should('be.visible');
    cy.contains('First substance').should('not.exist');
    cy.findByRole('combobox', { name: 'Campaign' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('First campaign').closest('.ant-select-item-option').should('have.class', 'ant-select-item-option-disabled');
  });

  it('reports incomplete result files and exposes the Data menu link', () => {
    cy.intercept('**/datastore/query/eco?*', { statusCode: 503 });
    cy.visit('/search/results');
    cy.findByRole('alert').should('contain', 'catalogue is incomplete').and('contain', '503');
    cy.findByRole('button', { name: 'Retry' }).should('be.visible');
    cy.findByRole('button', { name: 'Data' }).click();
    cy.findByRole('menuitem', { name: 'Result catalogue' }).find('a').should('have.attr', 'href', '/search/results');
  });

  it('searches and filters bioassay records with their reported values and sample locations', () => {
    const resource = (identifier, title) => ({ identifier, data: { title, format: 'csv', downloadURL: `https://example.test/${title}` } });
    cy.intercept('**/api/1/search?*', { total: 1, results: {
      dataset: { identifier: 'dataset', title: 'Bioassay campaign', '%Ref:distribution': [
        resource('assay', 'bioassays_2025.csv'), resource('samples', 'sample.csv'),
      ] },
    } });
    cy.intercept('**/datastore/query/assay?*', { count: 2, results: [
      { main_determinand: 'NOEC', test_organism: 'Alga', result_value: '1.2000', result_unit: 'ng/L', sample_code: 'S1', analysis_id: 'A1', contributing_samples: 'TAG-A' },
      { main_determinand: 'LOEC', test_organism: 'Alga', result_value: '≥242.4', sample_code: 'S1', analysis_id: 'A2' },
    ] });
    cy.intercept('**/datastore/query/samples?*', { count: 1, results: [
      { sample_code: 'S1', name_of_sea: 'North Sea', name_of_area: 'Coast' },
    ] });
    cy.visit('/search/results');
    cy.contains('2 results found').should('be.visible');
    cy.findByRole('combobox', { name: 'Result type' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('Ecotoxicology').click();
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('North Sea').click();
    cy.findByLabelText('Search results').type('NOEC');
    cy.contains('1 result found').should('be.visible');
    cy.contains('tr', 'NOEC').within(() => {
      cy.contains('Alga').should('be.visible');
      cy.contains('1.2').should('be.visible');
      cy.contains('ng/L').should('be.visible');
      cy.contains('S1').should('be.visible');
      cy.contains('A1').should('be.visible');
      cy.get('.ant-table-row-expand-icon').click();
    });
    cy.contains('dt', 'result_value').next().should('have.text', '1.2');
    cy.contains('dt', 'contributing_samples').next().should('have.text', 'TAG-A');
    cy.findByRole('link', { name: 'Download source file' }).should('have.attr', 'href', 'https://example.test/bioassays_2025.csv');
  });

  context('column sorting and filtering', () => {
    beforeEach(() => {
      const resource = (identifier, title) => ({ identifier, data: { title, format: 'csv' } });
      cy.intercept('**/api/1/search?*', { total: 1, results: {
        dataset: { identifier: 'dataset', title: 'Test dataset', '%Ref:distribution': [
          resource('chem', 'analytical_results.csv'), resource('assay', 'bioassays.csv'), resource('samples', 'sample.csv'),
        ] },
      } });
      cy.intercept('**/datastore/query/chem?*', { count: 2, results: [
        { norman_substance_name: 'Zinc', concentration: '10', sample_tag: 'Z', anal_method_serial_no: '1' },
        { norman_substance_name: 'Mercury', concentration: '2', sample_tag: 'M', anal_method_serial_no: '2' },
      ] });
      cy.intercept('**/datastore/query/assay?*', { count: 2, results: [
        { main_determinand: 'LOEC', test_organism: 'Alga', result_value: '3', sample_code: 'B', analysis_id: 'A1' },
        { main_determinand: 'NOEC', test_organism: 'Whale', result_value: '20', sample_code: 'A', analysis_id: 'A2' },
      ] });
      cy.intercept('**/datastore/query/samples?*', { count: 2, results: [
        { sample_tag: 'Z', sample_code: 'CODE-Z', name_of_sea: 'North Sea' },
        { sample_tag: 'M', sample_code: 'CODE-M', name_of_sea: 'Other Sea' },
      ] });
      cy.visit('/search/results');
      cy.contains('4 results found').should('be.visible');
    });

    it('sorts result type, endpoint, subject, numeric value and sample', () => {
      const checkOrder = (column, expected) => {
        cy.contains('th', column).find('.ant-table-column-sorters').click();
        cy.get('tbody tr.ant-table-row td:nth-child(4)').then(cells => {
          expect([...cells].map(cell => cell.textContent.trim())).to.deep.equal(expected);
        });
      };
      checkOrder('Result type', ['Zinc', 'Mercury', 'Alga', 'Whale']);
      checkOrder('Endpoint or measurement', ['Zinc', 'Mercury', 'Alga', 'Whale']);
      checkOrder('Subject', ['Alga', 'Mercury', 'Whale', 'Zinc']);
      checkOrder('Value', ['Mercury', 'Alga', 'Zinc', 'Whale']);
      checkOrder('Sample or group', ['Whale', 'Alga', 'Mercury', 'Zinc']);
      cy.contains('th', 'Sample or group').find('.ant-table-column-sorters').click();
      cy.get('tbody tr.ant-table-row td:nth-child(4)').then(cells => {
        expect([...cells].map(cell => cell.textContent.trim())).to.deep.equal(['Zinc', 'Mercury', 'Alga', 'Whale']);
      });
    });

    it('offers searchable endpoint and subject options and combines them with other filters', () => {
      cy.contains('th', 'Endpoint or measurement').find('.ant-table-filter-trigger').click();
      cy.get('.ant-dropdown:visible').within(() => {
        cy.contains('Concentration').should('be.visible');
        cy.contains('LOEC').should('be.visible');
        cy.contains('NOEC').should('be.visible');
        cy.get('input[placeholder="Search in filters"]').type('NOEC');
        cy.contains('NOEC').click();
        cy.contains('button', 'OK').click();
      });
      cy.contains('1 result found').should('be.visible');
      cy.contains('tr', 'Whale').should('be.visible');
      cy.contains('th', 'Subject').find('.ant-table-filter-trigger').click();
      cy.get('.ant-dropdown:visible').within(() => {
        cy.contains('Whale').should('be.visible').click();
        cy.contains('Alga').should('not.exist');
        cy.contains('button', 'OK').click();
      });
      cy.findByRole('combobox', { name: 'Result type' }).click();
      cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('Chemistry').closest('.ant-select-item-option').should('have.class', 'ant-select-item-option-disabled');
      cy.findByRole('button', { name: 'Clear filters' }).click();
      cy.contains('4 results found').should('be.visible');
      cy.contains('th', 'Subject').find('.ant-table-filter-trigger').click();
      cy.get('.ant-dropdown:visible').within(() => {
        cy.get('input[placeholder="Search in filters"]').type('mer');
        cy.contains('Mercury').click();
        cy.contains('button', 'OK').click();
      });
      cy.contains('1 result found').should('be.visible');
      cy.contains('tr', 'Mercury').should('be.visible');
    });

    it('searches sample code and analysis columns and resets filters', () => {
      cy.findByRole('button', { name: 'Search Sample or group column' }).click();
      cy.findByLabelText('Search Sample or group', { selector: 'input' }).type('code-z{enter}');
      cy.contains('1 result found').should('be.visible');
      cy.contains('tr', 'Zinc').should('be.visible');
      cy.findByRole('button', { name: 'Search Analysis column' }).click();
      cy.findByLabelText('Search Analysis', { selector: 'input' }).type('method: 2{enter}');
      cy.contains('0 results found').should('be.visible');
      cy.findByRole('button', { name: 'Clear filters' }).click();
      cy.contains('4 results found').should('be.visible');
      cy.findByRole('button', { name: 'Search Analysis column' }).click();
      cy.findByLabelText('Search Analysis', { selector: 'input' }).type('method: 2{enter}');
      cy.contains('1 result found').should('be.visible');
      cy.contains('tr', 'Mercury').should('be.visible');
    });
  });
});
