"use client";
import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Badge, Empty, FieldInput, Modal } from "@/components/ui/Primitives";
import type { Payment, SchoolData } from "@/lib/types";
import { csvDownload, money, niceDate, today } from "@/lib/utils";
import type { Mutate } from "./RecordManager";
export function CollectPayment({
  data,
  studentId,
  mutate,
  onDone,
}: {
  data: SchoolData;
  studentId?: string;
  mutate: Mutate;
  onDone: () => void;
}) {
  const [form, setForm] = useState({
      studentId: studentId || "",
      amount: "",
      method: "Cash",
      date: today(),
      note: "",
      reference: "",
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const student = data.students.find((s) => s.id === form.studentId);
  const submitting = useRef(false);
  const attempt = useRef<{ payload: string; requestId: string } | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const payload = JSON.stringify(form);
      if (!attempt.current || attempt.current.payload !== payload)
        attempt.current = { payload, requestId: crypto.randomUUID() };
      await mutate(
        { action: "collect", ...form, requestId: attempt.current.requestId },
        "Payment collected and receipt created",
      );
      onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy} className="payment-fields">
        <FieldInput
          field={{ key: "studentId", label: "Student", type: "select" }}
          value={form.studentId}
          options={data.students
            .filter((s) => s.total_fee > s.paid)
            .map((s) => ({
              value: s.id,
              label: `${s.name} · ${s.class_name} · ${s.roll}`,
            }))}
          onChange={(v) => setForm({ ...form, studentId: v })}
        />
        {student && (
          <div className="balance-box">
            <span>Outstanding balance</span>
            <strong>{money(student.total_fee - student.paid)}</strong>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                setForm({
                  ...form,
                  amount: String((student.total_fee - student.paid) / 100),
                })
              }
            >
              Collect full balance
            </button>
          </div>
        )}
        <div className="form-grid">
          <FieldInput
            field={{
              key: "amount",
              label: "Amount (₹)",
              type: "number",
              min: 0.01,
              max: student
                ? (student.total_fee - student.paid) / 100
                : undefined,
            }}
            value={form.amount}
            onChange={(v) => setForm({ ...form, amount: v })}
          />
          <FieldInput
            field={{
              key: "method",
              label: "Payment method",
              type: "select",
              options: ["Cash", "UPI", "Bank transfer", "Card"],
            }}
            value={form.method}
            onChange={(v) => setForm({ ...form, method: v })}
          />
          <FieldInput
            field={{ key: "date", label: "Payment date", type: "date" }}
            value={form.date}
            onChange={(v) => setForm({ ...form, date: v })}
          />
          <FieldInput
            field={{
              key: "reference",
              label: "Transaction reference / UTR",
              required: form.method !== "Cash",
            }}
            value={form.reference}
            onChange={(v) => setForm({ ...form, reference: v })}
          />
          <FieldInput
            field={{ key: "note", label: "Note", required: false }}
            value={form.note}
            onChange={(v) => setForm({ ...form, note: v })}
          />
        </div>
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="form-hint">
        Record a payment already received by the college. For electronic
        payments, enter its unique bank reference. If a request fails, retry
        with the same details.
      </p>
      <div className="form-actions">
        <button
          type="button"
          className="btn secondary"
          onClick={onDone}
          disabled={busy}
        >
          Cancel
        </button>
        <button disabled={busy} className="btn primary">
          <Icon name="Check" size={18} />
          {busy ? "Recording…" : "Record payment"}
        </button>
      </div>
    </form>
  );
}
export function Payments({
  data,
  mutate,
  isAdmin,
  allowVoid = isAdmin,
  deleted = false,
  collect,
}: {
  data: SchoolData;
  mutate: Mutate;
  isAdmin: boolean;
  allowVoid?: boolean;
  deleted?: boolean;
  collect: () => void;
}) {
  const [query, setQuery] = useState(""),
    [receipt, setReceipt] = useState<Payment | null>(null),
    [voiding, setVoiding] = useState<Payment | null>(null),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const rows = data.payments.filter(
    (p) =>
      Boolean(p.voided) === deleted &&
      `${p.id} ${p.student_name}`.toLowerCase().includes(query.toLowerCase()),
  );
  const school =
    data.records.find((r) => r.kind === "settings")?.data.name ||
    "Raghunathpur College";
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await mutate(
        { action: "void-payment", id: voiding?.id, reason },
        "Payment voided; balance restored",
      );
      setVoiding(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const exportRows = rows.map((p) => ({
    Receipt: p.id,
    Student: p.student_name,
    Date: p.date,
    Amount: p.amount / 100,
    Refunded: (p.refunded_amount || 0) / 100,
    Method: p.method,
    Reference: p.transaction_reference || "",
    "Recorded by": p.created_by_name || "Legacy record — unavailable",
    "Recorded at": p.created_at || "",
    ...(deleted
      ? {
          Reason: p.void_reason,
          "Voided by": p.voided_by_name || "Legacy record — unavailable",
          "Voided at": p.voided_at || "",
        }
      : {}),
  }));
  return (
    <>
      <div className="page-intro">
        <p>
          {deleted
            ? "Voided receipts remain here for a complete audit trail."
            : isAdmin
              ? "Record received payments and manage student receipts."
              : "Your payments, outstanding balance and receipts."}
        </p>
        {isAdmin && !deleted && (
          <button className="btn primary" onClick={collect}>
            <Icon name="Plus" size={18} /> Collect fees
          </button>
        )}
      </div>
      {!isAdmin && data.students[0] && (
        <div className="summary-strip">
          <div>
            <span>Total assigned</span>
            <strong>{money(data.students[0].total_fee)}</strong>
          </div>
          <div>
            <span>Total paid</span>
            <strong className="paid">{money(data.students[0].paid)}</strong>
          </div>
          <div>
            <span>Outstanding</span>
            <strong className="due">
              {money(data.students[0].total_fee - data.students[0].paid)}
            </strong>
          </div>
        </div>
      )}
      <section className="panel">
        <div className="table-toolbar">
          <div className="search-input">
            <Icon name="Search" size={18} />
            <input
              aria-label="Search payments"
              placeholder="Search receipt or student…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            className="btn secondary"
            disabled={!rows.length}
            onClick={() =>
              csvDownload(deleted ? "voided-payments" : "payments", exportRows)
            }
          >
            <Icon name="Download" size={17} /> Export
          </button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Receipt</th>
                <th>Student</th>
                <th>Date</th>
                <th>Amount</th>
                <th>{deleted ? "Reason" : "Method"}</th>
                <th className="align-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="receipt-no">{p.id}</td>
                  <td className="strong">{p.student_name}</td>
                  <td>{niceDate(p.date)}</td>
                  <td className="paid strong">{money(p.amount)}</td>
                  <td>
                    {deleted ? (
                      p.void_reason
                    ) : (
                      <Badge kind="neutral">{p.method}</Badge>
                    )}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="icon-button"
                        aria-label="View receipt"
                        onClick={() => setReceipt(p)}
                      >
                        <Icon name="FileText" size={17} />
                      </button>
                      {allowVoid && !deleted && (
                        <button
                          className="icon-button danger-text"
                          aria-label="Void payment"
                          onClick={() => {
                            setVoiding(p);
                            setReason("");
                            setError("");
                          }}
                        >
                          <Icon name="Trash2" size={17} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty
            title={deleted ? "No voided payments" : "No payments yet"}
            text={
              deleted
                ? "Any voided payment and its reason will be shown here."
                : "Recorded fee payments will appear here."
            }
          />
        )}
      </section>
      {receipt && (
        <Modal title="Payment receipt" onClose={() => setReceipt(null)}>
          <div className="receipt">
            <Icon name="School" size={32} />
            <h2>{school}</h2>
            <span>
              {receipt.voided ? "VOIDED RECEIPT" : "FEE PAYMENT RECEIPT"}
            </span>
            <strong className="receipt-amount">{money(receipt.amount)}</strong>
            {!!receipt.refunded_amount && (
              <p>
                Confirmed refund: {money(receipt.refunded_amount)} · Net
                received: {money(receipt.amount - receipt.refunded_amount)}
              </p>
            )}
            <dl>
              <dt>Receipt number</dt>
              <dd>{receipt.id}</dd>
              <dt>Student</dt>
              <dd>{receipt.student_name}</dd>
              <dt>Date</dt>
              <dd>{niceDate(receipt.date)}</dd>
              <dt>Method</dt>
              <dd>{receipt.method}</dd>
              <dt>Reference</dt>
              <dd>{receipt.transaction_reference || "—"}</dd>
              <dt>Note</dt>
              <dd>{receipt.note || "—"}</dd>
              <dt>Recorded by</dt>
              <dd>
                {receipt.created_by_name || "Legacy record — unavailable"}
              </dd>
              {receipt.voided ? (
                <>
                  <dt>Voided by</dt>
                  <dd>
                    {receipt.voided_by_name || "Legacy record — unavailable"}
                  </dd>
                  <dt>Voided at</dt>
                  <dd>
                    {receipt.voided_at
                      ? new Date(receipt.voided_at).toLocaleString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        }) + " IST"
                      : "Legacy record — unavailable"}
                  </dd>
                  <dt>Reason</dt>
                  <dd>{receipt.void_reason || "—"}</dd>
                </>
              ) : null}
            </dl>
            <p>Recorded by the college administration</p>
          </div>
          <div className="form-actions">
            <button
              className="btn secondary"
              onClick={() =>
                csvDownload(receipt.id, [
                  {
                    School: school,
                    Receipt: receipt.id,
                    Student: receipt.student_name,
                    Date: receipt.date,
                    Amount: receipt.amount / 100,
                    Method: receipt.method,
                    Status: receipt.voided ? "Voided" : "Paid",
                  },
                ])
              }
            >
              <Icon name="Download" size={18} /> Download receipt
            </button>
          </div>
        </Modal>
      )}
      {voiding && (
        <Modal title="Void this payment?" onClose={() => setVoiding(null)}>
          <p>
            {money(voiding.amount)} will be restored to {voiding.student_name}’s
            outstanding balance. The receipt will remain in the deletion log.
          </p>
          <form onSubmit={submit}>
            <FieldInput
              field={{ key: "reason", label: "Reason", type: "textarea" }}
              value={reason}
              onChange={setReason}
            />
            {error && <p className="error">{error}</p>}
            <div className="form-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => setVoiding(null)}
              >
                Cancel
              </button>
              <button className="btn danger" disabled={busy}>
                Void payment
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
