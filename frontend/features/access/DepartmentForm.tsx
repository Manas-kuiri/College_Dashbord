"use client";

import { useState } from "react";
import { FieldInput } from "@/components/ui/Primitives";
import { api } from "@/lib/utils";
import type { Department } from "@/lib/types";
import { Choices } from "./Choices";

export function DepartmentForm({
  department,
  subjects,
  classOptions,
  defaultType = "Academic",
  onSaved,
  onSubjectsChanged,
  onCancel,
  onBusyChange,
}: {
  department: Department | "new";
  subjects: string[];
  classOptions: string[];
  defaultType?: Department["type"];
  onSaved: (department: Department) => void;
  onSubjectsChanged: () => Promise<unknown>;
  onCancel: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [form, setForm] = useState<Omit<Department, "id">>(() =>
    department === "new"
      ? {
          name: "",
          code: "",
          type: defaultType,
          classes: [],
          subjects: [],
          active: true,
        }
      : { ...department },
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [addingSubject, setAddingSubject] = useState(false);
  const [subjectName, setSubjectName] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [addedSubjects, setAddedSubjects] = useState<string[]>([]);
  const availableSubjects = [
    ...new Set([...subjects, ...addedSubjects]),
  ].sort();
  function loading(value: boolean) {
    setBusy(value);
    onBusyChange(value);
  }

  async function addSubject() {
    if (busy) return;
    const name = subjectName.trim(),
      code = subjectCode.trim();
    if (!name || !code) {
      setError("Enter a subject name and code.");
      return;
    }
    loading(true);
    setError("");
    try {
      const existing = availableSubjects.find(
        (item) => item.toLowerCase() === name.toLowerCase(),
      );
      if (!existing)
        await api("/api/school", {
          action: "record",
          kind: "subjects",
          data: { name, code },
        });
      const selected = existing || name;
      setAddedSubjects((previous) => [...previous, selected]);
      setForm((previous) => ({
        ...previous,
        subjects: [...new Set([...previous.subjects, selected])],
      }));
      setSubjectName("");
      setSubjectCode("");
      setAddingSubject(false);
      try {
        await onSubjectsChanged();
      } catch {
        setError(
          "Subject saved. The list could not refresh; your new subject is still selected.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to add subject.");
    } finally {
      loading(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    loading(true);
    setError("");
    try {
      const result = await api<{ department: Department }>("/api/accounts", {
        action: "department",
        id: department === "new" ? undefined : department.id,
        ...form,
        classes: form.type === "Academic" ? form.classes : [],
        subjects: form.type === "Academic" ? form.subjects : [],
      });
      onSaved(result.department);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save department.");
    } finally {
      loading(false);
    }
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={busy} className="form-fields">
        <div className="form-grid">
          <FieldInput
            field={{ key: "departmentName", label: "Department name" }}
            value={form.name}
            onChange={(name) => setForm({ ...form, name })}
          />
          <FieldInput
            field={{ key: "departmentCode", label: "Department code" }}
            value={form.code}
            onChange={(code) => setForm({ ...form, code })}
          />
          <FieldInput
            field={{
              key: "departmentType",
              label: "Department type",
              type: "select",
              options: ["Academic", "Office"],
            }}
            value={form.type}
            onChange={(type) => {
              if (type) setForm({ ...form, type: type as Department["type"] });
            }}
          />
        </div>
        {form.type === "Academic" && (
          <>
            <Choices
              label="Semester batches"
              values={classOptions}
              selected={form.classes}
              onChange={(value) => setForm({ ...form, classes: value })}
            />
            {!classOptions.length && (
              <p className="form-hint">
                Save the department, then add its programme and semester batches
                in College academics. Add teaching subjects before approving
                faculty.
              </p>
            )}
            <Choices
              label="Subjects"
              values={availableSubjects}
              selected={form.subjects}
              onChange={(value) => setForm({ ...form, subjects: value })}
            />
            {!availableSubjects.length && (
              <p className="form-hint">
                Add your first subject below, then select the semester batches
                taught by this department.
              </p>
            )}
            {addingSubject ? (
              <div className="subject-creator">
                <strong>Add a college subject</strong>
                <div className="form-grid">
                  <FieldInput
                    field={{
                      key: "newSubjectName",
                      label: "New subject name",
                      required: false,
                    }}
                    value={subjectName}
                    onChange={setSubjectName}
                  />
                  <FieldInput
                    field={{
                      key: "newSubjectCode",
                      label: "New subject code",
                      required: false,
                    }}
                    value={subjectCode}
                    onChange={setSubjectCode}
                  />
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={addSubject}
                  >
                    Save subject
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setAddingSubject(false)}
                  >
                    Cancel subject
                  </button>
                </div>
                <p className="form-hint">
                  This saves the subject to the college subject list.
                </p>
              </div>
            ) : (
              <button
                type="button"
                className="btn secondary"
                onClick={() => setAddingSubject(true)}
              >
                Add subject
              </button>
            )}
          </>
        )}
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(event) =>
              setForm({ ...form, active: event.target.checked })
            }
          />
          Department is active
        </label>
        <p className="form-hint">
          Changing a department signs its members out. Teachers and HODs need an
          active academic department.
        </p>
      </fieldset>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="btn secondary"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel department
        </button>
        <button className="btn primary" disabled={busy}>
          {busy ? "Saving…" : "Save department"}
        </button>
      </div>
    </form>
  );
}
