describe('About and Data navigation', () => {
  beforeEach(() => {
    cy.visit('/about');
  });

  it('opens the Data menu on hover and links to datasets', () => {
    cy.findByRole('button', { name: 'Data' }).trigger('mouseover');
    cy.get('.ant-dropdown:visible').within(() => {
      cy.findAllByRole('menuitem').first().should('contain', 'Sample catalogue');
      cy.findByRole('link', { name: 'Access datasets' }).should('be.visible').and('have.attr', 'href', '/search');
      cy.findByRole('link', { name: 'Sample catalogue' }).should('be.visible');
    });
  });

  it('opens the Data menu on click', () => {
    cy.findByRole('button', { name: 'Data' }).click();
    cy.get('.ant-dropdown:visible').findByRole('link', { name: 'Access datasets' }).should('be.visible');
  });

  it('describes the project and links to the data collection template', () => {
    cy.findByRole('heading', { name: 'Sampling and research' }).should('be.visible');
    cy.contains('Mediterranean Sea, the Atlantic Ocean and the Arctic Ocean').should('be.visible');
    cy.findByRole('link', { name: 'Download the ONE-BLUE Data Collection Template' })
      .should('have.attr', 'href', 'https://data.one-blue.eu/docroot/sites/default/files/Sample_Collection_Template.xlsx');
  });
});
