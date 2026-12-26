import { spawnSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../..");

function runProbe(
  db: Record<string, any>,
  dv: Record<string, any>,
  dec: Record<string, any>
) {
  const assert = (condition: unknown, message: string) => {
    if (!condition) throw new Error(message);
  };
  const { Model, ModelBuilder, Validation } = dv;
  const { Metadata } = dec;
  const baseHasErrors = Model.prototype.hasErrors;
  const builderPrototype = ModelBuilder.prototype;

  const staticKeys = [
    "pk",
    "pkProps",
    "isTransient",
    "segregate",
    "merge",
    "composed",
    "generated",
    "shouldGenerate",
    "versionProp",
    "versionOf",
    "propSerializedBy",
    "isPropSerialized",
  ];
  const metadataKeys = ["pk", "saveOperation", "readOperation", "isTransient"];
  const builderKeys = [
    "generated",
    "hash",
    "composedFromKeys",
    "composed",
    "version",
    "transient",
  ];
  const freeKeys = [
    "pk",
    "pkProps",
    "isTransient",
    "composedOf",
    "merge",
    "isGenerated",
    "shouldGenerate",
    "versionProp",
    "versionOf",
    "propSerializedBy",
    "isPropSerialized",
    "segregate",
    "saveOperation",
    "readOperation",
    "updateKey",
    "hasErrors",
    "installDbDecorators",
    "uninstallDbDecorators",
  ];

  const assertClean = () => {
    assert(
      typeof baseHasErrors === "function",
      "base Model.prototype.hasErrors must exist"
    );
    for (const key of staticKeys)
      assert(Model[key] === undefined, `Clean state left Model.${key}`);
    for (const key of metadataKeys)
      assert(Metadata[key] === undefined, `Clean state left Metadata.${key}`);
    for (const key of builderKeys)
      assert(
        builderPrototype[key] === undefined,
        `Clean state left ModelBuilder.prototype.${key}`
      );
    assert(
      Model.prototype.isTransient === undefined,
      "Clean state left Model.prototype.isTransient"
    );
    assert(
      Model.prototype.segregate === undefined,
      "Clean state left Model.prototype.segregate"
    );
    assert(
      Model.prototype.hasErrors === baseHasErrors,
      "Clean state did not retain base Model.prototype.hasErrors"
    );
    assert(
      Validation.updateKey === undefined,
      "Clean state left Validation.updateKey"
    );
  };

  const assertInstalled = () => {
    for (const key of staticKeys)
      assert(typeof Model[key] === "function", `Model.${key} not installed`);
    for (const key of metadataKeys)
      assert(
        typeof Metadata[key] === "function",
        `Metadata.${key} not installed`
      );
    for (const key of builderKeys)
      assert(
        typeof builderPrototype[key] === "function",
        `ModelBuilder.prototype.${key} not installed`
      );
    assert(
      typeof Model.prototype.isTransient === "function",
      "Model.prototype.isTransient not installed"
    );
    assert(
      typeof Model.prototype.segregate === "function",
      "Model.prototype.segregate not installed"
    );
    assert(
      Model.prototype.hasErrors !== baseHasErrors,
      "Model.prototype.hasErrors override not installed"
    );
    assert(
      typeof Validation.updateKey === "function",
      "Validation.updateKey not installed"
    );
  };

  for (const key of freeKeys)
    assert(typeof db[key] === "function", `Free export ${key} missing`);
  assert(
    typeof db.DB_DECORATORS_EXTENSION === "string" &&
      db.DB_DECORATORS_EXTENSION.length > 0,
    "DB_DECORATORS_EXTENSION missing"
  );
  assert(
    typeof db.PACKAGE_NAME === "string" && db.PACKAGE_NAME.length > 0,
    "PACKAGE_NAME missing"
  );
  assert(
    typeof db.VERSION === "string" && db.VERSION.length > 0,
    "VERSION missing"
  );

  const versionRegistered = () =>
    Metadata.libraries()[db.PACKAGE_NAME] === db.VERSION;

  assertClean();
  assert(
    !versionRegistered(),
    "Import-time library version registration must not happen"
  );

  const handle1 = db.installDbDecorators();
  assert(
    handle1 &&
      handle1.name === db.DB_DECORATORS_EXTENSION &&
      typeof handle1.dispose === "function",
    "installDbDecorators did not return an installation handle"
  );
  assert(versionRegistered(), "installDbDecorators did not register version");
  assertInstalled();
  const handle2 = db.installDbDecorators();
  assert(handle2 === handle1, "Repeated install did not return same handle");
  assert(versionRegistered(), "Repeated install changed registered version");
  handle1.dispose();
  assertClean();
  assert(versionRegistered(), "Dispose removed registered library version");
  const handle3 = db.installDbDecorators();
  assert(handle3 !== handle1, "Reinstall did not return a fresh handle");
  assert(versionRegistered(), "Reinstall did not keep registered version");
  assertInstalled();
  db.uninstallDbDecorators();
  assertClean();
  assert(versionRegistered(), "Uninstall removed registered library version");
  db.uninstallDbDecorators();
  assertClean();
  assert(versionRegistered(), "Repeated uninstall removed library version");

  const triggers = [
    ["id", () => db.id()],
    ["generated", () => db.generated("uuid")],
    ["hash", () => db.hash()],
    ["composedFromKeys", () => db.composedFromKeys(["first", "last"])],
    ["composed", () => db.composed(["first", "last"])],
    ["version", () => db.version()],
    ["transient", () => db.transient()],
    ["sensitive", () => db.sensitive()],
    ["readonly", () => db.readonly()],
    ["timestamp", () => db.timestamp()],
    ["serialize", () => db.serialize()],
    [
      "operation",
      () =>
        db.operation(
          db.OperationKeys.ON,
          [db.OperationKeys.CREATE],
          function probeOperationHandler() {}
        ),
    ],
    [
      "storeHandlerMetadata",
      () =>
        db.storeHandlerMetadata("probe-key", function probeHandler() {
          return true;
        }),
    ],
  ];
  for (const [name, invoke] of triggers) {
    db.uninstallDbDecorators();
    assertClean();
    invoke();
    assert(
      typeof Model.pk === "function",
      `Decorator factory ${name} did not trigger installDbDecorators`
    );
    assert(
      Model.prototype.hasErrors !== baseHasErrors,
      `Decorator factory ${name} did not install hasErrors override`
    );
    assert(
      typeof builderPrototype.generated === "function",
      `Decorator factory ${name} did not install ModelBuilder helpers`
    );
    assert(
      typeof Validation.updateKey === "function",
      `Decorator factory ${name} did not install Validation.updateKey`
    );
    assert(
      versionRegistered(),
      `Decorator factory ${name} did not keep the library version registered`
    );
  }

  db.installDbDecorators();
  const builder = ModelBuilder.builder();
  builder.setName("ExplicitInstallBuilderModel");
  builder.string("uuid");
  builder.string("secret");
  builder.string("firstName");
  builder.string("lastName");
  builder.string("composedKeys");
  builder.string("composedValues");
  builder.string("version");
  builder.string("transient");
  assert(
    builder.generated("uuid", "uuid") === builder,
    "builder.generated did not return builder"
  );
  assert(
    builder.hash("secret") === builder,
    "builder.hash did not return builder"
  );
  assert(
    builder.composedFromKeys("composedKeys", ["firstName", "lastName"]) ===
      builder,
    "builder.composedFromKeys did not return builder"
  );
  assert(
    builder.composed("composedValues", ["firstName", "lastName"], "-") ===
      builder,
    "builder.composed did not return builder"
  );
  assert(
    builder.version("version") === builder,
    "builder.version did not return builder"
  );
  assert(
    builder.transient("transient") === builder,
    "builder.transient did not return builder"
  );
  const DynamicModel = builder.build();
  assert(
    Model.generated(DynamicModel, "uuid") === true,
    "builder.generated did not register metadata"
  );
  assert(
    !!Metadata.get(DynamicModel, db.DBKeys.HASH),
    "builder.hash did not register metadata"
  );
  assert(
    !!Model.composed(DynamicModel, "composedKeys"),
    "builder.composedFromKeys did not register metadata"
  );
  assert(
    !!Model.composed(DynamicModel, "composedValues"),
    "builder.composed did not register metadata"
  );
  assert(
    !!Metadata.get(DynamicModel, Metadata.key(db.DBKeys.VERSION, "version")),
    "builder.version did not register metadata"
  );
  assert(
    !!Metadata.get(DynamicModel, Metadata.key(db.DBKeys.TRANSIENT, "transient")),
    "builder.transient did not register metadata"
  );

  let RecordModel: any = class RecordModel extends Model {
    constructor(arg?: any) {
      super(arg);
    }
  };
  db.id()(RecordModel.prototype, "id");
  db.generated("uuid")(RecordModel.prototype, "uuid");
  db.version()(RecordModel.prototype, "version");
  db.composed(["first", "last"])(RecordModel.prototype, "full");
  db.serialize()(RecordModel.prototype, "tags");
  db.transient()(RecordModel.prototype, "cache");
  for (const prop of ["id", "uuid", "first", "last", "full", "cache"])
    Reflect.defineMetadata(
      "design:type",
      String,
      RecordModel.prototype,
      prop
    );
  Reflect.defineMetadata("design:type", Number, RecordModel.prototype, "version");
  Reflect.defineMetadata("design:type", Array, RecordModel.prototype, "tags");
  for (const prop of ["uuid", "version", "first", "last", "full", "tags", "cache"])
    dec.prop()(RecordModel.prototype, prop);
  dv.type(String)(RecordModel.prototype, "id");
  dv.type(String)(RecordModel.prototype, "uuid");
  dv.type(Number)(RecordModel.prototype, "version");
  dv.type(String)(RecordModel.prototype, "first");
  dv.type(String)(RecordModel.prototype, "last");
  dv.type(String)(RecordModel.prototype, "full");
  dv.type(Array)(RecordModel.prototype, "tags");
  dv.type(String)(RecordModel.prototype, "cache");
  RecordModel = dv.model()(RecordModel);

  let CompareModel: any = class CompareModel extends Model {
    constructor(arg?: any) {
      super(arg);
    }
  };
  db.id()(CompareModel.prototype, "id");
  db.readonly()(CompareModel.prototype, "name");
  Reflect.defineMetadata(
    "design:type",
    String,
    CompareModel.prototype,
    "id"
  );
  Reflect.defineMetadata(
    "design:type",
    String,
    CompareModel.prototype,
    "name"
  );
  dec.prop()(CompareModel.prototype, "name");
  dv.type(String)(CompareModel.prototype, "id");
  dv.type(String)(CompareModel.prototype, "name");
  CompareModel = dv.model()(CompareModel);

  const record = new RecordModel({
    id: "1",
    uuid: "u-1",
    version: 3,
    first: "A",
    last: "B",
    full: "A_B",
    tags: ["x"],
    cache: "old",
  });
  const mergeOld = new RecordModel({
    id: "1",
    uuid: "u-1",
    version: 2,
    first: "A",
    last: "B",
    full: "A_B",
    tags: ["x"],
    cache: "old",
  });
  const mergeNew = new RecordModel({ id: "1", last: "C" });
  const compareOld = new CompareModel({ id: "1", name: "old" });
  const compareNew = new CompareModel({ id: "1", name: "new" });

  const segSnapshot = (result: any) => ({
    keys: Object.keys(result).sort(),
    transient: result.transient,
    modelId: result.model.id,
    modelFirst: result.model.first,
    modelLast: result.model.last,
    modelCache: result.model.cache,
  });

  const installed = {
    pkClass: Model.pk(RecordModel),
    pkInstance: Model.pk(record, true),
    pkProps: JSON.stringify(Model.pkProps(RecordModel)),
    isTransientClass: Model.isTransient(RecordModel),
    isTransientInstance: Model.isTransient(record),
    prototypeIsTransient: record.isTransient(),
    composedClass: JSON.stringify(Model.composed(RecordModel)),
    composedProp: JSON.stringify(Model.composed(record, "full")),
    generated: Model.generated(RecordModel, "uuid"),
    shouldGenerateOverrideTrue: Model.shouldGenerate(record, "uuid", {
      get: (key: string) => key === "allowGenerationOverride",
    }),
    shouldGenerateOverrideFalse: Model.shouldGenerate(record, "uuid", {
      get: () => false,
    }),
    versionProp: Model.versionProp(record),
    versionOf: Model.versionOf(record),
    propSerializedBySerializer: (
      Model.propSerializedBy(record, "tags") || {}
    ).serializer,
    isPropSerialized: Model.isPropSerialized(record, "tags"),
    segregate: segSnapshot(Model.segregate(record)),
    prototypeSegregate: segSnapshot(record.segregate()),
    merged: (() => {
      const merged = Model.merge(mergeOld, mergeNew, RecordModel);
      return {
        id: merged.id,
        uuid: merged.uuid,
        version: merged.version,
        first: merged.first,
        last: merged.last,
        full: merged.full,
        tags: merged.tags,
      };
    })(),
    updateKey: Validation.updateKey("probe"),
    compareErrors: JSON.stringify(compareNew.hasErrors(compareOld)),
    plainErrors: compareNew.hasErrors(),
  };

  const installedSave = { handler: "installed" };
  const freeSave = { handler: "free" };
  Metadata.saveOperation(RecordModel, "probeProp", "on.create", installedSave);
  const installedReadViaMetadata = Metadata.readOperation(
    RecordModel,
    "probeProp",
    "on.create"
  );
  db.saveOperation(RecordModel, "freeProp", "on.create", freeSave);
  const freeReadViaMetadata = Metadata.readOperation(
    RecordModel,
    "freeProp",
    "on.create"
  );
  assert(
    JSON.stringify(installedReadViaMetadata) === JSON.stringify(installedSave),
    "Metadata.saveOperation/readOperation round trip failed"
  );
  assert(
    JSON.stringify(freeReadViaMetadata) === JSON.stringify(freeSave),
    "Free saveOperation metadata not visible through Metadata.readOperation"
  );

  db.uninstallDbDecorators();
  assertClean();

  assert(
    db.pk(RecordModel) === installed.pkClass,
    "Free pk(class) mismatch"
  );
  assert(
    db.pk(record, true) === installed.pkInstance,
    "Free pk(instance, true) mismatch"
  );
  assert(
    JSON.stringify(db.pkProps(RecordModel)) === installed.pkProps,
    "Free pkProps mismatch"
  );
  assert(
    db.isTransient(RecordModel) === installed.isTransientClass &&
      db.isTransient(record) === installed.isTransientInstance,
    "Free isTransient mismatch"
  );
  assert(
    installed.prototypeIsTransient === installed.isTransientInstance,
    "Prototype isTransient mismatch"
  );
  assert(
    JSON.stringify(db.composedOf(RecordModel)) === installed.composedClass,
    "Free composedOf(class) mismatch"
  );
  assert(
    JSON.stringify(db.composedOf(record, "full")) === installed.composedProp,
    "Free composedOf(instance, prop) mismatch"
  );
  assert(
    db.isGenerated(RecordModel, "uuid") === installed.generated,
    "Free isGenerated mismatch"
  );
  assert(
    db.shouldGenerate(record, "uuid", {
      get: (key: string) => key === "allowGenerationOverride",
    }) === installed.shouldGenerateOverrideTrue,
    "Free shouldGenerate override-true mismatch"
  );
  assert(
    db.shouldGenerate(record, "uuid", { get: () => false }) ===
      installed.shouldGenerateOverrideFalse,
    "Free shouldGenerate override-false mismatch"
  );
  assert(
    db.versionProp(record) === installed.versionProp &&
      db.versionOf(record) === installed.versionOf,
    "Free versionProp/versionOf mismatch"
  );
  assert(
    (db.propSerializedBy(record, "tags") || {}).serializer ===
      installed.propSerializedBySerializer,
    "Free propSerializedBy mismatch"
  );
  assert(
    db.isPropSerialized(record, "tags") === installed.isPropSerialized,
    "Free isPropSerialized mismatch"
  );
  assert(
    JSON.stringify(segSnapshot(db.segregate(record))) ===
      JSON.stringify(installed.segregate),
    "Free segregate mismatch"
  );
  assert(
    JSON.stringify(installed.prototypeSegregate) ===
      JSON.stringify(installed.segregate),
    "Prototype segregate mismatch"
  );
  const mergedFree = db.merge(mergeOld, mergeNew, RecordModel);
  assert(
    JSON.stringify({
      id: mergedFree.id,
      uuid: mergedFree.uuid,
      version: mergedFree.version,
      first: mergedFree.first,
      last: mergedFree.last,
      full: mergedFree.full,
      tags: mergedFree.tags,
    }) === JSON.stringify(installed.merged),
    "Free merge mismatch"
  );
  assert(
    db.updateKey("probe") === installed.updateKey,
    "Free updateKey mismatch"
  );
  assert(
    JSON.stringify(db.hasErrors(compareNew, compareOld)) ===
      installed.compareErrors,
    "Free compare-aware hasErrors mismatch"
  );
  assert(
    db.hasErrors(compareNew) === installed.plainErrors,
    "Free hasErrors mismatch"
  );
  assert(
    JSON.stringify(db.readOperation(RecordModel, "probeProp", "on.create")) ===
      JSON.stringify(installedSave),
    "Free readOperation mismatch"
  );
  assert(
    JSON.stringify(db.readOperation(RecordModel, "freeProp", "on.create")) ===
      JSON.stringify(freeSave),
    "Free readOperation of free-saved metadata mismatch"
  );
  const freeSave2 = { handler: "free2" };
  db.saveOperation(RecordModel, "free2", "on.create", freeSave2);
  assert(
    JSON.stringify(
      Metadata.get(
        RecordModel,
        Metadata.key("operations", "free2", "on.create")
      )
    ) === JSON.stringify(freeSave2),
    "Free saveOperation not visible through Metadata.get"
  );

  console.log("PROBE_OK");
}

function buildSource(moduleKind: "esm" | "cjs") {
  const loader =
    moduleKind === "esm"
      ? [
          'import { pathToFileURL } from "node:url";',
          'const db = await import(pathToFileURL(process.cwd() + "/lib/esm/index.js").href);',
          'const dv = await import("@decaf-ts/decorator-validation");',
          'const dec = await import("@decaf-ts/decoration");',
        ].join("\n")
      : [
          'const db = require(process.cwd() + "/lib/cjs/index.cjs");',
          'const dv = require("@decaf-ts/decorator-validation");',
          'const dec = require("@decaf-ts/decoration");',
        ].join("\n");
  return `${loader}\n(${runProbe.toString()})(db, dv, dec);\n`;
}

describe("explicit-install runtime contract", () => {
  describe.each(["esm", "cjs"] as const)("%s built entry", (moduleKind) => {
    const result = spawnSync(
      process.execPath,
      moduleKind === "esm"
        ? ["--input-type=module", "-e", buildSource(moduleKind)]
        : ["-e", buildSource(moduleKind)],
      {
        cwd: ROOT,
        encoding: "utf8",
        timeout: 60000,
      }
    );

    it("passes the fresh-process runtime contract probe", () => {
      const output = `${result.stdout || ""}\n${result.stderr || ""}`;
      if (result.status !== 0) throw new Error(output);
      expect(result.status).toBe(0);
      expect(output).toContain("PROBE_OK");
    });
  });

  it("emits ESM and CJS override modules without side effects", () => {
    const esmOverrides = [
      "overrides.js",
      "Model.js",
      "Metadata.js",
      "ModelBuilderExtensions.js",
    ];
    for (const file of esmOverrides) {
      const source = fs.readFileSync(
        path.join(ROOT, "lib/esm/overrides", file),
        "utf8"
      );
      expect(source.replace(/\/\/# sourceMappingURL=.*$/m, "").trim()).toBe(
        "export {};"
      );
    }
    const cjsOverrides = [
      "overrides.cjs",
      "Model.cjs",
      "Metadata.cjs",
      "ModelBuilderExtensions.cjs",
    ];
    for (const file of cjsOverrides) {
      const source = fs.readFileSync(
        path.join(ROOT, "lib/cjs/overrides", file),
        "utf8"
      );
      expect(source.replace(/\/\/# sourceMappingURL=.*$/m, "")).not.toMatch(
        /\bexports\.\w+\s*=|\bmodule\.exports\b/
      );
    }
  });
});
