import { useState } from "react";
import { FieldInput, Modal } from "@/components/ui/Primitives";
import { collegeModules } from "@/lib/college";
import { eventCategories } from "@/lib/campus";
import type { SchoolData, SchoolRecord, User } from "@/lib/types";

export type CampusMutate = (
  body: Record<string, any>,
  message?: string,
) => Promise<any>;
export interface CampusProps {
  user: User;
  data: SchoolData;
  mutate: CampusMutate;
}

export function CalendarEntryForm({
  user,
  data,
  mutate,
  record,
  day,
  holiday = false,
  onClose,
}: CampusProps & {
  record?: SchoolRecord;
  day: string;
  holiday?: boolean;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string | number>>(() => ({
    title: "",
    category: holiday ? "Holiday" : "Seminar",
    date: day,
    endDate: day,
    startTime: "",
    endTime: "",
    venue: "",
    details: "",
    audience: "All",
    departmentId: user.role === "hod" ? user.departmentId || "" : "",
    organizer:
      user.role === "hod" ? user.departmentName : "Raghunathpur College",
    status: "Published",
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
        { action: "record", kind: "events", id: record?.id, data: values },
        "Calendar entry saved",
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
      title={record ? "Edit calendar entry" : "Publish calendar entry"}
      onClose={onClose}
    >
      <form className="padded" onSubmit={save}>
        <p className="campus-note">
          Dates and times use India Standard Time (IST). Published entries
          appear in the calendar and events list for the selected audience.
        </p>
        <div className="form-grid">
          {collegeModules.events.fields.map((field) => {
            if (field.key === "departmentId")
              return (
                <label className="field" key={field.key}>
                  <span>Visibility scope</span>
                  <select
                    aria-label="Visibility scope"
                    value={values.departmentId}
                    disabled={user.role === "hod"}
                    onChange={(e) =>
                      setValues({ ...values, departmentId: e.target.value })
                    }
                  >
                    {user.role !== "hod" && (
                      <option value="">Entire college</option>
                    )}
                    {(data.departments || [])
                      .filter(
                        (d) =>
                          d.type === "Academic" &&
                          d.active &&
                          (user.role !== "hod" || d.id === user.departmentId),
                      )
                      .map((d) => (
                        <option value={d.id} key={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </label>
              );
            if (["startTime", "endTime"].includes(field.key))
              return values.category === "Holiday" ? null : (
                <label className="field" key={field.key}>
                  <span>{field.label} (IST, optional)</span>
                  <input
                    type="time"
                    aria-label={field.label}
                    value={values[field.key] || ""}
                    onChange={(e) =>
                      setValues({ ...values, [field.key]: e.target.value })
                    }
                  />
                </label>
              );
            return (
              <FieldInput
                key={field.key}
                field={
                  field.key === "category"
                    ? {
                        ...field,
                        options: eventCategories.filter(
                          (category) =>
                            user.role !== "clerk" || category !== "Holiday",
                        ),
                      }
                    : field
                }
                value={values[field.key]}
                onChange={(value) =>
                  setValues((current) => ({
                    ...current,
                    [field.key]: value,
                    ...(field.key === "category" && value === "Holiday"
                      ? { startTime: "", endTime: "" }
                      : {}),
                    ...(field.key === "date" && String(current.endDate) < value
                      ? { endDate: value }
                      : {}),
                  }))
                }
              />
            );
          })}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="btn secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button className="btn primary" disabled={busy}>
            {busy ? "Saving…" : record ? "Save changes" : "Publish entry"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
