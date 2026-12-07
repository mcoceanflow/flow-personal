// Re-export the native module. On web, it will be resolved to FlowPlaceSearchModule.web.ts
// and on native platforms to FlowPlaceSearchModule.ts
export { default } from './src/FlowPlaceSearchModule';
export * from './src/FlowPlaceSearch.types';
