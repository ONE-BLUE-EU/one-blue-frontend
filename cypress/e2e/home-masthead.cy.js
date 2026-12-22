describe('Home masthead', () => {
  beforeEach(() => {
    cy.intercept('**/api/1/metastore/schemas/dataset/items?*', []);
    cy.intercept('**/api/1/metastore/schemas/theme/items', [{ identifier: 'campaign', data: 'Sampling Campaign' }]);
    cy.intercept('**/api/1/search?*', { total: 0, results: {} });
  });

  it('links to the Atlas, places User area in the footer and opens the Data menu', () => {
    cy.visit('/');
    cy.findByRole('heading', { name: 'Welcome to the CECsMarineDB' }).should('be.visible');
    cy.get('.site-header').should('have.css', 'background-color', 'rgba(0, 0, 0, 0)');
    cy.get('.home-hero').within(() => {
      cy.findByRole('link', { name: 'Explore the ONE-BLUE Atlas' }).should('have.attr', 'href', 'https://map.one-blue.eu');
      cy.findByRole('link', { name: 'Explore the ONE-BLUE Atlas' }).should('have.attr', 'target', '_blank');
      cy.findByRole('link', { name: 'User area' }).should('not.exist');
      cy.get('.home-hero-image img').should('be.visible').and(image => expect(image[0].naturalWidth).to.be.greaterThan(0));
      cy.contains('Ocean research, connected').should('not.exist');
      cy.contains('Marine data').should('not.exist');
      cy.get('.home-hero-image').then(image => {
        expect(image[0].getBoundingClientRect().height).to.equal(image[0].parentElement.getBoundingClientRect().height);
      });

    });
    cy.get('.dc-footer .social').next('.footer-user-area').findByRole('link', { name: 'User area' })
      .should('have.attr', 'href', '/user').and('have.css', 'border-radius', '8px').and('have.css', 'font-size', '14px');
    cy.get('.dc-footer .social a').last().then(social => {
      cy.get('.footer-user-area a').then(user => {
        expect(user[0].getBoundingClientRect().top - social[0].getBoundingClientRect().bottom).to.be.at.least(12);
      });
    });
    cy.findByRole('button', { name: 'Browse data' }).click();
    cy.findByRole('button', { name: 'Data' }).should('have.attr', 'aria-expanded', 'true');
    cy.findByRole('menuitem', { name: 'Sample catalogue' }).should('be.visible');
    cy.focused().should('have.attr', 'role', 'menuitem');
    cy.location('pathname').should('eq', '/');
  });

  [1100, 375].forEach(width => {
    it(`uses the homepage masthead background on other pages at ${width}px`, () => {
      cy.viewport(width, 700);
      cy.visit('/');
      cy.get('.home-layout').should('have.css', 'background-image').then(background => {
        expect(background).to.contain('linear-gradient');
        cy.visit('/about');
        cy.get('.site-header').should('have.css', 'background-image', background);
        cy.get('.dc-main-navigation').should('have.css', 'background-color', 'rgba(0, 0, 0, 0)');
      });
    });
  });

  it('counts campaign datasets, sample records and result records across datasets', () => {
    const resource = (identifier, title) => ({ identifier, data: { title, format: 'csv' } });
    const campaign = { identifier: 'c', theme: ['Sampling Campaign'], '%Ref:distribution': [
      resource('samples', 'sample.csv'), resource('samples2', 'samples_extra.csv'), resource('chem', 'analytical_results.csv'),
    ] };
    const other = { identifier: 'o', theme: ['External sources'], '%Ref:distribution': [
      resource('eco', 'ecotoxicology_results.csv'), resource('other-samples', 'sample.csv'),
    ] };
    cy.intercept('**/api/1/search?*', request => {
      const campaignSearch = new URL(request.url).searchParams.has('theme');
      request.reply(campaignSearch ? { total: 1, results: { c: campaign } } : { total: 2, results: { c: campaign, o: other } });
    });
    cy.intercept('**/api/1/datastore/query/samples?*', { count: 4, results: [{ sample_code: 'A' }] }).as('sampleCount');
    cy.intercept('**/api/1/datastore/query/samples2?*', { count: 2, results: [{ sample_code: 'A' }] }).as('sampleCount2');
    cy.intercept('**/api/1/datastore/query/chem?*', { count: 7, results: [{}] }).as('chemCount');
    cy.intercept('**/api/1/datastore/query/eco?*', { count: 4, results: [{}] }).as('ecoCount');
    cy.visit('/');
    cy.get('.home-statistics').within(() => {
      cy.contains('.home-statistic', 'Campaign datasets').should('contain', '1').find('a').should('have.attr', 'href', '/search?theme=Sampling%20Campaign');
      cy.contains('.home-statistic', 'Sample records').should('contain', '6').find('a').should('have.attr', 'href', '/search/samples');
      cy.contains('.home-statistic', 'Result records').should('contain', '11').find('a').should('have.attr', 'href', '/search/results');
      cy.get('svg.lucide-flask-conical, svg.lucide-test-tubes, svg.lucide-microscope').should('have.length', 3);
    });
    cy.wait(['@sampleCount', '@sampleCount2', '@chemCount', '@ecoCount']).each(interception => {
      expect(new URL(interception.request.url).searchParams.get('limit')).to.equal('1');
    });
    cy.get('.home-statistics').next().should('have.class', 'dc-featured-datasets');
  });

  it('reports a failed result count without hiding other counts and can retry', () => {
    const campaign = { identifier: 'c', theme: ['Sampling Campaign'], '%Ref:distribution': [
      { identifier: 'r', data: { title: 'analytical_results.csv', format: 'csv' } },
    ] };
    cy.intercept('**/api/1/search?*', { total: 1, results: { c: campaign } });
    cy.intercept({ url: '**/api/1/datastore/query/r?*', times: 1 }, { statusCode: 503 });
    cy.visit('/');
    cy.contains('.home-statistic', 'Campaign datasets').should('contain', '1');
    cy.contains('.home-statistic', 'Sample records').should('contain', '0');
    cy.contains('.home-statistic', 'Result records').should('contain', 'Unavailable').and('contain', '503');
    cy.intercept('**/api/1/datastore/query/r?*', { count: 2, results: [{}] });
    cy.contains('.home-statistic', 'Result records').findByRole('button', { name: 'Retry' }).click();
    cy.contains('.home-statistic', 'Result records').should('contain', '2').and('not.contain', 'Unavailable');
  });

  it('reports and retries sample count failures independently', () => {
    const campaign = { identifier: 'c', theme: ['Sampling Campaign'], '%Ref:distribution': [
      { identifier: 's', data: { title: 'sample.csv', format: 'csv' } },
    ] };
    cy.intercept('**/api/1/search?*', { total: 1, results: { c: campaign } });
    cy.intercept({ url: '**/api/1/datastore/query/s?*', times: 1 }, { statusCode: 503 });
    cy.visit('/');
    cy.contains('.home-statistic', 'Campaign datasets').should('contain', '1');
    cy.contains('.home-statistic', 'Result records').should('contain', '0');
    cy.contains('.home-statistic', 'Sample records').should('contain', 'Unavailable').and('contain', '503');
    cy.intercept('**/api/1/datastore/query/s?*', { count: 1, results: [{ sample_code: 'A' }] });
    cy.contains('.home-statistic', 'Sample records').findByRole('button', { name: 'Retry' }).click();
    cy.contains('.home-statistic', 'Sample records').should('contain', '1').and('not.contain', 'Unavailable');
  });

  it('opens the Data menu from the masthead on a narrow screen', () => {
    cy.viewport(375, 700);
    cy.visit('/');
    cy.get('.home-hero-inner').should('have.css', 'display', 'grid').then(hero => {
      expect(hero.css('grid-template-columns').split(' ')).to.have.length(1);
    });
    cy.get('.home-statistics-grid').then(grid => {
      expect(grid.css('grid-template-columns').split(' ')).to.have.length(1);
    });
    cy.findByRole('button', { name: 'Browse data' }).click();
    cy.get('.navbar-collapse').should('have.class', 'show');
    cy.findByRole('button', { name: 'Data' }).should('have.attr', 'aria-expanded', 'true');
    cy.findByRole('menuitem', { name: 'Sample catalogue' }).should('be.visible');
    cy.focused().should('have.attr', 'role', 'menuitem');
  });

  [1100, 768, 375].forEach(width => {
    it(`keeps homepage section spacing consistent at ${width}px`, () => {
      cy.viewport(width, 700);
      cy.intercept('**/api/1/metastore/schemas/dataset/items?*', [
        { identifier: 'one', title: 'First dataset', description: 'First description' },
        { identifier: 'two', title: 'Second dataset', description: 'Second description' },
      ]);
      cy.visit('/');
      cy.findByRole('heading', { name: 'At a glance' }).should('be.visible');
      cy.contains('.dc-featured-datasets li', 'Second dataset').should('be.visible');
      cy.get('.home-featured').then(featured => {
        const stats = featured[0].querySelector('.home-statistics');
        const heading = stats.querySelector('h2');
        const grid = stats.querySelector('.home-statistics-grid');
        const datasets = featured[0].querySelector('.dc-featured-datasets');
        const datasetHeading = datasets.querySelector('h2');
        const list = datasets.querySelector('ol');
        const rect = element => element.getBoundingClientRect();
        const topGap = rect(heading).top - rect(stats).top;
        expect(rect(stats).bottom - rect(grid).bottom).to.be.closeTo(topGap, 1);
        expect(rect(datasetHeading).top - rect(datasets).top).to.be.closeTo(topGap, 1);
        expect(rect(datasets).bottom - rect(list).bottom).to.be.closeTo(topGap, 1);
        expect(rect(list).top - rect(datasetHeading).bottom).to.be.closeTo(rect(grid).top - rect(heading).bottom, 1);
      });
    });
  });
});
