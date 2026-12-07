import { NativeModule, requireOptionalNativeModule } from 'expo';
import type { MapPlace, SearchNear } from './FlowPlaceSearch.types';

declare class FlowPlaceSearchModule extends NativeModule<{}> {
  searchAsync(query: string, near: SearchNear | null): Promise<MapPlace[]>;
}

/** Null where it isn't built in (an older app build, or the web preview). */
export default requireOptionalNativeModule<FlowPlaceSearchModule>('FlowPlaceSearch');
