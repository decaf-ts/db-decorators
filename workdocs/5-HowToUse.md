# How to Use

This guide provides examples of the main features of `@decaf-ts/db-decorators`.

> `Model`, `@model`, `@required`, and validation decorators come from `@decaf-ts/decorator-validation`. `@id` and the persistence decorators come from `@decaf-ts/db-decorators`. Decorator examples require `experimentalDecorators`, `emitDecoratorMetadata`, and `import "reflect-metadata";`.

## Runtime installation and introspection

Importing `@decaf-ts/db-decorators` no longer registers its library version or
patches `Model`/`ModelBuilder`/`Validation` as a side effect. Use the
idempotent facade or the free introspection helpers instead:

```typescript
import {
  installDbDecorators,
  uninstallDbDecorators,
  pk,
  pkProps,
  isTransient,
  segregate,
  merge,
  composedOf,
  isGenerated,
  shouldGenerate,
  versionProp,
  versionOf,
  propSerializedBy,
  isPropSerialized,
  saveOperation,
  readOperation,
  registerSegregateClassifier,
} from "@decaf-ts/db-decorators";

installDbDecorators(); // installs Model/Metadata/ModelBuilder statics + registers version
const primaryKey = pk(User);

uninstallDbDecorators();
```

Identity, model, validation, and operation decorator factories call
`installDbDecorators()` automatically before writing metadata. Call
`installDbDecorators()` at bootstrap when you need the legacy statics
(`Model.pk`, `Model.versionProp`, `ModelBuilder.prototype.composed`, etc.) or
`Metadata.libraries()` before any decorator runs. `package.json#sideEffects`
retains the barrel and validator registration entries only.

## Repository

`Repository` is an abstract base class that implements the repository pattern. Extend it with the model class, implement the four abstract CRUD methods, and let `Repository` wrap calls with prefix/suffix handling.

```typescript
import { model, Model, ModelArg, required } from "@decaf-ts/decorator-validation";
import {
  Context,
  id,
  PrimaryKeyType,
  Repository,
  RepositoryFlags,
} from "@decaf-ts/db-decorators";

@model()
class User extends Model {
  @id()
  id!: string;

  @required()
  name!: string;

  constructor(arg?: ModelArg<User>) {
    super(arg);
  }
}

class UserRepository extends Repository<User, Context<RepositoryFlags>> {
  private store = new Map<string, User>();

  constructor() {
    super(User);
  }

  async create(model: User, ...args: any[]): Promise<User> {
    this.store.set(model.id, model);
    return model;
  }

  async read(key: PrimaryKeyType, ...args: any[]): Promise<User> {
    const user = this.store.get(String(key));
    if (!user) throw new Error(`${String(key)} not found`);
    return user;
  }

  async update(model: User, ...args: any[]): Promise<User> {
    this.store.set(model.id, model);
    return model;
  }

  async delete(key: PrimaryKeyType, ...args: any[]): Promise<User> {
    const user = await this.read(key);
    this.store.delete(String(key));
    return user;
  }
}
```

`Repository` also provides bulk helpers (`createAll`, `readAll`, `updateAll`, `deleteAll`) built on the abstract methods.

### Operation Hooks

Override `createPrefix`/`createSuffix`, `readPrefix`/`readSuffix`, `updatePrefix`/`updateSuffix`, or `deletePrefix`/`deleteSuffix` to run logic around the CRUD implementation. Prefer calling `super` so validation, context creation, and handler enforcement still run.

```typescript
class UserRepository extends Repository<User, Context<RepositoryFlags>> {
  // ... see create/read/update/delete above

  protected async createSuffix(
    model: User,
    context: Context<RepositoryFlags>
  ): Promise<User> {
    console.log("created user", model.id, context.get("operation"));
    return super.createSuffix(model, context);
  }
}
```

## Operation Decorators

`@on`, `@onCreate`, `@onUpdate`, `@onDelete`, `@onRead`, `@onCreateUpdate`, `@onAny`, and their `@after...` counterparts are **property decorators**. They register a handler for the decorated property key. Handler arguments are `(context, data, key, model)` and, for update handlers, an extra trailing `oldModel`; `this` is the repository. Handlers mutate `model` rather than returning a value.

```typescript
import { model, Model, ModelArg, required } from "@decaf-ts/decorator-validation";
import {
  after,
  DBOperations,
  id,
  OperationKeys,
  onCreate,
} from "@decaf-ts/db-decorators";

@model()
class Product extends Model {
  @id()
  productId!: string;

  @required()
  @onCreate((context: any, data: any, key: any, model: any) => {
    model[key] = String(model[key]).trim();
  })
  name!: string;

  @after([OperationKeys.CREATE], (context: any, data: any, key: any, model: any) => {
    console.log(`created ${model.constructor.name}.${String(key)}`);
  })
  auditLabel?: string;

  constructor(arg?: ModelArg<Product>) {
    super(arg);
  }
}
```

- `@on(DBOperations.CREATE_UPDATE, handler, data?, groupsort?)` targets one or more pre-operations; `@after([OperationKeys.CREATE], handler)` runs after.
- `@onCreateUpdate`, `@onUpdate`, `@onCreate`, `@onRead`, `@onDelete`, `@onAny` are convenience forms. `@after...` equivalents exist.
- `@BlockOperations([OperationKeys.CREATE, OperationKeys.UPDATE])` blocks matching CRUD/bulk/statement/query targets; `@BlockOperationIf((targets, kind, value) => boolean)` supplies custom logic.

## Context

`Context` carries repository flags through the operation. `Repository` creates one automatically; a `Context` passed as the last argument to a CRUD method overrides it.

```typescript
import { Context, OperationKeys, RepositoryFlags } from "@decaf-ts/db-decorators";

const context = (await Context.from(
  OperationKeys.CREATE,
  { correlationId: "req-1", ignoreHandlers: false },
  User
)) as Context<RepositoryFlags>;

context.get("correlationId"); // "req-1"

const created = await new UserRepository().create(
  new User({ id: "1", name: "Jane" }),
  context
);
```

There is no `Context.set(...)`: accumulate values with `Context.from(...)`, `Context.factory(...)`, `Context.childFrom(...)`, or `new Context().accumulate({ correlationId: "req-1" })`.

## Additional Decorators

### `@id`

Marks a property as the primary key. It also applies `required` and `readonly`.

```typescript
@model()
class Product extends Model {
  @id()
  productId!: string;

  constructor(arg?: ModelArg<Product>) {
    super(arg);
  }
}
```

### `@generated`

Marks a property value as generated (optionally with a generation strategy name).

```typescript
@model()
class Order extends Model {
  @id()
  @generated()
  orderId!: number;

  constructor(arg?: ModelArg<Order>) {
    super(arg);
  }
}
```

### `@hash`

Hashes a property value during create and update operations.

```typescript
@model()
class User extends Model {
  @hash()
  password!: string;

  constructor(arg?: ModelArg<User>) {
    super(arg);
  }
}
```

### `@composed`

Computes a property value from other properties when repository operation handlers run (create/update). `@composedFromKeys(...)` joins the property names instead of values.

```typescript
@model()
class Person extends Model {
  @composed(["firstName", "lastName"], " ")
  fullName!: string;

  firstName!: string;
  lastName!: string;

  constructor(arg?: ModelArg<Person>) {
    super(arg);
  }
}
```

### `@version`

Adds an optimistic-locking version number: set to `1` on create and incremented on update.

```typescript
@model()
class Account extends Model {
  @version()
  version!: number;

  constructor(arg?: ModelArg<Account>) {
    super(arg);
  }
}
```

### `@readonly`, `@timestamp`, `@serialize`, `@transient`, `@sensitive`

```typescript
import {
  DBOperations,
  id,
  readonly,
  sensitive,
  serialize,
  timestamp,
  transient,
  version,
} from "@decaf-ts/db-decorators";

@model()
class Document extends Model {
  @id()
  id!: string;

  @readonly()
  owner!: string;

  @timestamp()
  updatedOn!: Date;

  @timestamp(DBOperations.CREATE)
  createdOn!: Date;

  @serialize()
  metadata?: Record<string, unknown>;

  @transient()
  temporary?: string;

  @sensitive()
  secret?: string;

  constructor(arg?: ModelArg<Document>) {
    super(arg);
  }
}
```

- `@readonly()` rejects changes to the property during update validation.
- `@timestamp()` sets the current context timestamp on create/update and validates the date; pass `DBOperations.CREATE` to only stamp on create.
- `@serialize()` JSON-serializes the value during create/update and parses it back after operations (pass a `Serializer` constructor to customize).
- `@transient()` marks a property that should not be persisted.
- `@sensitive()` transforms (hashes by default) the value on create/update and removes it from models returned by read/update/delete/create unless the context flag `includeSensitiveProperties` is true. Pass `null` to keep the value unchanged, or a function to customize the transform.

## FAQ / Known Issues

- **`Model` is not exported by `@decaf-ts/db-decorators`**: import `Model`, `@model`, `ModelArg`, and validation decorators from `@decaf-ts/decorator-validation`. Import `@id`, `@generated`, `@hash`, `@composed`, `@version`, `@readonly`, `@timestamp`, `@sensitive`, `Repository`, and `Context` from `@decaf-ts/db-decorators`.
- **`Repository` needs both type parameters**: declare `class UserRepository extends Repository<User, Context<RepositoryFlags>>` and call `super(User)` in the constructor. Only `create`, `read`, `update`, and `delete` are abstract; bulk methods are implemented for you.
- **Operation decorators applied to a class do nothing**: `@on`, `@onCreate`, `@after`, and friends are property decorators. Apply them to the property they operate on; the handler's `key` is that property name.
- **Handler signature confusion**: handlers receive `(context, data, key, model)` and update handlers receive `(context, data, key, model, oldModel)`. Return values are ignored; mutate `model[key]` or `model`.
- **`Context.set is not a function`**: `Context` exposes `get`, `accumulate`, `childFrom`, `factory`, and `from`. Use `accumulate({ ... })` or `Context.from(...)`.
- **Why did validation run on create/update?** `Repository` validates models in the create/update prefix path and throws `ValidationError` on failure. Pass a context with `ignoreValidation: true` to skip validation for a specific call. `ValidationError` comes from `@decaf-ts/db-decorators`.
- **`@composed`, `@hash`, `@version`, `@timestamp`, and `@sensitive` did not run**: these rely on operation handlers executed through `Repository` create/update/read paths (or an adapter that enforces the same handlers). Calling them through a repository is what triggers the behavior.
- **Why is my sensitive field missing on read?** `@sensitive()` strips the field from returned models by default. Set `includeSensitiveProperties: true` in the operation context to keep it.
- **`@id()` and `@readonly()` failures on update**: `@id()` includes `@readonly()`, so changing the primary key on update fails validation.
- **`@generated()` does not invent values**: it records generation metadata consumed by adapters/handlers; use `@timestamp()` for time values, or adapters that honor generated fields.
