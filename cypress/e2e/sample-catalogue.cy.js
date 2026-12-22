describe('Sample catalogue', () => {
  beforeEach(() => {
    const distribution = (identifier, title) => ({ identifier, data: { title, format: 'csv' } });
    cy.intercept('**/api/1/search?*', {
      total: 1,
      results: {
        campaign: {
          identifier: 'campaign', title: 'Arctic campaign', theme: ['Sampling Campaign'],
          '%Ref:distribution': [distribution('samples', 'sample.csv'), distribution('results', 'analytical_results.csv'), distribution('biodiversity', 'biodiversity_results.csv'), distribution('bioassays', 'bioassays.csv')],
        },
      },
    });
    cy.intercept('**/api/1/datastore/query/samples?*', {
      count: 3,
      results: [
        { sample_code: 'ONE-BLUE_C03_ARC24_A', sample_tag: 'A', sample_matrix: 'Seawater', sub_matrix: 'surface', name_of_sea: 'N/A', latitude: '5', longitude: '5', station_id: 'ST1', date_of_sampling_start: '2024-06-01 11:00:00' },
        { sample_code: 'ONE-BLUE_C03_ARC24_A', sample_tag: 'B', sample_matrix: 'Seawater', sub_matrix: 'bottom', name_of_sea: 'Test Sea', latitude: '5', longitude: '5', station_id: 'ST1', date_of_sampling_start: '2024-06-01 11:00:00' },
        { sample_code: 'ONE-BLUE_C03_ARC24_B', sample_tag: 'C', sample_matrix: 'Sediment', sub_matrix: '', name_of_sea: 'MedSP', latitude: '20', longitude: '20', station_id: 'ST2', date_of_sampling_start: '2025-01-02 00:00:00' },
      ],
    });
    cy.intercept('**/api/1/datastore/query/results?*', { count: 1, results: [{ sample_tag: 'A' }] });
    cy.intercept('**/api/1/datastore/query/biodiversity?*', { count: 1, results: [{ sample_tag: 'B' }] });
    cy.intercept('**/api/1/datastore/query/bioassays?*', { count: 1, results: [{ sample_code: 'ONE-BLUE_C03_ARC24_A' }] });
  });

  it('groups samples, filters by recorded sea and links to their campaign', () => {
    cy.visit('/search/samples');
    cy.findByRole('heading', { name: 'Sample catalogue' }).should('be.visible');
    cy.contains('2 samples found').should('be.visible');
    cy.contains('th', 'Sample records').should('be.visible');
    cy.contains('th', 'Campaign').should('be.visible');
    cy.contains('Case study / campaign').should('not.exist');
    cy.contains('across the ONE-BLUE CECsMarineDB.').should('be.visible');
    cy.contains('Samples are grouped by sample code').should('not.exist');
    cy.contains('th', 'Other').should('exist');
    cy.contains('th', 'Submatrix').should('not.exist');
    cy.findByRole('combobox', { name: 'Submatrix' }).should('not.exist');
    cy.contains('tr', 'ONE-BLUE_C03_ARC24_A').within(() => {
      cy.get('td').eq(1).should('have.text', '2');
      cy.get('td').eq(3).should('contain', 'Seawater').find('.ant-typography-secondary').should('have.text', 'surface, bottom');
      cy.contains('Available').should('be.visible');
      cy.get('td').eq(6).should('have.text', 'Available');
      cy.get('td').eq(7).should('have.text', 'Available');
      cy.get('td').eq(2).should('have.text', 'Arctic campaign').findByRole('link', { name: 'Arctic campaign' }).should('have.attr', 'href', '/dataset/campaign');
    });
    cy.contains('tr', 'ONE-BLUE_C03_ARC24_B').within(() => {
      cy.get('td').eq(3).should('have.text', 'Sediment').find('.ant-typography-secondary').should('not.exist');
      cy.get('td').eq(5).should('be.empty');
      cy.get('td').eq(6).should('be.empty');
      cy.get('td').eq(7).should('be.empty');
      cy.get('td').eq(8).should('be.empty');
    });
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-item-option').contains('Test Sea').click();
    cy.findByRole('combobox', { name: 'Sampling year' }).click();
    cy.get('.ant-select-item-option').contains('2024').click();
    cy.findByRole('combobox', { name: 'Matrix' }).click();
    cy.get('.ant-select-item-option').contains('Seawater').click();
    cy.contains('1 sample found').should('be.visible');
    cy.contains('ONE-BLUE_C03_ARC24_B').should('not.exist');
    cy.findByRole('button', { name: 'Clear filters' }).click();
    cy.findByLabelText('Search samples').type('ARC24_B');
    cy.contains('1 sample found').should('be.visible');
    cy.contains('ONE-BLUE_C03_ARC24_B').should('be.visible');
  });

  it('opens the station map for filtered samples', () => {
    cy.visit('/search/samples');
    cy.contains('2 samples found').should('be.visible');
    cy.contains('2 samples found').parent().should('contain', ' — ').findByRole('link', { name: '2 stations' }).click();
    cy.findByRole('dialog').within(() => {
      cy.contains('2 stations in the filtered samples').should('be.visible');
      cy.get('[aria-label="Arctic station map"]').should('not.exist');
      cy.get('.sample-stations-map').should('have.css', 'height').and(height => expect(parseFloat(height)).to.be.greaterThan(0));
      cy.get('.leaflet-interactive').should('have.length', 2);
      cy.get('.leaflet-interactive').first().trigger('mouseover', { force: true });
      cy.get('.leaflet-tooltip').should('have.text', 'Arctic campaign — Test Sea');
      cy.get('.leaflet-interactive').first().trigger('mouseout', { force: true });
      cy.get('.leaflet-interactive').last().trigger('mouseover', { force: true });
      cy.get('.leaflet-tooltip').should('have.text', 'Arctic campaign — Spanish Coast');
      cy.get('.leaflet-interactive').last().trigger('mouseout', { force: true });
      cy.get('.leaflet-interactive').first().click({ force: true });
      cy.contains('ST1').should('be.visible');
      cy.contains('View sample codes').click();
      cy.contains('ONE-BLUE_C03_ARC24_A').should('be.visible');
    });
  });

  it('sorts and searches columns while keeping counts and stations in sync', () => {
    cy.visit('/search/samples');
    cy.contains('2 samples found').should('be.visible');
    cy.get('thead th').should('have.length', 9).each(header => {
      cy.wrap(header).find('.ant-table-column-sorters').should('exist');
    });
    ['Sample code', 'Campaign', 'Matrix', 'Sampled'].forEach(title => {
      cy.findByRole('button', { name: `Search ${title} column` }).should('exist');
    });
    ['Sample records', 'Chemistry', 'Biodiversity', 'Ecotoxicology', 'Other'].forEach(title => {
      cy.findByRole('button', { name: `Search ${title} column` }).should('not.exist');
    });
    cy.contains('th', 'Sample records').find('.ant-table-column-sorters').click();
    cy.get('tbody tr[data-row-key]').first().should('contain', 'ONE-BLUE_C03_ARC24_B');
    cy.contains('th', 'Sample records').find('.ant-table-column-sorters').click();
    cy.get('tbody tr[data-row-key]').first().should('contain', 'ONE-BLUE_C03_ARC24_A');
    cy.contains('th', 'Matrix').find('.ant-table-filter-trigger').click();
    cy.findByRole('searchbox', { name: 'Search Matrix' }).type('sediment{enter}');
    cy.contains('1 sample found').parent().findByRole('link', { name: '1 station' }).should('be.visible');
    cy.contains('ONE-BLUE_C03_ARC24_B').should('be.visible');
    cy.contains('ONE-BLUE_C03_ARC24_A').should('not.exist');
    cy.contains('th', 'Sampled').find('.ant-table-filter-trigger').click();
    cy.findByRole('searchbox', { name: 'Search Sampled' }).type('2024{enter}');
    cy.contains('0 samples found').parent().findByRole('link', { name: '0 stations' }).should('be.visible');
    cy.findByRole('button', { name: 'Search Sampled column' }).click();
    cy.findByRole('button', { name: 'Reset' }).click();
    cy.contains('1 sample found').should('be.visible');
    cy.findByRole('button', { name: 'Clear filters' }).click();
    cy.contains('2 samples found').should('be.visible');
    cy.contains('ONE-BLUE_C03_ARC24_A').should('be.visible');
    cy.findByRole('button', { name: 'Search Campaign column' }).click();
    cy.findByRole('searchbox', { name: 'Search Campaign' }).type('Arctic Ocean{enter}');
    cy.contains('0 samples found').should('be.visible');
    cy.findByRole('button', { name: 'Clear filters' }).click();
    cy.findByRole('button', { name: 'Search Campaign column' }).click();
    cy.findByRole('searchbox', { name: 'Search Campaign' }).type('Arctic campaign{enter}');
    cy.contains('2 samples found').should('be.visible');
  });

  it('displays an Arctic projection alongside the standard map when Arctic stations are present', () => {
      cy.intercept('**/api/1/datastore/query/samples?*', {
        count: 2,
        results: [
          { sample_code: 'ONE-BLUE_C01_MED25_A', sample_tag: 'A', latitude: '38', longitude: '23', station_id: 'MED', date_of_sampling_start: '2025-01-01' },
          { sample_code: 'ONE-BLUE_C03_ARC24_B', sample_tag: 'B', latitude: '89.5', longitude: '120', name_of_sea: 'Arctic Ocean', station_id: 'ARCTIC', date_of_sampling_start: '2024-01-01' },
        ],
      });
      cy.visit('/search/samples');
      cy.contains('2 samples found').should('be.visible');
      cy.findByRole('link', { name: '2 stations' }).click();
      cy.findByRole('dialog').within(() => {
        cy.get('[aria-label="Standard station map"]').should('be.visible').find('.leaflet-interactive').should('have.length', 1);
        cy.get('[aria-label="Arctic station map"]').should('be.visible').find('.leaflet-interactive').should('have.length', 1);
        cy.get('[aria-label="Standard station map"] .leaflet-tile').first().should('have.attr', 'src').and('include', '/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/');
        cy.get('[aria-label="Arctic station map"] .leaflet-tile').first().should('have.attr', 'src').and('include', '/epsg3413/best/BlueMarble_ShadedRelief_Bathymetry/');
        cy.get('[aria-label="Arctic station map"]').find('.leaflet-interactive').first().trigger('mouseover', { force: true });
        cy.get('.leaflet-tooltip').should('have.text', 'Arctic campaign — Arctic Ocean');
        cy.get('[aria-label="Arctic station map"]').find('.leaflet-interactive').first().trigger('mouseout', { force: true });
        cy.get('[aria-label="Arctic station map"]').find('.leaflet-interactive').first().click({ force: true });
        cy.contains('ARCTIC').should('be.visible');
        cy.contains('89.5, 120').should('be.visible');
      });
      cy.findByRole('dialog').findByRole('button', { name: 'Close' }).click();
      cy.findByLabelText('Search samples').type('MED25');
      cy.findByRole('link', { name: '1 station' }).click();
      cy.findByRole('dialog').within(() => {
        cy.get('[aria-label="Standard station map"]').should('be.visible');
        cy.get('[aria-label="Arctic station map"]').should('not.exist');
    });
  });

  it('exposes both discovery pages under Data and redirects the old path', () => {
    cy.visit('/sample-catalogue');
    cy.location('pathname').should('eq', '/search/samples');
    cy.findByRole('button', { name: 'Data' }).click();
    cy.findByRole('menuitem', { name: 'Access datasets' }).find('a').should('have.attr', 'href', '/search');
    cy.findByRole('menuitem', { name: 'Sample catalogue' }).find('a').should('have.attr', 'href', '/search/samples');
    cy.findByRole('menuitem', { name: 'Data dictionaries' }).find('a').should('have.attr', 'href', '/data-dictionaries');
  });

  it('reports sample request failures instead of showing an empty catalogue', () => {
    cy.intercept('**/api/1/datastore/query/samples?*', { statusCode: 503, body: {} });
    cy.visit('/search/samples');
    cy.findByRole('alert').should('contain', 'Unable to load the sample catalogue').and('contain', '503');
    cy.findByRole('button', { name: 'Retry' }).should('be.visible');
    cy.contains('0 samples found').should('not.exist');
  });

  it('reports biodiversity request failures without claiming a match', () => {
    cy.intercept('**/api/1/datastore/query/biodiversity?*', { statusCode: 503, body: {} });
    cy.visit('/search/samples');
    cy.findByRole('alert').should('contain', 'Some biodiversity results could not be loaded').and('contain', '503');
    cy.contains('tr', 'ONE-BLUE_C03_ARC24_A').find('td').eq(6).should('be.empty');
  });

  it('reports ecotoxicology request failures without claiming a match', () => {
    cy.intercept('**/api/1/datastore/query/bioassays?*', { statusCode: 503, body: {} });
    cy.visit('/search/samples');
    cy.findByRole('alert').should('contain', 'Some ecotoxicology results could not be loaded').and('contain', '503');
    cy.contains('tr', 'ONE-BLUE_C03_ARC24_A').find('td').eq(7).should('be.empty');
  });

  it('shows matched biota common names below the matrix alongside submatrices', () => {
    const distribution = (identifier, title) => ({ identifier, data: { title, format: 'csv' } });
    cy.intercept('**/api/1/search?*', { total: 1, results: {
      campaign: { identifier: 'campaign', title: 'Campaign', theme: ['Sampling Campaign'], '%Ref:distribution': [
        distribution('samples', 'sample.csv'), distribution('biota', 'biota_parameters.csv'),
      ] },
    } });
    cy.intercept('**/api/1/datastore/query/samples?*', { count: 3, results: [
      { sample_code: 'S1', sample_tag: 'A', sample_matrix: 'Biota', sub_matrix: 'Tissue' },
      { sample_code: 'S1', sample_tag: 'B', sample_matrix: 'Biota' },
      { sample_code: 'S2', sample_matrix: 'Biota' },
    ] });
    cy.intercept('**/api/1/datastore/query/biota?*', { count: 2, results: [
      { sample_code: 'S1', common_name: 'Anchovy' }, { sample_tag: 'B', common_name: 'Sardine' },
    ] });
    cy.visit('/search/samples');
    cy.contains('2 samples found').should('be.visible');
    cy.contains('tr', 'S1').find('td').eq(3).within(() => {
      cy.contains('Biota').should('be.visible');
      cy.get('.ant-typography-secondary').should('have.length', 2).first().should('have.text', 'Tissue');
      cy.get('.ant-typography-secondary').last().should('have.text', 'Anchovy, Sardine');
    });
    cy.contains('tr', 'S2').find('td').eq(3).should('have.text', 'Biota').find('.ant-typography-secondary').should('not.exist');
    cy.intercept('**/api/1/datastore/query/biota?*', { statusCode: 503 });
    cy.reload();
    cy.findByRole('alert').should('contain', 'Some biota parameters could not be loaded').and('contain', '503');
    cy.contains('tr', 'S1').find('td').eq(3).should('not.contain', 'Anchovy');
  });

  it('uses the ONE-BLUE favicon', () => {
    cy.visit('/search/samples');
    cy.get('link[rel="icon"]').should('have.attr', 'href', '/one-blue-favicon.png');
    cy.request('/one-blue-favicon.png').its('headers.content-type').should('include', 'image/png');
  });

  it('filters by recorded sea, area keywords and layer on the same record', () => {
    cy.intercept('**/api/1/datastore/query/samples?*', {
      count: 4,
      results: [
        { sample_code: 'GROUPED', sample_tag: 'A', name_of_sea: 'North Sea', name_of_area: 'Northern Coast', layer: 'surface' },
        { sample_code: 'GROUPED', sample_tag: 'B', name_of_sea: 'Other Sea', name_of_area: 'Southern Coast', layer: 'bottom' },
        { sample_code: 'OTHER', sample_tag: 'C', name_of_sea: 'North Sea', name_of_area: 'Southern Coast', layer: 'bottom' },
        { sample_code: 'MISSING', sample_tag: 'D', name_of_sea: '', name_of_area: '', layer: 'N/A' },
      ],
    });
    cy.visit('/search/samples');
    cy.contains('3 samples found').should('be.visible');
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').should('have.length', 2).and('not.contain', 'Northern Coast');
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('North Sea').click();
    cy.findByRole('combobox', { name: 'Area' }).type('sOuTh');
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').should('have.length', 1).contains('Southern Coast').click();
    cy.findByRole('combobox', { name: 'Layers' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').should('have.length', 2).and('not.contain', 'N/A');
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('surface').closest('.ant-select-item-option').should('have.class', 'ant-select-item-option-disabled');
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('bottom').click();
    cy.contains('1 sample found').should('be.visible');
    cy.contains('OTHER').should('be.visible');
    cy.contains('GROUPED').should('not.exist');
    cy.findByRole('combobox', { name: 'Area' }).closest('.ant-select').find('.ant-select-selector').click();
    cy.findByRole('combobox', { name: 'Area' }).type('nOrTh');
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').should('have.length', 1).contains('Northern Coast').closest('.ant-select-item-option').should('have.class', 'ant-select-item-option-disabled');
    cy.findByRole('button', { name: 'Clear filters' }).click();
    cy.findByRole('combobox', { name: 'Area' }).parent().should('not.contain', 'Northern Coast');
    cy.contains('3 samples found').should('be.visible');
  });

  it('updates facet choices from other filters, keyword and column searches', () => {
    cy.intercept('**/api/1/datastore/query/samples?*', {
      count: 3,
      results: [
        { sample_code: 'GROUP', sample_tag: 'A', name_of_sea: 'North Sea', name_of_area: 'North Coast', sample_matrix: 'Water', layer: 'surface', date_of_sampling_start: '2024-01-01' },
        { sample_code: 'GROUP', sample_tag: 'B', name_of_sea: 'South Sea', name_of_area: 'South Coast', sample_matrix: 'Sediment', layer: 'bottom', date_of_sampling_start: '2025-01-01' },
        { sample_code: 'OTHER', sample_tag: 'C', name_of_sea: 'South Sea', name_of_area: 'South Coast', sample_matrix: 'Water', layer: 'deep', date_of_sampling_start: '2025-01-01' },
      ],
    });
    cy.visit('/search/samples');
    cy.contains('2 samples found').should('be.visible');
    cy.get('.sample-catalogue-filters label').then(labels => {
      expect([...labels].map(label => label.textContent)).to.deep.equal(['Sea', 'Area', 'Sampling year', 'Matrix', 'Layers', 'Search samples']);
    });
    cy.findByRole('combobox', { name: 'Matrix' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('Water').click();
    cy.findByRole('combobox', { name: 'Layers' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('bottom').closest('.ant-select-item-option').should('have.class', 'ant-select-item-option-disabled');
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('surface').closest('.ant-select-item-option').should('not.have.class', 'ant-select-item-option-disabled').click();
    cy.findByRole('combobox', { name: 'Layers' }).closest('.ant-select').find('.ant-select-selector').click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('deep').closest('.ant-select-item-option').should('not.have.class', 'ant-select-item-option-disabled');
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('North Sea').closest('.ant-select-item-option').should('not.have.class', 'ant-select-item-option-disabled');
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('South Sea').closest('.ant-select-item-option').should('have.class', 'ant-select-item-option-disabled');
    cy.findByLabelText('Search samples').type('OTHER');
    cy.contains('0 samples found').should('be.visible');
    cy.findByRole('combobox', { name: 'Layers' }).closest('.ant-select').should('contain', 'surface');
    cy.findByRole('button', { name: 'Clear filters' }).click();
    cy.findByRole('button', { name: 'Search Sampled column' }).click();
    cy.findByRole('searchbox', { name: 'Search Sampled' }).type('2024{enter}');
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('North Sea').closest('.ant-select-item-option').should('not.have.class', 'ant-select-item-option-disabled');
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').contains('South Sea').closest('.ant-select-item-option').should('not.have.class', 'ant-select-item-option-disabled');
  });

  it('filters recorded seas without offering missing names as an option', () => {
    cy.intercept('**/api/1/datastore/query/samples?*', {
      count: 2,
      results: [
        { sample_code: 'ARCTIC', name_of_sea: 'Arctic' },
        { sample_code: 'NO_SEA_SAMPLE', name_of_sea: 'N/A' },
      ],
    });
    cy.visit('/search/samples');
    cy.contains('2 samples found').should('be.visible');
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-item-option').should('have.length', 1).and('contain', 'Arctic');
    cy.get('.ant-select-item-option').should('not.contain', 'Unclassified');
    cy.get('.ant-select-item-option').contains('Arctic').click();
    cy.contains('1 sample found').should('be.visible');
    cy.contains('ARCTIC').should('be.visible');
    cy.contains('NO_SEA_SAMPLE').should('not.exist');
    cy.findByRole('button', { name: 'Clear filters' }).click();
    cy.contains('2 samples found').should('be.visible');
    cy.contains('NO_SEA_SAMPLE').should('be.visible');
    cy.contains('ARCTIC').should('be.visible');
  });

  it('displays and filters MedSP as Spanish Coast', () => {
    cy.visit('/search/samples');
    cy.contains('2 samples found').should('be.visible');
    cy.findByRole('combobox', { name: 'Sea' }).click();
    cy.get('.ant-select-item-option').should('contain', 'Spanish Coast').and('not.contain', 'MedSP');
    cy.get('.ant-select-item-option').contains('Spanish Coast').click();
    cy.contains('1 sample found').should('be.visible');
    cy.contains('ONE-BLUE_C03_ARC24_B').should('be.visible');
  });
});
