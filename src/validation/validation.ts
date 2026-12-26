import { UpdateValidationKeys } from "./constants";

/**
 * @description Builds the validation reflection key for an update rule
 * @summary Prefixes the supplied key with the update-validation reflection namespace.
 * @param {string} key - The update validation key name.
 * @returns {string} The namespaced reflection key.
 * @function updateKey
 * @memberOf module:db-decorators
 */
export function updateKey(key: string) {
  return UpdateValidationKeys.REFLECT + key;
}

declare module "@decaf-ts/decorator-validation" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  export namespace Validation {
    function updateKey(key: string): string;
  }
}
