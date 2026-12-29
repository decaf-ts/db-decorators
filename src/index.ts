/**
 * @module db-decorators
 * @description Database decorators for TypeScript applications
 * @summary A comprehensive library providing decorators and utilities for database operations, model definitions, validation, and repository patterns in TypeScript applications.
 * Importing this entry point deliberately installs the persistence statics through `./overrides`
 * and `./validation`, registers the builder helpers in the shared `Metadata` `MODEL_BUILDER`
 * category through `ModelBuilderExtensions`, and registers the package version with
 * `Metadata.registerLibrary(PACKAGE_NAME, VERSION)`. `package.json#sideEffects` lists these
 * modules. The SAA-5410 explicit-install facade architecture was rejected and reverted; there is
 * no `installDbDecorators()` call.
 */
import { Metadata } from "@decaf-ts/decoration";
import { PACKAGE_NAME, VERSION } from "./version";
import "./validation";

export * from "./identity";
export * from "./interfaces";
export * from "./model";
export * from "./operations";
export * from "./overrides";
export * from "./repository";
export * from "./validation";
export * from "./version";

Metadata.registerLibrary(PACKAGE_NAME, VERSION);
