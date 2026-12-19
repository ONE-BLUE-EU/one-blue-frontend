context('Dataset search ordering', () => {
  it('orders campaigns and resource counts across pages and filtered results', () => {
    const datasets = Array.from({ length: 12 }, (_, index) => {
      const campaign = index === 1 || index === 10 || index === 11;
      const count = index === 10 ? 5 : index === 11 ? 3 : 1;
      return {
        identifier: `dataset-${index}`,
        title: `Dataset ${index}`,
        description: '',
        theme: [campaign ? 'Sampling Campaign' : 'External sources'],
        distribution: Array.from({ length: count }, () => ({ format: 'csv' })),
      };
    });
    cy.intercept('**/api/1/search?*', request => {
      const params = new URL(request.url).searchParams;
      const filtered = params.get('theme') ? datasets.filter(dataset => dataset.theme.includes(params.get('theme'))) : datasets;
      const page = Number(params.get('page'));
      const size = Number(params.get('page-size'));
      const results = Object.fromEntries(filtered.slice((page - 1) * size, page * size).map(dataset => [dataset.identifier, dataset]));
      request.reply({
        total: String(filtered.length),
        results,
        facets: params.get('facets') === 'theme'
          ? [{ type: 'theme', name: 'Sampling Campaign', total: '3' }]
          : [],
      });
    });
    cy.visit('/search');
    const titles = () => cy.get('.dc-results-list ol h2');
    titles().first().should('contain', 'Dataset 10');
    titles().eq(1).should('contain', 'Dataset 11');
    titles().eq(2).should('contain', 'Dataset 1');
    cy.findByLabelText('Page Size').select('5');
    titles().first().should('contain', 'Dataset 10');
    cy.findByRole('link', { name: 'Go to page number 2' }).click();
    titles().first().should('contain', 'Dataset 3');
    cy.findByText('Sampling Campaign (3)').click();
    titles().should('have.length', 3).first().should('contain', 'Dataset 10');
    titles().eq(1).should('contain', 'Dataset 11');
    cy.location('search').should('contain', 'theme=Sampling%20Campaign');
    cy.go('back');
    cy.go('back');
    cy.location('search').should('contain', 'page=2');
    titles().first().should('contain', 'Dataset 3');
  });
});
