/**
 * @description Exports for the overrides module.
 * @summary Exports the persistence override components (Model, overrides, Metadata,
 * ModelBuilderExtensions) and imports `./overrides` for its import-time installation of
 * the `Metadata` and `Model` statics. `ModelBuilderExtensions` registers the persistence
 * builder helpers in the `Metadata` `MODEL_BUILDER` category at import time.
 * @module db-decorators/overrides
 */
import "./overrides";

export * from "./Model";
export * from "./overrides";
export * from "./Metadata";
export * from "./ModelBuilderExtensions";
