import type { User } from "@/lib/types";
import { attendanceData } from "./attendance";
import {
  academic,
  ApiError,
  change,
  choice,
  create,
  date,
  db,
  filterAcademic,
  get,
  leaders,
  lead,
  list,
  now,
  number,
  requireRoles,
  rows,
  scope,
  student,
  text,
  type Row,
} from "./common";

export async function examsData(u: User) {
  const exams = await filterAcademic(u, await rows("assessment"));
  const ids = exams.map((e) => e.id);
  const applications = await rows(
    "exam-application",
    u.role === "student"
      ? { studentId: u.studentId }
      : { examId: { $in: ids } },
  );
  const marks = await rows(
    "exam-mark",
    u.role === "student"
      ? { studentId: u.studentId, status: "Published" }
      : { examId: { $in: ids } },
  );
  // Historical personal results remain available after semester promotion.
  return {
    items: exams,
    applications,
    marks,
    policies: await rows("exam-policy"),
  };
}
export async function examsAction(u: User, action: string, b: Row) {
  if (action === "save-exam-policy") {
    requireRoles(u, leaders);
    const bands = text(b.bands, "grade bands", 1000)
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [label, min, points, ...rest] = line.split(":");
        if (rest.length)
          throw new ApiError(
            "Use one Grade:minimum percentage:points per line.",
          );
        return {
          label: text(label, "grade", 15),
          min: number(min, "grade threshold", 0, 100),
          points: number(points, "grade points", 0, 10),
        };
      })
      .sort((a, b) => b.min - a.min);
    if (
      !bands.length ||
      bands.at(-1)!.min !== 0 ||
      new Set(bands.map((g) => g.min)).size !== bands.length ||
      new Set(bands.map((g) => g.label)).size !== bands.length
    )
      throw new ApiError(
        "Use unique grade labels and thresholds, with a final threshold of zero.",
      );
    return create(u, "exam-policy", {
      title: text(b.title, "policy name"),
      reference: text(b.reference, "approved regulation reference", 1000),
      passPercent: number(b.passPercent, "pass percentage", 0, 100),
      attendancePercent: number(
        b.attendancePercent,
        "attendance percentage",
        0,
        100,
      ),
      bands,
      status: "Active",
    });
  }
  if (action === "create-assessment") {
    requireRoles(u, [...leaders, "exam_officer", "hod"]);
    const className = text(b.className, "batch"),
      subject = text(b.subject, "subject");
    await scope(u, className, subject, true);
    const policy = await get(b.policyId, "exam-policy"),
      examDate = date(b.date),
      deadline = date(b.deadline);
    if (deadline > examDate)
      throw new ApiError(
        "Application deadline must not follow the examination date.",
      );
    return create(u, "assessment", {
      className,
      subject,
      title: text(b.title, "examination title"),
      date: examDate,
      deadline,
      maxScore: number(b.maxScore, "maximum marks", 1, 1000),
      credits: number(b.credits, "credits", 0, 40),
      policy: {
        id: policy.id,
        title: policy.title,
        reference: policy.reference,
        passPercent: policy.passPercent,
        attendancePercent: policy.attendancePercent,
        bands: policy.bands,
      },
      status: "Applications open",
    });
  }
  if (action === "apply-exam") {
    requireRoles(u, [...leaders, "clerk", "student", "exam_officer"]);
    const e = await get(b.id, "assessment"),
      s = await student(
        u,
        u.role === "student" ? u.studentId : b.studentId,
        true,
      );
    await scope(u, e.className);
    if (s.class_name !== e.className || e.status !== "Applications open")
      throw new ApiError(
        "This examination is not open for your current semester.",
      );
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    if (today > e.deadline)
      throw new ApiError("The examination application deadline has passed.");
    const own = await attendanceData({
      ...u,
      role: "student",
      studentId: s.id,
    });
    const attendance = own.summary.find((r) => r.subject === e.subject);
    const paid = await db.sum("payments", "amount", {
      student_id: s.id,
      voided: 0,
    });
    const eligible =
      attendance?.percentage !== null &&
      attendance?.percentage !== undefined &&
      attendance.percentage >= e.policy.attendancePercent &&
      paid >= s.total_fee;
    return create(
      u,
      "exam-application",
      {
        examId: e.id,
        studentId: s.id,
        name: s.name,
        roll: s.roll,
        className: e.className,
        subject: e.subject,
        title: e.title,
        date: e.date,
        ownerId: u.id,
        status: "Pending",
        eligibility: eligible
          ? "Meets configured checks"
          : "Manual review required",
        attendancePercent: attendance?.percentage ?? null,
        duePaise: Math.max(0, s.total_fee - paid),
      },
      `exam-application:${e.id}:${s.id}`,
    );
  }
  if (action === "review-exam-application") {
    requireRoles(u, [...leaders, "exam_officer"]);
    const a = await get(b.id, "exam-application");
    await scope(u, a.className, a.subject);
    if (a.status !== "Pending")
      throw new ApiError("Application already reviewed.", 409);
    const status = choice(b.status, ["Approved", "Rejected"]),
      note = text(b.reason, "eligibility review / override reason", 1500);
    let room = "",
      seat = "";
    if (status === "Approved") {
      room = text(b.room, "room", 80).toUpperCase();
      seat = text(b.seat, "seat number", 40).toUpperCase();
      if (
        await db.first("work_items", {
          kind: "exam-application",
          examId: a.examId,
          status: "Approved",
          room,
          seat,
        })
      )
        throw new ApiError("This seat is already assigned.", 409);
    }
    return change(u, a, b.version, {
      status,
      room,
      seat,
      response: note,
      reviewedBy: u.id,
      admitNumber:
        status === "Approved"
          ? "RC-ADMIT-" + a.id.slice(0, 8).toUpperCase()
          : "",
    });
  }
  if (action === "enter-exam-marks") {
    requireRoles(u, academic);
    const e = await get(b.id, "assessment");
    await scope(u, e.className, e.subject, true);
    if (e.status === "Published" || e.status === "Verified")
      throw new ApiError("Verified / published marks are locked.", 409);
    const s = await student(u, b.studentId),
      application = await db.first("work_items", {
        kind: "exam-application",
        examId: e.id,
        studentId: s.id,
        status: "Approved",
      });
    if (!application)
      throw new ApiError(
        "This student does not have an approved examination application.",
      );
    const score = number(b.score, "marks", 0, e.maxScore),
      percentage = Math.round((score / e.maxScore) * 10000) / 100,
      band = e.policy.bands.find((g: Row) => percentage >= g.min);
    const values = {
      studentId: s.id,
      name: s.name,
      roll: s.roll,
      examId: e.id,
      className: e.className,
      subject: e.subject,
      title: e.title,
      score,
      maxScore: e.maxScore,
      percentage,
      grade: band.label,
      points: band.points,
      credits: e.credits,
      passed: percentage >= e.policy.passPercent,
      status: "Draft",
      enteredBy: u.id,
    };
    const old = await db.first("work_items", {
      key: `exam-mark:${e.id}:${s.id}`,
    });
    const result = old
      ? await change(u, old, b.markVersion, values)
      : await create(u, "exam-mark", values, `exam-mark:${e.id}:${s.id}`);
    await change(u, e, b.version, { status: "Marking" });
    return result;
  }
  if (action === "verify-exam" || action === "publish-exam") {
    requireRoles(
      u,
      action === "verify-exam" ? [...leaders, "hod", "exam_officer"] : leaders,
    );
    const e = await get(b.id, "assessment");
    await scope(u, e.className, e.subject);
    const marks = await rows("exam-mark", { examId: e.id }),
      applications = await rows("exam-application", {
        examId: e.id,
        status: "Approved",
      });
    if (!marks.length || marks.length !== applications.length)
      throw new ApiError(
        "Enter marks for every admitted examination candidate first.",
      );
    if (action === "verify-exam") {
      if (e.status !== "Marking")
        throw new ApiError("Only completed marking can be verified.", 409);
      if (marks.some((m) => m.enteredBy === u.id))
        throw new ApiError(
          "A different authorized person must verify these marks.",
          403,
        );
      return change(u, e, b.version, {
        status: "Verified",
        verifiedBy: u.id,
        verificationNote: text(b.reason, "verification note", 1500),
      });
    }
    if (e.status !== "Verified")
      throw new ApiError("Verify marks before publication.", 409);
    for (const m of marks)
      await change(u, m, m.version, {
        status: "Published",
        publishedAt: now(),
      });
    return change(u, e, b.version, {
      status: "Published",
      publishedAt: now(),
      publicationNote: text(b.reason, "publication reference", 1000),
    });
  }
  if (action === "correct-result") {
    requireRoles(u, ["principal"]);
    const m = await get(b.id, "exam-mark"),
      e = await get(m.examId, "assessment");
    if (m.status !== "Published")
      throw new ApiError(
        "Only published results use this correction workflow.",
      );
    const score = number(b.score, "corrected marks", 0, m.maxScore),
      percentage = Math.round((score / m.maxScore) * 10000) / 100,
      band = e.policy.bands.find((g: Row) => percentage >= g.min);
    return change(u, m, b.version, {
      score,
      percentage,
      grade: band.label,
      points: band.points,
      passed: percentage >= e.policy.passPercent,
      correctionHistory: [
        ...(m.correctionHistory || []),
        {
          score: m.score,
          grade: m.grade,
          at: now(),
          by: u.id,
          reason: text(b.reason, "correction authorization", 1500),
        },
      ],
    });
  }
  throw new ApiError("Unknown examination action.");
}
