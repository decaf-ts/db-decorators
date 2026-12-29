import {
  Model,
  ModelConditionalAsync,
  Serializer,
  ValidationKeys,
  validate,
} from "@decaf-ts/decorator-validation";
import { validateCompare } from "../model/validation";
import { Constructor, Metadata } from "@decaf-ts/decoration";
import { DBKeys } from "../model/constants";
import { ModelOperations } from "../operations/constants";
import { InternalError, SerializationError } from "../repository/errors";
import { ComposedFromMetadata } from "../model/decorators";
import { Context } from "../repository/Context";

const PERSISTENT_VERSION = "persistent-version";

/**
 * @description Result produced by {@link Model.segregate}.
 * @summary Carries the segregated model plus optional detached property
 * buckets. When the model is transient, `model` is rebuilt from the
 * non-transient decorated properties and `transient` holds the transient
 * property values; extension classifiers registered through
 * {@link registerSegregateClassifier} add their own buckets to the same result.
 * @template M The model type being segregated.
 * @interface SegregationResult
 * @property {M} model - The segregated model, rebuilt from persistent properties when transient.
 * @property {Record<string, any>} [transient] - Values of properties marked as transient.
 * @memberOf module:db-decorators
 */
export interface SegregationResult<M extends Model> {
  model: M;
  transient?: Record<keyof M, M[keyof M]>;
}

/**
 * @description Context passed to a segregation classifier for one property.
 * @summary Describes the decorated property currently visited by
 * {@link Model.segregate} so an extension classifier can decide which of its
 * declared buckets should receive the value.
 * @interface SegregateClassifierContext
 * @property {any} model - The model instance being segregated.
 * @property {PropertyKey} property - The decorated property key being processed.
 * @property {any} value - The value read for the property.
 * @property {boolean} isTransient - Whether the property is marked transient.
 * @memberOf module:db-decorators
 */
export interface SegregateClassifierContext {
  model: any;
  property: PropertyKey;
  value: any;
  isTransient: boolean;
}

/**
 * @description Classifies one decorated property into extension-owned buckets.
 * @summary Callback invoked once per decorated property during
 * {@link Model.segregate}. It returns a map of bucket names to values, or
 * `undefined` when the property does not belong to any of the extension's
 * declared buckets. Every returned bucket must be declared by the owning
 * {@link SegregateExtension}; returning an undeclared bucket causes segregation
 * to throw.
 * @template State The per-model state type produced by {@link SegregateExtension.prepare}.
 * @param {SegregateClassifierContext} context - The property classification context.
 * @param {State} state - The state prepared for the current model.
 * @returns {Record<string, any> | undefined} Bucket values keyed by bucket name, or `undefined` to skip the property.
 * @typedef SegregateClassifier
 * @memberOf module:db-decorators
 */
export type SegregateClassifier<State = any> = (
  context: SegregateClassifierContext,
  state: State
) => Record<string, any> | undefined;

/**
 * @description Descriptor for an additive segregation classifier extension.
 * @summary Declares the extra buckets an extension owns, an optional per-model
 * preparation hook, and the classifier invoked for each decorated property
 * during {@link Model.segregate}. The declared buckets are created once per
 * segregation run and populated in the same single pass over decorated
 * properties as the built-in `model` and `transient` buckets.
 * @template State The state type shared between `prepare` and `classify`.
 * @interface SegregateExtension
 * @property {string[]} buckets - Names of the extension-owned buckets; `model` and `transient` are reserved and must not be declared.
 * @property {function(any): State} [prepare] - Optional hook computing per-model state before classification starts.
 * @property {SegregateClassifier<State>} classify - Callback invoked for each decorated property.
 * @memberOf module:db-decorators
 */
export interface SegregateExtension<State = any> {
  buckets: string[];
  prepare?: (model: any) => State;
  classify: SegregateClassifier<State>;
}

const segregateClassifiers = new Map<string, SegregateExtension>();
const segregateBucketOwners = new Map<string, string>();

/**
 * @description Registers an additive classifier for {@link Model.segregate}.
 * @summary Registers one classifier per key. Re-registering a key with the
 * identical extension object is idempotent; any different extension for an
 * existing key throws. Bucket names must be unique across classifiers and the
 * reserved `model` and `transient` buckets cannot be claimed. Once registered,
 * the extension's buckets are created and filled in the same single pass over
 * decorated properties as the built-in buckets (only when the model is
 * transient). A classifier that returns a bucket it did not declare causes
 * {@link Model.segregate} to throw.
 * @template State The state type produced by the extension's `prepare` hook and passed to `classify`.
 * @param {string} key - Unique classifier key; must not be empty.
 * @param {SegregateExtension<State>} extension - Classifier extension declaring its buckets and hooks.
 * @returns {void} Returns nothing.
 * @throws {InternalError} If the key is empty, already registered with a different extension, claims a reserved or already-owned bucket, or returns an undeclared bucket during segregation.
 * @function registerSegregateClassifier
 * @example
 * import { registerSegregateClassifier } from "@decaf-ts/db-decorators";
 *
 * registerSegregateClassifier("audit", {
 *   buckets: ["audit"],
 *   classify: ({ property, value }) =>
 *     String(property).startsWith("audit") ? { audit: value } : undefined,
 * });
 * @memberOf module:db-decorators
 */
export function registerSegregateClassifier<State = any>(
  key: string,
  extension: SegregateExtension<State>
): void {
  if (!key)
    throw new InternalError("Segregate classifier key must not be empty");
  const existing = segregateClassifiers.get(key);
  if (existing) {
    if (existing === (extension as unknown as SegregateExtension)) return;
    throw new InternalError(`Segregate classifier conflict for key ${key}`);
  }
  const buckets = [...new Set(extension.buckets || [])];
  for (const bucket of buckets) {
    if (bucket === "model" || bucket === "transient")
      throw new InternalError(
        `Segregate classifier ${key} cannot claim reserved bucket ${bucket}`
      );
    const owner = segregateBucketOwners.get(bucket);
    if (owner && owner !== key)
      throw new InternalError(
        `Segregate bucket ${bucket} already owned by classifier ${owner}`
      );
  }
  for (const bucket of buckets) segregateBucketOwners.set(bucket, key);
  segregateClassifiers.set(key, extension as unknown as SegregateExtension);
}

/**
 * @description Checks whether this model instance is marked transient
 * @summary Delegates to {@link Metadata.isTransient} using the current instance.
 * @returns {boolean} `true` when the model is marked transient
 * @function isTransient
 * @memberOf module:db-decorators
 */
Model.prototype.isTransient = function (): boolean {
  return Metadata.isTransient(this);
};

function deserializeSerializedPropsForValidation<M extends Model>(model: M) {
  const restored: Array<{
    prop: keyof M;
    value: M[keyof M];
  }> = [];
  const props = Metadata.properties(model.constructor as Constructor<M>) || [];

  for (const prop of props) {
    if (!(Model as any).isPropSerialized(model, prop as keyof M)) continue;
    const decorators =
      Metadata.validationFor(
        model.constructor as Constructor<M>,
        prop as keyof M
      ) || {};
    if (!Object.keys(decorators).includes(ValidationKeys.LIST)) continue;

    const value = model[prop as keyof M];
    if (typeof value !== "string") continue;

    const serialization = (Model as any).propSerializedBy(model, prop as keyof M);
    try {
      restored.push({ prop: prop as keyof M, value });
      model[prop as keyof M] = serialization?.serializer
        ? (new serialization.serializer().deserialize(value) as M[keyof M])
        : (JSON.parse(value) as M[keyof M]);
    } catch {
      // Leave the raw string in place so validation can still report a useful error.
    }
  }

  return () => {
    for (const { prop, value } of restored) {
      model[prop] = value;
    }
  };
}

/**
 * @description Validates the model and checks for errors
 * @summary Validates the current model state and optionally compares with a previous version
 * @template M - Type extending Model
 * @param {M|any} [previousVersion] - Optional previous version of the model for comparison
 * @param {...any[]} exclusions - Properties to exclude from validation
 * @return {ModelErrorDefinition|undefined} Error definition if validation fails, undefined otherwise
 * @function hasErrors
 * @memberOf module:db-decorators
 */
Model.prototype.hasErrors = function <M extends Model<true | false>>(
  this: M,
  previousVersion?: M | any,
  ...exclusions: any[]
): ModelConditionalAsync<M> {
  if (previousVersion && !(previousVersion instanceof Model)) {
    exclusions.unshift(previousVersion);
    previousVersion = undefined;
  }

  const async = this.isAsync();
  const restoreCurrent = deserializeSerializedPropsForValidation(this);
  const restorePrevious = previousVersion
    ? deserializeSerializedPropsForValidation(previousVersion)
    : undefined;
  const restore = () => {
    restoreCurrent();
    restorePrevious?.();
  };
  const errs = validate(this, async, ...exclusions);

  if (async) {
    return Promise.resolve(errs).then((resolvedErrs) => {
      if (resolvedErrs || !previousVersion) {
        restore();
        return resolvedErrs;
      }
      return Promise.resolve()
        .then(() => validateCompare(previousVersion, this, async, ...exclusions))
        .finally(restore);
    }) as any;
  }

  try {
    if (errs || !previousVersion) return errs as any;

    // @ts-expect-error Overriding Model prototype method with dynamic conditional return type.
    return validateCompare(previousVersion, this, async, ...exclusions);
  } finally {
    restore();
  }
};

/**
 * @description Segregates this model instance.
 * @summary Delegates to {@link Model.segregate} using the current instance.
 * @template M The model type being segregated.
 * @returns {SegregationResult<M>} The segregation result for this instance.
 * @function segregate
 * @memberOf module:db-decorators
 */
Model.prototype.segregate = function segregate<M extends Model>(
  this: M
): SegregationResult<M> {
  return Model.segregate(this);
};

/**
 * @description Segregates a model into persistent, transient, and extension buckets.
 * @summary When the model is not transient, returns `{ model }` unchanged without
 * consulting classifiers. Otherwise iterates the decorated properties once,
 * splitting them into the rebuilt `model` and `transient` buckets while invoking
 * every registered {@link SegregateExtension} classifier in the same pass and
 * merging the extension buckets into the result. Transient property read errors
 * are wrapped in {@link SerializationError}; an undeclared classifier bucket
 * raises {@link InternalError}.
 * @template M The model type being segregated.
 * @param {M} model - The model instance to segregate.
 * @returns {SegregationResult<M>} The rebuilt model together with transient and extension buckets.
 * @throws {SerializationError} If reading a transient property throws.
 * @throws {InternalError} If a registered classifier returns an undeclared bucket.
 * @function segregate
 * @memberOf module:db-decorators
 */
(Model as any).segregate = function segregate<M extends Model>(
  model: M
): SegregationResult<M> {
  if (!Metadata.isTransient(model)) return { model: model };
  const decoratedProperties = Metadata.validatableProperties(
    model.constructor as any
  );

  const transientProps =
    Metadata.get(model.constructor as any, DBKeys.TRANSIENT) || {};

  const extensions = [...segregateClassifiers.entries()].map(
    ([key, extension]) => ({
      key,
      extension,
      state: extension.prepare ? extension.prepare(model) : undefined,
    })
  );

  const result: Record<string, any> = {
    model: {},
    transient: {},
  };
  for (const { extension } of extensions) {
    for (const bucket of extension.buckets) {
      if (!result[bucket]) result[bucket] = {};
    }
  }

  for (const key of decoratedProperties) {
    const isTransient = Object.keys(transientProps).includes(key);
    let value: any;
    if (isTransient) {
      try {
        value = model[key as keyof M];
      } catch (e: unknown) {
        throw new SerializationError(
          `Failed to serialize transient property ${key}: ${e}`
        );
      }
      result.transient[key] = value;
    } else {
      value = (model as Record<string, any>)[key];
      result.model[key] = value;
    }
    for (const { key: extensionKey, extension, state } of extensions) {
      const classified = extension.classify(
        {
          model,
          property: key,
          value,
          isTransient,
        },
        state
      );
      if (!classified) continue;
      for (const [bucket, bucketValue] of Object.entries(classified)) {
        if (!extension.buckets.includes(bucket))
          throw new InternalError(
            `Segregate classifier ${extensionKey} returned undeclared bucket ${bucket}`
          );
        result[bucket] = result[bucket] || {};
        result[bucket][key] = bucketValue;
      }
    }
  }

  result.model = Model.build(result.model, model.constructor.name);
  return result as SegregationResult<M>;
};

/**
 * @description Resolves the primary key property or its value for a model
 * @summary Reads the `@id()` metadata for the model and returns the primary key
 * property name, or the instance's value for that property when `keyValue` is
 * `true`. Installed on `Metadata` at import time by `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {M | Constructor<M>} model - The model instance or constructor
 * @param {boolean} [keyValue=false] - When true, return the instance's primary key value (requires an instance)
 * @return {any} The primary key property name or its value
 * @throws {Error} When no model is provided, no `@id()` property exists, or a value is requested from a constructor
 * @function pk
 * @memberOf module:db-decorators
 */
(Metadata as any).pk = function pk<M extends Model>(
  model: M | Constructor<M>,
  keyValue = false
) {
  if (!model) throw new Error("No model was provided");
  const constr = model instanceof Model ? model.constructor : model;
  const idProp = Metadata.get(constr as Constructor, DBKeys.ID);
  if (!idProp) {
    throw new Error(
      `No Id property defined for model ${constr?.name || "Unknown Model"}`
    );
  }
  const key = Object.keys(idProp)[0] as keyof M;
  if (!keyValue) return key;
  if (model instanceof Model) return model[key as keyof M];
  throw new Error("Cannot get the value of the pk from the constructor");
}.bind(Metadata);

/**
 * @description Resolves the primary key property or its value for a model
 * @summary Delegates to {@link Metadata.pk}. Installed on `Model` at import
 * time by `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {M | Constructor<M>} model - The model instance or constructor
 * @param {boolean} [keyValue=false] - When true, return the instance's primary key value (requires an instance)
 * @return {any} The primary key property name or its value
 * @function pk
 * @memberOf module:db-decorators
 */
(Model as any).pk = function pk<M extends Model>(
  model: M | Constructor<M>,
  keyValue = false
) {
  return Metadata.pk(model, keyValue);
}.bind(Model);

/**
 * @description Reads the primary key property metadata for a model
 * @summary Looks up the metadata stored under the model's primary key path.
 * Installed on `Model` at import time by `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {Constructor<M>} model - The model constructor
 * @return {any} The primary key property metadata
 * @function pkProps
 * @memberOf module:db-decorators
 */
(Model as any).pkProps = function pkProps<M extends Model>(
  model: Constructor<M>
): any {
  return Metadata.get(
    model,
    Metadata.key(DBKeys.ID, Model.pk(model) as string)
  );
}.bind(Model);

/**
 * @description Checks whether a model is marked transient
 * @summary Reads the model's `@transient()` metadata. Installed on `Model` at
 * import time by `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {M | Constructor<M>} model - The model instance or constructor
 * @return {boolean} `true` when the model is transient
 * @function isTransient
 * @memberOf module:db-decorators
 */
(Model as any).isTransient = function isTransient<M extends Model>(
  model: M | Constructor<M>
): boolean {
  return !!Metadata.get(
    typeof model !== "function" ? (model.constructor as any) : model,
    DBKeys.TRANSIENT
  );
}.bind(Model);

/**
 * @description Checks or reads `@composed()` metadata for a model or property
 * @summary Returns whether the model has any composed properties when `prop` is
 * omitted, or the `@composed(...)` metadata for that property when `prop` is
 * supplied. Installed on `Model` at import time by `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {Constructor<M> | M} model - The model constructor or instance
 * @param {string} [prop] - Optional property whose composition metadata is read
 * @return {boolean | ComposedFromMetadata | undefined} `true`/`false` for the model, or the property metadata
 * @function composed
 * @memberOf module:db-decorators
 */
(Model as any).composed = function composed<M extends Model<boolean>>(
  model: Constructor<M> | M,
  prop?: keyof M
): boolean | ComposedFromMetadata | undefined {
  const constr =
    model instanceof Model ? (model.constructor as Constructor<M>) : model;
  if (prop)
    return Metadata.get(constr, Metadata.key(DBKeys.COMPOSED, prop as string));
  return !!Metadata.get(constr, DBKeys.COMPOSED);
}.bind(Model);

/**
 * @description Merges two model instances into a new instance.
 * @summary Creates a new model instance by combining properties from an old
 * model and a new model. This is the canonical single owner of `Model.merge`
 * (moved from `@decaf-ts/core`). Properties from the new model override
 * properties from the old model when they are defined: `undefined` in the new
 * model keeps the old value, while an explicit `null` clears the property (for
 * a `@list()` relation, `null` is normalised to `[]`). Values are passed
 * through the constructor, preserving its argument semantics.
 * @template M The model type being merged.
 * @param {M} oldModel - The original model instance.
 * @param {M} newModel - The new model instance with updated properties.
 * @param {Constructor<M>} [constructor] - Optional constructor used to build the merged instance; defaults to `oldModel.constructor`.
 * @returns {M} A new model instance with merged properties.
 * @function merge
 * @memberOf module:db-decorators
 */
(Model as any).merge = function merge<M extends Model>(
  oldModel: M,
  newModel: M,
  constructor?: Constructor<M>
): M {
  constructor = constructor || (oldModel.constructor as Constructor<M>);

  const isListRelation = (clazz: Constructor<M>, key: string): boolean => {
    try {
      return !!Metadata.get(
        clazz,
        Metadata.key(ValidationKeys.REFLECT, key, ValidationKeys.LIST)
      );
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e: unknown) {
      return false;
    }
  };

  const extract = (model: M) =>
    Object.entries(model).reduce((accum: Record<string, any>, [key, val]) => {
      if (typeof val !== "undefined") accum[key] = val;
      return accum;
    }, {});

  const merged = new constructor(
    Object.assign({}, extract(oldModel), extract(newModel))
  );
  for (const [key, val] of Object.entries(newModel)) {
    if (val !== null) continue;
    (merged as Record<string, any>)[key] = isListRelation(constructor, key)
      ? []
      : null;
  }
  return merged;
}.bind(Model);

/**
 * @description Saves operation metadata for a model property
 * @summary Stores operation metadata under the model's operations key for the
 * property and operation. Installed on `Metadata` at import time by
 * `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {Constructor<M>} model - The model constructor
 * @param {string} propertyKey - The property key the metadata belongs to
 * @param {string} operation - The operation name (for example `ModelOperations.UPDATE`)
 * @param {any} metadata - The metadata payload to store
 * @return {void} Returns nothing
 * @function saveOperation
 * @memberOf module:db-decorators
 */
(Metadata as any).saveOperation = function saveOperation<M extends Model>(
  model: Constructor<M>,
  propertyKey: string,
  operation: string,
  metadata: any
) {
  if (!propertyKey) return;
  Metadata.set(
    model,
    Metadata.key(ModelOperations.OPERATIONS, propertyKey, operation),
    metadata
  );
}.bind(Metadata);

/**
 * @description Reads operation metadata for a model property
 * @summary Reads the operation metadata stored under the model's operations key
 * for the property and operation. Returns `undefined` when the property or
 * operation is missing. Installed on `Metadata` at import time by
 * `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {Constructor<M>} model - The model constructor
 * @param {string} [propertyKey] - The property key the metadata belongs to
 * @param {string} [operation] - The operation name (for example `ModelOperations.UPDATE`)
 * @return {any} The stored operation metadata, or `undefined`
 * @function readOperation
 * @memberOf module:db-decorators
 */
(Metadata as any).readOperation = function readOperation<M extends Model>(
  model: Constructor<M>,
  propertyKey?: string,
  operation?: string
) {
  if (!propertyKey || !operation) return;
  return Metadata.get(
    model,
    Metadata.key(ModelOperations.OPERATIONS, propertyKey, operation)
  );
}.bind(Metadata);

/**
 * @description Checks whether a model is marked transient
 * @summary Reads the model's `@transient()` metadata. Installed on `Metadata`
 * at import time by `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {M | Constructor<M>} model - The model instance or constructor
 * @return {boolean} `true` when the model is transient
 * @function isTransient
 * @memberOf module:db-decorators
 */
(Metadata as any).isTransient = function isTransient<M extends Model>(
  model: M | Constructor<M>
): boolean {
  return !!Metadata.get(
    typeof model !== "function" ? (model.constructor as any) : model,
    DBKeys.TRANSIENT
  );
}.bind(Metadata);

/**
 * @description Reads `@generated()` metadata for a model property
 * @summary Returns the truthy generation metadata stored for the property.
 * Installed on `Model` at import time by `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {M | Constructor<M>} model - The model instance or constructor
 * @param {string} prop - The property to inspect
 * @return {boolean | string} The generation metadata value (or `false` when absent)
 * @function generated
 * @memberOf module:db-decorators
 */
(Model as any).generated = function generated<M extends Model>(
  model: M | Constructor<M>,
  prop: keyof M
): boolean | string {
  return !!Metadata.get(
    typeof model !== "function" ? (model.constructor as any) : model,
    Metadata.key(DBKeys.GENERATED, prop as string)
  );
}.bind(Model);

/**
 * @description Decides whether a generated property should be regenerated
 * @summary Returns `false` only when the context allows generation override
 * (`allowGenerationOverride`) and the model already has a defined value for the
 * property; otherwise returns `true`. Installed on `Model` at import time by
 * `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {M} model - The model instance being processed
 * @param {string} prop - The generated property
 * @param {Context<any>} ctx - The operation context
 * @return {boolean} `true` when the property should be generated
 * @function shouldGenerate
 * @memberOf module:db-decorators
 */
(Model as any).shouldGenerate = function shouldGenerate<M extends Model>(
  model: M,
  prop: keyof M,
  ctx: Context<any>
): boolean {
  if (ctx.get("allowGenerationOverride") && typeof model[prop] !== "undefined")
    return false;
  return true;
}.bind(Model);

/**
 * @description Resolves the version property of a model.
 * @summary Reads the model's version metadata and returns the property that
 * carries the version. A `persistent-version` declaration
 * (`@persistentVersion()` or `@version(true)`) takes precedence over the
 * standard `DBKeys.VERSION` metadata (`@version()`).
 * @template M The model type.
 * @param {M} model - The model instance whose version property is resolved.
 * @returns {string} The version property key.
 * @throws {InternalError} If the model declares no version property.
 * @function versionProp
 * @memberOf module:db-decorators
 */
(Model as any).versionProp = function versionProp<M extends Model>(
  model: M
): keyof M {
  const meta = Metadata.get(model.constructor as any) as any;
  const persistentMeta = meta?.[PERSISTENT_VERSION];
  const versionMeta = meta?.[DBKeys.VERSION];
  const prop =
    persistentMeta && typeof persistentMeta === "object"
      ? Object.keys(persistentMeta)[0]
      : versionMeta && typeof versionMeta === "object"
        ? Object.keys(versionMeta)[0]
        : undefined;
  if (!prop)
    throw new InternalError(`No version found for ${model.constructor.name}`);
  return prop as keyof M;
}.bind(Model);

/**
 * @description Reads a model's numeric version.
 * @summary Resolves the version property through {@link Model.versionProp} and
 * returns its value. The value must be a number greater than or equal to 1.
 * @template M The model type.
 * @param {M} model - The model instance whose version is read.
 * @returns {number} The version value.
 * @throws {InternalError} If no version property exists or its value is not a positive number.
 * @function versionOf
 * @memberOf module:db-decorators
 */
(Model as any).versionOf = function versionOf<M extends Model>(
  model: M
): number {
  const version = model[Model.versionProp(model)];
  if (typeof version !== "number" || version < 1)
    throw new InternalError(`Invalid version number: ${version}`);
  return version;
}.bind(Model);

/**
 * @description Resolves the serialization metadata for a model property
 * @summary Reads the `@serialize()` metadata (including an optional serializer
 * constructor) for the property. Installed on `Model` at import time by
 * `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {M | Constructor<M>} model - The model instance or constructor
 * @param {string} prop - The property to inspect
 * @return {Object | undefined} The serialization metadata, or `undefined`
 * @function propSerializedBy
 * @memberOf module:db-decorators
 */
(Model as any).propSerializedBy = function propSerializedBy<
  M extends Model<boolean>,
>(
  model: M | Constructor<M>,
  prop: keyof M
): { serializer?: Constructor<Serializer<any>> } | undefined {
  return Metadata.get(
    typeof model !== "function" ? (model.constructor as any) : model,
    Metadata.key(DBKeys.SERIALIZE, prop as string)
  );
}.bind(Model);

/**
 * @description Checks whether a model property carries serialization metadata
 * @summary Returns `true` when the property has `@serialize()` metadata.
 * Installed on `Model` at import time by `src/overrides/overrides.ts`.
 * @template M - The model type extending from Model
 * @param {M | Constructor<M>} model - The model instance or constructor
 * @param {string} prop - The property to inspect
 * @return {boolean} `true` when the property is serialized by metadata
 * @function isPropSerialized
 * @memberOf module:db-decorators
 */
(Model as any).isPropSerialized = function isPropSerialized<
  M extends Model<boolean>,
>(model: M | Constructor<M>, prop: keyof M): boolean {
  return !!Model.propSerializedBy(model, prop);
}.bind(Model);
