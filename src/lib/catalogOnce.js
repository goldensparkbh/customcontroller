import { fetchConfiguratorCatalog } from '../services/backendApi.js';

/* one configurator-catalog request per page view, shared by the home page sections */
let pending = null;
export function getCatalogOnce() {
  if (!pending) pending = fetchConfiguratorCatalog().catch((e) => { pending = null; throw e; });
  return pending;
}
