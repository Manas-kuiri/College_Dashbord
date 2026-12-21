import { paymentNet } from "@/lib/utils";
import { recordEnrollment } from "./work/enrollment";
import { assertActiveBatch, classOptions } from "./catalog";
import { attachAdmissionFiles, validateAdmission } from "./admissions";
import { validateCollegeRecord } from "./college-records";
import { authorizeMutation, visibleRecords } from "./access";
import { academicRoles, isCollegeAdmin } from "@/lib/access";
import { database, audit } from "@/backend/db";
import { modules } from "@/lib/config";
import type { User } from "@/lib/types";
import { ApiError, hashPassword } from "./security";
import { generateStudentPassword } from "./student-credentials";
import { validateCampusRecord } from "./campus-records";
import { today } from "@/lib/utils";
import { collectPayment, voidPayment } from "./payments";
const text = (v: unknown, max = 200) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
const requireText = (v: unknown, label: string, max = 200) => {
  const s = text(v, max);
  if (!s) throw new ApiError(`${label} is required.`);
  return s;
};
const number = (v: unknown, min = 0, max = 10000000) => {
  const n = Number(v);
  if (v === "" || v == null || !Number.isFinite(n) || n < min || n > max)
    throw new ApiError(`Enter a valid number between ${min} and ${max}.`);
  return n;
};
const date = (v: unknown) => {
  const s = text(v);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    Number.isNaN(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    throw new ApiError("Enter a valid date.");
  return s;
};
const email = (v: unknown) => {
  const s = requireText(v, "Email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    throw new ApiError("Enter a valid email.");
  return s;
};
export async function loadSchool(user: User) {
  const db = database(),
    isStudent = user.role === "student",
    isAcademic = academicRoles.includes(user.role),
    academicOffice = ["exam_officer", "librarian"].includes(user.role);
  const scope = isStudent
    ? { id: user.studentId || "" }
    : isAcademic
      ? { class_name: { $in: user.assignedClasses } }
      : {};
  const students = await db.find("students", scope, {
    sort: { created_at: -1 },
  });
  const ids = students.map((s) => s.id);
  const accounts = await db.find(
    "users",
    { student_id: { $in: ids } },
    { projection: { student_id: 1, login_id: 1 } },
  );
  const rawPayments = await db.find(
    "payments",
    { student_id: { $in: ids } },
    { sort: { date: -1, _id: -1 } },
  );
  for (const student of students) {
    student.login_id =
      accounts.find((u) => u.student_id === student.id)?.login_id || null;
    student.paid = rawPayments
      .filter((p) => p.student_id === student.id && !p.voided)
      .reduce((sum, p) => sum + paymentNet(p), 0);
  }
  const studentFiles = ["admin", "principal", "clerk", "student"].includes(
    user.role,
  )
    ? await db.find(
        "student_files",
        { student_id: { $in: ids } },
        {
          projection: {
            id: 1,
            student_id: 1,
            kind: 1,
            filename: 1,
            mime_type: 1,
            size: 1,
          },
        },
      )
    : [];
  const paymentResult =
    isAcademic || academicOffice
      ? []
      : rawPayments
          .filter((p) => !(isStudent || user.role === "clerk") || !p.voided)
          .map((p) => ({
            ...p,
            student_name: students.find((s) => s.id === p.student_id)?.name,
          }));
  const recordResult = await db.find(
    "records",
    {},
    { sort: { created_at: -1 } },
  );
  const attendanceResult = ["accountant", "librarian"].includes(user.role)
    ? []
    : await db.find(
        "attendance",
        { student_id: { $in: ids } },
        { sort: { date: -1 } },
      );
  const teamResult =
    user.role === "hod"
      ? await db.find(
          "users",
          {
            department_id: user.departmentId,
            status: "approved",
            role: { $in: ["teacher", "hod"] },
          },
          {
            sort: { name: 1 },
            projection: { id: 1, name: 1, email: 1, role: 1 },
          },
        )
      : [];
  const records = recordResult.map((r) => ({
    ...r,
    data: JSON.parse(r.data),
  }));
  const ownBatch = isStudent ? students[0]?.class_name : undefined;
  const ownProgrammes = new Set(
    records
      .filter((r) => r.kind === "cohorts" && r.data.name === ownBatch)
      .map((r) => r.data.programmeId),
  );
  const departmentRows = (
    await db.find("departments", isAcademic ? { id: user.departmentId } : {}, {
      projection: {
        id: 1,
        name: 1,
        code: 1,
        type: 1,
        classes: 1,
        subjects: 1,
        active: 1,
      },
    })
  ).map((d) => ({
    ...d,
    classes: JSON.parse(d.classes),
    subjects: JSON.parse(d.subjects),
    active: !!d.active,
  }));
  const departmentCandidates = new Set([
    ...records
      .filter(
        (r) =>
          r.kind === "programmes" &&
          ownProgrammes.has(r.id) &&
          r.data.departmentId,
      )
      .map((r) => String(r.data.departmentId)),
    ...departmentRows
      .filter((d) => d.type === "Academic" && d.classes.includes(ownBatch))
      .map((d) => d.id),
  ]);
  const ownDepartmentIds =
    departmentCandidates.size === 1 ? [...departmentCandidates] : [];
  const ownSubjects = new Set(
    records
      .filter((r) => r.data.className === ownBatch && r.data.subject)
      .map((r) => r.data.subject),
  );
  const ownFacultyIds = records
    .filter((r) => r.data.className === ownBatch && r.data.teacherId)
    .map((r) => String(r.data.teacherId));
  return {
    departments: isStudent
      ? departmentRows
          .filter((d) => ownDepartmentIds.includes(d.id))
          .map((d) => ({
            ...d,
            classes: [ownBatch],
            subjects: d.subjects.filter((subject: string) =>
              ownSubjects.has(subject),
            ),
          }))
      : departmentRows,
    classOptions: isAcademic
      ? user.assignedClasses
      : isStudent
        ? students.map((s) => s.class_name)
        : await classOptions(),
    faculty: await db.find(
      "users",
      {
        role: { $in: ["teacher", "hod"] },
        status: "approved",
        ...(isAcademic
          ? { department_id: user.departmentId }
          : isStudent
            ? {
                department_id: { $in: ownDepartmentIds },
                id: { $in: ownFacultyIds },
              }
            : {}),
      },
      { sort: { name: 1 }, projection: { id: 1, name: 1 } },
    ),
    students: students.map((s) =>
      isAcademic || academicOffice
        ? {
            id: s.id,
            name: s.name,
            class_name: s.class_name,
            roll: s.roll,
            status: s.status,
            created_at: s.created_at,
          }
        : user.role === "accountant"
          ? {
              ...s,
              profile: undefined,
              guardian: "",
              phone: "",
              email: "",
              login_id: null,
            }
          : {
              ...s,
              profile: JSON.parse(s.profile),
              files: studentFiles.filter((f) => f.student_id === s.id),
            },
    ),
    payments: paymentResult,
    records: visibleRecords(user, records, students, ownDepartmentIds).filter(
      (r) =>
        !isStudent ||
        !r.data.departmentId ||
        ownDepartmentIds.includes(String(r.data.departmentId)),
    ),
    attendance: attendanceResult.filter(
      (entry) =>
        !(isStudent || isAcademic) ||
        !entry.class_name ||
        students.some(
          (student) =>
            student.id === entry.student_id &&
            student.class_name === entry.class_name,
        ),
    ),
    team: teamResult,
  };
}
export async function mutateSchool(user: User, body: Record<string, any>) {
  await authorizeMutation(user, body);
  const db = database(),
    now = new Date().toISOString();
  const { action } = body;
  if (action === "student") {
    const d = body.data || {};
    const id = body.id ? text(body.id) : crypto.randomUUID();
    const name = requireText(d.name, "Student name"),
      className = requireText(d.className, "Semester batch");
    if (!(await classOptions()).includes(className))
      throw new ApiError("Choose a valid semester batch.");
    const previous = body.id
      ? await db.first<{ class_name: string; profile: string; status: string }>(
          "students",
          { id: id },
          { projection: { class_name: 1, profile: 1, status: 1 } },
        )
      : null;
    if (previous?.class_name !== className) await assertActiveBatch(className);
    const roll = requireText(d.roll, "Admission number"),
      guardian = requireText(d.guardian, "Guardian name"),
      phone = text(d.phone),
      mail = email(d.email),
      fee = Math.round(number(d.totalFee) * 100);
    const status = body.id ? requireText(d.status, "Status") : "Active";
    if (!["Active", "Passed out", "Left college"].includes(status))
      throw new ApiError("Invalid status.");
    if ((status === "Left college") !== (previous?.status === "Left college"))
      throw new ApiError(
        "College removal is managed through the leaving application workflow.",
        403,
      );
    const profile = await validateAdmission(
      d.profile,
      previous ? JSON.parse(previous.profile) : undefined,
      user,
      id,
      !body.id,
      phone,
    );
    const profileJSON = profile
      ? JSON.stringify(profile)
      : previous?.profile || "{}";
    if (
      await db.first(
        "students",
        { roll: roll, id: { $ne: id } },
        { projection: { id: 1 } },
      )
    )
      throw new ApiError("That admission number is already in use.");
    const existingAccount = await db.first("users", {
      email: mail,
      student_id: { $ne: id },
    });
    if (
      existingAccount &&
      (body.id ||
        existingAccount.role !== "student" ||
        existingAccount.student_id)
    )
      throw new ApiError("That email is already in use.");
    if (body.id) {
      if (!(await db.first("students", { id: id }, { projection: { id: 1 } })))
        throw new ApiError("Student not found.", 404);
      const paid = {
        n: await db.sum("payments", "amount", { student_id: id, voided: 0 }),
      };
      if (fee < (paid?.n || 0))
        throw new ApiError(
          "Total fees cannot be lower than fees already collected.",
        );
      await db.update(
        "students",
        { id },
        {
          name,
          class_name: className,
          roll,
          guardian,
          phone,
          email: mail,
          total_fee: fee,
          status,
          profile: profileJSON,
        },
      );
      const linkedAccount = await db.first<{ login_id: string | null }>(
        "users",
        { student_id: id },
        { projection: { login_id: 1 } },
      );
      await db.update(
        "users",
        { student_id: id },
        {
          name,
          email: mail,
          // Preserve previously issued IDs; email-based IDs follow email edits.
          ...(!linkedAccount?.login_id || linkedAccount.login_id.includes("@")
            ? { login_id: mail }
            : {}),
        },
      );
      if (profile) await attachAdmissionFiles(profile, id);
      if (previous?.class_name !== className) {
        if (previous)
          await recordEnrollment(
            user,
            id,
            previous.class_name,
            "Previous batch recorded at transfer",
          );
        await recordEnrollment(user, id, className, "Office record change");
      }
    } else {
      const accountId = existingAccount?.id || crypto.randomUUID();
      const loginId = mail;
      // Fresh credentials for every new admission, including unlinked legacy applicants.
      // Never accept client-supplied IDs, passwords, approval or role assignments.
      const password = generateStudentPassword(
        name,
        profile?.details.dob || "",
      );
      const passwordHash = await hashPassword(password);
      const status = "approved";
      await db.insert("students", {
        id,
        name,
        class_name: className,
        roll,
        guardian,
        phone,
        email: mail,
        total_fee: fee,
        status: "Active",
        created_at: now,
        profile: profileJSON,
      });
      if (profile) await attachAdmissionFiles(profile, id);
      if (existingAccount) {
        await db.update(
          "users",
          { id: accountId, student_id: null, role: "student" },
          {
            student_id: id,
            name,
            status,
            login_id: loginId,
            password_hash: passwordHash,
            must_change_password: true,
            temporary_password_expires_at: Date.now() + 7 * 86400000,
            reviewed_by: user.id,
            reviewed_at: now,
            review_note: "Office admission activated",
          },
        );
        await db.remove("sessions", { user_id: accountId });
      } else {
        await db.insert("users", {
          id: accountId,
          name,
          email: mail,
          password_hash: passwordHash,
          must_change_password: true,
          temporary_password_expires_at: Date.now() + 7 * 86400000,
          role: "student",
          student_id: id,
          status,
          created_at: now,
          login_id: loginId,
          reviewed_by: user.id,
          reviewed_at: now,
        });
      }
      await recordEnrollment(user, id, className, "Office admission");
      await audit("account_audit", user.id, accountId, "student-admitted", {
        status,
        studentId: id,
      });
      return {
        ok: true,
        credentials: {
          loginId,
          password,
          studentName: name,
          admissionNumber: roll,
          status,
        },
      };
    }
    return { ok: true };
  }
  if (action === "collect") return collectPayment(user, body);
  if (action === "void-payment") return voidPayment(user, body);
  if (action === "attendance") {
    const day = date(body.date),
      entries = body.entries;
    if (!Array.isArray(entries) || !entries.length || entries.length > 500)
      throw new ApiError("Select between 1 and 500 students.");
    if (day > today())
      throw new ApiError("Attendance cannot be marked for a future date.");
    if (
      new Set(entries.map((entry) => entry.studentId)).size !== entries.length
    )
      throw new ApiError(
        "Each student may appear only once in an attendance submission.",
      );
    const allowed = await db.find<{ id: string; class_name: string }>(
      "students",
      { status: "Active" },
      { projection: { id: 1, class_name: 1 } },
    );
    const ids = new Set(allowed.map((s) => s.id));
    for (const e of entries) {
      if (
        !ids.has(e.studentId) ||
        !["Present", "Absent", "Late", "Excused"].includes(e.status)
      )
        throw new ApiError("Invalid attendance entry.");
      const batch = allowed.find(
        (student) => student.id === e.studentId,
      )!.class_name;
      const previous = await db.first("attendance", {
        id: e.studentId + "|" + day,
      });
      if (previous?.class_name && previous.class_name !== batch)
        throw new ApiError(
          "This attendance belongs to a previous semester batch and cannot be overwritten from the student's current batch.",
          403,
        );
      await db.upsert(
        "attendance",
        { id: e.studentId + "|" + day },
        {
          status: e.status,
          class_name: batch,
          updated_by: user.id,
          updated_by_name: user.name,
          updated_at: now,
        },
        { id: e.studentId + "|" + day, student_id: e.studentId, date: day },
      );
    }
    await audit("college_audit", user.id, day, "attendance-updated", {
      entries,
    });
    return { ok: true };
  }
  if (action === "promote") {
    await assertActiveBatch(body.className);
    if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 500)
      throw new ApiError("Select students to promote.");
    const ids = [...new Set<string>(body.ids.map((id: unknown) => text(id)))];
    const rows = await db.find(
      "students",
      { status: "Active", id: { $in: ids } },
      { projection: { id: 1, class_name: 1 } },
    );
    if (
      rows.length !== ids.length ||
      (body.fromClassName &&
        rows.some((s) => s.class_name !== body.fromClassName))
    )
      throw new ApiError(
        "The selected students or their current batch have changed. Refresh and select them again.",
        409,
      );
    if (rows.some((s) => s.class_name === body.className))
      throw new ApiError("Choose a different destination semester batch.");
    for (const s of rows) {
      await recordEnrollment(
        user,
        s.id,
        s.class_name,
        "Previous batch recorded at promotion",
      );
      await recordEnrollment(
        user,
        s.id,
        body.className,
        "Principal batch promotion",
      );
    }
    await db.update(
      "students",
      { id: { $in: ids }, status: "Active" },
      { class_name: body.className },
    );
    await audit(
      "college_audit",
      user.id,
      String(body.className),
      "semester-batch-transfer",
      { students: rows, to: body.className },
    );
    return { ok: true };
  }
  if (action === "reset-student-password") {
    const password = String(body.password || "");
    if (password.length < 12 || password.length > 128)
      throw new ApiError("Use 12–128 characters.");
    const account = await db.first<{ id: string }>(
      "users",
      { student_id: text(body.studentId), role: "student" },
      { projection: { id: 1 } },
    );
    if (!account) throw new ApiError("Student account not found.");
    await db.update(
      "users",
      { id: account.id },
      {
        password_hash: await hashPassword(password),
        must_change_password: true,
        temporary_password_expires_at: Date.now() + 7 * 86400000,
      },
    );
    await db.remove("sessions", { user_id: account.id });
    await audit("account_audit", user.id, account.id, "student-password-reset");
    return { ok: true };
  }
  if (action === "settings") {
    const d = {
      name: requireText(body.data?.name, "College name"),
      session: requireText(body.data?.session, "Academic session"),
      phone: text(body.data?.phone),
      address: text(body.data?.address, 1000),
    };
    await db.remove("records", { kind: "settings" });
    await db.insert("records", {
      id: "school-settings",
      kind: "settings",
      data: d,
      created_at: now,
      updated_at: now,
    });
    return { ok: true };
  }
  if (action === "record" || action === "delete-record") {
    const kind = text(body.kind),
      config = modules[kind];
    if (!config) throw new ApiError("Unknown record type.");
    let id = body.id ? text(body.id) : crypto.randomUUID();
    if (
      body.id &&
      !(await db.first(
        "records",
        { id: id, kind: kind },
        { projection: { id: 1 } },
      ))
    )
      throw new ApiError("Record not found.", 404);
    if (action === "delete-record") {
      if (!body.id) throw new ApiError("Missing record.");
      const previousRecord =
        kind === "marks" ? await db.first("records", { id, kind }) : null;
      if (
        kind === "exams" &&
        (await db.first(
          "records",
          { kind: "marks", "data.examId": id },
          { projection: { id: 1 } },
        ))
      )
        throw new ApiError(
          "Remove the exam results before deleting this exam.",
        );
      if (
        kind === "staff" &&
        (await db.first(
          "records",
          { kind: "salaries", "data.staffId": id },
          { projection: { id: 1 } },
        ))
      )
        throw new ApiError(
          "This staff member has salary history. Set their status to Inactive instead.",
        );
      await validateCollegeRecord(kind, id, {}, true);
      await db.remove("records", { id, kind });
      if (previousRecord)
        await audit("college_audit", user.id, id, "marks-deleted", {
          before: JSON.parse(previousRecord.data),
        });
      if (["events", "daily-progress"].includes(kind))
        await audit("college_audit", user.id, id, kind + "-deleted", {});
      return { ok: true };
    }
    const data: Record<string, string | number> = {};
    for (const field of config.fields) {
      const value = body.data?.[field.key];
      if (!field.required && (value === "" || value == null)) {
        data[field.key] = "";
        continue;
      }
      if (field.type === "number")
        data[field.key] = number(value, field.min ?? 0, field.max ?? 10000000);
      else if (field.type === "date") data[field.key] = date(value);
      else if (field.type === "email") data[field.key] = email(value);
      else {
        data[field.key] = requireText(
          value,
          field.label,
          field.type === "textarea" ? 5000 : 200,
        );
        if (
          field.key !== "className" &&
          field.options?.length &&
          !field.options.includes(String(data[field.key]))
        )
          throw new ApiError(`Choose a valid ${field.label.toLowerCase()}.`);
      }
    }
    await validateCampusRecord(user, kind, id, data);
    await validateCollegeRecord(kind, id, data);
    if (kind === "marks") {
      const student = await db.first<{ class_name: string }>(
        "students",
        { id: data.studentId },
        { projection: { class_name: 1 } },
      );
      const exam = await db.first<{ data: string }>(
        "records",
        { kind: "exams", id: data.examId },
        { projection: { data: 1 } },
      );
      if (!student || !exam)
        throw new ApiError("Select an existing student and exam.");
      const assessment = JSON.parse(exam.data);
      if (student.class_name !== assessment.className)
        throw new ApiError("This exam belongs to a different class.");
      if (Number(data.marks) > Number(assessment.maxMarks))
        throw new ApiError("Marks cannot exceed the maximum marks.");
      const duplicate = await db.first(
        "records",
        {
          kind: "marks",
          "data.studentId": data.studentId,
          "data.examId": data.examId,
          id: { $ne: id },
        },
        { projection: { id: 1 } },
      );
      if (duplicate)
        throw new ApiError(
          "A result already exists. Edit that result instead.",
        );
      data.className = assessment.className;
      data.subject = assessment.subject;
      data.maxMarks = assessment.maxMarks;
    }
    if (kind === "salaries") {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(data.month)))
        throw new ApiError("Use YYYY-MM for the salary month.");
      if (
        !(await db.first(
          "records",
          { kind: "staff", id: data.staffId },
          { projection: { id: 1 } },
        ))
      )
        throw new ApiError("Select an existing staff member.");
    }
    const previousResult =
      kind === "marks" ? await db.first("records", { id, kind }) : null;
    await db.upsert(
      "records",
      { id },
      { data, updated_at: now },
      { id, kind, created_at: now },
    );
    if (kind === "marks")
      await audit("college_audit", user.id, id, "marks-saved", {
        before: previousResult ? JSON.parse(previousResult.data) : null,
        after: data,
      });
    if (["events", "daily-progress"].includes(kind))
      await audit("college_audit", user.id, id, kind + "-saved", {
        date: data.date,
        departmentId: data.departmentId,
        studentId: data.studentId || "",
        status: data.status,
      });
    if (kind === "cohorts") {
      const programme = await db.first("records", {
        id: data.programmeId,
        kind: "programmes",
      });
      const departmentId = programme
        ? JSON.parse(programme.data).departmentId
        : null;
      const dept = departmentId
        ? await db.first("departments", { id: departmentId })
        : null;
      if (dept)
        await db.update(
          "departments",
          { id: dept.id },
          { classes: [...new Set([...JSON.parse(dept.classes), data.name])] },
        );
    }
    return { ok: true };
  }
  throw new ApiError("Unknown action.");
}
