/**
 * @module db-decorators/overrides/ModelBuilderExtensions
 * @description Import-time registration of the persistence `ModelBuilder` helpers.
 * @summary Registers `generated`, `hash`, `composed`, `composedFromKeys`, `version`,
 * and `transient` in the shared `Metadata` `DecoratorCategories.MODEL_BUILDER`
 * category when the package is imported. `ModelBuilder` loads that category in
 * its constructor, so the helpers become fluent builder methods without an
 * explicit install call. The package lists this module in `package.json#sideEffects`.
 * The SAA-5410 explicit-install facade architecture was rejected and reverted.
 */
import "@decaf-ts/decorator-validation";
import type { ModelBuilder } from "@decaf-ts/decorator-validation";
import { DecoratorCategories, Metadata } from "@decaf-ts/decoration";
import {
  generated,
  hash,
  composed,
  composedFromKeys,
  version,
  transient,
} from "../model/decorators";

declare module "@decaf-ts/decorator-validation" {
  /**
   * @description Persistence helpers added to `ModelBuilder` by this package
   * @summary Provides fluent attribute methods for `@generated`, `@hash`,
   * `@composed`, `@composedFromKeys`, `@version`, and `@transient`. The methods
   * are supplied at runtime from the `Metadata` `MODEL_BUILDER` decorator
   * category registered by this module at import time.
   * @interface ModelBuilder
   * @memberOf module:db-decorators
   */
  export interface ModelBuilder<M> {
    generated<N extends keyof M>(attr: N, type?: string): ModelBuilder<M>;
    hash<N extends keyof M>(attr: N): ModelBuilder<M>;
    composedFromKeys<N extends keyof M>(
      attr: N,
      args: string[],
      separator?: string,
      filterEmpty?: boolean | string[],
      hash?: boolean,
      prefix?: string,
      suffix?: string,
      groupsort?: { priority: number }
    ): ModelBuilder<M>;
    composed<N extends keyof M>(
      attr: N,
      args: string[],
      separator?: string,
      filterEmpty?: boolean | string[],
      hash?: boolean,
      prefix?: string,
      suffix?: string,
      groupsort?: { priority: number }
    ): ModelBuilder<M>;
    version<N extends keyof M>(attr: N): ModelBuilder<M>;
    transient<N extends keyof M>(attr: N): ModelBuilder<M>;
  }
}

const ensureAttributeBuilder = (builder: ModelBuilder<any>, attr: any) => {
  const target = builder as any;
  const attributes = target.attributes as Map<any, any> | undefined;
  if (attributes?.has(attr)) return attributes.get(attr);
  return target.attribute(attr, Object);
};

const applyDecorator = (
  builder: ModelBuilder<any>,
  attr: any,
  decorator: PropertyDecorator
) => {
  ensureAttributeBuilder(builder, attr).decorate(decorator);
  return builder;
};

/**
 * @description Persistence builder extension implementations
 * @summary Maps each builder method name to an implementation that attaches the
 * corresponding persistence decorator to the target attribute builder and
 * returns the owning `ModelBuilder`. Registered in the `Metadata`
 * `DecoratorCategories.MODEL_BUILDER` category at the bottom of this module.
 * @const builderExtensions
 * @private
 * @memberOf module:db-decorators
 */
const builderExtensions: Record<string, (this: any, ...args: any[]) => any> = {
  generated(this: any, attr: any, type?: string) {
    return applyDecorator(this, attr, generated(type));
  },
  hash(this: any, attr: any) {
    return applyDecorator(this, attr, hash());
  },
  composedFromKeys(
    this: any,
    attr: any,
    args: string[],
    separator?: string,
    filterEmpty?: boolean | string[],
    hashValue?: boolean,
    prefix?: string,
    suffix?: string,
    groupsort?: { priority: number }
  ) {
    return applyDecorator(
      this,
      attr,
      composedFromKeys(
        args,
        separator,
        filterEmpty,
        hashValue,
        prefix,
        suffix,
        groupsort
      )
    );
  },
  composed(
    this: any,
    attr: any,
    args: string[],
    separator?: string,
    filterEmpty?: boolean | string[],
    hashValue?: boolean,
    prefix?: string,
    suffix?: string,
    groupsort?: { priority: number }
  ) {
    return applyDecorator(
      this,
      attr,
      composed(
        args,
        separator,
        filterEmpty,
        hashValue,
        prefix,
        suffix,
        groupsort
      )
    );
  },
  version(this: any, attr: any) {
    return applyDecorator(this, attr, version());
  },
  transient(this: any, attr: any) {
    return applyDecorator(this, attr, transient());
  },
};

// Import-time registration: ModelBuilder reads this category in its constructor.
for (const [key, fn] of Object.entries(builderExtensions)) {
  Metadata.registerDecorator(DecoratorCategories.MODEL_BUILDER, key, fn);
}
