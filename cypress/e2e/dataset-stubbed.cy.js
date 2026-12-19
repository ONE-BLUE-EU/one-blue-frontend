context('Dataset stubbed', () => {
  beforeEach(() => {
    cy.stubMetadata();
    cy.visit('/dataset/fb3525f2-d32a-451e-8869-906ed41f7695')
  })

  it('I see the title and description', () => {
    cy.get('h1').should('have.text', 'Stubbed Dataset')
    cy.get('.col-md-9').contains('This table contains the estimated percent of California adults (18 and older)')
  })

  it('I see the file is available to download for each dataset', () => {
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('.dc-resource:first-of-type > svg', { timeout: 20000 }).should('have.attr', 'class', 'dkan-icon')
    cy.get(`#resource_1234abcd .dc-resource > a`).should('have.attr', 'href', `http://dkan.localtest.me/sites/default/files/distribution/95f8eac4-fd1f-4b35-8472-5c87e9425dfa/asthma-prevalence-adults-by-year-1945-to-1999.csv`);
  })

  it('shows downloads without loading a CSV preview', () => {
    cy.intercept('**/datastore/query/**').as('preview');
    cy.findByRole('tab', { name: 'Data', exact: true }).click();
    cy.get('#resource_1234abcd .dc-resource a').should('be.visible');
    cy.get('#resource_1234abcd .dc-datatable').should('not.exist');
    cy.get('@preview.all').should('have.length', 0);
  })

  it('I see the tags.', () => {
    cy.get('.dc-tag-wrapper > :nth-child(2) > a').contains("health");
    cy.get('.dc-tag-wrapper > :nth-child(3) > a').contains("asthma");
  })

  it('I see the release and update date, identifier, and contact information.', () => {
    var keys = [
      "Publisher",
      "Identifier",
      "Issued",
      "Last Update",
      "License",
      "Contact",
      "Contact E-mail",
      "Public Access Level"
    ]

    var values = [
      'National Health Council',
      '95f8eac4-fd1f-4b35-8472-5c87e9425dfa',
      '2017-08-01',
      '2019-06-06',
      "http://opendefinition.org/licenses/odc-odbl/",
      'Jane Doe',
      'mailto:data.admin@example.com',
      'public'
    ]

    keys.forEach((value, index) => {
      var final = index + 1;
      cy.get('.metadata > .table > tbody > :nth-child(' + final + ') > :nth-child(1)').contains(value);
      cy.get('.metadata > .table > tbody > :nth-child(' + final + ') > :nth-child(2)').contains(values[index]);
    })
  })
})
