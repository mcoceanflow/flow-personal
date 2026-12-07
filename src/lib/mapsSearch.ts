/** Apple Maps place search, through the small iPhone module in modules/flow-place-search. */
import FlowPlaceSearch from '../../modules/flow-place-search';
import type { MapsInfo } from './places';

/** A place found on Apple Maps, ready to save. */
export type MapsResult = { name: string; maps: MapsInfo };

/** False in the web preview and in app builds from before the search was added. */
export const canSearchMaps = FlowPlaceSearch != null;

/** Places on Apple Maps matching `query`, looking around `near` first. Empty if unavailable. */
export async function searchMaps(
  query: string,
  near: { latitude: number; longitude: number; radius?: number } | null,
): Promise<MapsResult[]> {
  if (!FlowPlaceSearch || query.trim().length < 2) return [];
  try {
    const found = await FlowPlaceSearch.searchAsync(query, near);
    return found.map((f) => ({
      name: f.name,
      maps: { address: f.address ?? null, latitude: f.latitude, longitude: f.longitude, maps_id: f.mapsId ?? null },
    }));
  } catch {
    return [];
  }
}
