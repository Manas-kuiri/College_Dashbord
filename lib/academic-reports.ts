import type { SchoolData } from "./types";

export const unknownSemester = "Unassigned semester (legacy record)";

export function attendanceReportRows(
  data: SchoolData,
  from: string,
  to: string,
  batch = "",
) {
  return data.students.flatMap((student) => {
    const entries = data.attendance.filter(
      (entry) =>
        entry.student_id === student.id &&
        entry.date >= from &&
        entry.date <= to,
    );
    const batches = new Set(
      entries.map((entry) => entry.class_name || unknownSemester),
    );
    // Still show a student's current batch with zero records; never move their old records into it.
    batches.add(student.class_name);
    return [...batches]
      .filter((name) => !batch || name === batch)
      .map((name) => {
        const marks = entries.filter(
          (entry) => (entry.class_name || unknownSemester) === name,
        );
        const present = marks.filter((entry) =>
          ["Present", "Late"].includes(entry.status),
        ).length;
        return {
          Student: student.name,
          Batch: name,
          Present: present,
          Absent: marks.filter((entry) => entry.status === "Absent").length,
          Excused: marks.filter((entry) => entry.status === "Excused").length,
          "Recorded days": marks.length,
          Attendance: marks.length
            ? Math.round((present / marks.length) * 100) + "%"
            : "—",
        };
      });
  });
}

export function resultReportRows(data: SchoolData, batch = "") {
  return data.records
    .filter((record) => record.kind === "marks")
    .map((record) => {
      const student = data.students.find((s) => s.id === record.data.studentId);
      const exam = data.records.find(
        (r) => r.kind === "exams" && r.id === record.data.examId,
      );
      const maximum = Number(record.data.maxMarks ?? exam?.data.maxMarks);
      const marks = Number(record.data.marks);
      const valid =
        Number.isFinite(marks) &&
        Number.isFinite(maximum) &&
        maximum > 0 &&
        marks >= 0 &&
        marks <= maximum;
      return {
        Student: student?.name || "Unknown",
        Batch: String(
          record.data.className || exam?.data.className || unknownSemester,
        ),
        Exam: String(exam?.data.name || "Missing exam — review required"),
        Subject: String(record.data.subject || exam?.data.subject || "—"),
        Marks: marks,
        Maximum: Number.isFinite(maximum) ? maximum : "—",
        Percentage: valid
          ? Math.round((marks / maximum) * 100) + "%"
          : "Needs review",
        Remark: String(record.data.remark || "—"),
      };
    })
    .filter((row) => !batch || row.Batch === batch);
}
