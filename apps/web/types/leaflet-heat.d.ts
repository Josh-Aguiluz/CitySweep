// leaflet.heat ships no types. It is a UMD plugin that adds L.heatLayer on the global L,
// so we only declare the side-effect import; components/map/HeatLayer.tsx casts L.heatLayer to a typed signature.
declare module "leaflet.heat";
