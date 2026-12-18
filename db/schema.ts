import { mongo } from "./index";
import type { Db, Document, IndexDescription } from "mongodb";
export const collections = [
  "work_items",
  "users",
  "sessions",
  "students",
  "payments",
  "records",
  "attendance",
  "staff_attendance",
  "staff_profiles",
  "staff_files",
  "staff_file_data",
  "login_attempts",
  "departments",
  "account_audit",
  "service_requests",
  "submissions",
  "book_loans",
  "allocations",
  "college_audit",
  "student_files",
  "student_file_data",
] as const;
const string = { bsonType: "string" };
const number = { bsonType: ["int", "long", "double", "decimal"] };
const strings = { bsonType: "array", items: string };
const definitions: Record<
  string,
  { required: string[]; properties: Document }
> = {
  work_items: {
    required: [
      "id",
      "kind",
      "key",
      "version",
      "createdAt",
      "createdBy",
      "updatedAt",
    ],
    properties: {
      kind: string,
      key: string,
      version: { ...number, minimum: 1, multipleOf: 1 },
      createdAt: string,
      createdBy: string,
      updatedAt: string,
    },
  },
  users: {
    required: ["id", "name", "email", "password_hash", "role", "status"],
    properties: {
      name: string,
      email: string,
      password_hash: string,
      role: {
        enum: [
          "admin",
          "principal",
          "hod",
          "teacher",
          "clerk",
          "accountant",
          "librarian",
          "exam_officer",
          "student",
        ],
      },
      status: { enum: ["approved", "pending", "suspended", "rejected"] },
      assigned_classes: strings,
      assigned_subjects: strings,
    },
  },
  students: {
    required: [
      "id",
      "name",
      "class_name",
      "roll",
      "email",
      "total_fee",
      "status",
    ],
    properties: {
      name: string,
      class_name: string,
      roll: string,
      email: string,
      total_fee: { ...number, minimum: 0, multipleOf: 1 },
      status: { enum: ["Active", "Passed out", "Left college"] },
      profile: { bsonType: "object" },
    },
  },
  sessions: {
    required: ["token_hash", "user_id", "expires_at", "expires_on"],
    properties: {
      token_hash: string,
      user_id: string,
      expires_at: number,
      expires_on: { bsonType: "date" },
    },
  },
  login_attempts: {
    required: ["key", "count", "expires_at", "expires_on"],
    properties: {
      key: string,
      count: number,
      expires_at: number,
      expires_on: { bsonType: "date" },
    },
  },
  records: {
    required: ["id", "kind", "data", "created_at", "updated_at"],
    properties: { kind: string, data: { bsonType: "object" } },
  },
  departments: {
    required: ["id", "name", "code", "type", "classes", "subjects", "active"],
    properties: {
      name: string,
      code: string,
      type: { enum: ["Academic", "Office"] },
      classes: strings,
      subjects: strings,
      active: { enum: [0, 1] },
    },
  },
  payments: {
    required: ["id", "student_id", "amount", "method", "date", "voided"],
    properties: {
      student_id: string,
      amount: { ...number, minimum: 1, multipleOf: 1 },
      voided: { enum: [0, 1] },
    },
  },
  attendance: {
    required: ["id", "student_id", "date", "status"],
    properties: {
      student_id: string,
      date: string,
      status: { enum: ["Present", "Absent", "Late", "Excused"] },
    },
  },
  staff_attendance: {
    required: [
      "id",
      "user_id",
      "date",
      "checked_in_at",
      "checked_out_at",
      "name_at_check_in",
      "role_at_check_in",
      "department_id",
      "department_name",
      "principal_private",
    ],
    properties: {
      user_id: string,
      date: { ...string, pattern: "^20[0-9]{2}-[0-9]{2}-[0-9]{2}$" },
      checked_in_at: string,
      checked_out_at: { bsonType: ["string", "null"] },
      name_at_check_in: string,
      role_at_check_in: {
        enum: [
          "admin",
          "principal",
          "hod",
          "teacher",
          "clerk",
          "accountant",
          "librarian",
          "exam_officer",
        ],
      },
      department_id: string,
      department_name: string,
      principal_private: { bsonType: "bool" },
    },
  },
  service_requests: {
    required: ["id", "owner_id", "type", "status"],
    properties: {
      owner_id: string,
      type: string,
      status: {
        enum: [
          "Submitted",
          "In review",
          "Approved",
          "Rejected",
          "Fulfilled",
          "Withdrawn",
        ],
      },
    },
  },
  submissions: {
    required: ["id", "assignment_id", "student_id", "answer"],
    properties: {
      assignment_id: string,
      student_id: string,
      score: { bsonType: ["null", "int", "double", "long"], minimum: 0 },
    },
  },
  book_loans: {
    required: ["id", "book_id", "borrower_id", "issued_at", "due_date"],
    properties: { book_id: string, borrower_id: string },
  },
  allocations: {
    required: ["id", "kind", "resource_id", "student_id"],
    properties: {
      kind: { enum: ["hostel", "transport"] },
      resource_id: string,
      student_id: string,
    },
  },
  student_files: {
    required: [
      "id",
      "uploaded_by",
      "kind",
      "filename",
      "mime_type",
      "size",
      "object_key",
    ],
    properties: {
      size: { ...number, minimum: 1, maximum: 5242880 },
      filename: string,
      object_key: string,
    },
  },
  student_file_data: {
    required: ["id", "bytes"],
    properties: { bytes: { bsonType: "binData" } },
  },
  staff_profiles: {
    required: [
      "id",
      "employee_number",
      "profile",
      "revision",
      "registered_by",
      "created_at",
    ],
    properties: {
      employee_number: string,
      profile: { bsonType: "object" },
      revision: { ...number, minimum: 1 },
    },
  },
  staff_files: {
    required: [
      "id",
      "staff_id",
      "uploaded_by",
      "kind",
      "filename",
      "mime_type",
      "size",
    ],
    properties: {
      staff_id: { bsonType: ["string", "null"] },
      size: { ...number, minimum: 1, maximum: 5242880 },
      filename: string,
    },
  },
  staff_file_data: {
    required: ["id", "bytes"],
    properties: { bytes: { bsonType: "binData" } },
  },
  account_audit: {
    required: [
      "id",
      "actor_id",
      "target_id",
      "action",
      "details",
      "created_at",
    ],
    properties: { details: { bsonType: "object" } },
  },
  college_audit: {
    required: [
      "id",
      "actor_id",
      "target_id",
      "action",
      "details",
      "created_at",
    ],
    properties: { details: { bsonType: "object" } },
  },
};
const unique = (key: Document, extra: Document = {}): IndexDescription => ({
  key,
  unique: true,
  ...extra,
});
const indexes: Record<string, IndexDescription[]> = {
  work_items: [
    unique({ key: 1 }),
    { key: { kind: 1, studentId: 1 } },
    { key: { kind: 1, ownerId: 1 } },
    { key: { kind: 1, className: 1, status: 1 } },
    { key: { kind: 1, createdAt: -1 } },
  ],
  users: [
    unique({ email: 1 }),
    unique(
      { login_id: 1 },
      { partialFilterExpression: { login_id: { $type: "string" } } },
    ),
    unique(
      { student_id: 1 },
      { partialFilterExpression: { student_id: { $type: "string" } } },
    ),
    { key: { department_id: 1, status: 1 } },
  ],
  sessions: [
    unique({ token_hash: 1 }),
    { key: { user_id: 1 } },
    { key: { expires_on: 1 }, expireAfterSeconds: 0 },
  ],
  login_attempts: [
    unique({ key: 1 }),
    { key: { expires_on: 1 }, expireAfterSeconds: 0 },
  ],
  students: [unique({ roll: 1 }), { key: { class_name: 1 } }],
  records: [
    { key: { kind: 1, created_at: -1 } },
    { key: { kind: 1, "data.className": 1 } },
    { key: { kind: 1, "data.programmeId": 1 } },
    unique(
      { "data.studentId": 1, "data.examId": 1 },
      { name: "one_exam_result", partialFilterExpression: { kind: "marks" } },
    ),
  ],
  attendance: [unique({ student_id: 1, date: 1 })],
  staff_attendance: [
    unique({ user_id: 1, date: 1 }),
    { key: { date: 1, user_id: 1 } },
  ],
  departments: [unique({ code: 1 })],
  payments: [
    { key: { student_id: 1, voided: 1 } },
    unique(
      { request_id: 1 },
      {
        name: "one_payment_request",
        partialFilterExpression: { request_id: { $type: "string" } },
      },
    ),
    unique(
      { transaction_reference: 1 },
      {
        name: "one_payment_reference",
        partialFilterExpression: { transaction_reference: { $type: "string" } },
      },
    ),
  ],
  service_requests: [
    { key: { owner_id: 1, created_at: -1 } },
    unique(
      { owner_id: 1 },
      {
        name: "one_active_leaving",
        partialFilterExpression: {
          type: "College leaving",
          status: { $in: ["Submitted", "In review"] },
        },
      },
    ),
  ],
  submissions: [unique({ assignment_id: 1, student_id: 1 })],
  book_loans: [
    { key: { book_id: 1, returned_at: 1 } },
    unique(
      { book_id: 1, borrower_id: 1 },
      {
        name: "one_active_book_loan",
        partialFilterExpression: { returned_at: null },
      },
    ),
  ],
  allocations: [
    { key: { resource_id: 1, released_at: 1 } },
    unique(
      { student_id: 1, kind: 1 },
      {
        name: "one_active_allocation",
        partialFilterExpression: { released_at: null },
      },
    ),
  ],
  student_files: [
    unique({ object_key: 1 }),
    { key: { student_id: 1, uploaded_by: 1 } },
  ],
  staff_profiles: [
    unique({ employee_number: 1 }),
    { key: { registered_by: 1, created_at: -1 } },
  ],
  staff_files: [{ key: { staff_id: 1, uploaded_by: 1 } }],
  account_audit: [{ key: { created_at: -1 } }],
  college_audit: [{ key: { created_at: -1 } }],
};
/** Schema/index setup only; import can run before the initial catalogue is seeded. */
export async function assertNoIncompleteRestore(db: Db) {
  const collections = await db
    .listCollections({}, { nameOnly: true })
    .toArray();
  if (
    collections.some((collection) => collection.name === "_restore_in_progress")
  )
    throw new Error(
      "This database contains an incomplete restore. Use the original database or complete a verified restore into a new database.",
    );
}

export async function initializeDatabase(target?: Db) {
  const db = target || (await mongo());
  // Only the restore command may initialize its guarded, isolated destination.
  if (!target) await assertNoIncompleteRestore(db);
  const hello = await db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw new Error(
      "Transactions require Atlas or a MongoDB replica set; a standalone server is not supported.",
    );
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (c) => c.name,
    ),
  );
  for (const name of collections) {
    const d = definitions[name];
    const validator = {
      $jsonSchema: {
        bsonType: "object",
        required: d.required,
        properties: { id: string, ...d.properties },
      },
    };
    if (!existing.has(name)) await db.createCollection(name, { validator });
    else
      await db.command({
        collMod: name,
        validator,
        validationLevel: "strict",
        validationAction: "error",
      });
    const specs = [
      ...(["sessions", "login_attempts"].includes(name)
        ? []
        : [unique({ id: 1 })]),
      ...(indexes[name] || []),
    ];
    await db.collection(name).createIndexes(specs);
  }
  await db.collection("system").createIndex({ key: 1 }, { unique: true });
  await db
    .collection("system")
    .updateOne(
      { key: "college-write-gate" },
      { $setOnInsert: { key: "college-write-gate", revision: 0 } },
      { upsert: true },
    );
  await db
    .collection("system")
    .updateOne(
      { key: "staff-attendance-schema" },
      { $set: { version: 1 } },
      { upsert: true },
    );
  await db
    .collection("system")
    .updateOne(
      { key: "staff-registration-schema" },
      { $set: { version: 1 } },
      { upsert: true },
    );
}
