import type { Params } from '@angular/router';
import type { ServiceStatus } from '../models/service.model';

export type FleetSortField = 'name' | 'status' | 'p95' | 'errRate' | 'rps';
export type SortDirection = 'asc' | 'desc';

export interface FleetQueryState {
  search: string;
  status: ServiceStatus | 'all';
  sort: FleetSortField;
  dir: SortDirection;
}

const VALID_SORT_FIELDS = new Set<FleetSortField>(['name', 'status', 'p95', 'errRate', 'rps']);
const VALID_STATUSES = new Set<ServiceStatus | 'all'>(['all', 'healthy', 'degraded', 'down']);

export function parseFleetQueryParams(params: Params): FleetQueryState {
  const rawStatus = params['status'];
  const rawSort = params['sort'];
  const rawDir = params['dir'];

  return {
    search: typeof params['q'] === 'string' ? params['q'] : '',
    status: VALID_STATUSES.has(rawStatus) ? rawStatus : 'all',
    sort: VALID_SORT_FIELDS.has(rawSort) ? rawSort : 'p95',
    dir: rawDir === 'asc' || rawDir === 'desc' ? rawDir : 'desc',
  };
}

export function toFleetQueryParams(state: FleetQueryState): Params {
  return {
    q: state.search.trim() || null,
    status: state.status === 'all' ? null : state.status,
    sort: state.sort === 'p95' ? null : state.sort,
    dir: state.dir === 'desc' ? null : state.dir,
  };
}
