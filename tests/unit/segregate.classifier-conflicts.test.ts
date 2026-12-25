import "reflect-metadata";
import { it } from "@decaf-ts/for-testing";

type Iso = {
  db: any;
  dv: any;
  InternalError: any;
};

function withIsolatedDb(fn: (iso: Iso) => void): void {
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const dv = require("@decaf-ts/decorator-validation");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const db = require("../../src");
    fn({ db, dv, InternalError: db.InternalError });
  });
}

describe("segregate classifier registration conflict rules", () => {
  it("is idempotent for the same extension object and throws for a conflicting extension under the same key", () => {
    withIsolatedDb(({ db, InternalError }) => {
      const extension = {
        buckets: ["extra"],
        classify: () => undefined,
      };
      db.registerSegregateClassifier("dup", extension);

      expect(() => db.registerSegregateClassifier("dup", extension)).not.toThrow();
      expect(() =>
        db.registerSegregateClassifier("dup", {
          buckets: ["extra"],
          classify: () => undefined,
        })
      ).toThrow(InternalError);
      expect(() =>
        db.registerSegregateClassifier("dup", {
          buckets: ["extra"],
          classify: () => undefined,
        })
      ).toThrow(/conflict for key dup/);
    });
  });

  it("throws when a different key claims an already-owned bucket", () => {
    withIsolatedDb(({ db, InternalError }) => {
      db.registerSegregateClassifier("owner", {
        buckets: ["owned"],
        classify: () => undefined,
      });

      expect(() =>
        db.registerSegregateClassifier("intruder", {
          buckets: ["other", "owned"],
          classify: () => undefined,
        })
      ).toThrow(InternalError);
      expect(() =>
        db.registerSegregateClassifier("intruder", {
          buckets: ["other", "owned"],
          classify: () => undefined,
        })
      ).toThrow(/already owned by classifier owner/);

      // A failed registration must not leave its other buckets claimed.
      expect(() =>
        db.registerSegregateClassifier("third", {
          buckets: ["other"],
          classify: () => undefined,
        })
      ).not.toThrow();
    });
  });

  it.each(["model", "transient"])(
    "rejects the reserved bucket %s",
    (bucket) => {
      withIsolatedDb(({ db, InternalError }) => {
        const register = () =>
          db.registerSegregateClassifier(`reserved-${bucket}`, {
            buckets: [bucket],
            classify: () => undefined,
          });

        expect(register).toThrow(InternalError);
        expect(register).toThrow(new RegExp(`reserved bucket ${bucket}`));
      });
    }
  );

  it("throws InternalError when a classifier returns an undeclared bucket", () => {
    withIsolatedDb(({ db, dv, InternalError }) => {
      const { Model, model, required } = dv;

      class IsoTransientModel extends Model {
        publicField?: string;
        hidden?: string;

        constructor(arg?: any) {
          super(arg);
        }
      }

      required()(IsoTransientModel.prototype, "publicField");
      db.transient()(IsoTransientModel.prototype, "hidden");
      const RegisteredModel = model()(IsoTransientModel);

      db.registerSegregateClassifier("undeclared", {
        buckets: ["declared"],
        classify: () => ({ unexpected: "value" }),
      });

      const instance = new RegisteredModel({
        publicField: "value",
        hidden: "secret",
      });

      expect(() => Model.segregate(instance)).toThrow(InternalError);
      expect(() => Model.segregate(instance)).toThrow(
        /undeclared bucket unexpected/
      );
    });
  });
});
