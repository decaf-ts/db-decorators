import "reflect-metadata";
import { it } from "@decaf-ts/for-testing";
import {
  list,
  Model,
  model,
  type ModelArg,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { id, InternalError, transient, version } from "../../src";

@model()
class DbVersionedModel extends Model {
  @id()
  id!: string;

  @version()
  version!: number;

  constructor(arg?: ModelArg<DbVersionedModel>) {
    super(arg);
  }
}

@model()
class DbVersionedNoIdModel extends Model {
  @version()
  version!: number;

  constructor(arg?: ModelArg<DbVersionedNoIdModel>) {
    super(arg);
  }
}

@model()
class NoVersionModel extends Model {
  @id()
  id!: string;

  constructor(arg?: ModelArg<NoVersionModel>) {
    super(arg);
  }
}

@model()
class MergeModel extends Model {
  @id()
  id!: string;

  @required()
  name!: string;

  @prop()
  count?: number;

  @list(String)
  tags?: string[];

  constructor(arg?: ModelArg<MergeModel>) {
    super(arg);
  }
}

@model()
class MergeTargetModel extends Model {
  @id()
  id!: string;

  @required()
  name!: string;

  @prop()
  count?: number;

  @list(String)
  tags?: string[];

  constructor(arg?: ModelArg<MergeTargetModel>) {
    super(arg);
  }

  targetMarker(): string {
    return "target";
  }
}

@model()
class BaseTransientModel extends Model {
  @id()
  id!: string;

  @required()
  name!: string;

  @transient()
  cache?: string;

  constructor(arg?: ModelArg<BaseTransientModel>) {
    super(arg);
  }
}

@model()
class BasePlainModel extends Model {
  @id()
  id!: string;

  @required()
  name!: string;

  constructor(arg?: ModelArg<BasePlainModel>) {
    super(arg);
  }
}

describe("Model.versionProp / Model.versionOf (db-decorators standalone)", () => {
  it("resolves @version() property metadata", () => {
    const modelInstance = new DbVersionedModel({ id: "v1", version: 2 });
    expect(Model.versionProp(modelInstance)).toBe("version");
    expect(Model.versionOf(modelInstance)).toBe(2);
  });

  it("throws InternalError mentioning the constructor when version metadata is missing", () => {
    const modelInstance = new NoVersionModel({ id: "nv1" });
    expect(() => Model.versionProp(modelInstance)).toThrow(InternalError);
    expect(() => Model.versionProp(modelInstance)).toThrow(/NoVersionModel/);
    expect(() => Model.versionOf(modelInstance)).toThrow(InternalError);
    expect(() => Model.versionOf(modelInstance)).toThrow(/NoVersionModel/);
  });

  it.each([
    ["zero", 0],
    ["negative", -1],
    ["string", "2"],
    ["undefined", undefined],
  ])("rejects an invalid version value (%s)", (_label, value) => {
    const modelInstance = new DbVersionedNoIdModel({
      version: value as any,
    });
    expect(() => Model.versionOf(modelInstance)).toThrow(InternalError);
    expect(() => Model.versionOf(modelInstance)).toThrow(
      /Invalid version number/
    );
  });
});

describe("Model.merge (db-decorators standalone)", () => {
  it("keeps old values for undefined and overrides defined new values", () => {
    const oldModel = new MergeModel({
      id: "1",
      name: "old",
      count: 7,
      tags: ["a"],
    });
    const newModel = new MergeModel({
      id: "1",
      name: "new",
    });
    const merged = Model.merge(oldModel, newModel, MergeModel);

    expect(merged).toBeInstanceOf(MergeModel);
    expect(merged.id).toBe("1");
    expect(merged.name).toBe("new");
    expect(merged.count).toBe(7);
    expect(merged.tags).toEqual(["a"]);
  });

  it("treats explicit undefined as not provided and explicit null as a clear for non-list fields", () => {
    const oldModel = new MergeModel({
      id: "1",
      name: "old",
      count: 7,
      tags: ["a"],
    });
    const newModel = new MergeModel({
      id: "1",
      name: "new",
    });
    (newModel as any).count = null;
    (newModel as any).tags = undefined;

    const merged = Model.merge(oldModel, newModel, MergeModel);

    expect(merged.name).toBe("new");
    expect(merged.count).toBeNull();
    expect(merged.tags).toEqual(["a"]);
  });

  it("maps explicit null on a @list() field to []", () => {
    const oldModel = new MergeModel({
      id: "1",
      name: "old",
      tags: ["a", "b"],
    });
    const newModel = new MergeModel({
      id: "1",
      name: "new",
    });
    (newModel as any).tags = null;

    const merged = Model.merge(oldModel, newModel, MergeModel);

    expect(merged.tags).toEqual([]);
  });

  it("uses an explicit constructor argument", () => {
    const oldModel = new MergeModel({
      id: "1",
      name: "old",
      count: 4,
      tags: ["x"],
    });
    const newModel = new MergeModel({
      id: "1",
      name: "new",
    });
    (newModel as any).tags = null;

    const merged = Model.merge(oldModel, newModel, MergeTargetModel);

    expect(merged).toBeInstanceOf(MergeTargetModel);
    expect((merged as any).targetMarker()).toBe("target");
    expect(merged.name).toBe("new");
    expect(merged.count).toBe(4);
    expect(merged.tags).toEqual([]);
  });
});

describe("Model.segregate (db-decorators base owner only)", () => {
  it("returns only model and transient buckets for a transient model", () => {
    const modelInstance = new BaseTransientModel({
      id: "1",
      name: "n",
      cache: "c",
    });
    const result = Model.segregate(modelInstance) as any;

    expect(Object.keys(result).sort()).toEqual(["model", "transient"]);
    expect(result).not.toHaveProperty("public");
    expect(result).not.toHaveProperty("privates");
    expect(result).not.toHaveProperty("shared");
    expect(result.model).toBeInstanceOf(BaseTransientModel);
    expect(result.model.id).toBe("1");
    expect(result.model.name).toBe("n");
    expect(result.model.cache).toBeUndefined();
    expect(result.transient).toEqual({ cache: "c" });
  });

  it("also works through the instance segregate method", () => {
    const modelInstance = new BaseTransientModel({
      id: "1",
      name: "n",
      cache: "c",
    });
    const result = modelInstance.segregate() as any;

    expect(Object.keys(result).sort()).toEqual(["model", "transient"]);
    expect(result.transient).toEqual({ cache: "c" });
  });

  it("returns only { model } for a non-transient model", () => {
    const modelInstance = new BasePlainModel({ id: "1", name: "n" });
    const result = Model.segregate(modelInstance) as any;

    expect(Object.keys(result)).toEqual(["model"]);
    expect(result.model).toBe(modelInstance);
  });
});
