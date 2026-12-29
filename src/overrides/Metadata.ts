import "@decaf-ts/decoration";
import type { Constructor } from "@decaf-ts/decoration";
import type { Model } from "@decaf-ts/decorator-validation";

declare module "@decaf-ts/decoration" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  export namespace Metadata {
    /**
     * @description Saves metadata under a key for a specific operation
     * @summary Stores operation metadata on the model under its operations key
     * for the given property and operation. Installed at import time by
     * `src/overrides/overrides.ts`.
     *
     * @template M - The model type extending from Model
     * @param {Constructor<M>} model - The constructor of the target model class
     * @param {string} propertyKey - The property key to store metadata for
     * @param {string} operation - The operation name (for example `ModelOperations.UPDATE`)
     * @param {any} metadata - The metadata to store for the operation
     * @return {void} Returns nothing
     * @function saveOperation
     * @memberOf module:db-decorators
     *
     * @example
     * Metadata.saveOperation(User, "updatedOn", ModelOperations.UPDATE, metadata);
     */
    function saveOperation<M extends Model>(
      model: Constructor<M>,
      propertyKey: keyof M,
      operation: string,
      metadata: any
    ): void;

    /**
     * @description Resolves the primary key property or its value for a model
     * @summary Returns the primary key property name, or the instance's value for
     * that property when `keyValue` is `true` (instances only). Installed at
     * import time by `src/overrides/overrides.ts`.
     * @template M - The model type extending from Model
     * @param {M | Constructor<M>} model - The model instance or constructor
     * @param {boolean} [keyValue=false] - Return the primary key value instead of the property name; requires an instance
     * @return {any} The primary key property name or its value
     * @throws {Error} When no `@id()` property exists or a value is requested from a constructor
     * @function pk
     * @memberOf module:db-decorators
     * @example
     * const idProp = Metadata.pk(user);
     * const id = Metadata.pk(user, true);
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

    /**
     * @description Reads the metadata under a key for a specific operation
     * @summary Reads the operation metadata stored on the model for the given
     * property and operation. Installed at import time by
     * `src/overrides/overrides.ts`.
     *
     * @template M - The model type extending from Model
     * @param {Constructor<M>} model - The constructor of the target model class
     * @param {string} [propertyKey] - The property key to read metadata for
     * @param {string} [operation] - The operation name (for example `ModelOperations.UPDATE`)
     * @return {any} The stored operation metadata, or `undefined`
     * @function readOperation
     * @memberOf module:db-decorators
     *
     * @example
     * const metadata = Metadata.readOperation(User, "updatedOn", ModelOperations.UPDATE);
     */
    function readOperation<M extends Model>(
      model: Constructor<M>,
      propertyKey?: keyof M,
      operation?: string
    ): any;

    /**
     * @description Checks if a model is marked as transient
     * @summary Determines whether a model class has been decorated with `@transient()`.
     * Installed at import time by `src/overrides/overrides.ts`.
     * @template M - Type extending Model
     * @param {M | Constructor<M>} model - The model instance or constructor to check
     * @return {boolean} True if the model is transient, false otherwise
     * @function isTransient
     * @memberOf module:db-decorators
     */
    function isTransient<M extends Model>(model: M | Constructor<M>): boolean;
  }
}

