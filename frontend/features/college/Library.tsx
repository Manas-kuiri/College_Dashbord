"use client";
import { useState } from "react";
import type { SchoolData, User } from "@/lib/types";
import { Badge, Empty, FieldInput, Modal } from "@/components/ui/Primitives";
import { today, csvDownload } from "@/lib/utils";
import { useCollegeData } from "./useCollegeData";
export function Library({ user, school }: { user: User; school: SchoolData }) {
  const { data, error, busy, mutate, reload } = useCollegeData();
  const [form, setForm] = useState<any>(null),
    [showHistory, setShowHistory] = useState(false);
  const manage = ["admin", "principal", "librarian"].includes(user.role),
    loans = (data?.loans || []).filter((l) => showHistory || !l.returned_at),
    books = school.records.filter((r) => r.kind === "books");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (await mutate({ action: "issue-book", ...form })) setForm(null);
  }
  return (
    <>
      <div className="page-intro">
        <p>
          {manage
            ? "Issue books to approved members and record returns. Copy availability is checked when issuing."
            : "Track library loans and due dates."}
        </p>
        {manage && (
          <button
            className="btn primary"
            onClick={() =>
              setForm({ bookId: "", borrowerId: "", dueDate: today() })
            }
          >
            Issue book
          </button>
        )}
      </div>
      {!form && error && <p className="error">{error}</p>}
      <section className="panel">
        <div className="table-toolbar">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={showHistory}
              onChange={(e) => setShowHistory(e.target.checked)}
            />
            Include returned books
          </label>
          <div className="row-actions">
            <button className="btn secondary" onClick={reload}>
              Refresh
            </button>
            <button
              className="btn secondary"
              disabled={!loans.length}
              onClick={() =>
                csvDownload(
                  "library-loans",
                  loans.map((l) => ({
                    Book: l.book_title,
                    Borrower: l.borrower_name,
                    Due: l.due_date,
                    Returned: l.returned_at || "",
                  })),
                )
              }
            >
              Export
            </button>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {["Book", "Borrower", "Issued", "Due", "Status", "Action"].map(
                  (h) => (
                    <th key={h}>{h}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {loans.map((l) => (
                <tr key={l.id}>
                  <td className="strong">{l.book_title}</td>
                  <td>{l.borrower_name}</td>
                  <td>{l.issued_at.slice(0, 10)}</td>
                  <td>{l.due_date}</td>
                  <td>
                    <Badge
                      kind={
                        !l.returned_at && l.due_date < today() ? "pending" : ""
                      }
                    >
                      {l.returned_at
                        ? "Returned"
                        : l.due_date < today()
                          ? "Overdue"
                          : "On loan"}
                    </Badge>
                  </td>
                  <td>
                    {manage && !l.returned_at && (
                      <button
                        className="btn tiny"
                        disabled={busy}
                        onClick={() =>
                          mutate({ action: "return-book", id: l.id })
                        }
                      >
                        Record return
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loans.length && (
          <Empty
            title={data ? "No matching loans" : "Loading loans…"}
            text="Issued and returned books remain recorded here."
          />
        )}
      </section>
      {form && (
        <Modal
          title="Issue library book"
          onClose={() => !busy && setForm(null)}
        >
          <form onSubmit={save}>
            <FieldInput
              field={{ key: "bookId", label: "Book", type: "select" }}
              value={form.bookId}
              onChange={(v) => setForm({ ...form, bookId: v })}
              options={books.map((b) => ({
                value: b.id,
                label: `${b.data.title} · ${Number(b.data.copies) - (data?.loans.filter((l) => l.book_id === b.id && !l.returned_at).length || 0)} available`,
              }))}
            />
            <FieldInput
              field={{ key: "borrowerId", label: "Borrower", type: "select" }}
              value={form.borrowerId}
              onChange={(v) => setForm({ ...form, borrowerId: v })}
              options={data?.borrowers.map((b) => ({
                value: b.id,
                label: `${b.name} · ${b.role}`,
              }))}
            />
            <FieldInput
              field={{ key: "dueDate", label: "Return due date", type: "date" }}
              value={form.dueDate}
              onChange={(v) => setForm({ ...form, dueDate: v })}
            />
            {error && <p className="error">{error}</p>}
            <div className="form-actions">
              <button className="btn primary" disabled={busy}>
                Issue book
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
