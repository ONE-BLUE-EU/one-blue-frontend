describe('Data menu', () => {
  const themes = [
    { identifier: 'external', data: 'External sources' },
    { identifier: 'campaign', data: 'Sampling Campaign' },
    { identifier: 'literature', data: 'Literature review' },
    { identifier: 'coasts', data: 'Coasts & oceans' },
  ];

  beforeEach(() => {
    cy.intercept('**/api/1/metastore/schemas/theme/items', themes).as('themes');
    cy.intercept('**/api/1/search?*', request => {
      if (new URL(request.url).searchParams.has('theme')) request.alias = 'themeSearch';
      request.reply({ total: 0, results: {}, facets: [] });
    });
  });

  it('links to the Atlas after the other navigation items and lists contributors on About', () => {
    cy.visit('/about');
    cy.get('.dc-main-navigation .nav-item').last().findByRole('link', { name: 'ONE-BLUE Atlas' })
      .should('have.attr', 'href', 'https://map.one-blue.eu').and('be.visible');
    cy.get('.atlas-navigation-link').should('have.attr', 'target', '_blank').and('have.attr', 'rel', 'noopener noreferrer');
    cy.get('.atlas-navigation-link svg').should('not.exist');
    cy.get('.dc-main-navigation').findByRole('link', { name: 'Contributors' }).should('not.exist');
    cy.findByRole('link', { name: 'Database contributors' }).click();
    cy.location('hash').should('eq', '#contributors');
    cy.get('#contributors').within(() => {
      cy.findByRole('heading', { name: 'Contributors' }).should('be.visible');
      cy.findByRole('link', { name: /Dublin City University/ }).should('have.attr', 'href', '/search/?publisher__name=Dublin City University');
      cy.get('.dc-org-block').should('have.length', 6);
    });
  });

  it('keeps the navigation on one line at tablet widths', () => {
    cy.viewport(800, 700);
    cy.visit('/about');
    cy.get('.dc-main-navigation .nav-item').then(items => {
      const positions = [...items].map(item => item.getBoundingClientRect().top);
      expect(Math.max(...positions) - Math.min(...positions)).to.be.lessThan(1);
    });
  });

  it('groups discovery links and navigates to a selected metastore theme', () => {
    cy.visit('/search');
    cy.findByRole('button', { name: 'Data' }).click();
    cy.wait('@themes');
    cy.get('.data-navigation-dropdown:visible').within(() => {
      cy.get('.ant-dropdown-menu').should('have.css', 'display', 'grid').then(menu => {
        expect(menu.css('grid-template-columns').split(' ')).to.have.length(3);
      });
      ['Catalogues', 'Datasets', 'Reference'].forEach(label => cy.contains('.ant-dropdown-menu-item-group-title', label).should('be.visible'));
      cy.findByRole('menuitem', { name: 'Sample catalogue' }).find('a').should('have.attr', 'href', '/search/samples');
      cy.findByRole('menuitem', { name: 'Sample catalogue' }).find('svg.lucide-test-tubes').should('be.visible');
      cy.findByRole('menuitem', { name: 'Result catalogue' }).find('a').should('have.attr', 'href', '/search/results');
      cy.findByRole('menuitem', { name: 'Access datasets' }).find('a').should('have.attr', 'href', '/search');
      cy.findByRole('menuitem', { name: 'Data dictionaries' }).find('a').should('have.attr', 'href', '/data-dictionaries');
      cy.findByRole('menuitem', { name: 'Sampling Campaign' }).find('a').should('have.attr', 'href', '/search?theme=Sampling%20Campaign');
      cy.findByRole('menuitem', { name: 'Access datasets' }).find('.data-menu-icon').then(parentIcon => {
        const left = parentIcon[0].getBoundingClientRect().left;
        cy.findByRole('menuitem', { name: 'Sampling Campaign' }).find('.data-menu-icon').then(themeIcon => {
          expect(themeIcon[0].getBoundingClientRect().left).to.be.greaterThan(left + 20);
        });
      });
      cy.findByRole('menuitem', { name: 'External sources' }).should('be.visible');
      cy.findByRole('menuitem', { name: 'Literature review' }).should('be.visible');
      cy.findByRole('menuitem', { name: 'Coasts & oceans' }).find('a').should('have.attr', 'href', '/search?theme=Coasts%20%26%20oceans').click();
    });
    cy.location('search').should('eq', '?theme=Coasts%20%26%20oceans');
    cy.wait('@themeSearch').its('request.url').should('include', 'theme=Coasts%20%26%20oceans');
  });

  it('keeps links usable when themes fail and retries without closing the menu', () => {
    cy.intercept({ url: '**/api/1/metastore/schemas/theme/items', times: 1 }, { statusCode: 503 });
    cy.visit('/search');
    cy.findByRole('button', { name: 'Data' }).click();
    cy.findByRole('menuitem', { name: /Themes unavailable.*503.*Retry/ }).should('be.visible').click();
    cy.findByRole('menuitem', { name: 'Sampling Campaign' }).should('be.visible');
    cy.findByRole('menuitem', { name: 'Sample catalogue' }).should('be.visible');
  });

  it('supports keyboard navigation and selection', () => {
    cy.visit('/search');
    cy.findByRole('button', { name: 'Data' }).focus().trigger('keydown', { key: 'ArrowDown', keyCode: 40, which: 40 });
    cy.focused().should('be.visible').and('have.attr', 'role', 'menuitem').and('contain', 'Sample catalogue')
      .trigger('keydown', { key: 'Enter', keyCode: 13, which: 13, force: true });
    cy.location('pathname').should('eq', '/search/samples');
  });

  it('reports an empty theme collection without hiding other links', () => {
    cy.intercept('**/api/1/metastore/schemas/theme/items', []);
    cy.visit('/search');
    cy.findByRole('button', { name: 'Data' }).click();
    cy.contains('No themes published').should('be.visible');
    cy.findByRole('menuitem', { name: 'Access datasets' }).should('be.visible');
  });

  it('keeps the menu usable on narrow screens', () => {
    cy.viewport(375, 700);
    cy.visit('/search');
    cy.get('.navbar-toggler').click();
    cy.get('.dc-main-navigation .nav-item').last().findByRole('link', { name: 'ONE-BLUE Atlas' })
      .should('have.attr', 'href', 'https://map.one-blue.eu').and('be.visible');
    cy.findByRole('button', { name: 'Data' }).click();
    cy.findByRole('menuitem', { name: 'Data dictionaries' }).scrollIntoView().should('be.visible');
    cy.get('.data-navigation-dropdown:visible .ant-dropdown-menu').then(menu => {
      const bounds = menu[0].getBoundingClientRect();
      expect(bounds.width).to.be.at.most(375);
      expect(bounds.left).to.be.at.least(0);
      expect(bounds.right).to.be.at.most(375);
      expect(menu.css('grid-template-columns').split(' ')).to.have.length(1);
    });
  });
});
