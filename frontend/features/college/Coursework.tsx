"use client";
import { useState } from "react";
import type { SchoolData, User } from "@/lib/types";
import { Badge, Empty, FieldInput, Modal } from "@/components/ui/Primitives";
import { today } from "@/lib/utils";
import { useCollegeData } from "./useCollegeData";
export function Coursework({
  user,
  school,
}: {
  user: User;
  school: SchoolData;
}) {
  const { data, error, busy, mutate, reload } = useCollegeData();
  const [editing, setEditing] = useState<any>(null),
    [form, setForm] = useState<any>({});
  const student = user.role === "student";
  const assignments = school.records.filter((r) => r.kind === "assignments");
  const rows = student
    ? assignments.map((a) => ({
        ...a,
        submission: data?.submissions.find((s) => s.assignment_id === a.id),
      }))
    : data?.submissions || [];
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (
      await mutate(
        student
          ? { action: "submit-assignment", assignmentId: editing.id, ...form }
          : { action: "grade", id: editing.id, ...form },
      )
    )
      setEditing(null);
  }
  return (
    <>
      <div className="page-intro">
        <p>
          {student
            ? "Submit your coursework before the due date. You may revise an ungraded answer before the deadline."
            : "Review submissions and record scores within your academic scope."}
        </p>
        <button className="btn secondary" onClick={reload}>
          Refresh
        </button>
      </div>
      {!editing && error && <p className="error">{error}</p>}
      <section className="panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {(student
                  ? ["Assignment", "Batch / subject", "Due", "Score", "Action"]
                  : ["Assignment", "Student", "Submitted", "Score", "Action"]
                ).map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r.id}>
                  <td>
                    <strong>{student ? r.data.title : r.title}</strong>
                  </td>
                  <td>
                    {student
                      ? `${r.data.className} · ${r.data.subject}`
                      : r.student_name}
                  </td>
                  <td>
                    {student ? r.data.dueDate : r.submitted_at.slice(0, 10)}
                  </td>
                  <td>
                    <Badge>
                      {student
                        ? r.submission?.score != null
                          ? `${r.submission.score} / ${r.data.maxScore}`
                          : r.submission
                            ? "Submitted"
                            : "Not submitted"
                        : r.score != null
                          ? `${r.score} / ${r.maxScore}`
                          : "Ungraded"}
                    </Badge>
                  </td>
                  <td>
                    <button
                      className="btn tiny"
                      onClick={() => {
                        setEditing(r);
                        setForm(
                          student
                            ? {
                                answer: r.submission?.answer || "",
                                link: r.submission?.link || "",
                              }
                            : {
                                score: r.score ?? "",
                                feedback: r.feedback || "",
                              },
                        );
                      }}
                    >
                      {student ? "Open" : "Review / grade"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty
            title={data ? "No coursework yet" : "Loading coursework…"}
            text={
              student
                ? "Your teachers will publish assignments for your semester batch."
                : "Student submissions will appear here."
            }
          />
        )}
      </section>
      {editing && (
        <Modal
          title={student ? String(editing.data.title) : editing.title}
          onClose={() => !busy && setEditing(null)}
        >
          <form onSubmit={save}>
            {student ? (
              <>
                <p className="preserve-lines">{editing.data.instructions}</p>
                <p>
                  Due: {editing.data.dueDate} · Maximum: {editing.data.maxScore}
                </p>
                <FieldInput
                  field={{
                    key: "answer",
                    label: "Your answer",
                    type: "textarea",
                  }}
                  value={form.answer}
                  onChange={(v) => setForm({ ...form, answer: v })}
                />
                <FieldInput
                  field={{
                    key: "submissionLink",
                    label: "Supporting HTTPS link (optional)",
                    required: false,
                  }}
                  value={form.link}
                  onChange={(v) => setForm({ ...form, link: v })}
                />
                {editing.submission?.feedback && (
                  <div className="hint-box">
                    <strong>Faculty feedback:</strong>{" "}
                    {editing.submission.feedback}
                  </div>
                )}
              </>
            ) : (
              <>
                <p>
                  {editing.student_name} · {editing.className} ·{" "}
                  {editing.subject}
                </p>
                <div className="hint-box preserve-lines">{editing.answer}</div>
                {editing.link && (
                  <p>
                    <a
                      href={editing.link}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open submitted resource
                    </a>
                  </p>
                )}
                <FieldInput
                  field={{
                    key: "score",
                    label: `Score (out of ${editing.maxScore})`,
                    type: "number",
                    min: 0,
                    max: Number(editing.maxScore),
                  }}
                  value={form.score}
                  onChange={(v) => setForm({ ...form, score: v })}
                />
                <FieldInput
                  field={{
                    key: "feedback",
                    label: "Feedback",
                    type: "textarea",
                    required: false,
                  }}
                  value={form.feedback}
                  onChange={(v) => setForm({ ...form, feedback: v })}
                />
              </>
            )}
            {error && <p className="error">{error}</p>}
            <div className="form-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => setEditing(null)}
              >
                Close
              </button>
              {(!student ||
                (editing.data.dueDate >= today() &&
                  editing.submission?.score == null)) && (
                <button className="btn primary" disabled={busy}>
                  {student ? "Save submission" : "Save grade"}
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
