import {
  ConditionalAsync,
  isModel,
  isPropertyModel,
  Model,
  ModelConditionalAsync,
  ModelErrorDefinition,
  ModelErrors,
  ModelKeys,
  toConditionalPromise,
  validate,
  Validation,
  ValidationKeys,
  getChildNestedPropsToIgnore,
  getPropDesignTypes,
  validationFor,
} from "@decaf-ts/decorator-validation";
import { UpdateValidator } from "../validation/validators/UpdateValidator";
import { Constructor, Metadata } from "@decaf-ts/decoration";
import {
  isPropSerialized,
  pk,
  propSerializedBy,
} from "../introspection";

function deserializeSerializedPropsForValidation<M extends Model>(model: M) {
  const restored: Array<{
    prop: keyof M;
    value: M[keyof M];
  }> = [];
  const props = Metadata.properties(model.constructor as Constructor<M>) || [];

  for (const prop of props) {
    if (!isPropSerialized(model, prop as keyof M)) continue;
    const decorators =
      validationFor(
        model.constructor as Constructor<M>,
        prop as keyof M
      ) || {};
    if (!Object.keys(decorators).includes(ValidationKeys.LIST)) continue;

    const value = model[prop as keyof M];
    if (typeof value !== "string") continue;

    const serialization = propSerializedBy(model, prop as keyof M);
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
 * @description Validates a model and optionally compares it to a previous version
 * @summary Temporarily deserializes custom-serialized properties, validates the model (sync or async), and, when a previous version is supplied and the current model is valid, validates the changes against the previous version. Restores the original property values afterward.
 * @template M The model type extending Model.
 * @param {M} model - The model instance to validate.
 * @param {M | any} [previousVersion] - Optional previous model version for compare validation.
 * @param {...any} exclusions - Property names excluded from validation.
 * @returns {ModelConditionalAsync<M>} The validation error definition, or a promise of it for async models.
 * @function hasErrors
 * @memberOf module:db-decorators
 */
export function hasErrors<M extends Model<true | false>>(
  model: M,
  previousVersion?: M | any,
  ...exclusions: any[]
): ModelConditionalAsync<M> {
  if (previousVersion && !(previousVersion instanceof Model)) {
    exclusions.unshift(previousVersion);
    previousVersion = undefined;
  }

  const async = model.isAsync();
  const restoreCurrent = deserializeSerializedPropsForValidation(model);
  const restorePrevious = previousVersion
    ? deserializeSerializedPropsForValidation(previousVersion)
    : undefined;
  const restore = () => {
    restoreCurrent();
    restorePrevious?.();
  };
  const errs = validate(model, async, ...exclusions);

  if (async) {
    return Promise.resolve(errs).then((resolvedErrs) => {
      if (resolvedErrs || !previousVersion) {
        restore();
        return resolvedErrs;
      }
      return Promise.resolve()
        .then(() =>
          validateCompare(previousVersion, model, async, ...exclusions)
        )
        .finally(restore);
    }) as any;
  }

  try {
    if (errs || !previousVersion) return errs as any;
    return validateCompare(previousVersion, model, async, ...exclusions) as any;
  } finally {
    restore();
  }
}

function normalizeSerializedValue<M extends Model>(
  model: M,
  prop: keyof M,
  value: any
) {
  if (typeof value !== "string") return value;
  if (!isPropSerialized(model, prop)) return value;

  try {
    const serialization = propSerializedBy(model, prop);
    return serialization?.serializer
      ? new serialization.serializer().deserialize(value)
      : JSON.parse(value);
  } catch {
    // Keep original value when parsing fails.
  }

  return value;
}

/**
 * @description
 * Retrieves validation decorator definitions from a model for update operations, including
 * support for special handling of list decorators.
 *
 * @summary
 * Iterates over the model's own enumerable properties and filters out those specified in the
 * `propsToIgnore` array. For each remaining property, retrieves validation decorators specific
 * to update operations using the `UpdateValidationKeys.REFLECT` key. Additionally, it explicitly
 * checks for and appends any `LIST` type decorators to ensure proper validation of collection types.
 *
 * @template M - A generic parameter extending the `Model` class, representing the model type being inspected.
 *
 * @param {M} model - The model instance whose properties are being inspected for update-related validations.
 * @param {string[]} propsToIgnore - A list of property names to exclude from the validation decorator retrieval process.
 *
 * @return {ValidationPropertyDecoratorDefinition[]} An array of validation decorator definitions, including both
 * update-specific and list-type decorators, excluding those for ignored properties.
 *
 * @function getValidatableUpdateProps
 */
export function getValidatableUpdateProps<M extends Model>(
  model: M,
  propsToIgnore: string[]
): any[] {
  const decoratedProperties: any[] = [];
  for (const prop in model) {
    if (
      !Object.prototype.hasOwnProperty.call(model, prop) ||
      propsToIgnore.includes(prop)
    )
      continue;

    const decorators =
      validationFor(model.constructor as Constructor, prop) || {};

    // Intentionally leaving this part commented out until all tests are complete
    // const listDecorator = getValidationDecorators(model, prop).decorators.find(
    //   ({ key }) => key === ValidationKeys.LIST
    // );

    // if (listDecorator)
    //   validationPropertyDefinition.decorators.push(listDecorator);

    decoratedProperties.push({ prop, decorators });
  }

  return decoratedProperties;
}

export function validateDecorator<
  M extends Model,
  Async extends boolean = false,
>(
  newModel: M,
  oldModel: M,
  prop: string,
  decorator: any,
  async?: Async,
  newPropValue?: any,
  oldPropValue?: any
): ConditionalAsync<Async, string | undefined> {
  const validator: UpdateValidator = Validation.get(
    decorator.key
  ) as UpdateValidator;

  if (!validator) {
    throw new Error(`Missing validator for ${decorator.key}`);
  }

  // Skip validators that aren't UpdateValidators
  if (!validator.updateHasErrors) return toConditionalPromise(undefined, async);

  // skip async decorators if validateDecorators is called synchronously (async = false)
  if (!async && decorator.async) return toConditionalPromise(undefined, async);

  const decoratorProps = Object.values(decorator) || {};

  // const context = PathProxyEngine.create(obj, {
  //   ignoreUndefined: true,
  //   ignoreNull: true,
  // });

  const maybeError = validator.updateHasErrors(
    typeof newPropValue === "undefined"
      ? (newModel as any)[prop]
      : newPropValue,
    typeof oldPropValue === "undefined"
      ? (oldModel as any)[prop]
      : oldPropValue,
    ...decoratorProps
  );

  return toConditionalPromise(maybeError, async);
}

export function validateDecorators<
  M extends Model,
  Async extends boolean = false,
>(
  newModel: M,
  oldModel: M,
  prop: string,
  decorators: any,
  async?: Async,
  newPropValue?: any,
  oldPropValue?: any
): ConditionalAsync<Async, Record<string, string>> | undefined {
  const result: Record<string, string | Promise<string>> = {};

  for (const decoratorKey in decorators) {
    const decorator = { ...decorators[decoratorKey], key: decoratorKey };
    // skip async decorators if validateDecorators is called synchronously (async = false)
    if (!async && decorator.async) continue;

    let validationErrors = validateDecorator(
      newModel,
      oldModel,
      prop,
      decorator,
      async,
      newPropValue,
      oldPropValue
    );

    /*
    If the decorator is a list, each element must be checked.
    When 'async' is true, the 'err' will always be a pending promise initially,
    so the '!err' check will evaluate to false (even if the promise later resolves with no errors)
    */
    if (decorator.key === ValidationKeys.LIST && (!validationErrors || async)) {
      const newValues =
        newPropValue instanceof Set ? [...newPropValue] : newPropValue;
      const oldValues =
        oldPropValue instanceof Set ? [...oldPropValue] : oldPropValue;

      if (newValues?.length) {
        const types =
          decorator.class || decorator.clazz || decorator.customTypes;

        const allowedTypes = [types].flat().map((t) => {
          t = typeof t === "function" && !t.name ? t() : t;
          t = (t as any).name ? (t as any).name : t;
          return String(t).toLowerCase();
        });

        const errs = newValues.map((childValue: any) => {
          if (isModel(childValue)) {
            // Preserve order-independent matching when the model has a pk.
            // For pk-less list items, fall back to validating the nested model directly.
            const oldListModel = (() => {
              try {
                const id = pk(childValue as any, true);
                return id
                  ? oldValues.find((el: any) => id === pk(el as any, true))
                  : undefined;
              } catch {
                return undefined;
              }
            })();
            return childValue.hasErrors(oldListModel);
          }
          return allowedTypes.includes(typeof childValue)
            ? undefined
            : "Value has no validatable type";
        });

        if (async) {
          validationErrors = Promise.all(errs).then((result) => {
            const allEmpty = result.every((r) => !r);
            return allEmpty ? undefined : result;
          }) as any;
        } else {
          const allEmpty = errs.every((r: string | undefined) => !r);
          validationErrors = errs.length > 0 && !allEmpty ? errs : undefined;
        }
      }
    }

    if (validationErrors) (result as any)[decorator.key] = validationErrors;
  }

  if (!async)
    return Object.keys(result).length > 0 ? (result as any) : undefined;

  const keys = Object.keys(result);
  const promises = Object.values(result) as Promise<string | undefined>[];
  return Promise.all(promises).then((resolvedValues) => {
    const res: Record<string, string> = {};
    for (let i = 0; i < resolvedValues.length; i++) {
      const val = resolvedValues[i];
      if (val !== undefined) {
        res[keys[i]] = val;
      }
    }
    return Object.keys(res).length > 0 ? res : undefined;
  }) as any;
}

/**
 * @description Validates changes between two model versions
 * @summary Compares an old and new model version to validate update operations
 * @template M - Type extending Model
 * @param {M} oldModel - The original model version
 * @param {M} newModel - The updated model version
 * @param {boolean} async - A flag indicating whether validation should be asynchronous.
 * @param {...string[]} propsToIgnore - Properties to exclude from validation
 * @return {ModelErrorDefinition|undefined} Error definition if validation fails, undefined otherwise
 * @function validateCompare
 * @memberOf module:db-decorators
 * @mermaid
 * sequenceDiagram
 *   participant Caller
 *   participant validateCompare
 *   participant Reflection
 *   participant Validation
 *
 *   Caller->>validateCompare: oldModel, newModel, propsToIgnore
 *   validateCompare->>Reflection: get decorated properties
 *   Reflection-->>validateCompare: property decorators
 *   loop For each decorated property
 *     validateCompare->>Validation: get validator
 *     Validation-->>validateCompare: validator
 *     validateCompare->>validateCompare: validate property update
 *   end
 *   loop For nested models
 *     validateCompare->>validateCompare: validate nested models
 *   end
 *   validateCompare-->>Caller: validation errors or undefined
 */
export function validateCompare<M extends Model<any>>(
  oldModel: M,
  newModel: M,
  async: boolean,
  ...propsToIgnore: string[]
): ModelConditionalAsync<M> {
  const ValidatableUpdateProps = getValidatableUpdateProps(
    newModel,
    propsToIgnore
  );

  const result: Record<string, any> = {};
  const nestedErrors: Record<string, any> = {};

  for (const { prop, decorators } of ValidatableUpdateProps) {
    const propKey = String(prop);
    const propValue = normalizeSerializedValue(
      newModel,
      prop as keyof M,
      (newModel as any)[prop]
    );
    const oldPropValue = normalizeSerializedValue(
      oldModel,
      prop as keyof M,
      (oldModel as any)[prop]
    );

    const { designTypes } = getPropDesignTypes(
      newModel.constructor as any,
      prop as keyof M
    );
    if (!designTypes) continue;

    // Handle array or Set types and enforce the presence of @list decorator
    if (designTypes.some((t) => [Array.name, Set.name].includes(t))) {
      if (
        !decorators ||
        !Object.keys(decorators).includes(ValidationKeys.LIST)
      ) {
        result[propKey] = {
          [ValidationKeys.TYPE]: `Array or Set property '${propKey}' requires a @list decorator`,
        };
        continue;
      }

      if (
        propValue &&
        !(Array.isArray(propValue) || propValue instanceof Set)
      ) {
        result[propKey] = {
          [ValidationKeys.TYPE]: `Property '${String(prop)}' must be either an Array or a Set`,
        };
        continue;
      }
    }

    // TODO: Check validateDecorators method partially working. Complete check pending.
    const propErrors: Record<string, any> =
      validateDecorators(
        newModel,
        oldModel,
        propKey,
        decorators,
        async,
        propValue,
        oldPropValue
      ) || {};

    // Check for nested model.
    // To prevent unnecessary processing, "propValue" must be defined
    const isConstr = isPropertyModel(newModel, propKey);
    const hasPropValue = propValue !== null && propValue !== undefined;

    if (hasPropValue && isConstr) {
      const instance = propValue as Model;

      const Constr = designTypes
        .map((d: any) => Model.get(d.name || d))
        .find((d: any) => !!d) as any;

      const designTypeNames = designTypes.map((d: any) => {
        if (typeof d === "function")
          return d.name ? d.name.toLowerCase() : d()?.name.toLowerCase();
        return d.toLowerCase();
      });

      // Ensure instance is of the expected model class.
      if (!Constr || !(propValue instanceof Constr)) {
        if (designTypeNames.includes(typeof propValue)) {
          // do nothing
        } else {
          // If types don't match throw an error
          propErrors[ValidationKeys.TYPE] = !Constr
            ? `Unable to verify type consistency, missing model registry for ${designTypes.toString()} on prop ${propKey}`
            : `Value must be an instance of ${Constr.name}`;
          delete propErrors[ModelKeys.TYPE]; // remove duplicate type error
        }
      } else {
        const nestedPropsToIgnore = getChildNestedPropsToIgnore(
          propKey,
          ...propsToIgnore
        );
        nestedErrors[propKey] = instance.hasErrors(
          (oldModel as any)[prop],
          ...nestedPropsToIgnore
        );
      }
    }

    // Add to the result if we have any errors
    // Async mode returns a Promise that resolves to undefined when no errors exist
    if (Object.keys(propErrors).length > 0 || async)
      result[propKey] = propErrors;

    // Then merge any nested errors
    if (!async) {
      Object.entries(nestedErrors[propKey] || {}).forEach(([key, error]) => {
        if (error !== undefined) {
          result[`${propKey}.${key}`] = error;
        }
      });
    }
  }

  // Synchronous return
  if (!async) {
    return (
      Object.keys(result).length > 0
        ? new ModelErrorDefinition(result)
        : undefined
    ) as any;
  }

  const merged: any = result; // TODO: apply filtering

  const keys = Object.keys(merged);
  const promises = Object.values(merged);
  return Promise.allSettled(promises).then(async (results) => {
    const result: ModelErrors = {};

    for (const [parentProp, nestedErrPromise] of Object.entries(nestedErrors)) {
      const nestedPropDecErrors = (await nestedErrPromise) as Record<
        string,
        any
      >;

      if (nestedPropDecErrors)
        Object.entries(nestedPropDecErrors).forEach(
          ([nestedProp, nestedPropDecError]) => {
            if (nestedPropDecError !== undefined) {
              const nestedKey = [parentProp, nestedProp].join(".");
              result[nestedKey] = nestedPropDecError;
            }
          }
        );
    }

    for (let i = 0; i < results.length; i++) {
      const key = keys[i];
      const res = results[i];

      if (res.status === "fulfilled" && res.value !== undefined) {
        (result as any)[key] = res.value;
      } else if (res.status === "rejected") {
        (result as any)[key] =
          res.reason instanceof Error
            ? res.reason.message
            : String(res.reason || "Validation failed");
      }
    }

    return Object.keys(result).length > 0
      ? new ModelErrorDefinition(result)
      : undefined;
  }) as any;
}
