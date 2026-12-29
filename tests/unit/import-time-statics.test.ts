import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DecoratorCategories, Metadata } from "@decaf-ts/decoration";
import {
  Model,
  ModelBuilder,
  model,
  ModelArg,
  required,
  Validation,
} from "@decaf-ts/decorator-validation";
import * as entry from "../../src";
import {
  generated,
  id,
  PACKAGE_NAME,
  registerSegregateClassifier,
  serialize,
  transient,
  VERSION,
  version,
} from "../../src";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const PACKAGE_VERSION = JSON.parse(
  readFileSync(resolve(PACKAGE_ROOT, "package.json"), "utf8")
).version as string;

const METADATA_STATICS = {
  pk: { name: "bound pk", length: 1 },
  saveOperation: { name: "bound saveOperation", length: 4 },
  readOperation: { name: "bound readOperation", length: 3 },
  isTransient: { name: "bound isTransient", length: 1 },
} as const;

const MODEL_STATICS = {
  pk: { name: "bound pk", length: 1 },
  pkProps: { name: "bound pkProps", length: 1 },
  isTransient: { name: "bound isTransient", length: 1 },
  segregate: { name: "segregate", length: 1 },
  merge: { name: "bound merge", length: 3 },
  composed: { name: "bound composed", length: 2 },
  generated: { name: "bound generated", length: 2 },
  shouldGenerate: { name: "bound shouldGenerate", length: 3 },
  versionProp: { name: "bound versionProp", length: 1 },
  versionOf: { name: "bound versionOf", length: 1 },
  propSerializedBy: { name: "bound propSerializedBy", length: 2 },
  isPropSerialized: { name: "bound isPropSerialized", length: 2 },
} as const;

const PROTO_STATICS = {
  isTransient: { name: "", length: 0 },
  segregate: { name: "segregate", length: 0 },
  hasErrors: { name: "", length: 1 },
} as const;

const UPDATE_KEY_STATIC = { name: "", length: 1 } as const;

const REMOVED_EXPORTS = [
  "installDbDecorators",
  "uninstallDbDecorators",
  "DB_DECORATORS_EXTENSION",
  "isTransient",
  "pk",
  "pkProps",
  "composedOf",
  "merge",
  "saveOperation",
  "readOperation",
  "isGenerated",
  "shouldGenerate",
  "versionProp",
  "versionOf",
  "propSerializedBy",
  "isPropSerialized",
  "segregate",
] as const;

const BUILDER_HELPERS = [
  "composed",
  "composedFromKeys",
  "generated",
  "hash",
  "transient",
  "version",
];

type ModuleKind = "esm" | "cjs";

function probeScript(moduleKind: ModuleKind, body: string): string {
  const header =
    moduleKind === "esm"
      ? [
          'import { DecoratorCategories, Metadata } from "@decaf-ts/decoration";',
          'import { Model, ModelBuilder, Validation, model, required } from "@decaf-ts/decorator-validation";',
          `import * as mod from ${JSON.stringify(
            pathToFileURL(resolve(PACKAGE_ROOT, "lib/esm/index.js")).href
          )};`,
        ]
      : [
          'const { DecoratorCategories, Metadata } = require("@decaf-ts/decoration");',
          'const { Model, ModelBuilder, Validation, model, required } = require("@decaf-ts/decorator-validation");',
          `const mod = require(${JSON.stringify(
            resolve(PACKAGE_ROOT, "lib/cjs/index.cjs")
          )});`,
        ];
  return [...header, body].join("\n");
}

function runFreshProcess(moduleKind: ModuleKind, body: string): any {
  const args =
    moduleKind === "esm"
      ? ["--input-type=module", "-e", probeScript(moduleKind, body)]
      : ["-e", probeScript(moduleKind, body)];
  const output = execFileSync(process.execPath, args, {
    cwd: PACKAGE_ROOT,
    encoding: "utf8",
  });
  return JSON.parse(output.trim());
}

function staticsSnapshot(target: Record<string, any>, names: string[]) {
  return `Object.fromEntries(${JSON.stringify(names)}.map((name) => [name, {
  type: typeof ${target}[name],
  name: typeof ${target}[name] === "function" ? ${target}[name].name : null,
  length: typeof ${target}[name] === "function" ? ${target}[name].length : null,
}]))`;
}

function freshImportProbe(moduleKind: ModuleKind) {
  return runFreshProcess(
    moduleKind,
    `
const metadataStatics = ${staticsSnapshot(
      "Metadata",
      Object.keys(METADATA_STATICS)
    )};
const modelStatics = ${staticsSnapshot("Model", Object.keys(MODEL_STATICS))};
const protoStatics = ${staticsSnapshot(
      "Model.prototype",
      Object.keys(PROTO_STATICS)
    )};
const updateKeyStatic = {
  type: typeof Validation.updateKey,
  name: typeof Validation.updateKey === "function" ? Validation.updateKey.name : null,
  length: typeof Validation.updateKey === "function" ? Validation.updateKey.length : null,
};

class ProbeSource extends Model { constructor(arg) { super(arg); Model.fromObject(this, arg); } }
mod.id()(ProbeSource.prototype, "id");
required()(ProbeSource.prototype, "name");
mod.version()(ProbeSource.prototype, "version");
mod.transient()(ProbeSource.prototype, "scratch");
mod.generated()(ProbeSource.prototype, "generatedProp");
mod.serialize()(ProbeSource.prototype, "payload");
const Probe = model()(ProbeSource);
const inst = new Probe({ id: "1", name: "n", version: 1, scratch: "tmp", generatedProp: "g", payload: "raw" });

metadataSaveOperation: {
  Metadata.saveOperation(Probe, "name", "on.create", { tag: "probe" });
}

const seg = Model.segregate(inst);
const protoSeg = inst.segregate();
const merged = Model.merge(inst, new Probe({ name: "merged" }));

const builder = new ModelBuilder();
builder.setName("ImportTimeFreshBuilder");
builder.string("uuid");
builder.string("secret");
builder.string("firstName");
builder.string("lastName");
builder.string("composedKeys");
builder.string("composedValues");
builder.string("version");
builder.string("scratch");
builder.generated("uuid", "uuid");
builder.hash("secret");
builder.composedFromKeys("composedKeys", ["firstName", "lastName"]);
builder.composed("composedValues", ["firstName", "lastName"], "-");
builder.version("version");
builder.transient("scratch");
const Dynamic = builder.build();

console.log(JSON.stringify({
  packageName: mod.PACKAGE_NAME,
  version: mod.VERSION,
  library: Metadata.libraries()[mod.PACKAGE_NAME] ?? null,
  metadataStatics,
  modelStatics,
  protoStatics,
  updateKeyStatic,
  exports: Object.fromEntries(${JSON.stringify(REMOVED_EXPORTS)}.map((name) => [name, typeof mod[name]])),
  registerSegregateClassifier: typeof mod.registerSegregateClassifier,
  builderHelpers: Object.keys(Metadata.decorators(DecoratorCategories.MODEL_BUILDER)).sort(),
  behavior: {
    pk: Metadata.pk(Probe),
    pkValue: Metadata.pk(inst, true),
    modelPk: Model.pk(Probe),
    modelPkValue: Model.pk(inst, true),
    pkProps: !!Model.pkProps(Probe),
    metadataIsTransient: Metadata.isTransient(Probe),
    modelIsTransient: Model.isTransient(Probe),
    protoIsTransient: inst.isTransient(),
    generated: Model.generated(Probe, "generatedProp"),
    shouldGenerateAllowed: Model.shouldGenerate(inst, "id", { get: () => false }),
    shouldGenerateOverride: Model.shouldGenerate(inst, "id", { get: () => true }),
    versionProp: Model.versionProp(inst),
    versionOf: Model.versionOf(inst),
    serialized: Model.isPropSerialized(Probe, "payload"),
    serializedBy: !!Model.propSerializedBy(Probe, "payload"),
    notSerialized: Model.isPropSerialized(Probe, "name"),
    operation: Metadata.readOperation(Probe, "name", "on.create"),
    updateKey: Validation.updateKey("custom"),
    composed: Model.composed(Probe),
    segregateTransient: seg.transient && seg.transient.scratch,
    protoSegregateTransient: protoSeg.transient && protoSeg.transient.scratch,
    mergedName: merged.name,
    mergedId: merged.id,
    hasErrorsClean: inst.hasErrors() == null,
  },
  builder: {
    helpers: ${JSON.stringify(BUILDER_HELPERS)}.map((name) => [name, typeof builder[name]]),
    builtGenerated: Model.generated(Dynamic, "uuid"),
    builtComposedKeys: !!Model.composed(Dynamic, "composedKeys"),
    builtComposedValues: !!Model.composed(Dynamic, "composedValues"),
    builtTransient: Model.isTransient(Dynamic),
  },
}));
`
  );
}

@model()
class ImportTimeDbRecord extends Model {
  @id()
  id?: string;

  @required()
  name?: string;

  @version()
  version?: number;

  @transient()
  scratch?: string;

  @generated()
  generatedProp?: string;

  @serialize()
  payload?: any;

  constructor(arg?: ModelArg<ImportTimeDbRecord>) {
    super(arg);
    Model.fromObject(this, arg);
  }
}

describe("db-decorators import-time statics", () => {
  it("installs every restored Metadata, Model and prototype static at import time", () => {
    expect(Metadata.libraries()[PACKAGE_NAME]).toBe(VERSION);

    for (const [name, expected] of Object.entries(METADATA_STATICS)) {
      const staticFn = (Metadata as any)[name];
      expect(typeof staticFn).toBe("function");
      expect(staticFn.name).toBe(expected.name);
      expect(staticFn.length).toBe(expected.length);
    }
    for (const [name, expected] of Object.entries(MODEL_STATICS)) {
      const staticFn = (Model as any)[name];
      expect(typeof staticFn).toBe("function");
      expect(staticFn.name).toBe(expected.name);
      expect(staticFn.length).toBe(expected.length);
    }
    for (const [name, expected] of Object.entries(PROTO_STATICS)) {
      const protoFn = (Model.prototype as any)[name];
      expect(typeof protoFn).toBe("function");
      expect(protoFn.name).toBe(expected.name);
      expect(protoFn.length).toBe(expected.length);
    }
    expect(typeof Validation.updateKey).toBe("function");
    expect(Validation.updateKey.name).toBe(UPDATE_KEY_STATIC.name);
    expect(Validation.updateKey.length).toBe(UPDATE_KEY_STATIC.length);
  });

  it("keeps registerSegregateClassifier exported and removes free-function-only exports", () => {
    expect(typeof entry.registerSegregateClassifier).toBe("function");
    for (const name of REMOVED_EXPORTS) {
      expect((entry as any)[name]).toBeUndefined();
    }
  });

  it("restores Metadata, Model and prototype static behavior", () => {
    const record = new ImportTimeDbRecord({
      id: "1",
      name: "name",
      version: 1,
      scratch: "tmp",
      generatedProp: "g",
      payload: "raw",
    });

    expect((Metadata as any).pk(ImportTimeDbRecord)).toBe("id");
    expect((Metadata as any).pk(record)).toBe("id");
    expect((Metadata as any).pk(record, true)).toBe("1");
    expect(Model.pk(ImportTimeDbRecord)).toBe("id");
    expect(Model.pk(record, true)).toBe("1");
    expect(Model.pkProps(ImportTimeDbRecord)).toBeDefined();

    expect((Metadata as any).isTransient(ImportTimeDbRecord)).toBe(true);
    expect(Model.isTransient(ImportTimeDbRecord)).toBe(true);
    expect(record.isTransient()).toBe(true);

    expect(Model.generated(ImportTimeDbRecord, "generatedProp")).toBe(true);
    expect(
      Model.shouldGenerate(record, "id", {
        get: () => false,
      } as any)
    ).toBe(true);
    expect(
      Model.shouldGenerate(record, "id", {
        get: () => true,
      } as any)
    ).toBe(false);

    expect(Model.versionProp(record)).toBe("version");
    expect(Model.versionOf(record)).toBe(1);
    expect(Model.composed(ImportTimeDbRecord)).toBe(false);
    expect(
      Model.propSerializedBy(ImportTimeDbRecord, "payload")
    ).toBeDefined();
    expect(Model.isPropSerialized(ImportTimeDbRecord, "payload")).toBe(true);
    expect(Model.isPropSerialized(ImportTimeDbRecord, "name")).toBe(false);

    Metadata.saveOperation(ImportTimeDbRecord, "name", "on.create", {
      tag: "save",
    });
    expect(
      (Metadata as any).readOperation(
        ImportTimeDbRecord,
        "name",
        "on.create"
      )
    ).toEqual({ tag: "save" });

    expect(Validation.updateKey("custom")).toBe("db.update.validation.custom");

    const segregated = Model.segregate(record);
    expect(segregated.transient?.scratch).toBe("tmp");
    expect(record.segregate().transient?.scratch).toBe("tmp");

    const merged = Model.merge(
      record,
      new ImportTimeDbRecord({ name: "updated" })
    );
    expect(merged.name).toBe("updated");
    expect(merged.id).toBe("1");

    expect(record.hasErrors()).toBeUndefined();

    const detachedPk = (Metadata as any).pk;
    expect(detachedPk(ImportTimeDbRecord)).toBe("id");
    const detachedMerge = Model.merge;
    expect(
      detachedMerge(record, new ImportTimeDbRecord({ name: "detached" })).name
    ).toBe("detached");
  });

  it("registers additive segregation classifiers alongside the single-pass bucket", () => {
    registerSegregateClassifier("importTimeClassifier", {
      buckets: ["importTimeExtra"],
      classify: ({ property, value }) =>
        property === "scratch" ? { importTimeExtra: value } : undefined,
    });

    const record = new ImportTimeDbRecord({ id: "1", name: "n", scratch: "tmp" });
    const segregated = Model.segregate(record);
    expect(segregated.transient?.scratch).toBe("tmp");
    expect((segregated as any).importTimeExtra?.scratch).toBe("tmp");
  });

  it("loads db ModelBuilder helpers from the Metadata MODEL_BUILDER category", () => {
    expect(
      Object.keys(Metadata.decorators(DecoratorCategories.MODEL_BUILDER)).sort()
    ).toEqual(BUILDER_HELPERS);

    const builder = ModelBuilder.builder();
    builder.setName("ImportTimeBuilderModel");
    builder.string("uuid");
    builder.string("secret");
    builder.string("firstName");
    builder.string("lastName");
    builder.string("composedKeys");
    builder.string("composedValues");
    builder.string("version");
    builder.string("scratch");
    builder.generated("uuid", "uuid");
    builder.hash("secret");
    builder.composedFromKeys("composedKeys", ["firstName", "lastName"]);
    builder.composed("composedValues", ["firstName", "lastName"], "-");
    builder.version("version");
    builder.transient("scratch");

    const Dynamic = builder.build() as any;
    expect(Model.generated(Dynamic, "uuid")).toBe(true);
    expect(Model.composed(Dynamic, "composedKeys")).toBeDefined();
    expect(Model.composed(Dynamic, "composedValues")).toBeDefined();
    expect(Model.isTransient(Dynamic)).toBe(true);
  });

  for (const moduleKind of ["esm", "cjs"] as const) {
    it(`registers library and restores statics and builder helpers on a fresh ${moduleKind} import`, () => {
      const result = freshImportProbe(moduleKind);

      expect(result.packageName).toBe("@decaf-ts/db-decorators");
      expect(result.version).toBe(PACKAGE_VERSION);
      expect(result.library).toBe(result.version);
      expect(result.metadataStatics).toEqual(
        Object.fromEntries(
          Object.entries(METADATA_STATICS).map(([name, expected]) => [
            name,
            { type: "function", ...expected },
          ])
        )
      );
      expect(result.modelStatics).toEqual(
        Object.fromEntries(
          Object.entries(MODEL_STATICS).map(([name, expected]) => [
            name,
            { type: "function", ...expected },
          ])
        )
      );
      expect(result.protoStatics).toEqual(
        Object.fromEntries(
          Object.entries(PROTO_STATICS).map(([name, expected]) => [
            name,
            { type: "function", ...expected },
          ])
        )
      );
      expect(result.updateKeyStatic).toEqual({
        type: "function",
        ...UPDATE_KEY_STATIC,
      });
      for (const name of REMOVED_EXPORTS) {
        expect(result.exports[name]).toBe("undefined");
      }
      expect(result.registerSegregateClassifier).toBe("function");
      expect(result.builderHelpers).toEqual(BUILDER_HELPERS);
      expect(result.behavior).toEqual({
        pk: "id",
        pkValue: "1",
        modelPk: "id",
        modelPkValue: "1",
        pkProps: true,
        metadataIsTransient: true,
        modelIsTransient: true,
        protoIsTransient: true,
        generated: true,
        shouldGenerateAllowed: true,
        shouldGenerateOverride: false,
        versionProp: "version",
        versionOf: 1,
        serialized: true,
        serializedBy: true,
        notSerialized: false,
        operation: { tag: "probe" },
        updateKey: "db.update.validation.custom",
        composed: false,
        segregateTransient: "tmp",
        protoSegregateTransient: "tmp",
        mergedName: "merged",
        mergedId: "1",
        hasErrorsClean: true,
      });
      expect(result.builder).toEqual({
        helpers: BUILDER_HELPERS.map((name) => [name, "function"]),
        builtGenerated: true,
        builtComposedKeys: true,
        builtComposedValues: true,
        builtTransient: true,
      });
    });
  }
});
