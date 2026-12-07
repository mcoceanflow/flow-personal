import type { MapPlace, SearchNear } from './FlowPlaceSearch.types';

type Fake = { searchAsync(query: string, near: SearchNear | null): Promise<MapPlace[]> };

// Apple Maps search only exists on the iPhone. The web screen checks can set
// `window.__flowFakeMapsSearch` (before the app loads) to stand in for it with made-up places.
const fake = (globalThis as { __flowFakeMapsSearch?: Fake }).__flowFakeMapsSearch ?? null;
export default fake;
