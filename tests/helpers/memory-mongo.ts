/** Test double only. Exercises API logic; it does not verify MongoDB's engine,
 * index definitions, transaction retries or Atlas connectivity. */
import { BSON, MongoClient } from "mongodb";
import { mock } from "node:test";
const clone = <T>(value: T): T =>
  BSON.deserialize(BSON.serialize({ value })).value;
const at = (row: any, path: string) =>
  path.split(".").reduce((v, key) => v?.[key], row);
function equal(a: any, b: any, insensitive = false): boolean {
  if (Array.isArray(a) && !Array.isArray(b))
    return a.some((x) => equal(x, b, insensitive));
  if (a == null && b == null) return true;
  return insensitive && typeof a === "string" && typeof b === "string"
    ? a.toLowerCase() === b.toLowerCase()
    : a === b;
}
function match(row: any, filter: any, insensitive = false): boolean {
  return Object.entries(filter).every(([key, condition]: [string, any]) => {
    if (key === "$or")
      return condition.some((f: any) => match(row, f, insensitive));
    if (key === "$and")
      return condition.every((f: any) => match(row, f, insensitive));
    const value = at(row, key);
    if (
      !condition ||
      typeof condition !== "object" ||
      condition instanceof Date
    )
      return equal(value, condition, insensitive);
    return Object.entries(condition).every(([op, test]: [string, any]) => {
      if (op === "$in")
        return test.some((t: any) => equal(value, t, insensitive));
      if (op === "$nin")
        return !test.some((t: any) => equal(value, t, insensitive));
      if (op === "$ne") return !equal(value, test, insensitive);
      if (op === "$gt") return value > test;
      if (op === "$gte") return value >= test;
      if (op === "$lt") return value < test;
      if (op === "$lte") return value <= test;
      if (op === "$type") return typeof value === test;
      throw new Error("Unsupported test predicate: " + op);
    });
  });
}
export function installMemoryMongo() {
  let state: Record<string, any[]> = {};
  const indexes: Record<string, any[]> = {};
  let serial = 0,
    tail = Promise.resolve();
  function collection(name: string) {
    state[name] ||= [];
    const rows = () => state[name];
    const check = (candidate: any, except?: any) => {
      for (const index of indexes[name] || []) {
        if (
          !index.unique ||
          (index.partialFilterExpression &&
            !match(candidate, index.partialFilterExpression))
        )
          continue;
        if (
          rows().some(
            (r) =>
              r !== except &&
              (!index.partialFilterExpression ||
                match(r, index.partialFilterExpression)) &&
              Object.keys(index.key).every((k) =>
                equal(at(r, k), at(candidate, k)),
              ),
          )
        )
          throw Object.assign(new Error("Duplicate test index"), {
            code: 11000,
          });
      }
    };
    function find(filter = {}, options: any = {}) {
      let selected = rows().filter((r) =>
        match(r, filter, options.collation?.strength === 2),
      );
      if (options.sort)
        selected.sort((a, b) => {
          for (const [key, direction] of Object.entries(options.sort)) {
            const x = at(a, key),
              y = at(b, key);
            if (x !== y) return (x < y ? -1 : 1) * Number(direction);
          }
          return 0;
        });
      if (options.limit) selected = selected.slice(0, options.limit);
      if (options.projection)
        selected = selected.map((row) =>
          Object.fromEntries(
            Object.keys(options.projection)
              .filter((k) => options.projection[k] && k in row)
              .map((k) => [k, row[k]]),
          ),
        );
      return { toArray: async () => clone(selected) };
    }
    return {
      find,
      findOne: async (filter = {}, options = {}) =>
        (await find(filter, options).toArray())[0] || null,
      countDocuments: async (filter = {}) =>
        rows().filter((r) => match(r, filter)).length,
      insertOne: async (input: any) => {
        const row = clone({ ...input, _id: ++serial });
        check(row);
        rows().push(row);
        return { insertedId: row._id };
      },
      updateMany: async (filter: any, update: any) => {
        const selected = rows().filter((r) => match(r, filter));
        for (const row of selected) {
          const next = { ...row, ...clone(update.$set || {}) };
          check(next, row);
          Object.assign(row, next);
        }
        return {
          matchedCount: selected.length,
          modifiedCount: selected.length,
        };
      },
      updateOne: async (filter: any, update: any, options: any = {}) => {
        const row = rows().find((r) => match(r, filter));
        if (!row && options.upsert) {
          const next = clone({
            ...filter,
            ...update.$setOnInsert,
            ...update.$set,
            _id: ++serial,
          });
          check(next);
          rows().push(next);
          return { matchedCount: 0, upsertedCount: 1 };
        }
        if (!row) return { matchedCount: 0 };
        const next = { ...row, ...clone(update.$set || {}) };
        for (const [key, value] of Object.entries(update.$inc || {}))
          next[key] = (next[key] || 0) + Number(value);
        check(next, row);
        Object.assign(row, next);
        return { matchedCount: 1, modifiedCount: 1 };
      },
      deleteMany: async (filter: any) => {
        const old = rows().length;
        state[name] = rows().filter((r) => !match(r, filter));
        return { deletedCount: old - rows().length };
      },
      aggregate: (pipeline: any[]) => ({
        toArray: async () => [
          {
            total: rows()
              .filter((r) => match(r, pipeline[0].$match))
              .reduce(
                (sum, r) => sum + at(r, pipeline[1].$group.total.$sum.slice(1)),
                0,
              ),
          },
        ],
      }),
      createIndexes: async (specs: any[]) => {
        indexes[name] = specs;
      },
      createIndex: async (key: any, opts: any) => {
        (indexes[name] ||= []).push({ key, ...opts });
      },
    };
  }
  const db = {
    collection,
    admin: () => ({ command: async () => ({ setName: "unit-test-double" }) }),
    listCollections: () => ({
      toArray: async () => Object.keys(state).map((name) => ({ name })),
    }),
    createCollection: async (name: string) => {
      state[name] ||= [];
    },
    command: async () => ({ ok: 1 }),
    dropDatabase: async () => {
      state = {};
    },
  };
  mock.method(MongoClient.prototype, "connect", async function (this: any) {
    return this;
  });
  mock.method(MongoClient.prototype, "db", () => db);
  mock.method(MongoClient.prototype, "close", async () => {});
  mock.method(MongoClient.prototype, "startSession", () => ({
    withTransaction: async (run: () => Promise<any>) => {
      let release!: () => void;
      const previous = tail;
      tail = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      const before = clone(state);
      try {
        return await run();
      } catch (error) {
        state = before;
        throw error;
      } finally {
        release();
      }
    },
    endSession: async () => {},
  }));
}
