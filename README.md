![Banner](./workdocs/assets/decaf-logo.svg)
### DB-Decorators: Database Operations Made Simple

The db-decorators library provides a comprehensive set of TypeScript decorators and utilities for database operations. It implements the repository pattern with support for model definition, validation, identity management, and operation hooks. The library enables developers to define database models with decorators, perform CRUD operations with validation, and customize behavior during database operations through operation hooks.

> Release docs refreshed on 2025-11-26. See [workdocs/reports/RELEASE_NOTES.md](./workdocs/reports/RELEASE_NOTES.md) for ticket summaries.

### Core Concepts

*   **`Repository`**: An abstract base class that implements the repository pattern, providing a consistent interface for CRUD operations.
*   **Operation Hooks**: The `Repository` class provides `Prefix` and `Suffix` methods for each CRUD operation, allowing you to execute custom logic before and after the main operation.
*   **Operation Decorators**: Decorators like `@onCreate`, `@onUpdate`, `@onDelete`, and `@onRead` allow you to attach custom logic to specific repository operations.
*   **`Context`**: A class for passing contextual information through the different layers of your application.
*   **Database-related Decorators**: A set of decorators for handling common database tasks, such as defining primary keys (`@id`), generating values (`@generated`), hashing values (`@hash`), composing values from other properties (`@composed`), and managing version numbers (`@version`).

![Licence](https://img.shields.io/github/license/decaf-ts/db-decorators.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/db-decorators?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/db-decorators?style=plastic)

[![Build & Test](https://github.com/decaf-ts/db-decorators/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/db-decorators/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/db-decorators/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/db-decorators/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/db-decorators/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/db-decorators/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/db-decorators/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/db-decorators/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/db-decorators.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/db-decorators.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/db-decorators.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/db-decorators.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/db-decorators.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/db-decorators.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fdb-decorators%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fdb-decorators%2Fmaster%2Fpackage.json&label=NPM&query=$.engines.npm&colorB=purple)

Documentation available [here](https://decaf-ts.github.io/db-decorators/)

Minimal size: 9.9 KB kb gzipped


### DB-Decorators

The db-decorators library provides TypeScript decorators and utilities for database operations. It implements the repository pattern with support for model identity, validation, operation hooks, context propagation, and persistence-specific model decoration.

#### Key Features

1. **Repository Pattern Implementation**
   - Abstract `Repository<M, C>` class providing the foundation for CRUD operations and automatic prefix/suffix hook wrapping (`createPrefix`/`createSuffix`, `readPrefix`/`readSuffix`, `updatePrefix`/`updateSuffix`, `deletePrefix`/`deleteSuffix`).
   - Built-in bulk helpers: `createAll`, `readAll`, `updateAll`, `deleteAll`.
   - `BulkCrudOperator` / `CrudOperator` interfaces and `IRepository` contract for adapters.

2. **Model Management**
   - Identity management with `@id()`.
   - Generated properties with `@generated()`.
   - Property hashing with `@hash()`.
   - Property composition with `@composed()` and `@composedFromKeys()`.
   - Versioning with `@version()`.
   - Transient properties with `@transient()`.
   - Sensitive properties with `@sensitive()` (hash/transform on create/update and strip from returned models).
   - Model classes, `@model()`, `@required()`, etc. come from `@decaf-ts/decorator-validation`.

3. **Operation Hooks**
   - Pre-operation hooks with `@on()`, `@onCreate()`, `@onUpdate()`, `@onDelete()`, `@onRead()`, `@onCreateUpdate()`, `@onAny()`.
   - Post-operation hooks with `@after()`, `@afterCreate()`, `@afterUpdate()`, `@afterDelete()`, `@afterRead()`, `@afterCreateUpdate()`, `@afterAny()`.
   - Block rules with `@BlockOperations(...)` and `@BlockOperationIf(handler)` for fields or models.
   - Handler metadata registry through `Operations` and `OperationsRegistry`.

4. **Context Management**
   - `Context` carries repository flags (logger, timestamp, operation, validation/handler switches, correlation id, etc.).
   - `Context.from(...)`, `Context.childFrom(...)`, `Context.factory(...)`, `accumulate(...)`, and `get(key)`.
   - `Repository` creates operation contexts automatically; a `Context` passed as the last argument to a CRUD method is reused.

5. **Validation**
   - Integration with `@decaf-ts/decorator-validation`.
   - Automatic validation during `create` and `update` prefix handling (skip with the `ignoreValidation` context flag).
   - Persistence validation decorators: `@readonly()` (update-time guard), `@timestamp()` (date validation + generated timestamps), `@serialize()`.

#### Import-time runtime behavior

- Importing the package entry point installs the persistence statics on the shared `Metadata` and `Model` namespaces from `src/overrides/overrides.ts`: `Metadata.pk`, `Metadata.saveOperation`, `Metadata.readOperation`, `Metadata.isTransient`, the `Model.*` statics (`pk`, `pkProps`, `isTransient`, `composed`, `merge`, `generated`, `shouldGenerate`, `versionProp`, `versionOf`, `propSerializedBy`, `isPropSerialized`), `Model.prototype.isTransient` / `segregate` / `hasErrors`, and `Validation.updateKey` from `src/validation/validation.ts`.
- `src/overrides/ModelBuilderExtensions.ts` registers the `generated`, `hash`, `composed`, `composedFromKeys`, `version`, and `transient` builder helpers in the shared `Metadata` `MODEL_BUILDER` decorator category at import time; `ModelBuilder` loads that category when constructed.
- The entry point registers the package version with `Metadata.registerLibrary(PACKAGE_NAME, VERSION)`.
- `package.json#sideEffects` truthfully lists the root barrel, override modules, `ModelBuilderExtensions`, and the validation/validator modules that perform import-time registration.
- Internal callers read the shared statics (`Metadata.get`, `Metadata.properties`, and friends) rather than importing removed introspection helpers. `src/introspection.ts` and `src/extensions.ts` were removed, along with `installDbDecorators`/`uninstallDbDecorators`.
- The SAA-5410 explicit-install architecture was rejected and reverted. The P0-2 single-owner semantics for `Model.merge` and single-pass segregation classifier behavior remain in place, and `registerSegregateClassifier` remains available for additive segregation buckets.

The library is designed to be extensible and adaptable to different database backends, providing a consistent API regardless of the underlying storage mechanism.


# How to Use

This guide provides examples of the main features of `@decaf-ts/db-decorators`.

> `Model`, `@model`, `@required`, and validation decorators come from `@decaf-ts/decorator-validation`. `@id` and the persistence decorators come from `@decaf-ts/db-decorators`. Decorator examples require `experimentalDecorators`, `emitDecoratorMetadata`, and `import "reflect-metadata";`.

## Runtime behavior and metadata access

Importing `@decaf-ts/db-decorators` has deliberate, declared side effects. The
`overrides` modules install the persistence statics on the shared `Metadata`
and `Model` namespaces, register the `ModelBuilder` helpers in the `Metadata`
`MODEL_BUILDER` category, and `src/index.ts` registers the package version with
`Metadata.registerLibrary(PACKAGE_NAME, VERSION)`. There is no explicit install
or uninstall step:

```typescript
import { Metadata } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";
import { registerSegregateClassifier } from "@decaf-ts/db-decorators";

// Installed on import; no installDbDecorators() call is needed.
const primaryKey = Model.pk(user);           // also Metadata.pk(user)
const primaryKeyValue = Model.pk(user, true);
const transient = Model.isTransient(User);   // also Metadata.isTransient(User)
const segregated = Model.segregate(user);    // also user.segregate()
const versionField = Model.versionProp(user);
const version = Model.versionOf(user);
const composed = Model.composed(User);       // also Metadata.composed(User, "slug")
const generated = Model.shouldGenerate(user, "id", context);
const raw = Metadata.readOperation(User, "updatedOn", ModelOperations.UPDATE);
Metadata.saveOperation(User, "updatedOn", ModelOperations.UPDATE, metadata);
const validationKey = Validation.updateKey(keyStr);

// Builder helpers are loaded from Metadata's MODEL_BUILDER category.
const builder = ModelBuilder.builder().setName("Slugged");
builder.string("name");
builder.composedFromKeys("slug", ["name"]);
builder.generated("id");
```

Restored static APIs include `Metadata.pk`, `Metadata.saveOperation`,
`Metadata.readOperation`, `Metadata.isTransient`, the `Model.*` statics
(`pk`, `pkProps`, `isTransient`, `composed`, `merge`, `generated`,
`shouldGenerate`, `versionProp`, `versionOf`, `propSerializedBy`,
`isPropSerialized`), `Model.prototype.isTransient`/`segregate`/`hasErrors`, and
`Validation.updateKey`. Persistence models still enforce a single owner for
`Model.merge` and a single-pass segregation classifier; extensions register
additional buckets with `registerSegregateClassifier`.

`package.json#sideEffects` truthfully lists the root barrel, override, and
validation/validator modules that perform import-time registration. The earlier
SAA-5410 explicit-install design (`installDbDecorators()` /
`uninstallDbDecorators()`, `src/introspection.ts`, and `src/extensions.ts`) was
rejected and reverted; use the `Metadata`/`Model` statics and
`registerSegregateClassifier` directly.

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


### Related

[![decaf-ts](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=decaf-ts)](https://github.com/decaf-ts/decaf-ts)
[![decorator-validation](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=decorator-validation)](https://github.com/decaf-ts/decorator-validation)
[![reflection](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=Reflection)](https://github.com/decaf-ts/Reflection)


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/decaf-ts/)




#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![ShellScript](https://img.shields.io/badge/Shell_Script-121011?style=for-the-badge&logo=gnu-bash&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions please [create a new issue](https://github.com/decaf-ts/ts-workspace/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](./workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](./workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is released under the [Mozilla Public License 2.0](./LICENSE.md).

By developers, for developers...
