import { Constructor } from "@decaf-ts/decoration";
import "@decaf-ts/decorator-validation";
import { ComposedFromMetadata } from "../model/index";
import { Context } from "../repository/index";
import { Serializer } from "@decaf-ts/decorator-validation";
import type { SegregationResult } from "./overrides";

declare module "@decaf-ts/decorator-validation" {
  export interface Model {
    /**
     * @description Checks whether the model is marked transient.
     * @summary Reads the model's transient metadata.
     * @returns {boolean} `true` when the model is transient.
     */
    isTransient(): boolean;
    /**
     * @description Segregates this model instance.
     * @summary Delegates to {@link Model.segregate} using the current instance.
     * @returns {SegregationResult<M>} The segregation result for this instance.
     */
    segregate<M extends Model<boolean>>(this: M): SegregationResult<M>;
  }

  // eslint-disable-next-line @typescript-eslint/no-namespace
  export namespace Model {
    /**
     * @description Retrieves primary key information for a model
     * @summary Retrieves primary key information or it's value for a model from it's metadata.
     *
     * @template model - The model type extending from Model
     * @param {M | Constructor<M>} model - The model class or it's constructor
     * @param {boolean} keyValue - Optional keyValue flag, to return the value of the id instead of the property. Does not work with constructor.
     * @return {any} The property of the id of the model, or it's value
     *
     * @example
     * class User extends Model {
     *
     *       const idProp = Model.pk(newModel);
     *       const id = Model.pk(newModel, true);
     */
    function pk<M extends Model<boolean>>(model: M | Constructor<M>): keyof M;
    function pk<M extends Model<boolean>>(
      model: M,
      keyValue: boolean
    ): M[keyof M];
    function pk<M extends Model<boolean>>(
      model: M | Constructor<M>,
      keyValue?: boolean
    ): keyof M | M[keyof M];

    function pkProps<M extends Model<boolean>>(model: Constructor<M>): any;

    function isTransient<M extends Model<boolean>>(
      model: M | Constructor<M>
    ): boolean;
    /**
     * @description Separates transient properties from a model.
     * @summary When the model is transient, iterates the decorated properties in
     * a single pass, rebuilding the persistent model and extracting transient
     * values while consulting every classifier registered through
     * `registerSegregateClassifier` in the same pass. Extension buckets
     * are merged into the returned {@link SegregationResult}. When the model is
     * not transient, returns `{ model }` unchanged.
     * @template M The model type extending Model.
     * @param {M} model - The model instance to process.
     * @returns {SegregationResult<M>} Object containing the rebuilt model, optional transient properties, and any registered extension buckets.
     * @property {M} model - The rebuilt model with transient properties removed.
     * @property {Record<string, any>} [transient] - Object containing the transient properties.
     * @throws {SerializationError} If reading a transient property throws.
     * @throws {InternalError} If a registered classifier returns an undeclared bucket.
     * @function segregate
     * @mermaid
     * sequenceDiagram
     *   %%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#E3F0FB', 'lineColor': '#4F81BD', 'activationBkgColor': '#E3F0FB', 'activationBorderColor': '#4F81BD'}}}%%
     *   autonumber
     *   participant Caller
     *   participant Model
     *   participant Metadata
     *   participant Classifiers as Registered classifiers
     *
     *   Caller->>Model: segregate(model)
     *   activate Model
     *   Model->>Metadata: isTransient(model)
     *   activate Metadata
     *   Metadata-->>Model: transient status
     *   deactivate Metadata
     *   alt model is not transient
     *     Model-->>Caller: { model }
     *   else model is transient
     *     Model->>Metadata: validatableProperties and transient metadata
     *     activate Metadata
     *     Metadata-->>Model: decorated and transient properties
     *     deactivate Metadata
     *     Model->>Classifiers: prepare(model) once per extension
     *     activate Classifiers
     *     Classifiers-->>Model: per-model state
     *     deactivate Classifiers
     *     loop each decorated property
     *       Model->>Classifiers: classify(context, state)
     *       activate Classifiers
     *       Classifiers-->>Model: declared bucket values or undefined
     *       deactivate Classifiers
     *       Note over Model: store property and merge extension buckets
     *     end
     *     Model->>Model: rebuild persistent model
     *     Model-->>Caller: SegregationResult
     *   end
     *   deactivate Model
     */
    function segregate<M extends Model<boolean>>(
      model: M
    ): SegregationResult<M>;
    /**
     * @description Merges two model instances into a new instance.
     * @summary Creates a new model instance by combining properties from an old
     * model and a new model. This is the canonical single owner of
     * `Model.merge` (moved from `@decaf-ts/core`). Properties from the new
     * model override properties from the old model when they are defined:
     * `undefined` in the new model keeps the old value, while an explicit
     * `null` clears the property (for a `@list()` relation, `null` is
     * normalised to `[]`). Values are passed through the constructor, preserving
     * its argument semantics.
     * @template M The model type extending Model.
     * @param {M} oldModel - The original model instance.
     * @param {M} newModel - The new model instance with updated properties.
     * @param {Constructor<M>} [constructor] - Optional constructor used to build the merged instance; defaults to `oldModel.constructor`.
     * @returns {M} A new model instance with merged properties.
     * @function merge
     */
    function merge<M extends Model<boolean>>(
      oldModel: M,
      newModel: M,
      constructor?: Constructor<M>
    ): M;

    function composed<M extends Model<boolean>>(model: Constructor<M>): boolean;
    function composed<M extends Model<boolean>>(
      model: Constructor<M> | M,
      prop: keyof M
    ): ComposedFromMetadata | undefined;
    function composed<M extends Model<boolean>>(
      model: Constructor<M> | M,
      prop?: keyof M
    ): boolean | ComposedFromMetadata | undefined;

    function generated<M extends Model>(
      model: M | Constructor<M>,
      prop: keyof M
    ): boolean | string;

    function shouldGenerate<M extends Model>(
      model: M,
      prop: keyof M,
      ctx: Context<any>
    ): boolean;

    /**
     * @description Resolves the version property of a model.
     * @summary Returns the property carrying the version, preferring a
     * `persistent-version` declaration (`@persistentVersion()` or
     * `@version(true)`) over the standard `DBKeys.VERSION` metadata
     * (`@version()`).
     * @template M The model type extending Model.
     * @param {M} model - The model instance whose version property is resolved.
     * @returns {string} The version property key.
     * @throws {InternalError} If the model declares no version property.
     * @function versionProp
     */
    function versionProp<M extends Model<boolean>>(model: M): keyof M;

    /**
     * @description Reads a model's numeric version.
     * @summary Resolves the version property through {@link Model.versionProp}
     * and returns its value, which must be a number greater than or equal to 1.
     * @template M The model type extending Model.
     * @param {M} model - The model instance whose version is read.
     * @returns {number} The version value.
     * @throws {InternalError} If no version property exists or its value is not a positive number.
     * @function versionOf
     */
    function versionOf<M extends Model<boolean>>(model: M): number;

    function propSerializedBy<M extends Model<boolean>>(
      model: M | Constructor<M>,
      prop: keyof M
    ): { serializer?: Constructor<Serializer<any>> } | undefined;

    function isPropSerialized<M extends Model<boolean>>(
      model: M | Constructor<M>,
      prop: keyof M
    ): boolean;
  }
}
