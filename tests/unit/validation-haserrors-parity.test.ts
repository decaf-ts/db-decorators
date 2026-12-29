import { it } from "@decaf-ts/for-testing";
import {
  AsyncValidator,
  async,
  innerValidationDecorator,
  list,
  minlength,
  Model,
  model,
  ModelArg,
  ModelErrorDefinition,
  required,
  validate,
  ValidationKeys,
  validator,
  ValidatorOptions,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { id, readonly, serialize } from "../../src";

const DB_ASYNC_KEY = "dbParityAsync";

@validator(DB_ASYNC_KEY)
export class DbParityAsyncValidator extends AsyncValidator<
  ValidatorOptions & { fail?: boolean }
> {
  constructor(message = "db async failure") {
    super(message);
  }

  async hasErrors(
    value: any,
    options?: ValidatorOptions & { fail?: boolean }
  ): Promise<string | undefined> {
    await new Promise((resolve) => setTimeout(resolve, 1));
    if (options?.fail && Number(value) > 0)
      return this.getMessage(options.message || this.message);
    return undefined;
  }
}

function dbDelayed(
  options: { fail?: boolean; message?: string } = {}
) {
  return innerValidationDecorator(dbDelayed, DB_ASYNC_KEY, {
    message: options.message || "db async failure",
    description: "db parity async validator",
    async: true,
    fail: !!options.fail,
  });
}

@model()
class DbChildModel extends Model {
  @required()
  label?: string;

  constructor(model?: ModelArg<DbChildModel>) {
    super(model);
    Model.fromObject(this, model);
  }
}

@model()
class DbRecordModel extends Model {
  @id()
  id?: string;

  @readonly()
  name?: string;

  @minlength(5)
  address?: string;

  @prop()
  child?: DbChildModel;

  @list(DbChildModel)
  children?: DbChildModel[];

  @prop()
  optional?: string;

  constructor(model?: ModelArg<DbRecordModel>) {
    super(model);
    Model.fromObject(this, model);
  }
}

@model()
@async()
class AsyncDbRecordModel extends Model {
  @id()
  id?: string;

  @required()
  name?: string;

  @dbDelayed({ fail: true, message: "async db failure" })
  asyncField?: number;

  constructor(model?: ModelArg<AsyncDbRecordModel>) {
    super(model);
    Model.fromObject(this, model);
  }
}

@model()
class SerializedDbRecordModel extends Model {
  @id()
  id?: string;

  @serialize()
  @list(Number)
  numbers?: number[];

  constructor(model?: ModelArg<SerializedDbRecordModel>) {
    super(model);
    Model.fromObject(this, model);
  }
}

describe("db-decorators hasErrors parity with compiled validation plans", () => {
  it("matches decorator-validation validate() on create validation", () => {
    const model = new DbRecordModel({
      id: "1",
      address: "abc",
    });
    const expected = new ModelErrorDefinition({
      address: { [ValidationKeys.MIN_LENGTH]: "The minimum length is 5" },
    });
    expect(model.hasErrors()).toEqual(expected);
    expect(model.hasErrors()).toEqual(validate(model, false));

    expect(new DbRecordModel({ address: "longenough" }).hasErrors()).toEqual(
      new ModelErrorDefinition({
        id: {
          [ValidationKeys.REQUIRED]: "This field is required",
        },
      })
    );
    expect(
      new DbRecordModel({ id: "1", address: "longenough" }).hasErrors()
    ).toBeUndefined();
  });

  it("preserves previousVersion update comparison and exclusions", () => {
    const original = new DbRecordModel({
      id: "1",
      name: "original",
      address: "longenough",
    });
    expect(original.hasErrors()).toBeUndefined();

    const unchanged = new DbRecordModel({
      id: "1",
      name: "original",
      address: "longenough",
    });
    expect(unchanged.hasErrors(original)).toBeUndefined();

    const changedReadonly = new DbRecordModel({
      id: "1",
      name: "changed",
      address: "longenough",
    });
    const expected = new ModelErrorDefinition({
      name: { readonly: "This cannot be updated" },
    });
    expect(changedReadonly.hasErrors(original)).toEqual(expected);
    expect(changedReadonly.hasErrors(original, "name")).toBeUndefined();

    const badCreate = new DbRecordModel({ id: "1", address: "abc" });
    expect(badCreate.hasErrors("address")).toBeUndefined();
    expect(
      new DbRecordModel({ address: "longenough" }).hasErrors("address")
    ).toEqual(
      new ModelErrorDefinition({
        id: {
          [ValidationKeys.REQUIRED]: "This field is required",
        },
      })
    );
  });

  it("validates nested models and lists through the compiled plan", () => {
    const nested = new DbRecordModel({
      id: "1",
      address: "longenough",
      child: new DbChildModel({ label: "" }),
    });
    const nestedExpected = new ModelErrorDefinition({
      "child.label": { [ValidationKeys.REQUIRED]: "This field is required" },
    });
    expect(nested.hasErrors()).toEqual(nestedExpected);
    expect(nested.hasErrors()).toEqual(validate(nested, false));

    const listed = new DbRecordModel({
      id: "1",
      address: "longenough",
      children: [new DbChildModel({ label: "" })],
    });
    const listExpected = new ModelErrorDefinition({
      children: {
        list: [
          new ModelErrorDefinition({
            label: { [ValidationKeys.REQUIRED]: "This field is required" },
          }),
        ] as unknown as Record<string, string | undefined>,
      },
    });
    expect(listed.hasErrors()).toEqual(listExpected);
    expect(listed.hasErrors()).toEqual(validate(listed, false));

    const valid = new DbRecordModel({
      id: "1",
      address: "longenough",
      child: new DbChildModel({ label: "ok" }),
      children: [new DbChildModel({ label: "ok" })],
    });
    expect(valid.hasErrors()).toBeUndefined();
  });

  it("validates async models and nested/list async rules", async () => {
    const asyncModel = new AsyncDbRecordModel({
      id: "1",
      asyncField: 1,
    });
    const promise = asyncModel.hasErrors();
    expect(typeof (promise as Promise<unknown>).then).toBe("function");
    await expect(promise as Promise<ModelErrorDefinition | undefined>).resolves.toEqual(
      new ModelErrorDefinition({
        name: { [ValidationKeys.REQUIRED]: "This field is required" },
        asyncField: { [DB_ASYNC_KEY]: "async db failure" },
      })
    );

    const passing = new AsyncDbRecordModel({
      id: "1",
      name: "present",
      asyncField: 0,
    });
    await expect(
      passing.hasErrors() as Promise<ModelErrorDefinition | undefined>
    ).resolves.toBeUndefined();
  });

  it("deserializes serialized properties for validation and restores them afterwards", () => {
    const valid = new SerializedDbRecordModel({ id: "1" });
    valid.numbers = JSON.stringify([1, 2]) as unknown as number[];
    expect(valid.hasErrors()).toBeUndefined();
    expect(valid.numbers).toBe(JSON.stringify([1, 2]));

    const invalid = new SerializedDbRecordModel({ id: "1" });
    const serialized = JSON.stringify([1, "x"]);
    invalid.numbers = serialized as unknown as number[];
    expect(invalid.hasErrors()).toEqual(
      new ModelErrorDefinition({
        numbers: { list: "Invalid list of Number" },
      })
    );
    expect(invalid.numbers).toBe(serialized);

    const original = new SerializedDbRecordModel({ id: "1" });
    original.numbers = JSON.stringify([1, 2]) as unknown as number[];
    const update = new SerializedDbRecordModel({ id: "1" });
    const updateSerialized = JSON.stringify([1, 2, 3]);
    update.numbers = updateSerialized as unknown as number[];
    expect(update.hasErrors(original)).toBeUndefined();
    expect(update.numbers).toBe(updateSerialized);
    expect(original.numbers).toBe(JSON.stringify([1, 2]));

    const badUpdate = new SerializedDbRecordModel({ id: "1" });
    const badSerialized = JSON.stringify([1, "x"]);
    badUpdate.numbers = badSerialized as unknown as number[];
    expect(badUpdate.hasErrors(original)).toEqual(
      new ModelErrorDefinition({
        numbers: { list: "Invalid list of Number" },
      })
    );
    expect(badUpdate.numbers).toBe(badSerialized);
  });
});
