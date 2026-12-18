import { workText } from "@/lib/work-language";
import { useState } from "react";
import type { User } from "@/lib/types";
import type { WorkAction } from "@/lib/workspace";
type Row = Record<string, any>;
export function WorkForm({
  action,
  row,
  data,
  user,
  onSubmit,
  busy,
  language = "en",
}: {
  action: WorkAction;
  row?: Row;
  data: Row;
  user: User;
  onSubmit: (v: Row) => Promise<void>;
  busy: boolean;
  language?: string;
}) {
  const t = (v: string) => workText(v, language);
  const [values, setValues] = useState<Row>({
    ...(row || {}),
    studentId: user.role === "student" ? user.studentId : "",
    status: action.fields.find((f) => f.key === "status")?.options?.[0] || "",
    marks: (row?.roster || []).map((s: Row) => ({
      studentId: s.id,
      status: "",
    })),
  });
  const set = (key: string, value: any) =>
    setValues((v) => ({ ...v, [key]: value }));
  const fields = action.fields.filter(
    (f) => !(user.role === "student" && f.key === "studentId"),
  );
  return (
    <form
      className="work-form"
      onSubmit={async (e) => {
        e.preventDefault();
        let version = row?.version;
        if (action.name === "save-leave-policy") version = data.policy?.version;
        if (action.name === "set-leave-balance")
          version = data.balances?.find(
            (r: Row) =>
              r.ownerId === values.ownerId &&
              r.year === Number(values.year) &&
              r.leaveType === values.leaveType,
          )?.version;
        if (action.name === "draft-payroll")
          version = data.items?.find(
            (r: Row) =>
              r.ownerId === values.ownerId && r.period === values.period,
          )?.version;
        if (action.name === "save-checklist")
          version = data.checklists?.find(
            (r: Row) => r.referenceId === values.referenceId,
          )?.version;
        const markVersion =
          action.name === "enter-exam-marks"
            ? data.marks?.find(
                (r: Row) =>
                  r.examId === row?.id && r.studentId === values.studentId,
              )?.version
            : undefined;
        await onSubmit({ ...values, id: row?.id, version, markVersion });
      }}
    >
      <fieldset disabled={busy}>
        <div className="work-form-grid">
          {fields.map((f) => {
            let options = f.lookup
              ? data.lookups?.[f.lookup] || []
              : (f.options || []).map((value) => ({ value, label: value }));
            if (f.key === "studentId" && row?.className)
              options = options.filter((o: Row) =>
                o.label.endsWith(" · " + row.className),
              );
            if (f.key === "courseIds" && values.className)
              options = options.filter((o: Row) =>
                o.label.startsWith(values.className + " · "),
              );
            const value = values[f.key] ?? "",
              id = "work-field-" + f.key;
            return (
              <label
                key={f.key}
                htmlFor={id}
                className={
                  f.type === "textarea" || f.type === "multi" ? "span-full" : ""
                }
              >
                <span>
                  {t(f.label)}
                  {!f.optional && <span aria-hidden="true"> *</span>}
                </span>
                {f.type === "textarea" ? (
                  <textarea
                    id={id}
                    value={value}
                    rows={4}
                    maxLength={2500}
                    required={!f.optional}
                    onChange={(e) => set(f.key, e.target.value)}
                  />
                ) : f.type === "multi" ? (
                  <select
                    id={id}
                    multiple
                    size={Math.min(6, Math.max(3, options.length))}
                    value={Array.isArray(value) ? value : []}
                    onChange={(e) =>
                      set(
                        f.key,
                        Array.from(e.target.selectedOptions).map(
                          (o) => o.value,
                        ),
                      )
                    }
                  >
                    {options.map((o: Row) => (
                      <option key={o.value} value={o.value}>
                        {t(o.label)}
                      </option>
                    ))}
                  </select>
                ) : f.type === "select" ? (
                  <select
                    id={id}
                    required={!f.optional}
                    value={value}
                    onChange={(e) => set(f.key, e.target.value)}
                  >
                    <option value="">{t("Select…")}</option>
                    {options.map((o: Row) => (
                      <option key={o.value} value={o.value}>
                        {t(o.label)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={id}
                    type={f.type || "text"}
                    value={value}
                    required={!f.optional}
                    maxLength={1000}
                    step={f.type === "number" ? "0.01" : undefined}
                    min={f.type === "number" ? 0 : undefined}
                    onChange={(e) => set(f.key, e.target.value)}
                  />
                )}
                {f.hint && <small>{f.hint}</small>}
                {f.type === "multi" && (
                  <small>
                    Core and practical courses are included automatically. Use
                    Ctrl/Command to choose multiple electives.
                  </small>
                )}
              </label>
            );
          })}
        </div>
        {action.name === "mark-lesson" && (
          <div className="work-table-wrap">
            <table>
              <caption>Mark every student before publishing</caption>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Admission no.</th>
                  <th>Attendance</th>
                </tr>
              </thead>
              <tbody>
                {row?.roster?.map((s: Row, i: number) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>{s.roll}</td>
                    <td>
                      <select
                        required
                        aria-label={`Attendance for ${s.name}`}
                        value={values.marks[i].status}
                        onChange={(e) =>
                          set(
                            "marks",
                            values.marks.map((m: Row, j: number) =>
                              i === j ? { ...m, status: e.target.value } : m,
                            ),
                          )
                        }
                      >
                        <option value="">Choose status</option>
                        {["Present", "Absent", "Late", "Excused"].map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="work-help">
          Changes are checked against your role and the latest record before
          saving.
        </p>
        <button className="btn primary" type="submit">
          {t(busy ? "Saving…" : action.label)}
        </button>
      </fieldset>
    </form>
  );
}
