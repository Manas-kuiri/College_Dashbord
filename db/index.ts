import "dotenv/config";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  MongoClient,
  type ClientSession,
  type Document,
  type Filter,
  type Sort,
} from "mongodb";

// Database documents use native nested objects/arrays. These fields are encoded
// only at the repository boundary to preserve the existing dashboard DTOs.
const jsonFields: Record<string, string[]> = {
  users: ["assigned_classes", "assigned_subjects"],
  students: ["profile"],
  records: ["data"],
  departments: ["classes", "subjects"],
  account_audit: ["details"],
  college_audit: ["details"],
};
const defaults: Record<string, Document> = {
  users: {
    login_id: null,
    student_id: null,
    department_id: null,
    assigned_classes: [],
    assigned_subjects: [],
    phone: "",
    admission_request: "",
    review_note: "",
    reviewed_by: null,
    reviewed_at: null,
    status: "approved",
  },
  students: { profile: {}, status: "Active" },
  payments: { voided: 0, void_reason: null, note: "" },
  service_requests: {
    reference_id: "",
    from_date: "",
    to_date: "",
    status: "Submitted",
    response: "",
    reviewed_by: null,
  },
  submissions: { link: "", score: null, feedback: "", graded_by: null },
  book_loans: { returned_at: null },
  allocations: { released_at: null },
  student_files: { student_id: null },
};
function encode(name: string, input: Document): Document {
  const value = { ...input };
  for (const field of jsonFields[name] || [])
    if (typeof value[field] === "string")
      value[field] = JSON.parse(value[field]);
  if (name === "sessions" || name === "login_attempts") {
    if (typeof value.expires_at === "number")
      value.expires_on = new Date(value.expires_at);
  }
  return value;
}
function decode<T>(name: string, input: Document | null): T | null {
  if (!input) return null;
  const { _id, expires_on, ...value } = input;
  for (const field of jsonFields[name] || [])
    if (value[field] !== undefined) value[field] = JSON.stringify(value[field]);
  return value as T;
}
let client: MongoClient | undefined;
let connected: Promise<MongoClient> | undefined;
export async function mongo() {
  if (!connected) {
    const uri = process.env.MONGODB_URI;
    if (!uri || /YOUR_|<password>|<db_password>/.test(uri))
      throw new Error(
        "Set your MongoDB Atlas connection string in the server .env file first.",
      );
    const name = process.env.MONGODB_DB || "raghunathpur_college";
    if (!/^[a-zA-Z0-9_-]{1,63}$/.test(name))
      throw new Error("Use a valid MONGODB_DB name.");
    client = new MongoClient(uri, {
      maxPoolSize: 20,
      serverSelectionTimeoutMS: 10000,
      appName: "RaghunathpurCollege",
    });
    connected = client.connect().catch((error) => {
      connected = undefined;
      throw error;
    });
  }
  return (await connected).db(process.env.MONGODB_DB || "raghunathpur_college");
}
export async function closeDatabase() {
  await client?.close();
  client = undefined;
  connected = undefined;
}
interface Context {
  session: ClientSession;
  tail: Promise<unknown>;
}
const context = new AsyncLocalStorage<Context>();
// Operations requested through Promise.all are queued inside a transaction:
// the MongoDB driver does not support parallel operations on one session.
function operation<T>(
  run: (session?: ClientSession) => Promise<T>,
): Promise<T> {
  const ctx = context.getStore();
  if (!ctx) return run();
  const result = ctx.tail.then(() => run(ctx.session));
  ctx.tail = result.catch(() => {});
  return result;
}
export async function transaction<T>(run: () => Promise<T>): Promise<T> {
  if (context.getStore()) return run();
  const db = await mongo();
  const session = client!.startSession();
  try {
    return (await session.withTransaction(
      async () => {
        // A shared write gate prevents write skew across fees, capacity checks,
        // enrolments and access changes. The driver retries conflicting requests.
        // This document must be created by db:setup, outside any transaction.
        const gate = await db
          .collection("system")
          .updateOne(
            { key: "college-write-gate" },
            { $inc: { revision: 1 } },
            { session },
          );
        if (!gate.matchedCount)
          throw new Error(
            "Run npm run db:setup before starting the college portal.",
          );
        const ctx: Context = { session, tail: Promise.resolve() };
        return context.run(ctx, async () => {
          try {
            return await run();
          } finally {
            await ctx.tail;
          }
        });
      },
      {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        maxCommitTimeMS: 15000,
      },
    )) as T;
  } finally {
    await session.endSession();
  }
}
function assertWrite() {
  if (!context.getStore())
    throw new Error("College writes must run inside a transaction.");
}
const repository = {
  find<T = any>(
    name: string,
    filter: Filter<Document> = {},
    options: { sort?: Sort; limit?: number; projection?: Document } = {},
  ): Promise<T[]> {
    return operation(async (session) => {
      const rows = await (
        await mongo()
      )
        .collection(name)
        .find(filter, { ...options, session })
        .toArray();
      return rows.map((row) => decode<T>(name, row)!);
    });
  },
  first<T = any>(
    name: string,
    filter: Filter<Document> = {},
    options: {
      sort?: Sort;
      projection?: Document;
      collation?: { locale: string; strength: number };
    } = {},
  ): Promise<T | null> {
    return operation(async (session) =>
      decode<T>(
        name,
        await (
          await mongo()
        )
          .collection(name)
          .findOne(filter, { ...options, session }),
      ),
    );
  },
  count(name: string, filter: Filter<Document> = {}): Promise<number> {
    return operation(async (session) =>
      (await mongo()).collection(name).countDocuments(filter, { session }),
    );
  },
  async sum(
    name: string,
    field: string,
    filter: Filter<Document> = {},
  ): Promise<number> {
    return operation(async (session) => {
      if (name === "payments" && field === "amount") {
        const payments = await (
          await mongo()
        )
          .collection(name)
          .find(filter, {
            session,
            projection: { amount: 1, refunded_amount: 1 },
          })
          .toArray();
        return payments.reduce(
          (sum, p) => sum + Math.max(0, p.amount - (p.refunded_amount || 0)),
          0,
        );
      }
      const rows = await (
        await mongo()
      )
        .collection(name)
        .aggregate(
          [
            { $match: filter },
            { $group: { _id: null, total: { $sum: "$" + field } } },
          ],
          { session },
        )
        .toArray();
      return rows[0]?.total || 0;
    });
  },
  insert(name: string, input: Document) {
    assertWrite();
    return operation(async (session) => {
      const row = encode(name, { ...(defaults[name] || {}), ...input });
      await (await mongo()).collection(name).insertOne(row, { session });
    });
  },
  update(
    name: string,
    filter: Filter<Document>,
    values: Document,
  ): Promise<number> {
    assertWrite();
    return operation(
      async (session) =>
        (
          await (
            await mongo()
          )
            .collection(name)
            .updateMany(filter, { $set: encode(name, values) }, { session })
        ).matchedCount,
    );
  },
  upsert(
    name: string,
    filter: Filter<Document>,
    values: Document,
    onInsert: Document = {},
  ) {
    assertWrite();
    return operation(async (session) => {
      const initial = encode(name, { ...(defaults[name] || {}), ...onInsert });
      for (const key of Object.keys(values)) delete initial[key];
      return (await mongo())
        .collection(name)
        .updateOne(
          filter,
          { $set: encode(name, values), $setOnInsert: initial },
          { session, upsert: true },
        );
    });
  },
  remove(name: string, filter: Filter<Document>): Promise<number> {
    assertWrite();
    return operation(
      async (session) =>
        (await (await mongo()).collection(name).deleteMany(filter, { session }))
          .deletedCount,
    );
  },
};
export function database() {
  return repository;
}
export async function audit(
  collection: "account_audit" | "college_audit",
  actor: string,
  target: string,
  action: string,
  details: unknown = {},
) {
  await repository.insert(collection, {
    id: crypto.randomUUID(),
    actor_id: actor,
    target_id: target,
    action,
    details,
    created_at: new Date().toISOString(),
  });
}
