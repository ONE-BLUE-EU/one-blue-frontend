describe('Data dictionaries', () => {
  const dictionaries = [
    { identifier: 'samples', data: { title: 'Samples', fields: [
      { name: 'sample_code', title: 'Sample Code', type: 'string', description: 'Sample identifier', constraints: { required: true, minLength: 1 } },
      { name: 'date', title: 'Date', type: 'datetime', format: '%Y-%m-%d', description: 'Sampling date' },
    ] } },
    { identifier: 'results', data: { title: 'Results', fields: [
      { name: 'status', title: 'Status', type: 'string', constraints: { enum: ['detected', 'unknown'] } },
    ] } },
  ];

  it('displays and switches between published dictionaries', () => {
    cy.intercept('**/api/1/metastore/schemas/data-dictionary/items', dictionaries);
    cy.visit('/data-dictionaries');
    cy.findByRole('heading', { name: 'Data dictionaries' }).should('be.visible');
    cy.findByRole('heading', { name: 'Samples' }).should('be.visible');
    cy.contains('sample_code').should('be.visible');
    cy.contains('Sample identifier').should('be.visible');
    cy.contains('Required').should('be.visible');
    cy.contains('minLength: 1').should('be.visible');
    cy.contains('Format: %Y-%m-%d').should('be.visible');
    cy.findByRole('button', { name: 'Results' }).click();
    cy.findByRole('heading', { name: 'Results' }).should('be.visible');
    cy.contains('enum: detected, unknown').should('be.visible');
    cy.contains('sample_code').should('not.exist');
  });

  it('reports an empty dictionary collection', () => {
    cy.intercept('**/api/1/metastore/schemas/data-dictionary/items', []);
    cy.visit('/data-dictionaries');
    cy.contains('No data dictionaries are published.').should('be.visible');
  });

  it('shows errors and retries', () => {
    cy.intercept('**/api/1/metastore/schemas/data-dictionary/items', { statusCode: 503 });
    cy.visit('/data-dictionaries');
    cy.findByRole('alert').should('contain', 'Unable to load data dictionaries').and('contain', '503');
    cy.intercept('**/api/1/metastore/schemas/data-dictionary/items', dictionaries);
    cy.findByRole('button', { name: 'Retry' }).click();
    cy.findByRole('heading', { name: 'Samples' }).should('be.visible');
  });
});
