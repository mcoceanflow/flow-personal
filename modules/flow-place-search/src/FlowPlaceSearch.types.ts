/** A place found on Apple Maps. */
export type MapPlace = {
  name: string;
  /** "123 Main St, Oakland, CA" (when Apple Maps has one). */
  address?: string;
  latitude: number;
  longitude: number;
  /** Apple Maps' id for the place (iPhone with iOS 18 or later). */
  mapsId?: string;
};

/** Look around here first. `radius` is in meters. */
export type SearchNear = { latitude: number; longitude: number; radius?: number };
