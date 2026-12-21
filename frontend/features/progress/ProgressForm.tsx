import { useState } from "react";
import { FieldInput, Modal } from "@/components/ui/Primitives";
import { collegeModules } from "@/lib/college";
import type { SchoolRecord, Student } from "@/lib/types";
import { today } from "@/lib/utils";
import type { CampusProps } from "@/features/campus/CalendarEntryForm";

export function ProgressForm({
  user,
  data,
  mutate,
  student,
  day,
  record,
  onClose,
}: CampusProps & {
  student: Student;
  day: string;
  record?: SchoolRecord;
  onClose: () => void;
}) {
  const department = data.departments?.find((department) =>
    department.classes.includes(student.class_name),
  );
  const programmeId = data.records.find(
    (row) => row.kind === "cohorts" && row.data.name === student.class_name,
  )?.data.programmeId;
  const departmentId = data.records.find(
    (row) => row.kind === "programmes" && row.id === programmeId,
  )?.data.departmentId;
  const subjects =
    data.departments?.find((row) => row.id === departmentId)?.subjects ||
    department?.subjects ||
    [];
  const availableSubjects = subjects.filter(
    (subject) =>
      !["teacher", "hod"].includes(user.role) ||
      user.assignedSubjects.includes(subject),
  );
  const [values, setValues] = useState<Record<string, string | number>>(() => ({
    studentId: student.id,
    className: student.class_name,
    date: day,
    subject: availableSubjects[0] || "",
    activity: "Classwork",
    topic: "",
    completion: 0,
    status: "On track",
    feedback: "",
    nextSteps: "",
    ...record?.data,
  }));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await mutate(
        {
          action: "record",
          kind: "daily-progress",
          id: record?.id,
          data: values,
        },
        "Student progress updated",
      );
      onClose();
    } catch (error: any) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={record ? "Edit daily progress" : "Add daily progress"}
      onClose={onClose}
    >
      <form className="padded" onSubmit={save}>
        <p className="hint-box">
          {student.name} · {student.class_name}
          <br />
          This update is visible to the student and authorized academic staff.
        </p>
        <div className="form-grid">
          {collegeModules["daily-progress"].fields
            .filter((field) => !["studentId", "className"].includes(field.key))
            .map((field) => {
              if (record && ["date", "subject", "activity"].includes(field.key))
                return (
                  <label className="field" key={field.key}>
                    <span>{field.label}</span>
                    <input value={values[field.key]} readOnly />
                  </label>
                );
              if (field.key === "date")
                return (
                  <label className="field" key={field.key}>
                    <span>Date *</span>
                    <input
                      type="date"
                      required
                      max={today()}
                      value={values.date}
                      onChange={(e) =>
                        setValues({ ...values, date: e.target.value })
                      }
                    />
                  </label>
                );
              return (
                <FieldInput
                  key={field.key}
                  field={field}
                  value={values[field.key]}
                  options={
                    field.key === "subject"
                      ? availableSubjects.map((subject) => ({
                          value: subject,
                          label: subject,
                        }))
                      : undefined
                  }
                  onChange={(value) =>
                    setValues({
                      ...values,
                      [field.key]: value,
                      ...(field.key === "status" && value === "Completed"
                        ? { completion: 100 }
                        : {}),
                    })
                  }
                />
              );
            })}
        </div>
        {!availableSubjects.length && !record && (
          <p className="form-error">
            No subjects are assigned for this batch. Ask the Principal to check
            your department and subject assignments.
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="btn secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={busy || (!record && !availableSubjects.length)}
          >
            {busy ? "Saving…" : "Save progress"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
