context('Sampling campaign summaries', () => {
  const samples = [
    { sample_code: 'CODE2', sample_tag: 'A', date_of_sampling_start: '2025-07-25', latitude: '41', longitude: '15', source_sample_code: 'SOURCE-A', silicate_mol_l: '0.000000' },
    { sample_code: 'CODE2', sample_tag: 'B', date_of_sampling_start: '2025-07-25', latitude: '41.000', longitude: '15', source_sample_code: 'SOURCE-B', silicate_mol_l: null },
    { sample_code: 'CODE10', sample_tag: 'C', date_of_sampling_start: '2025-07-26', latitude: '42', longitude: '15', source_sample_code: 'SOURCE-C', silicate_mol_l: '' },
  ];
  const results = [
    { sample_tag: 'A', susdat_id: 'NS1', norman_substance_name: 'Caffeine', concentration: '1.250000000', concentration_units: 'ng/L', anal_method_serial_no: '1', detection_characterisation: 'detected quantitatively' },
    { sample_tag: 'A', susdat_id: 'NS1', norman_substance_name: 'Caffeine', concentration: '2.5', concentration_units: 'ng/L', anal_method_serial_no: '2', detection_characterisation: 'detected quantitatively' },
    { sample_tag: 'B', susdat_id: 'NS1', detection_characterisation: 'not detected' },
    { sample_tag: 'C', susdat_id: 'NS2', concentration: '<LOD', concentration_units: 'ng/L', limit_of_detection: '0.010000', limit_of_quantification: '0.050000', detection_characterisation: 'detected qualitatively' },
    { sample_tag: 'C', susdat_id: 'NS2', concentration: '<LOQ', concentration_units: 'ug/L', limit_of_detection: '0.020000', limit_of_quantification: '0.100000', detection_characterisation: 'detected qualitatively' },
  ];
  const metadata = campaign => ({
    identifier: 'summary-test',
    title: 'Summary test dataset',
    theme: campaign ? [{ identifier: 'campaign', data: 'Sampling Campaign' }] : [],
    distribution: [
      ['samples', 'sample'], ['results', 'analytical_results'],
      ['chemicals', 'chemical_compounds'], ['methods', 'analytical_methods'],
    ].map(([identifier, title]) => ({
      identifier,
      data: { title: `${title}_2025-12-22_uuid.csv`, format: 'csv', downloadURL: `https://example.test/${title}.csv` },
    })),
  });

  beforeEach(() => {
    cy.intercept('https://gibs.earthdata.nasa.gov/**', {
      statusCode: 200, headers: { 'content-type': 'image/png' },
      body: Cypress.Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0AAAAABJRU5ErkJggg==', 'base64'),
    });
    cy.intercept('**/metastore/schemas/dataset/items/summary-test?*', metadata(true));
    cy.intercept('**/sites/default/files/uploaded_resources/ONE-BLUE%20suspect%20list.csv', {
      headers: { 'content-type': 'text/csv' },
      body: 'NORMAN_ID,Chemical Group\nNS1,Pharmaceutical\nNS2,Industrial chemical\n',
    });
    cy.intercept('**/sites/default/files/uploaded_resources/msfd_regions_202609.csv', {
      headers: { 'content-type': 'text/csv' },
      body: 'region_name,subregion_name,geom_wkt\nMediterranean Sea,Test Sea,"POLYGON ((14 40, 16 40, 16 41.5, 14 41.5, 14 40))"\n',
    });
    cy.intercept('**/datastore/query/*?*', request => {
      const id = new URL(request.url).pathname.split('/').pop();
      const rows = id === 'samples' ? samples : id === 'results' ? results : id === 'methods'
        ? [{ anal_method_serial_no: '1' }, { anal_method_serial_no: '1' }, { anal_method_serial_no: '2' }]
        : [{ susdat_id: 'NS1' }, { susdat_id: 'NS2' }];
      request.reply({
        count: rows.length, results: rows,
        schema: { [id]: { fields: Object.fromEntries(Object.keys(rows[0]).map(key => [key, { type: 'text' }])) } },
      });
    });
  });

  it('summarizes matched MSFD regions and aligns sample actions at bottom-right', () => {
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    const verify = () => {
      cy.get('.campaign-samples').within(() => {
        cy.contains('.ant-statistic', 'MSFD regions').should('contain', 'Mediterranean Sea — Test Sea');
        cy.contains('1 of 2 mapped sample locations matched available MSFD regions.').should('be.visible');
        cy.get('.ant-card-body').then(body => {
          const bounds = body[0].getBoundingClientRect();
          const buttons = body.find('.campaign-card-actions button').toArray().map(button => button.getBoundingClientRect());
          expect(buttons).to.have.length(2);
          expect(Math.abs(buttons[0].top - buttons[1].top)).to.be.lessThan(1);
          expect(Math.abs(buttons[1].right - (bounds.right - 12))).to.be.lessThan(2);
          expect(bounds.bottom - buttons[1].bottom).to.be.lessThan(30);
        });
      });
    };
    verify();
    cy.viewport(375, 800);
    verify();
  });

  it('reports MSFD errors and permits retry', () => {
    cy.intercept({ url: '**/sites/default/files/uploaded_resources/msfd_regions_202609.csv', times: 1 }, { statusCode: 503 });
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-samples').within(() => {
      cy.findByRole('alert').should('contain', 'Unable to load MSFD regions');
      cy.findByRole('button', { name: 'Retry' }).click();
      cy.contains('.ant-statistic', 'MSFD regions').should('contain', 'Test Sea');
    });
  });

  it('places a prominent sample card above chemical results and disabled future analyses', () => {
    cy.visit('/dataset/summary-test');
    cy.get('.campaign-overview').should('be.visible').within(() => {
      cy.get('.campaign-overview-map').should('be.visible').find('.leaflet-interactive').should('have.length', 0);
      cy.get('.leaflet-overlay-pane path').should('have.length', 2);
      cy.get('.leaflet-control-zoom, .ant-statistic').should('not.exist');
    });
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-overview').should('be.visible');
    cy.get('.campaign-resource-card h2').then(headings => {
      expect([...headings].map(heading => heading.textContent)).to.deep.equal(['Samples', 'Chemical analysis', 'Biodiversity', 'Ecotoxicology']);
    });
    cy.get('.campaign-samples').within(() => {
      cy.contains('.ant-statistic', 'Total records').find('.ant-statistic-content-value').should('have.text', '2');
      cy.get('.lucide-test-tubes').should('exist');
    });
    cy.get('.campaign-chemistry').should('contain', '5 chemical analysis results across 2 substances').find('.lucide-microscope').should('exist');
    cy.get('.campaign-coming-soon').first().find('.lucide-germ').should('exist');
    cy.get('.campaign-coming-soon').last().find('.lucide-flask-conical').should('exist');
    cy.get('.campaign-coming-soon').should('have.length', 2).each(card => {
      cy.wrap(card).should('not.contain', 'Coming soon');
      cy.wrap(card).find('button').should('be.disabled');
    });
    cy.findAllByRole('button', { name: 'Explore', exact: true }).should('have.length', 4);
    cy.get('.campaign-samples, .campaign-chemistry').each(card => {
      cy.wrap(card).findByRole('button', { name: 'Download', exact: true }).should('be.enabled');
    });
    cy.get('.ant-modal').should('not.exist');
  });

  it('counts matched chemical groups and exports only the selected group', () => {
    cy.visit('/dataset/summary-test');
    cy.window().then(win => {
      cy.stub(win.URL, 'createObjectURL').callsFake(blob => { win.exportedBlob = blob; return 'blob:test'; });
      cy.stub(win.URL, 'revokeObjectURL');
      cy.stub(win.HTMLAnchorElement.prototype, 'click');
    });
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').within(() => {
      cy.contains('5 chemical analysis results across 2 substances and 2 chemical groups').should('be.visible');
      cy.findByRole('button', { name: 'Download', exact: true }).click();
    });
    cy.get('.ant-dropdown:visible').within(() => {
      cy.get('[role="menuitem"]').first().should('contain', 'Results for all chemicals');
      cy.findByRole('link', { name: 'Results for all chemicals', exact: true }).should('have.attr', 'href', 'https://example.test/analytical_results.csv').and('have.css', 'font-weight', '600');
      cy.findByRole('link', { name: 'Compounds analysed' }).should('be.visible');
      cy.findByRole('link', { name: 'Analytical Methods' }).should('be.visible');
      cy.findByRole('menuitem', { name: 'Results for Industrial chemicals' }).should('be.visible').and('have.css', 'padding-left', '28px');
      cy.findByRole('menuitem', { name: 'Results for Pharmaceuticals' }).click();
    });
    cy.window().then(win => win.exportedBlob.text()).then(text => {
      expect(text).to.contain('NS1');
      expect(text).not.to.contain('NS2');
      expect(text).to.contain('Caffeine');
    });
  });

  it('downloads only samples in a selected available matrix', () => {
    const matrices = ['Seawater', ' seawater ', 'Sediment', 'Sea ice', 'Snow', 'Air', 'Biota', 'N/A'];
    const rows = matrices.map((sample_matrix, index) => ({
      sample_matrix, sample_code: `CODE${index}`, sample_tag: `TAG${index}`, latitude: '41', longitude: '15', date_of_sampling_start: '2025-07-25',
    }));
    cy.intercept('**/datastore/query/samples?*', { count: rows.length, results: rows });
    cy.visit('/dataset/summary-test');
    cy.window().then(win => {
      cy.stub(win.URL, 'createObjectURL').callsFake(blob => { win.exportedBlob = blob; return 'blob:test'; });
      cy.stub(win.URL, 'revokeObjectURL');
      cy.stub(win.HTMLAnchorElement.prototype, 'click');
    });
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-samples').findByRole('button', { name: 'Download', exact: true }).click();
    cy.get('.ant-dropdown:visible').within(() => {
      cy.findByRole('link', { name: 'All Samples', exact: true }).should('have.attr', 'href', 'https://example.test/sample.csv');
      ['Seawater', 'Sediment', 'Sea ice', 'Snow', 'Air', 'Biota'].forEach(label =>
        cy.findByRole('menuitem', { name: label, exact: true }).should('be.visible')
      );
      cy.findByRole('menuitem', { name: 'Seawater', exact: true }).click();
    });
    cy.window().then(win => win.exportedBlob.text()).then(text => {
      expect(text).to.contain('TAG0');
      expect(text).to.contain('TAG1');
      expect(text).not.to.contain('TAG2');
      expect(text).not.to.contain('TAG7');
    });
  });

  it('reports classification errors without hiding original downloads and supports retry', () => {
    cy.intercept({ url: '**/sites/default/files/uploaded_resources/ONE-BLUE%20suspect%20list.csv', times: 1 }, { statusCode: 503 });
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').within(() => {
      cy.findByRole('alert').should('contain', 'Unable to load chemical classification');
      cy.findByRole('button', { name: 'Download', exact: true }).should('be.enabled');
      cy.findByRole('button', { name: 'Retry' }).click();
      cy.contains('2 chemical groups').should('be.visible');
    });
  });

  it('excludes unmatched chemicals from the group count and offers them as a subset', () => {
    cy.intercept('**/sites/default/files/uploaded_resources/ONE-BLUE%20suspect%20list.csv', {
      headers: { 'content-type': 'text/csv' }, body: 'NORMAN_ID,Chemical Group\nNS1,Pharmaceutical\n',
    });
    cy.visit('/dataset/summary-test');
    cy.window().then(win => {
      cy.stub(win.URL, 'createObjectURL').callsFake(blob => { win.exportedBlob = blob; return 'blob:test'; });
      cy.stub(win.URL, 'revokeObjectURL');
      cy.stub(win.HTMLAnchorElement.prototype, 'click');
    });
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').within(() => {
      cy.contains('2 substances and 1 chemical group').should('be.visible');
      cy.contains('not classified').should('not.exist');
      cy.findByRole('button', { name: 'Download', exact: true }).click();
    });
    cy.get('.ant-dropdown:visible').findByRole('menuitem', { name: 'Results for other chemicals' }).click();
    cy.window().then(win => win.exportedBlob.text()).then(text => {
      expect(text).to.contain('NS2');
      expect(text).not.to.contain('NS1');
    });
  });

  it('omits the group count when no chemicals match the classification', () => {
    cy.intercept('**/sites/default/files/uploaded_resources/ONE-BLUE%20suspect%20list.csv', {
      headers: { 'content-type': 'text/csv' }, body: 'NORMAN_ID,Chemical Group\nNS999,Pharmaceutical\n',
    }).as('classification');
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.wait('@classification');
    cy.get('.campaign-chemistry').within(() => {
      cy.contains('5 chemical analysis results across 2 substances').should('be.visible');
      cy.contains('chemical groups').should('not.exist');
      cy.findByRole('button', { name: 'Download', exact: true }).click();
    });
    cy.get('.ant-dropdown:visible').findByRole('menuitem', { name: 'Results for other chemicals' }).should('be.visible');
  });

  it('exports all result rows and retains original links when several files exist', () => {
    const dataset = metadata(true);
    dataset.distribution.push({
      identifier: 'results-2',
      data: { title: 'analytical_results_second.csv', format: 'csv', downloadURL: 'https://example.test/second.csv' },
    });
    cy.intercept('**/metastore/schemas/dataset/items/summary-test?*', dataset);
    cy.intercept('**/datastore/query/results-2?*', { count: 1, results: [{ susdat_id: 'NS1', sample_tag: 'SECOND' }] });
    cy.visit('/dataset/summary-test');
    cy.window().then(win => {
      cy.stub(win.URL, 'createObjectURL').callsFake(blob => { win.exportedBlob = blob; return 'blob:test'; });
      cy.stub(win.URL, 'revokeObjectURL');
      cy.stub(win.HTMLAnchorElement.prototype, 'click');
    });
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').contains('6 chemical analysis results').should('be.visible');
    cy.get('.campaign-chemistry').findByRole('button', { name: 'Download', exact: true }).click();
    cy.get('.ant-dropdown:visible').within(() => {
      cy.findByRole('link', { name: /analytical_results_2025/ }).should('have.attr', 'href', 'https://example.test/analytical_results.csv');
      cy.findByRole('link', { name: 'analytical_results_second.csv' }).should('have.attr', 'href', 'https://example.test/second.csv');
      cy.findByRole('menuitem', { name: 'Results for all chemicals', exact: true }).click();
    });
    cy.window().then(win => win.exportedBlob.text()).then(text => {
      expect(text).to.contain('SECOND');
      expect(text).to.contain('Caffeine');
    });
  });

  it('shows grouped biodiversity summaries and explores relative abundance without generic previews', () => {
    const dataset = metadata(true);
    dataset.distribution.push(
      { identifier: 'bio', data: { title: 'biodiversity_results_uuid.csv', format: 'csv', downloadURL: 'https://example.test/bio.csv' } },
      { identifier: 'bio-summary', data: { title: 'biodiversity_summary_results_uuid.csv', format: 'csv', downloadURL: 'https://example.test/bio-summary.csv' } },
    );
    const bio = [
      { sample_tag: 'A', analysis_type: 'metabarcoding', measurement_type: 'nucleic_acid_concentration', measurement_value: '46.000', measurement_unit: 'ng/uL' },
      { sample_tag: 'A', analysis_type: 'metagenomics', measurement_type: 'read_count', measurement_value: '12300', measurement_unit: 'reads' },
      { sample_tag: 'A', analysis_type: 'metabarcoding', measurement_type: 'observed_asv_richness', measurement_value: '855', measurement_unit: 'ASVs' },
      { sample_tag: 'A', analysis_type: 'metabarcoding', measurement_type: 'goods_coverage', measurement_value: '96.50', measurement_unit: 'percent' },
      { sample_tag: 'A', analysis_type: 'metabarcoding', feature_name: 'Pseudomonadota', measurement_type: 'relative_abundance', measurement_value: '69.80', measurement_unit: 'percent' },
      { sample_tag: 'B', analysis_type: 'metagenomics', feature_name: 'Pseudomonadota', measurement_type: 'relative_abundance', measurement_value: '2', measurement_unit: 'percent' },
    ];
    const summary = ['observed_asv_richness', 'shannon_index'].flatMap((measurement_type, index) =>
      ['minimum', 'median', 'maximum'].map((statistic, n) => ({
        analysis_id: 'MB-16S', group_id: 'water', group_label: 'Sea water',
        group_definition: 'Pooled across campaigns', measurement_type, statistic, measurement_value: String(index ? n + 6 : (n + 1) * 100),
      }))
    );
    summary.push(...summary.map(row => ({ ...row, group_id: 'sediment', group_label: 'Sea sediment', group_definition: 'Sediment samples' })));
    cy.intercept('**/metastore/schemas/dataset/items/summary-test?*', dataset);
    cy.intercept('**/datastore/query/bio?*', { count: bio.length, results: bio });
    cy.intercept('**/datastore/query/bio-summary?*', { count: summary.length, results: summary });
    cy.visit('/dataset/summary-test');
    cy.window().then(win => {
      cy.stub(win.URL, 'createObjectURL').callsFake(blob => { win.exportedBlob = blob; return 'blob:test'; });
      cy.stub(win.URL, 'revokeObjectURL');
      cy.stub(win.HTMLAnchorElement.prototype, 'click');
    });
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-biodiversity').within(() => {
      cy.contains('4 metabarcoding and 2 metagenomics analysis results for water and sediment samples.').should('be.visible');
      cy.get('.campaign-card-summary strong').then(numbers => {
        expect([...numbers].map(number => number.textContent)).to.deep.equal(['4', '2']);
      });
      cy.contains('Observed ASV richness').should('not.exist');
      cy.contains('Shannon index').should('not.exist');
      cy.findByRole('button', { name: 'Download', exact: true }).click();
    });
    cy.get('.ant-dropdown:visible').within(() => {
      cy.findByRole('link', { name: 'All results', exact: true }).should('have.attr', 'href', 'https://example.test/bio.csv');
      cy.findByRole('link', { name: 'Biodiversity summary results' }).should('have.attr', 'href', 'https://example.test/bio-summary.csv');
      cy.findByRole('menuitem', { name: 'Metabarcoding' }).should('be.visible');
      cy.findByRole('menuitem', { name: 'Metagenomics' }).click();
    });
    cy.window().then(win => win.exportedBlob.text()).then(text => {
      expect(text).to.contain('metagenomics');
      expect(text).not.to.contain('metabarcoding');
      expect(text).to.contain('Pseudomonadota');
    });
    cy.get('.campaign-biodiversity').findByRole('button', { name: 'Explore', exact: true }).click();
    cy.get('#resource_bio, #resource_bio-summary').should('not.exist');
    cy.findByRole('dialog').within(() => {
      cy.get('.biodiversity-summary-groups').should('have.css', 'display', 'flex').find('.biodiversity-summary-group').should('have.length', 2);
      cy.contains('Sea water (MB-16S)').should('be.visible');
      cy.contains('Sea sediment (MB-16S)').should('be.visible');
      cy.contains('Pooled across campaigns').should('be.visible');
      cy.contains('Observed ASV richness (min / median / max): 100 / 200 / 300').should('be.visible');
      cy.contains('Shannon index (min / median / max): 6 / 7 / 8').should('be.visible');
      cy.contains('th', 'A').should('contain', 'Nucleic acid concentration: 46 ng/uL').and('contain', 'Reads: 12300 reads')
        .and('contain', 'ASV richness: 855 ASVs').and('contain', "Good's coverage: 96.5 %");
      cy.contains('th', 'B').should('contain', 'Reads: Unavailable');
      cy.contains('tr', 'Pseudomonadota').should('contain', '69.8 %').and('contain', '2 %');
    });
  });

  it('keeps biodiversity downloads and exploration available when summary loading fails', () => {
    const dataset = metadata(true);
    dataset.distribution.push(
      { identifier: 'bio', data: { title: 'biodiversity_results_uuid.csv', format: 'csv', downloadURL: 'https://example.test/bio.csv' } },
      { identifier: 'bio-summary', data: { title: 'biodiversity_summary_results_uuid.csv', format: 'csv', downloadURL: 'https://example.test/bio-summary.csv' } },
    );
    cy.intercept('**/metastore/schemas/dataset/items/summary-test?*', dataset);
    cy.intercept('**/datastore/query/bio?*', { count: 1, results: [{ sample_tag: 'A', feature_name: 'Species', measurement_type: 'relative_abundance', measurement_value: '1' }] });
    cy.intercept('**/datastore/query/bio-summary?*', { count: 0, results: [] });
    cy.intercept({ url: '**/datastore/query/bio-summary?*', times: 1 }, { statusCode: 503 });
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-biodiversity').within(() => {
      cy.findByRole('alert').should('contain', 'Unable to load biodiversity summaries');
      cy.contains('1 unclassified analysis result.').should('be.visible');
      cy.findByRole('button', { name: 'Explore', exact: true }).should('be.enabled');
      cy.findByRole('button', { name: 'Download', exact: true }).should('be.enabled');
      cy.findByRole('button', { name: 'Retry' }).click();
      cy.findByRole('button', { name: 'Explore', exact: true }).click();
    });
    cy.findByRole('dialog').within(() => {
      cy.contains('Biodiversity summary statistics unavailable.').should('be.visible');
    });
  });

  it('allows exploration of summaries when biodiversity results are absent', () => {
    const dataset = metadata(true);
    dataset.distribution.push({ identifier: 'bio-summary', data: { title: 'biodiversity_summary_results_uuid.csv', format: 'csv', downloadURL: 'https://example.test/bio-summary.csv' } });
    const rows = [{ group_id: 'water', group_label: 'Sea water', measurement_type: 'shannon_index', statistic: 'median', measurement_value: '7' }];
    cy.intercept('**/metastore/schemas/dataset/items/summary-test?*', dataset);
    cy.intercept('**/datastore/query/bio-summary?*', { count: rows.length, results: rows });
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-biodiversity').within(() => {
      cy.contains('Biodiversity analysis results for water samples.').should('be.visible');
      cy.findByRole('button', { name: 'Explore', exact: true }).click();
    });
    cy.findByRole('dialog').within(() => {
      cy.contains('Sea water').should('be.visible');
      cy.contains('Shannon index (min / median / max): Unavailable / 7 / Unavailable').should('be.visible');
      cy.contains('Biodiversity results file not available.').should('be.visible');
    });
  });

  it('handles Arctic, missing and invalid sample coordinates in the overview map', () => {
    const rows = [
      { sample_code: 'A', latitude: '80', longitude: '15' },
      { sample_code: 'B', latitude: '0', longitude: '0' },
      { sample_code: 'C', latitude: '', longitude: '2' },
    ];
    cy.intercept('**/datastore/query/samples?*', { count: rows.length, results: rows });
    cy.visit('/dataset/summary-test');
    cy.get('.campaign-overview').within(() => {
      cy.get('[aria-label="Arctic station map"]').should('be.visible');
      cy.get('.leaflet-overlay-pane path').should('have.length', 1);
      cy.contains('2 sample records have no usable coordinates and are not mapped.').should('be.visible');
    });
  });

  it('explains when samples cannot be mapped', () => {
    cy.intercept('**/datastore/query/samples?*', {
      count: 1, results: [{ sample_code: 'A', latitude: '0', longitude: '0' }],
    });
    cy.visit('/dataset/summary-test');
    cy.get('.campaign-overview').within(() => {
      cy.contains('No usable sample coordinates available.').should('be.visible');
      cy.get('.campaign-overview-map').should('not.exist');
    });
  });

  it('reports map tile failures while retaining the sample markers', () => {
    cy.intercept('https://gibs.earthdata.nasa.gov/**', { statusCode: 503 });
    cy.visit('/dataset/summary-test');
    cy.get('.campaign-overview').within(() => {
      cy.contains('Some map tiles could not be loaded.').should('be.visible');
      cy.get('.leaflet-overlay-pane path').should('have.length', 2);
    });
  });

  it('reports failed sample loading in the map overview and permits retry', () => {
    cy.intercept({ url: '**/datastore/query/samples?*', times: 1 }, { statusCode: 503, body: {} });
    cy.visit('/dataset/summary-test');
    cy.get('.campaign-overview').within(() => {
      cy.findByRole('alert').should('be.visible');
      cy.findByRole('button', { name: 'Retry' }).click();
      cy.get('.leaflet-overlay-pane path').should('have.length', 2);
    });
  });

  it('formats the concentration matrix without method labels, redundant zeros or units on limits', () => {
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').findByRole('button', { name: 'Explore', exact: true }).click();
    cy.findByRole('dialog').within(() => {
      cy.contains('th', 'norman_substance_name').should('be.visible');
      cy.contains('th', 'A').should('be.visible');
      cy.contains('Caffeine').should('be.visible');
      cy.contains('1.25 ng/L').should('be.visible');
      cy.contains('2.5 ng/L').should('be.visible');
      cy.contains('Method:').should('not.exist');
      cy.contains('1.250000000').should('not.exist');
      cy.contains('<LOD').should('have.text', '<LOD');
      cy.contains('<LOQ').should('have.text', '<LOQ');
      cy.get('.ant-table-tbody tr.ant-table-row').first().find('td').eq(2).should('have.text', '-');
    });
  });

  it('uses a single dash for unavailable concentrations and preserves valid values in mixed cells', () => {
    const concentrations = ['NS', 'Concentration unavailable', 'N/A', '', null, '   '];
    const rows = concentrations.map((concentration, index) => ({
      sample_tag: `S${index}`,
      susdat_id: 'NS1',
      norman_substance_name: 'Caffeine',
      concentration,
      concentration_units: 'ng/L',
      detection_characterisation: 'detected quantitatively',
    }));
    rows.push({ ...rows[0], concentration: '0.00000' }, { ...rows[1], concentration: 'N/A' });
    cy.intercept('**/datastore/query/results?*', {
      count: rows.length, results: rows,
      schema: { results: { fields: Object.fromEntries(Object.keys(rows[0]).map(key => [key, { type: 'text' }])) } },
    });
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').findByRole('button', { name: 'Explore', exact: true }).click();
    cy.findByRole('dialog').within(() => {
      cy.get('.ant-table-tbody tr.ant-table-row').first().find('td').then(cells => {
        expect([...cells].slice(1).map(cell => cell.textContent)).to.deep.equal(['0 ng/L', '-', '-', '-', '-', '-']);
      });
    });
  });

  it('shows row-specific CSV limits on hover or keyboard focus without changing cell labels', () => {
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').findByRole('button', { name: 'Explore', exact: true }).click();
    cy.findByRole('dialog').contains('span', /^<LOD$/).trigger('mouseover');
    cy.findByRole('tooltip', { name: 'Limit of detection: 0.01 ng/L' }).should('be.visible');
    cy.findByRole('dialog').contains('span', /^<LOD$/).should('have.text', '<LOD').trigger('mouseout');
    cy.findByRole('dialog').contains('span', /^<LOQ$/).focus();
    cy.findByRole('tooltip', { name: 'Limit of quantification: 0.1 ug/L' }).should('be.visible');
    cy.findByRole('dialog').contains('span', /^<LOQ$/).should('have.text', '<LOQ');
  });

  it('filters substances by partial name or ID, handles no matches, and resets the table', () => {
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').findByRole('button', { name: 'Explore', exact: true }).click();
    const search = query => {
      cy.findByRole('dialog').find('thead .ant-table-filter-trigger').first().click();
      cy.findByRole('searchbox', { name: 'Search substances' }).clear().type(query);
      cy.get('.ant-table-filter-dropdown:visible').findByRole('button', { name: 'Search', exact: true }).click();
    };
    search(' cAfFe ');
    cy.findByRole('dialog').find('.ant-table-tbody tr.ant-table-row').should('have.length', 1).and('contain', 'Caffeine');
    search('ns2');
    cy.findByRole('dialog').find('.ant-table-tbody tr.ant-table-row').should('have.length', 1).and('contain', 'NS2');
    search('no-such-substance');
    cy.findByRole('dialog').find('.ant-table-tbody tr.ant-table-row').should('not.exist');
    cy.findByRole('dialog').find('thead .ant-table-filter-trigger').first().click();
    cy.get('.ant-table-filter-dropdown:visible').findByRole('button', { name: 'Reset', exact: true }).click();
    cy.findByRole('dialog').find('.ant-table-tbody tr.ant-table-row').should('have.length', 2);
  });

  it('retains source column names and formats numeric values in record tables', () => {
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-resource-card').first().findByRole('button', { name: 'Explore', exact: true }).click();
    cy.findByRole('dialog').within(() => {
      cy.contains('th', 'sample_tag').should('be.visible');
      cy.contains('th', 'date_of_sampling_start').should('be.visible');
      cy.contains('th', 'source_sample_code').should('not.exist');
      cy.contains('td', 'SOURCE-A').should('not.exist');
      cy.contains('td', '41.000').should('not.exist');
      cy.contains('td', '41').should('have.text', '41');
      cy.get('thead th').then(headers => {
        const index = [...headers].findIndex(header => header.textContent.includes('silicate_mol_l'));
        expect(index).to.be.at.least(0);
        cy.get('tbody tr.ant-table-row').eq(0).find('td').eq(index).should('have.text', '0');
        cy.get('tbody tr.ant-table-row').eq(1).find('td').eq(index).should('have.text', '-');
        cy.get('tbody tr.ant-table-row').eq(2).find('td').eq(index).should('have.text', '-');
      });
    });
  });

  it('searches and sorts sample table columns independently', () => {
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-samples').findByRole('button', { name: 'Explore', exact: true }).click();
    cy.findByRole('dialog').find('thead th').filter((_, th) => th.textContent.includes('sample_code')).first().find('.ant-table-filter-trigger').click();
    cy.findByRole('searchbox', { name: 'Search sample_code' }).type('code2');
    cy.get('.ant-table-filter-dropdown:visible').findByRole('button', { name: 'Search', exact: true }).click();
    cy.findByRole('dialog').find('tbody tr.ant-table-row').should('have.length', 2);
    cy.findByRole('dialog').find('thead th').filter((_, th) => th.textContent.includes('sample_code')).first().find('.ant-table-filter-trigger').click();
    cy.get('.ant-table-filter-dropdown:visible').findByRole('button', { name: 'Reset', exact: true }).click();
    cy.findByRole('dialog').find('tbody tr.ant-table-row').should('have.length', 3);
    cy.findByRole('dialog').find('thead th').filter((_, th) => th.textContent.includes('latitude')).first().click();
    cy.findByRole('dialog').find('tbody tr.ant-table-row').first().find('td').eq(3).should('have.text', '41');
    cy.findByRole('dialog').find('thead th').filter((_, th) => th.textContent.includes('latitude')).first().click();
    cy.findByRole('dialog').find('tbody tr.ant-table-row').first().find('td').eq(3).should('have.text', '42');
    cy.findByRole('dialog').find('thead th').filter((_, th) => th.textContent.includes('longitude')).first().find('.ant-table-filter-trigger').click();
    cy.findByRole('searchbox', { name: 'Search longitude' }).type('15');
    cy.get('.ant-table-filter-dropdown:visible').findByRole('button', { name: 'Search', exact: true }).click();
    cy.findByRole('dialog').find('tbody tr.ant-table-row').should('have.length', 3);
  });

  it('uses the site font, white overview header text and colored Lucide actions', () => {
    cy.visit('/dataset/summary-test');
    cy.get('.campaign-overview .ant-card-head').should('have.css', 'color', 'rgb(255, 255, 255)');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('body').invoke('css', 'font-family').then(font => {
      cy.get('.campaign-overview .ant-card-head').should('have.css', 'font-family', font);
      cy.get('.campaign-resource-card .ant-statistic').first().should('have.css', 'font-family', font);
      cy.get('.campaign-resource-card').first().findByRole('button', { name: 'Explore', exact: true }).click();
      cy.findByRole('dialog').find('.ant-table').should('have.css', 'font-family', font);
      cy.findByRole('dialog').findByRole('button', { name: 'Close', exact: true }).click();
    });
    cy.get('.campaign-explore').first().should('have.css', 'background-color', 'rgb(255, 214, 102)').find('.lucide-compass').should('exist');
    cy.findAllByRole('button', { name: 'Download', exact: true }).first()
      .should('have.css', 'background-color', 'rgb(42, 108, 163)').find('.lucide-download').should('exist');
  });

  it('uses the overview spinner while dataset metadata loads', () => {
    cy.intercept('**/metastore/schemas/dataset/items/summary-test?*', { delay: 1000, body: metadata(true) });
    cy.visit('/dataset/summary-test');
    cy.findByRole('status', { name: 'Loading dataset' }).find('.ant-spin').should('be.visible');
    cy.get('.spinner-border').should('not.exist');
    cy.findByRole('tab', { name: 'Metadata', exact: true }).should('be.visible');
  });

  it('keeps ordinary resource downloads without previews outside campaigns', () => {
    cy.intercept('**/metastore/schemas/dataset/items/summary-test?*', metadata(false));
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-overview, .campaign-resource-grid').should('not.exist');
    cy.get('#resource_samples .dc-resource a').first().should('have.text', 'sample_2025-12-22_uuid.csv');
    cy.get('#resource_samples .dc-datatable').should('not.exist');
  });

  it('does not show previews for additional campaign resources', () => {
    const dataset = metadata(true);
    dataset.distribution.push({
      identifier: 'extra', data: { title: 'other_data.csv', format: 'csv', downloadURL: 'https://example.test/other.csv' },
    });
    cy.intercept('**/metastore/schemas/dataset/items/summary-test?*', dataset);
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('#resource_extra .dc-resource a').should('have.attr', 'href', 'https://example.test/other.csv');
    cy.get('#resource_extra .dc-datatable').should('not.exist');
  });

  it('keeps downloads available on summary errors and supports retry', () => {
    cy.intercept({ url: '**/datastore/query/results?*', times: 1 }, { statusCode: 503, body: {} });
    cy.visit('/dataset/summary-test');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.campaign-chemistry').within(() => {
      cy.findByRole('alert').should('be.visible');
      cy.findByRole('button', { name: 'Download', exact: true }).should('be.visible');
      cy.findByRole('button', { name: 'Explore', exact: true }).should('be.disabled');
      cy.findByRole('button', { name: 'Retry', exact: true }).click();
      cy.findByRole('button', { name: 'Explore', exact: true }).should('be.enabled');
      cy.findByRole('alert').should('not.exist');
    });
  });
});
