import { useRef, useState } from "react";
import { FieldInput, Panel } from "@/components/ui/Primitives";
import { PrivateAttachments } from "@/features/files/PrivateAttachments";
import { addressFields, type StudentFile } from "@/lib/admissions";
import { roleLabels } from "@/lib/access";
import { api } from "@/lib/utils";
import type { Department, Role } from "@/lib/types";
import {
  newStaffProfile,
  newStaffQualification,
  newStaffExperience,
  staffSections,
  staffQualificationFields,
  staffDocumentKinds,
  type StaffDetail,
} from "@/lib/staff-registration";

export interface StaffDirectory {
  roles: Role[];
  departments: Pick<Department, "id" | "name" | "type">[];
  staff: import("@/lib/staff-registration").StaffSummary[];
  canApprove: boolean;
}
export function StaffRegistration({
  data,
  existing,
  onSaved,
  onCancel,
}: {
  data: StaffDirectory;
  existing?: StaffDetail;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({
    name: existing?.name || "",
    email: existing?.email || "",
    phone: existing?.phone || "",
    role: existing?.role || "teacher",
    departmentId: existing?.departmentId || "",
    password: "",
    confirmPassword: "",
  });
  const [profile, setProfile] = useState(() =>
    existing?.profile ? structuredClone(existing.profile) : newStaffProfile(),
  );
  const [files, setFiles] = useState<StudentFile[]>(existing?.files || []),
    [busy, setBusy] = useState(false),
    [uploading, setUploading] = useState(false),
    [showPassword, setShowPassword] = useState(false),
    [error, setError] = useState("");
  const submitting = useRef(false),
    academic = ["teacher", "hod"].includes(form.role);
  const set = (key: keyof typeof form, value: string) =>
    setForm((old) => ({ ...old, [key]: value }));
  function generatePassword() {
    const alphabet =
        "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789",
      bytes = new Uint8Array(32);
    let value = "";
    while (value.length < 16) {
      crypto.getRandomValues(bytes);
      for (const byte of bytes)
        if (byte < 256 - (256 % alphabet.length) && value.length < 16)
          value += alphabet[byte % alphabet.length];
    }
    setForm((old) => ({ ...old, password: value, confirmPassword: value }));
    setShowPassword(true);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current || uploading) return;
    if (!profile.photoId) {
      setError("Upload the staff photograph before submitting.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("The temporary passwords must match.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/staff", {
        action: existing ? "resubmit" : "create",
        ...(existing ? { id: existing.id, revision: existing.revision } : {}),
        ...form,
        profile,
      });
      onSaved(`${form.name} · ${result.employeeNumber}. ${result.message}`);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not submit. Your entries have been kept.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <Panel
      title={
        existing
          ? `Correct registration · ${existing.name}`
          : "New teacher / staff registration"
      }
      icon="UserPlus"
    >
      <form className="padded staff-registration" onSubmit={submit}>
        <p className="hint-box">
          Complete the required fields marked *. The Principal reviews every
          submission before sign-in is enabled.{" "}
          {existing &&
            "Resubmitting replaces the temporary password, returns access to pending and signs out this staff member."}
        </p>
        <fieldset className="admission-fields" disabled={busy || uploading}>
          <section className="admission-section">
            <h3>Account & department</h3>
            <div className="form-grid">
              {(
                [
                  ["name", "Full name", "text"],
                  ["email", "Login email", "email"],
                  ["phone", "Mobile number", "tel"],
                ] as const
              ).map(([key, label, type]) => (
                <FieldInput
                  key={key}
                  field={{
                    key: `entry${key[0].toUpperCase()}${key.slice(1)}`,
                    label,
                    type,
                  }}
                  value={form[key]}
                  onChange={(v) => set(key, v)}
                />
              ))}
              <FieldInput
                field={{
                  key: "entryRole",
                  label: "Post / account role",
                  type: "select",
                }}
                value={form.role}
                options={data.roles.map((role) => ({
                  value: role,
                  label: roleLabels[role],
                }))}
                onChange={(role) =>
                  setForm((old) => ({
                    ...old,
                    role: role as Role,
                    departmentId: "",
                  }))
                }
              />
              <FieldInput
                field={{
                  key: "entryDepartment",
                  label: "Department / office",
                  type: "select",
                }}
                value={form.departmentId}
                options={data.departments
                  .filter((d) => !academic || d.type === "Academic")
                  .map((d) => ({ value: d.id, label: d.name }))}
                onChange={(v) => set("departmentId", v)}
              />
            </div>
            {!data.departments.some(
              (d) => !academic || d.type === "Academic",
            ) && (
              <p role="alert" className="error">
                Ask the Principal to create or activate a suitable department
                before registering this person.
              </p>
            )}
          </section>
          {staffSections
            .filter(
              (s) =>
                (!s.academicOnly || academic) && (!s.officeOnly || !academic),
            )
            .map((section) => (
              <section className="admission-section" key={section.title}>
                <h3>{section.title}</h3>
                <div className="form-grid">
                  {section.fields.map((field) => (
                    <FieldInput
                      key={field.key}
                      field={field}
                      value={profile.details[field.key]}
                      onChange={(value) =>
                        setProfile((old) => ({
                          ...old,
                          details: { ...old.details, [field.key]: value },
                        }))
                      }
                    />
                  ))}
                </div>
              </section>
            ))}
          <section className="admission-section">
            <h3>Addresses</h3>
            {(["presentAddress", "permanentAddress"] as const).map((key) => (
              <div key={key}>
                <h4>
                  {key === "presentAddress"
                    ? "Present address"
                    : "Permanent address"}
                </h4>
                {key === "permanentAddress" && (
                  <label className="staff-check">
                    <input
                      type="checkbox"
                      checked={profile.sameAddress}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          sameAddress: e.target.checked,
                        })
                      }
                    />
                    Same as present address
                  </label>
                )}
                {(key === "presentAddress" || !profile.sameAddress) && (
                  <div className="form-grid">
                    {addressFields.map((field) => (
                      <FieldInput
                        key={field.key}
                        field={{ ...field, key: `${key}-${field.key}` }}
                        value={
                          profile[key][
                            field.key as keyof typeof profile.presentAddress
                          ]
                        }
                        onChange={(value) =>
                          setProfile((old) => ({
                            ...old,
                            [key]: { ...old[key], [field.key]: value },
                          }))
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>
          <section className="admission-section">
            <h3>Educational & professional qualifications *</h3>
            {profile.qualifications.map((q, index) => (
              <div className="staff-repeat" key={index}>
                <h4>Qualification {index + 1}</h4>
                <div className="form-grid">
                  {staffQualificationFields.map((field) => (
                    <FieldInput
                      key={field.key}
                      field={{
                        ...field,
                        key: `qualification-${index}-${field.key}`,
                      }}
                      value={q[field.key as keyof typeof q]}
                      onChange={(value) =>
                        setProfile((old) => ({
                          ...old,
                          qualifications: old.qualifications.map((row, i) =>
                            i === index ? { ...row, [field.key]: value } : row,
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
                      setProfile({
                        ...profile,
                        qualifications: profile.qualifications.filter(
                          (_, i) => i !== index,
                        ),
                      })
                    }
                  >
                    Remove qualification {index + 1}
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="btn secondary"
              disabled={profile.qualifications.length >= 8}
              onClick={() =>
                setProfile({
                  ...profile,
                  qualifications: [
                    ...profile.qualifications,
                    newStaffQualification(),
                  ],
                })
              }
            >
              Add qualification
            </button>
          </section>
          <section className="admission-section">
            <h3>Previous employment (optional)</h3>
            {profile.experience.map((e, index) => (
              <div className="staff-repeat" key={index}>
                <h4>Employment {index + 1}</h4>
                <div className="form-grid">
                  {(
                    [
                      ["employer", "Employer", "text"],
                      ["designation", "Designation", "text"],
                      ["from", "Start date", "date"],
                      ...(!e.current ? [["to", "End date", "date"]] : []),
                      ["duties", "Responsibilities", "textarea"],
                    ] as [string, string, "text" | "date" | "textarea"][]
                  ).map(([key, label, type]) => (
                    <FieldInput
                      key={key}
                      field={{
                        key: `experience-${index}-${key}`,
                        label,
                        type,
                        required: key !== "duties",
                      }}
                      value={e[key as keyof typeof e]}
                      onChange={(value) =>
                        setProfile((old) => ({
                          ...old,
                          experience: old.experience.map((row, i) =>
                            i === index ? { ...row, [key]: value } : row,
                          ),
                        }))
                      }
                    />
                  ))}
                </div>
                <label className="staff-check">
                  <input
                    type="checkbox"
                    checked={e.current}
                    onChange={(event) =>
                      setProfile({
                        ...profile,
                        experience: profile.experience.map((row, i) =>
                          i === index
                            ? { ...row, current: event.target.checked }
                            : row,
                        ),
                      })
                    }
                  />
                  Currently employed here
                </label>
                <button
                  type="button"
                  className="text-button danger-text"
                  onClick={() =>
                    setProfile({
                      ...profile,
                      experience: profile.experience.filter(
                        (_, i) => i !== index,
                      ),
                    })
                  }
                >
                  Remove employment {index + 1}
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn secondary"
              disabled={profile.experience.length >= 10}
              onClick={() =>
                setProfile({
                  ...profile,
                  experience: [...profile.experience, newStaffExperience()],
                })
              }
            >
              Add employment
            </button>
          </section>
        </fieldset>
        <PrivateAttachments
          endpoint="/api/staff-files"
          documentKinds={staffDocumentKinds}
          subject="Staff"
          profile={profile}
          files={files}
          required
          disabled={busy}
          onBusyChange={setUploading}
          onChange={(p, f) => {
            setProfile(p);
            setFiles(f);
          }}
        />
        <fieldset className="admission-fields" disabled={busy || uploading}>
          <section className="admission-section">
            <h3>Temporary portal credentials</h3>
            <p>
              Use 12–128 characters. Give these credentials privately to the
              staff member after approval. The temporary password expires seven
              days after approval and must be changed at first sign-in.
            </p>
            <div className="form-grid">
              {(
                [
                  ["password", "Initial password"],
                  ["confirmPassword", "Confirm initial password"],
                ] as const
              ).map(([key, label]) => (
                <label className="field" key={key}>
                  <span>{label} *</span>
                  <input
                    id={
                      key === "password"
                        ? "entryPassword"
                        : "entryConfirmPassword"
                    }
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    value={form[key]}
                    onChange={(e) => set(key, e.target.value)}
                  />
                </label>
              ))}
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={generatePassword}
              >
                Generate password
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? "Hide" : "Show"} password
              </button>
            </div>
            <p className="form-hint">
              Record this temporary password securely before submitting. It
              cannot be retrieved from the saved form.
            </p>
          </section>
          <label className="staff-check">
            <input
              id="staffDeclaration"
              type="checkbox"
              required
              checked={profile.declaration}
              onChange={(e) =>
                setProfile({ ...profile, declaration: e.target.checked })
              }
            />
            I have checked the supplied information and documents with the
            applicant and confirm this registration for Principal review. *
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button type="button" className="btn secondary" onClick={onCancel}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy || uploading}>
              {busy ? "Submitting…" : "Submit for Principal approval"}
            </button>
          </div>
        </fieldset>
      </form>
    </Panel>
  );
}
