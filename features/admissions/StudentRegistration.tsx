"use client";
import { useState } from "react";
import { FieldInput } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import { BatchPicker } from "@/features/college/BatchPicker";
import { batchOptions } from "@/lib/college";
import {
  admissionSections,
  addressFields,
  qualificationFields,
  newAdmissionProfile,
  newQualification,
  type AdmissionProfile,
  type Address,
  type StudentFile,
} from "@/lib/admissions";
import type {
  Field,
  SchoolData,
  Student,
  StudentCredentials,
} from "@/lib/types";
import type { Mutate } from "@/features/school/RecordManager";
import { StudentAttachments } from "./StudentAttachments";
import { StudentLoginSlip } from "./StudentLoginSlip";

export function StudentRegistration({
  student,
  data,
  mutate,
  onDone,
  canManageAccess = true,
}: {
  student?: Student;
  data: SchoolData;
  mutate: Mutate;
  onDone: () => void;
  canManageAccess?: boolean;
}) {
  const [form, setForm] = useState<Record<string, string | number | undefined>>(
    () =>
      student
        ? {
            name: student.name,
            className: student.class_name,
            roll: student.roll,
            guardian: student.guardian,
            phone: student.phone,
            email: student.email,
            totalFee: student.total_fee / 100,
            status: student.status,
          }
        : {
            name: "",
            className: "",
            roll: "",
            guardian: "",
            phone: "",
            email: "",
            totalFee: "",
          },
  );
  const [profile, setProfile] = useState<AdmissionProfile>(() =>
      student?.profile?.details
        ? structuredClone(student.profile)
        : {
            ...newAdmissionProfile(),
            ...(student
              ? {
                  details: {
                    ...newAdmissionProfile().details,
                    admissionDate: "",
                  },
                }
              : {}),
          },
    ),
    [files, setFiles] = useState<StudentFile[]>(student?.files || []);
  const [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [uploading, setUploading] = useState(false),
    [completed, setCompleted] = useState<{
      credentials?: StudentCredentials;
    } | null>(null);
  const required = !student || student.profile?.complete === true,
    busy = saving || uploading;
  const personal: Field[] = [
    { key: "name", label: "Student full name (as on academic records)" },
  ];
  const account: Field[] = [
    { key: "roll", label: "College admission number" },
    {
      key: "className",
      label: "Programme / semester batch",
      type: "select",
      options: batchOptions(data),
    },
    { key: "email", label: "Student email / Gmail (login ID)", type: "email" },
    { key: "totalFee", label: "Total assigned fees (₹)", type: "number" },
    ...(student
      ? [
          {
            key: "status",
            label: "Student status",
            type: "select" as const,
            options:
              student.status === "Left college"
                ? ["Left college"]
                : ["Active", "Passed out"],
          },
        ]
      : []),
  ];
  function basics(fields: Field[]) {
    return fields
      .filter(
        (f) =>
          !student ||
          canManageAccess ||
          !["email", "className", "totalFee", "status"].includes(f.key),
      )
      .map((f) =>
        f.key === "className" ? (
          <BatchPicker
            key={f.key}
            data={data}
            name="className"
            label="Programme / semester batch"
            value={String(form.className || "")}
            onChange={(v) => setForm((old) => ({ ...old, className: v }))}
          />
        ) : (
          <FieldInput
            key={f.key}
            field={f}
            value={form[f.key]}
            onChange={(v) => setForm((old) => ({ ...old, [f.key]: v }))}
          />
        ),
      );
  }
  function addressFieldsFor(key: "presentAddress" | "permanentAddress") {
    return (
      <div className="form-grid">
        {addressFields.map((f) => (
          <FieldInput
            key={f.key}
            field={{
              ...f,
              key: key + "_" + f.key,
              required: required && f.required,
            }}
            value={profile[key][f.key as keyof Address]}
            onChange={(v) =>
              setProfile((p) => ({ ...p, [key]: { ...p[key], [f.key]: v } }))
            }
          />
        ))}
      </div>
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (required && !profile.photoId) {
      setError("Upload the student photograph before saving.");
      return;
    }
    setSaving(true);
    try {
      const result = await mutate(
        { action: "student", id: student?.id, data: { ...form, profile } },
        student
          ? "Student registration updated"
          : "Student admitted; student login is active",
      );
      if (student) onDone();
      else setCompleted({ credentials: result?.credentials });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to save. Your entries have been kept.",
      );
    } finally {
      setSaving(false);
    }
  }
  if (completed)
    return (
      <StudentLoginSlip credentials={completed.credentials} onDone={onDone} />
    );
  return (
    <form className="student-registration" onSubmit={submit}>
      <div className="admission-intro">
        <Icon name="ClipboardList" size={24} />
        <div>
          <h2>
            {student
              ? "Student registration record"
              : "College office · Student registration"}
          </h2>
          <p>
            Complete the required fields marked *. Add supporting information
            where applicable.
          </p>
          {student && !required && (
            <p>
              Existing record: missing registration details may be completed
              gradually.
            </p>
          )}
        </div>
      </div>
      <fieldset disabled={busy} className="admission-fields">
        <section className="admission-section">
          <h3>Personal information</h3>
          <div className="form-grid">
            {basics(personal)}
            {admissionSections[0].fields.map((f) => (
              <FieldInput
                key={f.key}
                field={{ ...f, required: required && f.required }}
                value={profile.details[f.key]}
                onChange={(v) =>
                  setProfile((p) => ({
                    ...p,
                    details: { ...p.details, [f.key]: v },
                  }))
                }
              />
            ))}
          </div>
        </section>
      </fieldset>
      <StudentAttachments
        profile={profile}
        files={files}
        required={required}
        disabled={saving}
        onBusyChange={setUploading}
        onChange={(p, f) => {
          setProfile(p);
          setFiles(f);
        }}
      />
      <fieldset disabled={busy} className="admission-fields">
        {admissionSections.slice(1).map((section) => (
          <section className="admission-section" key={section.title}>
            <h3>{section.title}</h3>
            <div className="form-grid">
              {section.title === "Family & emergency contact" &&
                basics([
                  { key: "guardian", label: "Parent / legal guardian name" },
                  {
                    key: "phone",
                    label: "Guardian mobile",
                    type: "tel",
                    required,
                  },
                ])}
              {section.fields.map((f) => (
                <FieldInput
                  key={f.key}
                  field={{ ...f, required: required && f.required }}
                  value={profile.details[f.key]}
                  onChange={(v) =>
                    setProfile((p) => ({
                      ...p,
                      details: { ...p.details, [f.key]: v },
                    }))
                  }
                />
              ))}
            </div>
            {section.title === "Family & emergency contact" && (
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  setProfile((p) => ({
                    ...p,
                    details: {
                      ...p.details,
                      emergencyName: String(form.guardian),
                      emergencyPhone: String(form.phone),
                      emergencyRelation:
                        p.details.guardianRelation || "Guardian",
                    },
                  }))
                }
              >
                Use guardian as emergency contact
              </button>
            )}
          </section>
        ))}
        <section className="admission-section">
          <h3>Present address</h3>
          {addressFieldsFor("presentAddress")}
          <label className="checkbox-row admission-same-address">
            <input
              type="checkbox"
              checked={profile.sameAddress}
              onChange={(e) =>
                setProfile((p) => ({ ...p, sameAddress: e.target.checked }))
              }
            />
            Permanent address is the same as present address
          </label>
          {!profile.sameAddress && (
            <>
              <h3>Permanent address</h3>
              {addressFieldsFor("permanentAddress")}
            </>
          )}
        </section>
        <section className="admission-section">
          <div className="section-heading">
            <div>
              <h3>Previous academic qualifications</h3>
              <p>
                Add the qualifying examination for this admission. You can add
                other completed qualifications.
              </p>
            </div>
          </div>
          {profile.qualifications.map((q, index) => (
            <fieldset className="qualification-card" key={index}>
              <legend>Qualification {index + 1}</legend>
              <div className="form-grid">
                {qualificationFields.map((f) => (
                  <FieldInput
                    key={f.key}
                    field={{
                      ...f,
                      key: `qualification_${index}_${f.key}`,
                      required: required && f.required,
                      min: f.key === "year" ? 1950 : f.min,
                      max:
                        f.key === "year" ? new Date().getFullYear() : undefined,
                    }}
                    value={q[f.key as keyof typeof q]}
                    onChange={(v) =>
                      setProfile((p) => ({
                        ...p,
                        qualifications: p.qualifications.map((r, i) =>
                          i === index
                            ? {
                                ...r,
                                [f.key]: v,
                                ...(f.key === "grading"
                                  ? {
                                      maximum:
                                        v === "Percentage" ? "100" : "10",
                                    }
                                  : {}),
                              }
                            : r,
                        ),
                      }))
                    }
                  />
                ))}
              </div>
              {profile.qualifications.length > 1 && (
                <button
                  type="button"
                  className="text-button danger-text"
                  onClick={() =>
                    setProfile((p) => ({
                      ...p,
                      qualifications: p.qualifications.filter(
                        (_, i) => i !== index,
                      ),
                    }))
                  }
                >
                  Remove qualification
                </button>
              )}
            </fieldset>
          ))}
          <button
            type="button"
            className="btn secondary"
            disabled={profile.qualifications.length >= 4}
            onClick={() =>
              setProfile((p) => ({
                ...p,
                qualifications: [...p.qualifications, newQualification()],
              }))
            }
          >
            Add qualification
          </button>
        </section>
        <section className="admission-section">
          <h3>College enrolment & portal access</h3>
          <div className="form-grid">{basics(account)}</div>
          {!student && (
            <p className="form-hint">
              The student's email is their login ID. Saving generates an random
              16-character temporary password. Save the login slip shown next
              and share it privately with the student. The password expires
              after 7 days and must be changed at first sign-in. No Principal
              approval is needed after Office admission.
            </p>
          )}
          {student && !canManageAccess && (
            <p className="form-hint">
              The Principal or Super Administrator manages the existing login
              email, semester batch, student status and assigned fees.
            </p>
          )}
          {data.records
            .filter(
              (r) => r.kind === "fees" && r.data.className === form.className,
            )
            .map((r) => (
              <p className="form-hint" key={r.id}>
                Fee reference: {r.data.name} · ₹{r.data.amount} (
                {r.data.frequency}). Enter the total assigned fee above.
              </p>
            ))}
        </section>
        <section className="admission-section">
          <label className="checkbox-row">
            <input
              type="checkbox"
              required={required}
              checked={profile.declaration}
              onChange={(e) =>
                setProfile((p) => ({ ...p, declaration: e.target.checked }))
              }
            />
            <span>
              I have checked these registration details against the information
              and documents supplied by the student. {required ? "*" : ""}
            </span>
          </label>
        </section>
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions admission-actions">
        <button
          type="button"
          className="btn secondary"
          disabled={busy}
          onClick={onDone}
        >
          Cancel
        </button>
        <button className="btn primary" disabled={busy}>
          {uploading
            ? "Uploading…"
            : saving
              ? "Saving…"
              : student
                ? "Save registration"
                : "Admit student"}
        </button>
      </div>
    </form>
  );
}
