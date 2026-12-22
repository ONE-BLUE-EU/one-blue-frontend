# CECsMarineDB GUI

The CECsMarineDB GUI is built with [Vite](https://vitejs.dev/).


The Data menu provides access to the catalogues, datasets by theme and data
dictionaries. The homepage highlights dataset, sample and result counts and
links to the [ONE-BLUE Atlas](https://map.one-blue.eu). Contributors are listed
on the About page.

## Dataset search

Browse and search datasets by theme, with options to sort by date or name.
Sampling Campaign datasets are prioritized by default.

## Sample catalogue

The Sample catalogue (`/search/samples`) brings together samples from Sampling
Campaign datasets. Search and filter samples by location, year, matrix and
layer, explore sampling stations on a map, and follow links to campaigns.
For biota samples, matching biota parameter files provide common species names
shown beneath the matrix; failed parameter requests are reported.
Available chemistry, biodiversity and ecotoxicology results are identified
where they can be matched to samples. Ecotoxicology matches use sample
identifiers from bioassay and ecotoxicology-results CSV files; a blank cell
does not establish that no results exist. Failed result requests are reported.

## Result catalogue

The Result catalogue (`/search/results`) brings together chemical,
biodiversity and ecotoxicology results, including bioassays and biodiversity
summaries.
Search and filter records by result type, campaign and location, inspect
their source fields, and open the associated datasets or download source files.
Columns can also be sorted and searched, with selectable endpoint and subject
filters.
The catalogue indexes recognized result files; other result types or naming
conventions are not yet included.

## Data dictionaries

The Data dictionaries page (`/data-dictionaries`) lets users browse published
dictionaries and inspect their fields, descriptions and constraints.

## Dataset Data tab

Sampling Campaign dataset pages summarize samples, locations, chemical analyses,
available biodiversity results and ecotoxicology bioassays. Users can explore tables and download full
files or available subsets. Chemical groups are classified using the hosted
ONE-BLUE suspect list. Other datasets provide their original files for download.
Ecotoxicology results are shown by analysis ID and sample code, with contributing
samples available from each sample column. Campaign analyses CSV files are
available as **Analysis information** in the Samples download menu. Biota
parameter files are also available there. Campaigns with biota parameter files
show the number of distinct common names as a species count, and the overview
links exact scientific-name matches to GBIF species pages.
The overview includes a manually controlled species slideshow with openly
licensed GBIF observation images and overlaid attribution and licence links;
these are not campaign photos.

## Requirements
- Node ^16

## Set Up
Assuming that the CECsMarineDB Database Management System is running:

1) Clone this repository in your **docroot** ``git clone https://github.com/ONE-BLUE-EU/one-blue-frontend frontend``.
2) Install the dependencies with [npm](https://www.npmjs.com/):
   2.1) ``cd frontend``
   2.2) ``npm install`` or ``yarn install``
3) Run the server: ``npm start`` or ``yarn start``
   3.1) Your site is now running at ``http://localhost:3000``
4) Build the public files ``npm run build``

## Set up of an independent front-end (with no backend)

1) Run `npm install`
2) Run `npm run start` to view the app in development mode at `localhost:3000`.

The development server proxies `/api/1` and uploaded resource requests to
`https://data.one-blue.eu`.

## Structure of the app

This is meant to be a blueprint for your frontend, from which you can make minor color and logo changes or major component or page layout customizations.

    ├── cypress           # Integration tests
    ├── build             # The output of the build process
    ├── public            # Base files that the app builds with
    ├── src               # This directory will contain all of the source code
    |   ├── assets        # Place to store images and content/config files
    |   ├── components    # Configure your page structure with the layout component
    │   ├── pages         # Components in this directory become pages automatically with paths based on their file name
    │   ├── services      # Provides the connections to the backend api
    |   └── templates     # Ideas for how to assemble components to display the data
    │   └── theme         # Add custom fonts, colors, and css here
    ├── package.json      # App dependencies

## Basic Customizations

- Edit the `src/assets/config.json` file to change the site title, slogan, logo, and container class.
- Edit the `src/theme/styles/_variables.scss` file to change the colors and fonts of your site.
- Add custom .scss files to `src/theme/styles/` to override the default css classes with your new color variables and other changes.
- Import your .scss files to `src/theme/styles/index.scss`

## Available Scripts

In the project directory, you can run:

### `npm run start`

Runs the app in the development mode.<br />
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.<br />
You will also see any lint errors in the console.

### `npm run test`

Launches [vitest](https://vitest.dev/). Run the dataset-summary tests once with
`npm test -- --run src/components/Resource/summary.test.js`.

### `npm run build`

Builds the app for production to the `build` folder.<br />
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.<br />

### `npm run preview`

Runs the React site in production mode, independently from drupal.


## Running Cypress Tests

To run Cypress tests on a local React-only install of this repo, ensure the app is running at `localhost:3000`. In a separate terminal, use `npx cypress run --config baseUrl="http://localhost:3000"`.