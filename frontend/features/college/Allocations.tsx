"use client";
import { useState } from "react";
import type { SchoolData, User } from "@/lib/types";
import { Badge, Empty, FieldInput, Modal } from "@/components/ui/Primitives";
import { today } from "@/lib/utils";
import { useCollegeData } from "./useCollegeData";
export function Allocations({
  user,
  school,
}: {
  user: User;
  school: SchoolData;
}) {
  const { data, error, busy, mutate, reload } = useCollegeData();
  const [form, setForm] = useState<any>(null);
  const manage = ["admin", "principal", "clerk"].includes(user.role);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (await mutate({ action: "allocate", ...form })) setForm(null);
  }
  return (
    <>
      <div className="page-intro">
        <p>
          Track hostel rooms and transport seats. Released allocations stay in
          the history.
        </p>
        {manage ? (
          <button
            className="btn primary"
            onClick={() =>
              setForm({
                kind: "hostel",
                resourceId: "",
                studentId: "",
                startDate: today(),
              })
            }
          >
            Allocate a place
          </button>
        ) : (
          <button className="btn secondary" onClick={reload}>
            Refresh
          </button>
        )}
      </div>
      {!form && error && <p className="error">{error}</p>}
      <section className="panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Student",
                  "Type",
                  "Room / route",
                  "From",
                  "Status",
                  "Action",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.allocations.map((a) => (
                <tr key={a.id}>
                  <td className="strong">
                    {a.student_name}
                    <small>{a.class_name}</small>
                  </td>
                  <td>{a.kind}</td>
                  <td>{a.resource_name}</td>
                  <td>{a.start_date}</td>
                  <td>
                    <Badge>{a.released_at ? "Released" : "Active"}</Badge>
                  </td>
                  <td>
                    {manage && !a.released_at && (
                      <button
                        className="btn tiny"
                        disabled={busy}
                        onClick={() =>
                          mutate({ action: "release-allocation", id: a.id })
                        }
                      >
                        Release place
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data?.allocations.length && (
          <Empty
            title={data ? "No allocations yet" : "Loading allocations…"}
            text="The college office assigns available places after checking eligibility."
          />
        )}
      </section>
      {form && (
        <Modal
          title="Allocate campus place"
          onClose={() => !busy && setForm(null)}
        >
          <form onSubmit={save}>
            <FieldInput
              field={{
                key: "allocationType",
                label: "Type",
                type: "select",
                options: ["hostel", "transport"],
              }}
              value={form.kind}
              onChange={(v) => setForm({ ...form, kind: v, resourceId: "" })}
            />
            <FieldInput
              field={{
                key: "resourceId",
                label: "Available room / route",
                type: "select",
              }}
              value={form.resourceId}
              onChange={(v) => setForm({ ...form, resourceId: v })}
              options={school.records
                .filter(
                  (r) => r.kind === form.kind && r.data.status === "Available",
                )
                .map((r) => ({
                  value: r.id,
                  label: `${r.data.name} · ${Number(r.data.capacity) - (data?.allocations.filter((a) => a.resource_id === r.id && !a.released_at).length || 0)} available`,
                }))}
            />
            <FieldInput
              field={{
                key: "allocatedStudent",
                label: "Student",
                type: "select",
              }}
              value={form.studentId}
              onChange={(v) => setForm({ ...form, studentId: v })}
              options={school.students
                .filter((s) => s.status === "Active")
                .map((s) => ({ value: s.id, label: `${s.name} · ${s.roll}` }))}
            />
            <FieldInput
              field={{ key: "startDate", label: "Start date", type: "date" }}
              value={form.startDate}
              onChange={(v) => setForm({ ...form, startDate: v })}
            />
            {error && <p className="error">{error}</p>}
            <div className="form-actions">
              <button className="btn primary" disabled={busy}>
                Save allocation
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
