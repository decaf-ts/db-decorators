import {
  defineExtension,
  Metadata,
  registerExtensionPack,
} from "@decaf-ts/decoration";
import { PACKAGE_NAME, VERSION } from "./version";
import {
  Model,
  ModelBuilder,
  Validation,
} from "@decaf-ts/decorator-validation";
import {
  composedOf,
  isGenerated,
  isPropSerialized,
  isTransient,
  merge,
  pk,
  pkProps,
  propSerializedBy,
  readOperation,
  saveOperation,
  segregate,
  SegregationResult,
  shouldGenerate,
  versionOf,
  versionProp,
} from "./introspection";
import { hasErrors } from "./model/validation";
import { updateKey } from "./validation/validation";
import {
  composed,
  composedFromKeys,
  generated,
  hash,
  transient,
  version,
} from "./model/decorators";

/**
 * @description Extension pack identifier for `@decaf-ts/db-decorators`
 * @summary Name used when registering the db-decorators extension pack with the decoration registry
 * @const DB_DECORATORS_EXTENSION
 * @memberOf module:db-decorators
 */
export const DB_DECORATORS_EXTENSION = "@decaf-ts/db-decorators";

/**
 * @description Installation handle returned by {@link installDbDecorators}
 * @summary Carries the extension name and disposes the installed metadata, prototype and builder extensions.
 * @interface DbDecoratorsInstallation
 * @memberOf module:db-decorators
 */
export interface DbDecoratorsInstallation {
  readonly name: string;
  dispose(): void;
}

let registration: ReturnType<typeof registerExtensionPack> | undefined;

let libraryRegistered = false;

/**
 * @description Registers the package version in decoration metadata
 * @summary Temporarily allows metadata re-registration, registers the package name and version, and restores the previous policy in a `finally` block so the global flag cannot leak when registration throws. Runs once per module instance.
 * @function registerLibraryVersion
 * @memberOf module:db-decorators
 */
function registerLibraryVersion(): void {
  if (libraryRegistered) return;
  Metadata.allowReregistration(true);
  try {
    Metadata.registerLibrary(PACKAGE_NAME, VERSION);
  } finally {
    Metadata.allowReregistration(false);
  }
  libraryRegistered = true;
}
let installation: DbDecoratorsInstallation | undefined;

function modelIsTransient(this: any): boolean {
  return isTransient(this);
}

function modelSegregate<M extends Model>(this: M): SegregationResult<M> {
  return segregate(this);
}

function modelHasErrors<M extends Model<true | false>>(
  this: M,
  previousVersion?: M | any,
  ...exclusions: any[]
) {
  return hasErrors(this, previousVersion, ...exclusions);
}

function ensureAttributeBuilder(builder: ModelBuilder<any>, attr: any) {
  const attributes = (builder as any).attributes as Map<any, any> | undefined;
  if (attributes?.has(attr)) return attributes.get(attr);
  return (builder as any).attribute(attr, Object);
}

function applyDecorator(
  builder: ModelBuilder<any>,
  attr: any,
  decorator: PropertyDecorator
) {
  ensureAttributeBuilder(builder, attr).decorate(decorator);
  return builder;
}

function builderGenerated(
  this: ModelBuilder<any>,
  attr: any,
  type?: string
) {
  return applyDecorator(this, attr, generated(type));
}

function builderHash(this: ModelBuilder<any>, attr: any) {
  return applyDecorator(this, attr, hash());
}

function builderComposedFromKeys(
  this: ModelBuilder<any>,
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
}

function builderComposed(
  this: ModelBuilder<any>,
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
    composed(args, separator, filterEmpty, hashValue, prefix, suffix, groupsort)
  );
}

function builderVersion(this: ModelBuilder<any>, attr: any) {
  return applyDecorator(this, attr, version());
}

function builderTransient(this: ModelBuilder<any>, attr: any) {
  return applyDecorator(this, attr, transient());
}

const builderExtensions: Record<string, (...args: any[]) => any> = {
  generated: builderGenerated,
  hash: builderHash,
  composedFromKeys: builderComposedFromKeys,
  composed: builderComposed,
  version: builderVersion,
  transient: builderTransient,
};

/**
 * @description Installs the db-decorators extension pack
 * @summary Registers the package version and installs the persistence metadata, Model prototype, Validation and ModelBuilder extensions. Idempotent: repeated calls return the existing installation.
 * @returns {DbDecoratorsInstallation} The active installation handle.
 * @function installDbDecorators
 * @memberOf module:db-decorators
 */
export function installDbDecorators(): DbDecoratorsInstallation {
  registerLibraryVersion();
  if (installation) return installation;
  registration = registerExtensionPack({
    name: DB_DECORATORS_EXTENSION,
    statics: {
      Model: {
        pk,
        pkProps,
        isTransient,
        segregate,
        merge,
        composed: composedOf,
        generated: isGenerated,
        shouldGenerate,
        versionProp,
        versionOf,
        propSerializedBy,
        isPropSerialized,
      },
      Metadata: {
        pk,
        saveOperation,
        readOperation,
        isTransient,
      },
    },
    prototype: {
      Model: {
        isTransient: modelIsTransient,
        segregate: modelSegregate,
      },
    },
  });
  const disposers: Array<() => void> = [];
  try {
    const packInstallation = registration.install({ Model, Metadata });
    disposers.push(() => packInstallation.dispose());
    disposers.push(
      defineExtension(Model, "prototype", "hasErrors", modelHasErrors, {
        owner: DB_DECORATORS_EXTENSION,
        onConflict: "override",
      })
    );
    disposers.push(
      defineExtension(Validation, "static", "updateKey", updateKey, {
        owner: DB_DECORATORS_EXTENSION,
        onConflict: "override",
      })
    );
    for (const [key, fn] of Object.entries(builderExtensions)) {
      disposers.push(
        defineExtension(ModelBuilder, "prototype", key, fn, {
          owner: DB_DECORATORS_EXTENSION,
          onConflict: "override",
        })
      );
    }
  } catch (error) {
    for (const dispose of disposers.reverse()) dispose();
    registration.dispose();
    registration = undefined;
    throw error;
  }
  const handle: DbDecoratorsInstallation = {
    name: DB_DECORATORS_EXTENSION,
    dispose() {
      if (installation !== handle) return;
      for (const dispose of [...disposers].reverse()) dispose();
      disposers.length = 0;
      registration?.dispose();
      registration = undefined;
      installation = undefined;
    },
  };
  installation = handle;
  return handle;
}

/**
 * @description Uninstalls the db-decorators extension pack
 * @summary Disposes the active installation and clears the cached registration so a later install re-registers the extension.
 * @function uninstallDbDecorators
 * @memberOf module:db-decorators
 */
export function uninstallDbDecorators(): void {
  installation?.dispose();
  installation = undefined;
}
