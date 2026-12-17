import { it } from "@decaf-ts/for-testing";
import { Model, ModelArg, model } from "@decaf-ts/decorator-validation";
import { Metadata, prop } from "@decaf-ts/decoration";
import { DBKeys } from "../../src/model/constants";
import {
  sensitivePropertyHandler,
  getSensitiveProperties,
} from "../../src/operations/decorators";
import { Repository } from "../../src/repository/Repository";
import { Context } from "../../src/repository/Context";
import { RepositoryFlags } from "../../src/repository/types";
import { DefaultRepositoryFlags } from "../../src/repository/constants";
import { NotFoundError } from "../../src/repository/errors";
import { id } from "../../src/identity/decorators";
import { sensitive } from "../../src/model/decorators";

function contextWith(flags: Partial<RepositoryFlags>): Context<RepositoryFlags> {
  return Context.factory({
    ...DefaultRepositoryFlags,
    ...flags,
  } as any);
}

@model()
class SensitiveUser extends Model {
  @id()
  id!: string;

  @prop()
  name?: string;

  @sensitive()
  password?: string;

  constructor(data?: ModelArg<SensitiveUser>) {
    super(data);
  }
}

class SensitiveUserRepository extends Repository<
  SensitiveUser,
  Context<RepositoryFlags>
> {
  private store = new Map<string, Record<string, any>>();

  constructor() {
    super(SensitiveUser);
  }

  async create(model: SensitiveUser): Promise<SensitiveUser> {
    this.store.set(model.id, { ...model });
    return new SensitiveUser(this.store.get(model.id));
  }

  async read(key: string | number | bigint): Promise<SensitiveUser> {
    const found = this.store.get(key as string);
    if (!found) throw new NotFoundError(`${key} not found`);
    return new SensitiveUser(found);
  }

  async update(model: SensitiveUser): Promise<SensitiveUser> {
    this.store.set(model.id, { ...model });
    return new SensitiveUser(this.store.get(model.id));
  }

  async delete(key: string | number | bigint): Promise<SensitiveUser> {
    const found = await this.read(key);
    this.store.delete(key as string);
    return found;
  }
}

describe("@sensitive decorator", () => {
  it("stores sensitive metadata for decorated properties", () => {
    expect(Metadata.get(SensitiveUser, DBKeys.SENSITIVE)).toEqual(
      expect.objectContaining({ password: expect.anything() })
    );
    expect(getSensitiveProperties(SensitiveUser)).toEqual(["password"]);
    expect(getSensitiveProperties(new SensitiveUser())).toEqual(["password"]);
  });

  it("removes the sensitive property in the post-operation handler", () => {
    const model = new SensitiveUser({ id: "1", password: "secret" });
    sensitivePropertyHandler.call(
      {} as any,
      { get: () => false } as any,
      {},
      "password",
      model
    );
    expect(model.password).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(model, "password")).toBe(false);
  });

  it("does not expose the sensitive property on read", async () => {
    const repo = new SensitiveUserRepository();
    await repo.create(
      new SensitiveUser({ id: "1", name: "alice", password: "secret" })
    );

    const read = await repo.read("1");
    expect(read.name).toBe("alice");
    expect(read.password).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(read, "password")).toBe(false);
  });

  it("hides the property on read only when explicitly requested", async () => {
    const repo = new SensitiveUserRepository();
    await repo.create(
      new SensitiveUser({ id: "1", name: "alice", password: "secret" })
    );

    const context = contextWith({ includeSensitiveProperties: true });
    const read = await repo.read("1", context);
    expect(read.password).toBe("secret");
  });

  it("does not expose the sensitive property on update and preserves it when omitted", async () => {
    const repo = new SensitiveUserRepository();
    await repo.create(
      new SensitiveUser({ id: "1", name: "alice", password: "secret" })
    );

    const updated = await repo.update(
      new SensitiveUser({ id: "1", name: "bob" })
    );
    expect(updated.name).toBe("bob");
    expect(updated.password).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(updated, "password")).toBe(false);

    const stored = await repo.read(
      "1",
      contextWith({ includeSensitiveProperties: true })
    );
    expect(stored.password).toBe("secret");
  });

  it("allows the sensitive property to be changed on update without exposing it", async () => {
    const repo = new SensitiveUserRepository();
    await repo.create(
      new SensitiveUser({ id: "1", name: "alice", password: "secret" })
    );

    const updated = await repo.update(
      new SensitiveUser({ id: "1", name: "alice", password: "new-secret" })
    );
    expect(updated.password).toBeUndefined();

    const stored = await repo.read(
      "1",
      contextWith({ includeSensitiveProperties: true })
    );
    expect(stored.password).toBe("new-secret");
  });
});
