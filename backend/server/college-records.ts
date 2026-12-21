import { database } from "@/backend/db";
import { ApiError, scopedPublicUser, userWithDepartment } from "./security";
import { classOptions, recordById, departmentBatchScope } from "./catalog";
import { isSchoolClass } from "@/lib/college-catalog";
import { academicScope } from "./access";
export async function validateCollegeRecord(
  kind: string,
  id: string,
  data: Record<string, any>,
  deleting = false,
) {
  const db = database();
  if (["books", "inventory"].includes(kind)) {
    const filter =
      kind === "books"
        ? { kind: "book-copy", bookId: id }
        : { kind: "asset-unit", assetId: id };
    const units = await db.find("work_items", filter);
    if (deleting && units.length)
      throw new ApiError(
        "Physical units have linked history. Retire the units and retain the catalogue record.",
      );
    if (
      !deleting &&
      units.filter((r) => r.status !== "Retired").length >
        Number(kind === "books" ? data.copies : data.quantity)
    )
      throw new ApiError(
        "Quantity cannot be below the registered physical units. Retire missing or withdrawn units first.",
      );
  }
  if (kind === "subjects") {
    if (
      !deleting &&
      (await db.first(
        "records",
        { kind: "subjects", "data.name": data.name, id: { $ne: id } },
        { projection: { id: 1 }, collation: { locale: "en", strength: 2 } },
      ))
    )
      throw new ApiError("That subject name is already in use.");
    const old = await db.first<{ data: string }>(
      "records",
      { id: id, kind: "subjects" },
      { projection: { data: 1 } },
    );
    if (old) {
      const name = JSON.parse(old.data).name;
      if (deleting || data.name !== name) {
        const used =
          (await db.first("records", { "data.subject": name })) ||
          (await db.first("departments", { subjects: name }));
        if (used)
          throw new ApiError(
            "This subject is assigned to a department or academic record. Its name must remain unchanged and it cannot be deleted.",
          );
      }
    }
  }
  if (deleting) {
    const references: Record<string, [string, Record<string, unknown>]> = {
      programmes: ["records", { kind: "cohorts", "data.programmeId": id }],
      books: ["book_loans", { book_id: id }],
      assignments: ["submissions", { assignment_id: id }],
      hostel: ["allocations", { resource_id: id }],
      transport: ["allocations", { resource_id: id }],
      scholarships: ["service_requests", { reference_id: id }],
      placements: ["service_requests", { reference_id: id }],
    };
    if (
      references[kind] &&
      (await db.first(references[kind][0], references[kind][1]))
    )
      throw new ApiError(
        "This record has linked history and cannot be deleted.",
      );
    if (kind === "cohorts") {
      const row = await recordById(id, "cohorts");
      const used =
        (await db.first("students", { class_name: row.name })) ||
        (await db.first("records", { "data.className": row.name })) ||
        (await db.first("work_items", { className: row.name })) ||
        (await db.first("departments", { classes: row.name }));
      if (used)
        throw new ApiError("This batch is in use. Set it to Inactive instead.");
    }
    return;
  }
  if (data.className && !(await classOptions()).includes(data.className))
    throw new ApiError("Create or select an existing semester batch.");
  if (["mapping", "exams", "timetable", "assignments"].includes(kind)) {
    if (
      !(await db.first(
        "records",
        { kind: "subjects", "data.name": data.subject },
        { projection: { id: 1 } },
      ))
    )
      throw new ApiError("Choose a subject from the college subject list.");
  }
  if (kind === "exams") {
    const previous = await db.first("records", { id, kind });
    if (
      previous &&
      (await db.first("records", { kind: "marks", "data.examId": id }))
    ) {
      const old = JSON.parse(previous.data);
      if (
        ["className", "subject", "maxMarks"].some(
          (key) => String(old[key]) !== String(data[key]),
        )
      )
        throw new ApiError(
          "This exam already has results. Its semester batch, subject and maximum marks are locked. Create a separate exam for a different assessment.",
          409,
        );
    }
  }
  if (
    [
      "programmes",
      "books",
      "hostel",
      "transport",
      "inventory",
      "cohorts",
      "assignments",
    ].includes(kind)
  ) {
    for (const key of [
      "semesters",
      "semester",
      "copies",
      "capacity",
      "quantity",
      "maxScore",
    ]) {
      if (data[key] !== undefined && !Number.isInteger(Number(data[key])))
        throw new ApiError(`${key} must be a whole number.`);
    }
  }
  if (["programmes", "books", "inventory"].includes(kind)) {
    const key = kind === "books" ? "isbn" : "code";
    if (
      await db.first(
        "records",
        { kind, ["data." + key]: data[key], id: { $ne: id } },
        { collation: { locale: "en", strength: 2 } },
      )
    )
      throw new ApiError("That code is already in use.");
  }
  if (kind === "cohorts") {
    if (isSchoolClass(data.name))
      throw new ApiError(
        "Use a college programme, semester and year for the batch name. School classes are not supported.",
      );
    const p = await recordById(data.programmeId, "programmes");
    if (p.status !== "Active" || Number(data.semester) > Number(p.semesters))
      throw new ApiError(
        "Choose an active programme and a semester within its duration.",
      );
    if (
      await db.first(
        "records",
        { kind: "cohorts", "data.name": data.name, id: { $ne: id } },
        { projection: { id: 1 }, collation: { locale: "en", strength: 2 } },
      )
    )
      throw new ApiError(
        "Use a unique batch name including the programme, semester and year.",
      );
    const old = await db.first<{ data: string }>(
      "records",
      { id: id, kind: "cohorts" },
      { projection: { data: 1 } },
    );
    if (old) {
      const d = JSON.parse(old.data);
      if (
        d.name !== data.name ||
        d.programmeId !== data.programmeId ||
        Number(d.semester) !== Number(data.semester)
      )
        throw new ApiError(
          "Batch name, programme and semester cannot change after creation. Create a new batch and use semester progression.",
        );
    }
  }
  if (kind === "programmes") {
    if (data.departmentId) {
      const department = await db.first(
        "departments",
        { id: data.departmentId, type: "Academic", active: 1 },
        { projection: { id: 1 } },
      );
      if (!department)
        throw new ApiError("Choose an active academic department.");
      const batches = await db.find("records", {
        kind: "cohorts",
        "data.programmeId": id,
      });
      const names = batches.map((b) => JSON.parse(b.data).name);
      const permitted = await departmentBatchScope(data.departmentId, names);
      if (names.some((name) => !permitted.includes(name)))
        throw new ApiError(
          "This programme has batches assigned to another department. Resolve the batch assignments before changing its department.",
        );
    }
    const previous = await db.first<{ data: string }>(
      "records",
      { id: id, kind: "programmes" },
      { projection: { data: 1 } },
    );
    if (
      previous &&
      JSON.parse(previous.data).departmentId &&
      JSON.parse(previous.data).departmentId !== data.departmentId
    )
      throw new ApiError(
        "A department-owned programme cannot be moved or unassigned. Create a new programme and transfer students explicitly.",
      );
    if (
      await db.first(
        "records",
        {
          kind: "cohorts",
          "data.programmeId": id,
          "data.semester": { $gt: data.semesters },
        },
        { projection: { id: 1 } },
      )
    )
      throw new ApiError(
        "The programme duration cannot be lower than an existing batch semester.",
      );
  }
  if (kind === "timetable") {
    if (
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.start) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.end) ||
      data.end <= data.start
    )
      throw new ApiError(
        "Use valid start/end times and finish after the start.",
      );
    const candidate = await userWithDepartment(String(data.teacherId), true);
    const teacher =
      candidate &&
      ["teacher", "hod"].includes(candidate.role) &&
      candidate.department_active &&
      candidate.department_type === "Academic"
        ? candidate
        : null;
    if (!teacher || !academicScope(await scopedPublicUser(teacher), data))
      throw new ApiError(
        "Choose approved faculty assigned to this batch and subject.",
      );
    if (
      await db.first(
        "records",
        {
          kind: "timetable",
          id: { $ne: id },
          "data.day": data.day,
          "data.start": { $lt: data.end },
          "data.end": { $gt: data.start },
          $or: [
            { "data.className": data.className },
            { "data.teacherId": data.teacherId },
            { "data.room": data.room },
          ],
        },
        { collation: { locale: "en", strength: 2 } },
      )
    )
      throw new ApiError(
        "This time overlaps an existing batch, faculty or room booking.",
      );
  }
  if (kind === "assignments") {
    const record = await db.first("records", { id });
    const rows = await db.find("submissions", { assignment_id: id });
    const old = record
      ? {
          data: record.data,
          submissions: rows.length,
          max_score: Math.max(0, ...rows.map((r) => r.score || 0)),
        }
      : null;
    if (old?.submissions) {
      const d = JSON.parse(old.data);
      if (d.className !== data.className || d.subject !== data.subject)
        throw new ApiError(
          "An assignment with submissions cannot move to another batch or subject.",
        );
      if (old.max_score > Number(data.maxScore))
        throw new ApiError(
          "Maximum score cannot be lower than a recorded grade.",
        );
    }
  }
  if (kind === "books" || ["hostel", "transport"].includes(kind)) {
    const count =
      kind === "books"
        ? {
            n: await db.count("book_loans", { book_id: id, returned_at: null }),
          }
        : {
            n: await db.count("allocations", {
              resource_id: id,
              released_at: null,
            }),
          };
    if (
      (count?.n || 0) > Number(kind === "books" ? data.copies : data.capacity)
    )
      throw new ApiError(
        "Capacity cannot be lower than the number currently issued or allocated.",
      );
  }
}
