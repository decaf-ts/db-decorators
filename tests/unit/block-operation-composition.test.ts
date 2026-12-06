import { it } from "@decaf-ts/for-testing";
import { Metadata } from "@decaf-ts/decoration";
import {
  BlockOperationIf,
  BlockOperations,
  storeHandlerMetadata,
} from "../../src/operations/decorators";
import {
  BulkCrudOperationKeys,
  OperationKeys,
} from "../../src/operations/constants";

const metadataKey = OperationKeys.REFLECT + OperationKeys.BLOCK;

type Handler = (
  targets: Array<{ kind: string; value: string }>,
  kind: string,
  value: string
) => boolean;

function metadataFor(target: object) {
  return Metadata.get(target, metadataKey) as {
    args: any[];
    handler: Handler;
  };
}

describe("@BlockOperations + @BlockOperationIf composition (F4-F7)", () => {
  const featureOffUpdates = (
    _targets: unknown,
    kind: string,
    value: string
  ) => kind === "crud" && value === OperationKeys.UPDATE;

  it("F4: composes both orders, preserving the operation targets and OR handlers", () => {
    class BlockFirst {
      @BlockOperations([OperationKeys.DELETE])
      @BlockOperationIf(featureOffUpdates as any)
      field!: string;
    }
    class ConditionFirst {
      @BlockOperationIf(featureOffUpdates as any)
      @BlockOperations([OperationKeys.DELETE])
      field!: string;
    }

    for (const target of [BlockFirst, ConditionFirst]) {
      const metadata = metadataFor(target);
      const [targets] = metadata.args as [Array<{ kind: string; value: string }>];
      expect(targets).toEqual([{ kind: "crud", value: OperationKeys.DELETE }]);
      // OR: the target blocks delete, the predicate blocks update
      expect(metadata.handler(targets, "crud", OperationKeys.DELETE)).toBe(true);
      expect(metadata.handler(targets, "crud", OperationKeys.UPDATE)).toBe(true);
      expect(metadata.handler(targets, "crud", OperationKeys.CREATE)).toBe(false);
    }
  });

  it("F5: unions and dedupes targets from stacked @BlockOperations", () => {
    class UnionModel {
      @BlockOperations([OperationKeys.DELETE])
      @BlockOperations([OperationKeys.UPDATE, OperationKeys.DELETE])
      field!: string;
    }

    const metadata = metadataFor(UnionModel);
    const [targets] = metadata.args as [Array<{ kind: string; value: string }>];
    expect(targets).toEqual([
      { kind: "crud", value: OperationKeys.UPDATE },
      { kind: "crud", value: OperationKeys.DELETE },
    ]);
    expect(metadata.handler(targets, "crud", OperationKeys.UPDATE)).toBe(true);
    expect(metadata.handler(targets, "crud", OperationKeys.DELETE)).toBe(true);
    expect(metadata.handler(targets, "crud", OperationKeys.CREATE)).toBe(false);
  });

  it("F6: applies two @BlockOperationIf predicates (OR semantics)", () => {
    const blockStatements = (
      _targets: unknown,
      kind: string
    ) => kind === "statement";
    const blockQueries = (
      _targets: unknown,
      kind: string
    ) => kind === "query";

    class TwoConditions {
      @BlockOperationIf(blockStatements as any)
      @BlockOperationIf(blockQueries as any)
      field!: string;
    }

    const { handler } = metadataFor(TwoConditions);
    expect(handler([], "statement", "listBy")).toBe(true);
    expect(handler([], "query", "find")).toBe(true);
    expect(handler([], "crud", OperationKeys.CREATE)).toBe(false);
    expect(handler([], "bulk", BulkCrudOperationKeys.DELETE_ALL)).toBe(false);
  });

  it("F7: targets-inspecting handlers still see their own targets when composed", () => {
    const seenDelete: string[][] = [];
    const seenUpdate: string[][] = [];

    const deleteDecorator = storeHandlerMetadata(
      metadataKey,
      (targets: Array<{ kind: string; value: string }>) => {
        seenDelete.push(targets.map((entry) => `${entry.kind}:${entry.value}`));
        return false;
      }
    )([{ kind: "crud", value: OperationKeys.DELETE }]);
    const updateDecorator = storeHandlerMetadata(
      metadataKey,
      (targets: Array<{ kind: string; value: string }>) => {
        seenUpdate.push(targets.map((entry) => `${entry.kind}:${entry.value}`));
        return false;
      }
    )([{ kind: "crud", value: OperationKeys.UPDATE }]);

    class InspectModel {}
    deleteDecorator(InspectModel.prototype, "field");
    updateDecorator(InspectModel.prototype, "field");

    const metadata = metadataFor(InspectModel);
    const [targets] = metadata.args as [Array<{ kind: string; value: string }>];
    expect(targets).toEqual([
      { kind: "crud", value: OperationKeys.DELETE },
      { kind: "crud", value: OperationKeys.UPDATE },
    ]);

    // each handler is invoked with the target list it was declared with, not
    // the composed/caller list
    metadata.handler(targets, "crud", OperationKeys.DELETE);
    expect(seenDelete).toEqual([["crud:delete"]]);
    expect(seenUpdate).toEqual([["crud:update"]]);
  });

  it("keeps the legacy two-argument condition signature working when composed", () => {
    const legacy = (operations: string[], operation: string) =>
      operations.includes(operation);

    class LegacyModel {
      @BlockOperations([OperationKeys.DELETE])
      @BlockOperationIf(legacy as any)
      field!: string;
    }

    const metadata = metadataFor(LegacyModel);
    const [targets] = metadata.args as [Array<{ kind: string; value: string }>];
    expect(metadata.handler(targets, "crud", OperationKeys.DELETE)).toBe(true);
    expect(metadata.handler(targets, "crud", OperationKeys.UPDATE)).toBe(false);
  });
});
