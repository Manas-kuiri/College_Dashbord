"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Badge, Empty } from "@/components/ui/Primitives";
import type { SchoolData } from "@/lib/types";
import { batchOptions } from "@/lib/college";
import {
  attendanceReportRows,
  resultReportRows,
  unknownSemester,
} from "@/lib/academic-reports";
import { csvDownload, niceDate, today } from "@/lib/utils";
import type { Mutate } from "./RecordManager";
export function AttendanceView({
  data,
  mutate,
  report = false,
  availableClasses = batchOptions(data),
}: {
  data: SchoolData;
  mutate: Mutate;
  report?: boolean;
  availableClasses?: string[];
}) {
  const [day, setDay] = useState(today()),
    [className, setClassName] = useState(""),
    [entries, setEntries] = useState<Record<string, string>>({}),
    [from, setFrom] = useState(today().slice(0, 7) + "-01"),
    [to, setTo] = useState(today()),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const students = data.students.filter(
    (s) =>
      (report || s.status === "Active") &&
      (!className || s.class_name === className),
  );
  useEffect(() => {
    setEntries(
      Object.fromEntries(
        data.attendance
          .filter((a) => a.date === day)
          .map((a) => [a.student_id, a.status]),
      ),
    );
  }, [day, data.attendance]);
  async function save() {
    setError("");
    setBusy(true);
    try {
      const selected = students.filter((s) => entries[s.id]);
      if (!selected.length)
        throw new Error("Mark at least one student before saving.");
      await mutate(
        {
          action: "attendance",
          date: day,
          entries: selected.map((s) => ({
            studentId: s.id,
            status: entries[s.id],
          })),
        },
        "Attendance saved",
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const rows = attendanceReportRows(data, from, to, className);
  const reportBatches = [
    ...new Set([
      ...availableClasses,
      ...data.attendance.map((entry) => entry.class_name || unknownSemester),
    ]),
  ];
  return (
    <>
      <div className="page-intro">
        <p>
          {report
            ? "Attendance across the selected date range. Late days count as present; excused days remain recorded."
            : "Mark each student’s attendance, then save the register."}
        </p>
        {report ? (
          <button
            className="btn secondary"
            disabled={!rows.length}
            onClick={() => csvDownload("attendance-report", rows)}
          >
            <Icon name="Download" size={18} /> Export report
          </button>
        ) : (
          <button
            className="btn primary"
            disabled={busy || !students.length}
            onClick={save}
          >
            <Icon name="Check" size={18} />
            {busy ? "Saving…" : "Save attendance"}
          </button>
        )}
      </div>
      <section className="panel">
        <div className="table-toolbar">
          {report ? (
            <>
              <label className="inline-field">
                From
                <input
                  type="date"
                  value={from}
                  max={to}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label className="inline-field">
                To
                <input
                  type="date"
                  value={to}
                  min={from}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
            </>
          ) : (
            <label className="inline-field">
              Date
              <input
                type="date"
                value={day}
                max={today()}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
          )}
          <select
            aria-label="Filter batch"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
          >
            <option value="">All batches</option>
            {(report ? reportBatches : availableClasses).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {!report && (
            <button
              className="btn secondary"
              onClick={() =>
                setEntries({
                  ...entries,
                  ...Object.fromEntries(students.map((s) => [s.id, "Present"])),
                })
              }
            >
              <Icon name="CheckCheck" size={18} /> Mark all present
            </button>
          )}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {(report
                  ? [
                      "Student",
                      "Batch",
                      "Present",
                      "Absent",
                      "Excused",
                      "Recorded days",
                      "Attendance",
                    ]
                  : ["Student", "Batch", "Attendance"]
                ).map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report
                ? rows.map((r, i) => (
                    <tr key={i}>
                      {Object.entries(r).map(([k, v]) => (
                        <td key={k} className={k === "Student" ? "strong" : ""}>
                          {k === "Attendance" ? <Badge>{v}</Badge> : v}
                        </td>
                      ))}
                    </tr>
                  ))
                : students.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.name}</strong>
                        <small>{s.roll}</small>
                      </td>
                      <td>{s.class_name}</td>
                      <td>
                        <div className="attendance-options">
                          {["Present", "Absent", "Late", "Excused"].map(
                            (status) => (
                              <button
                                key={status}
                                className={
                                  entries[s.id] === status
                                    ? "selected " + status.toLowerCase()
                                    : ""
                                }
                                onClick={() =>
                                  setEntries({ ...entries, [s.id]: status })
                                }
                              >
                                {status}
                              </button>
                            ),
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {(report ? !rows.length : !students.length) && (
          <Empty
            title="No students to display"
            text="Try selecting another semester batch."
          />
        )}
      </section>
    </>
  );
}
export function Results({ data }: { data: SchoolData }) {
  const [className, setClassName] = useState("");
  const rows = resultReportRows(data, className);
  const resultBatches = [
    ...new Set([
      ...batchOptions(data),
      ...resultReportRows(data).map((row) => row.Batch),
    ]),
  ];
  return (
    <>
      <div className="page-intro">
        <p>Published exam results and teacher remarks.</p>
        <button
          className="btn secondary"
          disabled={!rows.length}
          onClick={() => csvDownload("exam-results", rows)}
        >
          <Icon name="Download" size={18} /> Export results
        </button>
      </div>
      <section className="panel">
        <div className="table-toolbar">
          <select
            aria-label="Filter results by semester batch"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
          >
            <option value="">All batches</option>
            {resultBatches.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <span className="muted">{rows.length} results</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Student",
                  "Batch",
                  "Exam",
                  "Subject",
                  "Marks",
                  "Maximum",
                  "Percentage",
                  "Remark",
                ].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {Object.values(r).map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty
            title="No results published"
            text="Results appear after the college records exam marks."
            icon="FileChartColumn"
          />
        )}
      </section>
    </>
  );
}
export function Schedule({
  data,
  navigate,
  isAdmin,
}: {
  data: SchoolData;
  navigate: (p: string) => void;
  isAdmin: boolean;
}) {
  const [className, setClassName] = useState("");
  const exams = data.records
    .filter(
      (r) =>
        r.kind === "exams" && (!className || r.data.className === className),
    )
    .sort((a, b) => String(a.data.date).localeCompare(String(b.data.date)));
  return (
    <>
      <div className="page-intro">
        <p>Assessment dates, subjects and semester batches.</p>
        {isAdmin && (
          <button className="btn primary" onClick={() => navigate("exams")}>
            <Icon name="CalendarDays" size={18} /> Manage exams
          </button>
        )}
      </div>
      <div className="table-toolbar standalone">
        <select
          aria-label="Filter exams by semester batch"
          value={className}
          onChange={(e) => setClassName(e.target.value)}
        >
          <option value="">All batches</option>
          {batchOptions(data).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="schedule-grid">
        {exams.map((r) => (
          <article key={r.id} className="panel schedule-card">
            <div className="schedule-top">
              <span className="event-date">
                {String(r.data.date).slice(8)}
                <small>
                  {new Date(String(r.data.date)).toLocaleDateString("en", {
                    month: "short",
                  })}
                </small>
              </span>
              <Badge kind={String(r.data.date) < today() ? "neutral" : ""}>
                {String(r.data.date) < today() ? "Completed" : "Upcoming"}
              </Badge>
            </div>
            <h2>{r.data.name}</h2>
            <p>{r.data.subject}</p>
            <div className="schedule-details">
              <span>
                <Icon name="Users" size={16} />
                {r.data.className}
              </span>
              <span>{r.data.maxMarks} marks</span>
            </div>
            <small>{niceDate(String(r.data.date))}</small>
          </article>
        ))}
      </div>
      {!exams.length && (
        <section className="panel">
          <Empty
            title="No exams scheduled"
            text="Scheduled exams will appear here."
            icon="CalendarDays"
          />
        </section>
      )}
    </>
  );
}
