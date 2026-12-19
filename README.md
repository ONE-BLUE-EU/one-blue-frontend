# CECsMarineDB GUI

The CECsMarineDB GUI is built with [Vite](https://vitejs.dev/).

This is a REACT frontend designed to utilize the latest stable version of [DKAN 2.x](https://github.com/GetDKAN/dkan) as a backend.

This application uses the [data-catalog-components](https://github.com/GetDKAN/data-catalog-components) library.

Dataset search defaults to Sampling Campaigns first, then other themes
alphabetically, with descending resource counts within each theme. Unthemed
datasets appear last. Date and alphabetical ordering remain available.

## Sample catalogue

The Sample catalogue (`/search/samples`) loads all search and datastore pages
for CSV resources named `sample` or `samples` in datasets tagged **Sampling
Campaign**. Rows sharing a nonempty `sample_code` are grouped, with a count of
distinct sample tags; records without a code remain separate. Filters cover the
recorded sea, sampling year, `sample_matrix`, and `sub_matrix`; sample
identifiers and descriptions are searchable. A sample is included if one of its
records matches all active filters. The result retains all tags and values for
that sample, including records that did not individually match. Campaign names
link to their dataset pages.

Sea names come directly from `name_of_sea` in each sample record and are not
inferred from coordinates. Samples without a sea name appear when no sea is
selected. The source value `MedSP` is displayed as **Spanish Coast**. Table
columns can be sorted; sample code, campaign, matrix, submatrix and date can be
searched. Column searches also filter the sample and station counts. Explore stations maps filtered samples with
valid coordinates, excluding `(0, 0)`. Stations at or above 66.5° N are shown
on a separate Arctic polar stereographic map (EPSG:3413). Both maps use NASA
GIBS Blue Marble Shaded Relief and Bathymetry tiles. Station tooltips show the campaign
and recorded sea names, or **Sea unavailable** when absent. Map tiles depend on
provider availability.

The filtered sample count links to the number of mappable stations and opens
the station explorer.

Chemistry availability is matched within each campaign against analytical-results
rows using sample tags and codes, including source sample codes. Ambiguous or
unmatched or unavailable matches are displayed as *coming soon*, which does not
establish that no results exist. Biodiversity, ecotoxicology and other results
remain unlinked. Failed sample requests fail the catalogue with a retry option;
failed chemistry requests are reported separately. Blank submatrices are left
empty; multiple distinct values are listed when present.

## Data dictionaries

The Data dictionaries page (`/data-dictionaries`) reads all published dictionary
items from `/api/1/metastore/schemas/data-dictionary/items`. Select a dictionary
to view its fields, descriptions, types, formats and published constraints.
An empty collection and request failures are displayed explicitly.

## Dataset Data tab

Only datasets with the **Sampling campaign** theme (case-insensitive) use the
Ant Design campaign interface. Other datasets retain their original file titles
and download links without catalog table previews.

The campaign sidebar displays a non-interactive sample-location map on both
Metadata and Data. It uses the Sample Catalogue's NASA GIBS basemap, coordinate
validation and separate Arctic projection. Duplicate coordinates share a marker;
missing/invalid coordinates and tile-loading errors are reported in the overview.

The prominent **Samples** card shows the number of distinct `sample_code` values
as total records, stations (distinct latitude/longitude), and sampling date
range. The Sample locations sidebar count remains merged by date and coordinates.
The card also summarizes the MSFD regions and subregions containing sample
coordinates using the available MSFD polygons. Locations are deduplicated and
partial coverage is reported; locations outside the supplied polygons are not
assigned a region.
The **Chemical analysis** card summarizes the number of analytical-results rows
across distinct substances (`susdat_id`, falling back to substance name).
It also counts distinct chemical groups matched by `susdat_id` against the
ONE-BLUE suspect list's `NORMAN_ID` and `Chemical Group`. Unmatched or ambiguous
substances are excluded from the group count.
**Biodiversity** is enabled when its files are available; **Ecotoxicology**
remains greyed out and disabled.
The chemical card exposes the analytical-results file; separate chemical-compound
and method cards are not shown.

The Samples and Chemical analysis cards have **Explore** and **Download** controls with Lucide icons
(yellow/orange Explore, blue Download). Campaign components inherit the site's
fonts, and the overview header uses the navigation bar's blue with white text.
The dataset page uses the same Ant Design spinner as the overview while loading.
Exploration opens an Ant Design table in a modal. Each Samples column has
case-insensitive partial search and sorting controls. Analytical results are pivoted into compound rows and
sample-tag columns. Cells retain every detected concentration and its original units;
method IDs are not displayed, but results from different methods are never averaged
or silently overwritten. `<LOD` and `<LOQ` labels are shown without units.
Hover or focus these labels to see the same result row's `limit_of_detection` or
`limit_of_quantification`, respectively, including concentration units. Missing
limits are explicitly shown as **Unavailable** in the tooltip.
Unavailable concentrations (`NS`, `N/A`, blank values, or "Concentration unavailable")
and missing/non-detected results display a single dash, without units. If a cell
also has valid concentrations, only those valid values are shown.
Use the substance column's filter to search by name or ID (case-insensitive,
partial matches); **Reset** clears the search.
Numeric table values omit redundant trailing zeros, and column labels retain
their source field names, including underscores.
Detections are rows whose `detection_characterisation` starts with "detected".
Missing and non-detected concentrations are never displayed as zero.
Results missing a compound identity or sample tag are reported above the table.

The Biodiversity card counts biodiversity-results CSV rows by analysis type
(including measurement rows and rows with an unclassified analysis type), and
summarizes available water/sediment groups. Explore shows observed ASV richness and Shannon index minimum, median
and maximum for each group in the biodiversity summary file, with its source
description. These groups can include multiple campaigns and cannot be
combined into a campaign-wide median. Its table pivots relative
abundance by species (`feature_name`) and sample tag; sample headers show
nucleic acid concentration, reads, observed ASV richness and Good's coverage.
Measurements retain their source units, multiple values remain visible, and
missing values are marked unavailable. Both biodiversity files can be downloaded
from the card; neither has a generic tabular preview on campaign pages.

Each card's Download menu starts with an all-results option, linking to the original
file or exporting all rows as one CSV when there are several files. Other options
download available sample matrices, chemical groups or biodiversity-analysis subsets as CSV; other
chemical results are also available separately. Original supporting chemical
and biodiversity-summary files remain available in the menu. Filtered CSVs
contain source columns and escape spreadsheet formula-like values.

Summaries load all datastore pages (500 rows per request), not just the visible
table page. Missing files, required values or ambiguous sample matches are shown
as **Unavailable**, not a partial count. Request errors include a retry control,
and downloads remain accessible. Multiple CSVs of one type share a card and each
has its own download button.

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