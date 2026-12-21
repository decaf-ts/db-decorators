import { it } from "@decaf-ts/for-testing";
import {
  Hashing,
  Model,
  ModelArg,
  model,
} from "@decaf-ts/decorator-validation";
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
import { describe, expect } from "@jest/globals";

function contextWith(
  flags: Partial<RepositoryFlags>
): Context<RepositoryFlags> {
  return Context.factory({
    ...DefaultRepositoryFlags,
    ...flags,
  } as any);
}

const tranformMessage = "customtransform ";
const customtransform = (t: any) => tranformMessage + t;

@model()
class SensitiveUser extends Model {
  @id()
  id!: string;

  @prop()
  name?: string;

  @sensitive()
  password?: string;

  @sensitive((value) => Hashing.hash(value))
  location?: string;

  @sensitive(null)
  token?: string;

  @sensitive(customtransform)
  customTranform!: string;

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

  async read(
    key: string | number | bigint,
    ...args: any[]
  ): Promise<SensitiveUser> {
    void args;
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
    expect(getSensitiveProperties(SensitiveUser)).toEqual([
      "password",
      "location",
      "token",
      "customTranform",
    ]);
    expect(getSensitiveProperties(new SensitiveUser())).toEqual([
      "password",
      "location",
      "token",
      "customTranform",
    ]);
  });

  it("removes the sensitive property in the post-operation handler", () => {
    const model = new SensitiveUser({
      id: "1",
      password: "secret",
      location: "Athens",
      token: "plain-token",
    });
    sensitivePropertyHandler.call(
      {} as any,
      { get: () => false } as any,
      {},
      "password" as keyof Model<false>,
      model
    );

    sensitivePropertyHandler.call(
      {} as any,
      { get: () => false } as any,
      {},
      "location" as keyof Model<false>,
      model
    );

    sensitivePropertyHandler.call(
      {} as any,
      { get: () => false } as any,
      {},
      "token" as keyof Model<false>,
      model
    );
    expect(model.password).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(model, "password")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(model, "location")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(model, "token")).toBe(false);
  });

  it("does not expose the sensitive property on read", async () => {
    const repo = new SensitiveUserRepository();
    await repo.create(
      new SensitiveUser({
        id: "1",
        name: "alice",
        password: "secret",
        token: "plain-token",
      })
    );

    const meta = Metadata.get(SensitiveUser);

    const read = await repo.read("1");
    expect(read.name).toBe("alice");
    expect(read.password).toBeUndefined();
    expect(read.location).toBeUndefined();
    expect(read.token).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(read, "password")).toBe(false);
  });

  it("hides the property on read only when explicitly requested", async () => {
    const repo = new SensitiveUserRepository();
    const sensitiveUser = new SensitiveUser({
      id: "1",
      name: "alice",
      password: "secret",
      location: "Athens",
      token: "plain-token",
    });
    await repo.create(sensitiveUser);

    const context = contextWith({ includeSensitiveProperties: true });
    const read = await repo.read("1", context);
    expect(read.password).toBe(Hashing.hash("secret"));
    expect(read.location).toBe(Hashing.hash(sensitiveUser?.location));
    expect(read.token).toBe("plain-token");
  });

  it("does not expose the sensitive property on update and preserves it when omitted", async () => {
    const repo = new SensitiveUserRepository();
    await repo.create(
      new SensitiveUser({
        id: "1",
        name: "alice",
        password: "secret",
        location: "Athens",
        token: "plain-token",
      })
    );

    const updated = await repo.update(
      new SensitiveUser({ id: "1", name: "bob" })
    );
    expect(updated.name).toBe("bob");
    expect(updated.password).toBeUndefined();
    expect(updated.location).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(updated, "password")).toBe(
      false
    );
    expect(Object.prototype.hasOwnProperty.call(updated, "location")).toBe(
      false
    );

    const stored = await repo.read(
      "1",
      contextWith({ includeSensitiveProperties: true })
    );
    expect(stored.password).toBe(Hashing.hash("secret"));
    expect(stored.token).toBe("plain-token");
  });

  it("allows the sensitive property to be changed on update without exposing it", async () => {
    const repo = new SensitiveUserRepository();
    await repo.create(
      new SensitiveUser({
        id: "1",
        name: "alice",
        password: "secret",
        location: "athens",
      })
    );
    const updated = await repo.update(
      new SensitiveUser({
        id: "1",
        name: "alice",
        password: "new-secret",
        location: "Lisbon",
      })
    );
    expect(updated.password).toBeUndefined();
    expect(updated.location).toBeUndefined();

    const stored = await repo.read(
      "1",
      contextWith({ includeSensitiveProperties: true })
    );
    expect(stored.password).toBe(Hashing.hash("new-secret"));
    expect(stored.location).toBe(Hashing.hash("Lisbon"));
  });

    it("Uses custom transform function", async () => {
    const repo = new SensitiveUserRepository();
    const sensitiveUser = new SensitiveUser({
      id: "1",
      customTranform: "initial value",
    });
    await repo.create(sensitiveUser);

    const context = contextWith({ includeSensitiveProperties: true });
    const read = await repo.read("1", context);
    expect(read.customTranform).toBe(tranformMessage + sensitiveUser.customTranform);
  });
});
