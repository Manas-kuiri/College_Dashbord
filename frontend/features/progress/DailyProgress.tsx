import { useState } from "react";
import { Badge, Empty, Panel } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import { attendanceSummary, calendarDays } from "@/lib/campus";
import { canWriteModule } from "@/lib/access";
import { niceDate, today } from "@/lib/utils";
import type { SchoolRecord } from "@/lib/types";
import type { CampusProps } from "@/features/campus/CalendarEntryForm";
import { ProgressForm } from "./ProgressForm";

export function DailyProgress(
  props: CampusProps & { navigate: (page: string) => void },
) {
  const { user, data } = props;
  const isStudent = user.role === "student",
    writable = canWriteModule(user.role, "daily-progress");
  const students = data.students.filter(
    (student) =>
      student.status === "Active" &&
      (!isStudent || student.id === user.studentId),
  );
  const batches = [...new Set(students.map((student) => student.class_name))];
  const [batch, setBatch] = useState(""),
    [studentId, setStudentId] = useState(""),
    [day, setDay] = useState(today());
  const [editor, setEditor] = useState<SchoolRecord | "new" | null>(null);
  const available = students.filter(
    (student) => !batch || student.class_name === batch,
  );
  const student =
    available.find((student) => student.id === studentId) || available[0];
  const month = day.slice(0, 7);
  const entries = data.attendance.filter(
    (entry) =>
      entry.student_id === student?.id &&
      entry.date.startsWith(month) &&
      (!entry.class_name || entry.class_name === student?.class_name),
  );
  const updates = data.records.filter(
    (record) =>
      record.kind === "daily-progress" &&
      record.data.studentId === student?.id &&
      record.data.className === student?.class_name,
  );
  const monthUpdates = updates.filter((record) =>
    String(record.data.date).startsWith(month),
  );
  const dayUpdates = updates
    .filter((record) => record.data.date === day)
    .sort((a, b) =>
      String(a.data.subject).localeCompare(String(b.data.subject)),
    );
  const stats = attendanceSummary(entries),
    attendance = entries.find((entry) => entry.date === day);
  const days = calendarDays(month)
    .filter((date) => date.startsWith(month) && date <= today())
    .reverse();
  return (
    <div className="campus-stack">
      <div className="campus-page-intro">
        <div>
          <p className="eyebrow">LEARNING, ONE DAY AT A TIME</p>
          <h2>
            {isStudent
              ? "My daily progress & attendance"
              : "Student daily progress"}
          </h2>
          <p>
            {isStudent
              ? "Your attendance, completed work and feedback for your current semester. Updates refresh automatically every minute."
              : "Review attendance and record individual feedback for your assigned students."}
          </p>
        </div>
        <div className="campus-actions">
          {writable && (
            <>
              <button
                className="btn secondary"
                onClick={() => props.navigate("attendance")}
              >
                Mark attendance
              </button>
              <button
                className="btn primary"
                disabled={!student}
                onClick={() => setEditor("new")}
              >
                <Icon name="Plus" size={17} />
                Add progress
              </button>
            </>
          )}
        </div>
      </div>
      <div className="campus-filters">
        {!isStudent && (
          <>
            <label className="field">
              <span>Semester batch</span>
              <select
                value={batch}
                onChange={(e) => {
                  setBatch(e.target.value);
                  setStudentId("");
                }}
              >
                <option value="">All assigned batches</option>
                {batches.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="field campus-search">
              <span>Student</span>
              <select
                value={student?.id || ""}
                onChange={(e) => setStudentId(e.target.value)}
              >
                {available.map((student) => (
                  <option value={student.id} key={student.id}>
                    {student.name} · {student.roll}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className="field">
          <span>Report date</span>
          <input
            type="date"
            value={day}
            max={today()}
            onChange={(e) => {
              if (e.target.value && e.target.value <= today())
                setDay(e.target.value);
            }}
          />
        </label>
        <button className="btn secondary" onClick={() => setDay(today())}>
          Today
        </button>
      </div>
      {!student ? (
        <section className="panel">
          <Empty
            title="No active students"
            text="Students assigned to your department and semester batches will appear here."
          />
        </section>
      ) : (
        <>
          <div className="progress-student">
            <span className="avatar">{student.name[0]}</span>
            <div>
              <strong>{student.name}</strong>
              <p>
                {student.class_name} · Roll {student.roll}
              </p>
            </div>
            <Badge>{student.status}</Badge>
          </div>
          <div
            className="progress-metrics"
            aria-label="Monthly attendance summary"
          >
            {[
              ["Attendance rate", stats.rate === null ? "—" : `${stats.rate}%`],
              ["Present", stats.present],
              ["Late", stats.late],
              ["Absent", stats.absent],
              ["Excused", stats.excused],
              ["Progress updates", monthUpdates.length],
            ].map(([label, value]) => (
              <div className="panel progress-metric" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p className="campus-note">
            Month:{" "}
            {new Date(month + "-01T12:00:00Z").toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            })}
            . Rate = (Present + Late) ÷ all {stats.recorded} recorded days,
            including Excused. Unmarked days are excluded. Attendance is a daily
            register, not a separate record for each subject.
          </p>
          <div className="progress-layout">
            <Panel title={niceDate(day)} icon="TrendingUp">
              <div className="padded campus-stack">
                <div className="progress-attendance">
                  <strong>Attendance</strong>
                  <Badge
                    kind={attendance?.status === "Absent" ? "red" : "teal"}
                  >
                    {attendance?.status || "Not marked"}
                  </Badge>
                </div>
                {attendance?.updated_by_name && (
                  <p className="campus-note">
                    Marked by {attendance.updated_by_name}
                    {attendance.updated_at
                      ? " · " +
                        new Date(attendance.updated_at).toLocaleString(
                          "en-IN",
                          { timeZone: "Asia/Kolkata" },
                        ) +
                        " IST"
                      : ""}
                  </p>
                )}
                {dayUpdates.length ? (
                  dayUpdates.map((record) => (
                    <article className="progress-update" key={record.id}>
                      <div className="campus-card-heading">
                        <div className="campus-badges">
                          <Badge>{record.data.subject}</Badge>
                          <Badge>{record.data.activity}</Badge>
                        </div>
                        {writable && (
                          <button
                            className="text-button"
                            onClick={() => setEditor(record)}
                          >
                            Edit progress
                          </button>
                        )}
                      </div>
                      <h3>{record.data.topic}</h3>
                      <div className="progress-completion">
                        <label htmlFor={"completion-" + record.id}>
                          {record.data.status} · {record.data.completion}%
                          complete
                        </label>
                        <progress
                          id={"completion-" + record.id}
                          value={Number(record.data.completion)}
                          max={100}
                        />
                      </div>
                      <h4>Teacher feedback</h4>
                      <p className="campus-description">
                        {record.data.feedback}
                      </p>
                      {record.data.nextSteps && (
                        <>
                          <h4>Next steps</h4>
                          <p className="campus-description">
                            {record.data.nextSteps}
                          </p>
                        </>
                      )}
                      <p className="campus-note">
                        Updated by{" "}
                        {record.data.updatedByName || "Academic staff"}
                        {record.data.updatedAt
                          ? " · " +
                            new Date(
                              String(record.data.updatedAt),
                            ).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                            }) +
                            " IST"
                          : ""}
                      </p>
                    </article>
                  ))
                ) : (
                  <Empty
                    title="No progress update for this day"
                    text="Choose another date to review earlier feedback. Your teacher or HOD can record classwork, presentations and practical work here."
                    icon="BookOpen"
                  />
                )}
              </div>
            </Panel>
            <Panel title="Day-by-day attendance" icon="CalendarCheck">
              <p className="campus-note padded">
                Select a day to see its feedback. “Not marked” does not mean
                absent; holidays may also be unmarked.
              </p>
              <div className="table-wrap progress-history">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Attendance</th>
                      <th>Updates</th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((date) => {
                      const entry = entries.find(
                          (entry) => entry.date === date,
                        ),
                        count = updates.filter(
                          (record) => record.data.date === date,
                        ).length;
                      return (
                        <tr
                          key={date}
                          className={
                            date === day ? "progress-selected-row" : ""
                          }
                        >
                          <td>
                            <button
                              className="text-button"
                              aria-label={"View progress for " + niceDate(date)}
                              onClick={() => setDay(date)}
                            >
                              {niceDate(date)}
                            </button>
                          </td>
                          <td>
                            <Badge
                              kind={entry?.status === "Absent" ? "red" : ""}
                            >
                              {entry?.status || "Not marked"}
                            </Badge>
                          </td>
                          <td>{count}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </>
      )}
      {editor && student && (
        <ProgressForm
          {...props}
          student={student}
          day={day}
          record={typeof editor === "object" ? editor : undefined}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}
