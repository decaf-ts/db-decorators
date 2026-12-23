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

The library is designed to be extensible and adaptable to different database backends, providing a consistent API regardless of the underlying storage mechanism.
