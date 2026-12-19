import React, { useCallback, useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Spin } from 'antd';
import { defaultFacets, sortOptions } from '../../config/search';
import { SearchContent, SearchDispatch, SearchSidebar, defaultSearchState, searchReducer } from "@civicactions/data-catalog-components";
import Layout from "../../components/Layout";
import config from "../../assets/config";
import { campaignSort, fetchSearchResults, searchParams, serializeParams } from './search';

const initialState = search => {
  const params = new URLSearchParams(search);
  const sort = sortOptions.find(option => option.field === params.get('sort')) || sortOptions[0];
  const selectedFacets = Object.keys(defaultFacets).flatMap(key =>
    (params.get(key) || '').split(',').filter(Boolean).map(value => [key, value])
  );
  return {
    ...defaultSearchState,
    sort: sort.field,
    'sort-order': params.get('sort-order') || sort.order,
    fulltext: params.get('fulltext') || '',
    page: Math.max(1, Number(params.get('page')) || 1),
    'page-size': Math.max(1, Number(params.get('page-size')) || 10),
    selectedFacets,
  };
};

const DatasetSearch = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const searchState = useMemo(() => initialState(location.search), [location.search]);
  const dispatch = useCallback(action => {
    let next = searchReducer(searchState, action);
    if (action.type === 'UPDATE_SORT') next = { ...next, page: 1 };
    const url = new URLSearchParams();
    if (next.fulltext) url.set('fulltext', next.fulltext);
    if (next.sort !== campaignSort) {
      url.set('sort', next.sort);
      url.set('sort-order', next['sort-order']);
    }
    if (Number(next['page-size']) !== 10) url.set('page-size', next['page-size']);
    if (Number(next.page) !== 1) url.set('page', next.page);
    for (const key of Object.keys(defaultFacets)) {
      const selected = next.selectedFacets.filter(([facet]) => facet === key);
      if (selected.length) url.set(key, selected.map(([, value]) => value).join(','));
    }
    const query = serializeParams(url);
    const search = query ? `?${query}` : '';
    if (location.search !== search) navigate({ pathname: location.pathname, search });
  }, [location.pathname, location.search, navigate, searchState]);
  const endpoint = `${import.meta.env.VITE_REACT_APP_ROOT_URL}/search`;
  const apiState = searchState.sort === campaignSort
    ? { ...searchState, sort: 'modified', 'sort-order': 'desc' }
    : searchState;
  const params = searchParams(apiState, defaultFacets);
  const resultsKey = searchState.sort === campaignSort
    ? searchParams(apiState, defaultFacets, { page: 1 }).toString()
    : params.toString();
  const results = useQuery({
    queryKey: ['datasetSearch', searchState.sort, resultsKey],
    queryFn: ({ signal }) => fetchSearchResults(endpoint, searchState, defaultFacets, signal),
  });
  const facetQueries = useQueries({
    queries: Object.keys(defaultFacets).map(facet => ({
      queryKey: ['datasetSearchFacet', facet, params.toString()],
      queryFn: async ({ signal }) => {
        const facetParams = new URLSearchParams(params);
        facetParams.set('facets', facet);
        const response = await fetch(`${endpoint}?${serializeParams(facetParams)}`, { signal });
        if (!response.ok) throw new Error(`Search filters could not be loaded (${response.status}).`);
        const data = await response.json();
        if (!Array.isArray(data.facets)) throw new Error('The dataset search returned invalid filters.');
        return data;
      },
    })),
  });

  const error = results.error || facetQueries.find(query => query.error)?.error;
  const facets = facetQueries.flatMap(query => query.data?.facets || []);
  const pageSize = Number(searchState['page-size']);
  const start = (Number(searchState.page) - 1) * pageSize;
  const pageData = results.data && searchState.sort === campaignSort
    ? { ...results.data, results: results.data.results.slice(start, start + pageSize) }
    : results.data;
  return (
    <SearchDispatch.Provider value={{ searchState, dispatch, defaultFacets }}>
      {error && <Alert type="error" showIcon message={error.message} action={<button type="button" onClick={() => {
        if (results.error) results.refetch();
        facetQueries.filter(query => query.error).forEach(query => query.refetch());
      }}>Retry</button>} />}
      {!results.data && !error && <Spin />}
      {pageData && <div className="row">
        <SearchContent key={searchState.fulltext} loading={results.isFetching} data={pageData} />
        <SearchSidebar facetsResults={facets} sortOptions={sortOptions} />
      </div>}
    </SearchDispatch.Provider>
  );
};

const SearchTemplate = () => {
  return (
    <Layout title="Search">
    <div className={`dc-page ${config.container}`}>
        <h1>Datasets</h1>
        <DatasetSearch />
    </div>
    </Layout>
  )
}

export default SearchTemplate;
