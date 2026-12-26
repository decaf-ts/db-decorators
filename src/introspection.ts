import {
  Model,
  Serializer,
  ValidationKeys,
  validatableProperties,
} from "@decaf-ts/decorator-validation";
import { Constructor, Metadata } from "@decaf-ts/decoration";
import { DBKeys } from "./model/constants";
import { ModelOperations } from "./operations/constants";
import { InternalError, SerializationError } from "./repository/errors";
import type { ComposedFromMetadata } from "./model/decorators";
import type { Context } from "./repository/Context";

const PERSISTENT_VERSION = "persistent-version";

/**
 * @description Result of segregating a model instance
 * @summary Carries the rebuilt persistent model and, when the model is transient, its extracted transient properties and registered extension buckets.
 * @interface SegregationResult
 * @memberOf module:db-decorators
 */
export interface SegregationResult<M extends Model> {
  model: M;
  transient?: Record<keyof M, M[keyof M]>;
}

/**
 * @description Per-property context passed to segregation classifiers
 * @summary Describes the model, property, value and transient state for a single decorated property during segregation.
 * @interface SegregateClassifierContext
 * @memberOf module:db-decorators
 */
export interface SegregateClassifierContext {
  model: any;
  property: PropertyKey;
  value: any;
  isTransient: boolean;
}

/**
 * @description Classifier callback invoked for each decorated property
 * @summary Receives the per-property context and per-model state and returns values to merge into declared extension buckets.
 * @template State The per-model state type produced by `prepare`.
 * @param {SegregateClassifierContext} context - The current property context.
 * @param {State} state - The per-model state returned by the extension's `prepare` hook.
 * @returns {Record<string, any> | undefined} Bucket values keyed by declared bucket name, or `undefined` to skip.
 * @memberOf module:db-decorators
 */
export type SegregateClassifier<State = any> = (
  context: SegregateClassifierContext,
  state: State
) => Record<string, any> | undefined;

/**
 * @description Registered segregation extension
 * @summary Declares the buckets a classifier may populate plus its optional per-model prepare hook and classify callback.
 * @interface SegregateExtension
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
 * @description Registers a segregation classifier extension
 * @summary Registers a named classifier that contributes extra buckets during `Model.segregate`. Validates non-empty keys, rejects reserved buckets (`model`, `transient`) and prevents bucket ownership conflicts.
 * @template State The per-model state type produced by `prepare`.
 * @param {string} key - The unique classifier key.
 * @param {SegregateExtension<State>} extension - The classifier extension definition.
 * @returns {void}
 * @function registerSegregateClassifier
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
 * @description Checks whether a model is transient
 * @summary Reads the transient metadata flag from the model constructor.
 * @template M The model type.
 * @param {M | Constructor<M>} model - The model instance or constructor to inspect.
 * @returns {boolean} `true` when the model is marked transient.
 * @function isTransient
 * @memberOf module:db-decorators
 */
export function isTransient<M extends Model<boolean>>(
  model: M | Constructor<M>
): boolean {
  return !!Metadata.get(
    typeof model !== "function" ? (model.constructor as any) : model,
    DBKeys.TRANSIENT
  );
}

/**
 * @description Resolves a model's primary key property or value
 * @summary Reads the primary key metadata for the model. Returns the property name, its value when `keyValue` is requested for an instance, or throws when no primary key is defined.
 * @template M The model type.
 * @param {M | Constructor<M>} model - The model instance or constructor to inspect.
 * @param {boolean} [keyValue=false] - When `true`, returns the primary key value instead of the property name.
 * @returns {any} The primary key property name or its value.
 * @function pk
 * @memberOf module:db-decorators
 */
export function pk<M extends Model<boolean>>(
  model: M | Constructor<M>
): keyof M;
export function pk<M extends Model<boolean>>(
  model: M,
  keyValue: boolean
): M[keyof M];
export function pk<M extends Model<boolean>>(
  model: M | Constructor<M>,
  keyValue = false
): keyof M | M[keyof M] {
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
}

/**
 * @description Reads primary key property metadata
 * @summary Looks up the metadata stored for the model's primary key property.
 * @template M The model type.
 * @param {Constructor<M>} model - The model constructor to inspect.
 * @returns {any} The primary key property metadata, or `undefined` when absent.
 * @function pkProps
 * @memberOf module:db-decorators
 */
export function pkProps<M extends Model<boolean>>(
  model: Constructor<M>
): any {
  return Metadata.get(
    model,
    Metadata.key(DBKeys.ID, pk(model) as string)
  );
}

/**
 * @description Checks or retrieves composed-property metadata
 * @summary Without a property, reports whether the model declares any `@composed()` properties. With a property, returns that property's composed-from metadata.
 * @template M The model type.
 * @param {Constructor<M> | M} model - The model constructor or instance to inspect.
 * @param {string} [prop] - Optional property whose composed metadata is requested.
 * @returns {boolean | ComposedFromMetadata | undefined} The model-wide composed flag or the property's composed metadata.
 * @function composedOf
 * @memberOf module:db-decorators
 */
export function composedOf<M extends Model<boolean>>(
  model: Constructor<M>
): boolean;
export function composedOf<M extends Model<boolean>>(
  model: Constructor<M> | M,
  prop: keyof M
): ComposedFromMetadata | undefined;
export function composedOf<M extends Model<boolean>>(
  model: Constructor<M> | M,
  prop?: keyof M
): boolean | ComposedFromMetadata | undefined {
  const constr =
    model instanceof Model ? (model.constructor as Constructor<M>) : model;
  if (prop)
    return Metadata.get(constr, Metadata.key(DBKeys.COMPOSED, prop as string));
  return !!Metadata.get(constr, DBKeys.COMPOSED);
}

/**
 * @description Merges two model instances into a new instance
 * @summary Builds a new instance from the old and new model values. Defined values in the new model override the old model, `undefined` keeps the old value, and explicit `null` clears the property (normalising list relations to `[]`).
 * @template M The model type.
 * @param {M} oldModel - The original model instance.
 * @param {M} newModel - The model providing updated values.
 * @param {Constructor<M>} [constructor] - Optional constructor for the merged instance; defaults to the old model's constructor.
 * @returns {M} The merged model instance.
 * @function merge
 * @memberOf module:db-decorators
 */
export function merge<M extends Model<boolean>>(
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
    } catch {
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
}

/**
 * @description Stores operation metadata for a model property
 * @summary Writes the operation metadata under the property's operations key; no-op when the property key is empty.
 * @template M The model type.
 * @param {Constructor<M>} model - The target model constructor.
 * @param {string} propertyKey - The property the operation applies to.
 * @param {string} operation - The operation name.
 * @param {any} metadata - The metadata payload to store.
 * @returns {void}
 * @function saveOperation
 * @memberOf module:db-decorators
 */
export function saveOperation<M extends Model>(
  model: Constructor<M>,
  propertyKey: string,
  operation: string,
  metadata: any
): void {
  if (!propertyKey) return;
  Metadata.set(
    model,
    Metadata.key(ModelOperations.OPERATIONS, propertyKey, operation),
    metadata
  );
}

/**
 * @description Reads operation metadata for a model property
 * @summary Returns the operation metadata stored for the given model property and operation, or `undefined` when either is missing or not found.
 * @template M The model type.
 * @param {Constructor<M>} model - The model constructor to inspect.
 * @param {string} [propertyKey] - The property name.
 * @param {string} [operation] - The operation name.
 * @returns {any} The stored operation metadata, or `undefined`.
 * @function readOperation
 * @memberOf module:db-decorators
 */
export function readOperation<M extends Model>(
  model: Constructor<M>,
  propertyKey?: string,
  operation?: string
): any {
  if (!propertyKey || !operation) return;
  return Metadata.get(
    model,
    Metadata.key(ModelOperations.OPERATIONS, propertyKey, operation)
  );
}

/**
 * @description Checks whether a model property is generated
 * @summary Reads the generated metadata for the property and returns truthy when a generator type is declared.
 * @template M The model type.
 * @param {M | Constructor<M>} model - The model instance or constructor to inspect.
 * @param {string} prop - The property to inspect.
 * @returns {boolean | string} The generator type when declared, otherwise `false`.
 * @function isGenerated
 * @memberOf module:db-decorators
 */
export function isGenerated<M extends Model>(
  model: M | Constructor<M>,
  prop: keyof M
): boolean | string {
  return !!Metadata.get(
    typeof model !== "function" ? (model.constructor as any) : model,
    Metadata.key(DBKeys.GENERATED, prop as string)
  );
}

/**
 * @description Decides whether a generated property should be recomputed
 * @summary Returns `false` when generation overrides are allowed and the model already carries a value; otherwise `true`.
 * @template M The model type.
 * @param {M} model - The model instance.
 * @param {string} prop - The generated property.
 * @param {Context<any>} ctx - The active operation context.
 * @returns {boolean} `true` when the property should be generated.
 * @function shouldGenerate
 * @memberOf module:db-decorators
 */
export function shouldGenerate<M extends Model>(
  model: M,
  prop: keyof M,
  ctx: Context<any>
): boolean {
  if (ctx.get("allowGenerationOverride") && typeof model[prop] !== "undefined")
    return false;
  return true;
}

/**
 * @description Resolves the version property of a model
 * @summary Prefers a persistent-version metadata declaration over standard version metadata and throws when the model declares no version property.
 * @template M The model type.
 * @param {M} model - The model instance to inspect.
 * @returns {string} The version property key.
 * @function versionProp
 * @memberOf module:db-decorators
 */
export function versionProp<M extends Model>(model: M): keyof M {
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
}

/**
 * @description Reads a model's numeric version
 * @summary Resolves the version property and returns its value, throwing when it is not a number greater than or equal to 1.
 * @template M The model type.
 * @param {M} model - The model instance whose version is read.
 * @returns {number} The version value.
 * @function versionOf
 * @memberOf module:db-decorators
 */
export function versionOf<M extends Model>(model: M): number {
  const version = model[versionProp(model)];
  if (typeof version !== "number" || version < 1)
    throw new InternalError(`Invalid version number: ${version}`);
  return version;
}

/**
 * @description Reads the serializer metadata for a model property
 * @summary Returns the serializer declaration associated with the property, or `undefined` when the property is not custom-serialized.
 * @template M The model type.
 * @param {M | Constructor<M>} model - The model instance or constructor to inspect.
 * @param {string} prop - The property to inspect.
 * @returns {Object|undefined} The serializer metadata, or `undefined`.
 * @function propSerializedBy
 * @memberOf module:db-decorators
 */
export function propSerializedBy<
  M extends Model<boolean>,
>(
  model: M | Constructor<M>,
  prop: keyof M
): { serializer?: Constructor<Serializer<any>> } | undefined {
  return Metadata.get(
    typeof model !== "function" ? (model.constructor as any) : model,
    Metadata.key(DBKeys.SERIALIZE, prop as string)
  );
}

/**
 * @description Checks whether a model property has custom serializer metadata
 * @summary Returns `true` when `propSerializedBy` finds serializer metadata for the property.
 * @template M The model type.
 * @param {M | Constructor<M>} model - The model instance or constructor to inspect.
 * @param {string} prop - The property to inspect.
 * @returns {boolean} `true` when the property is custom-serialized.
 * @function isPropSerialized
 * @memberOf module:db-decorators
 */
export function isPropSerialized<M extends Model<boolean>>(
  model: M | Constructor<M>,
  prop: keyof M
): boolean {
  return !!propSerializedBy(model, prop);
}

/**
 * @description Segregates transient and extension-bucket properties from a model
 * @summary When the model is transient, iterates decorated properties in one pass, rebuilds the persistent model, extracts transient values and merges values from all registered segregation classifiers into their declared buckets. Non-transient models are returned unchanged.
 * @template M The model type.
 * @param {M} model - The model instance to segregate.
 * @returns {SegregationResult<M>} The rebuilt model, optional transient values and extension buckets.
 * @function segregate
 * @memberOf module:db-decorators
 */
export function segregate<M extends Model>(
  model: M
): SegregationResult<M> {
  if (!isTransient(model)) return { model: model };
  const decoratedProperties = validatableProperties(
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
    const transient = Object.keys(transientProps).includes(key);
    let value: any;
    if (transient) {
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
          isTransient: transient,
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
}
