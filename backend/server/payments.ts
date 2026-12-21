import { audit, database } from "@/backend/db";
import type { User } from "@/lib/types";
import { ApiError, sha } from "./security";

const text = (value: unknown) => String(value ?? "").trim();
function required(value: unknown, label: string, max = 200) {
  const result = text(value);
  if (!result || result.length > max)
    throw new ApiError(`Enter a valid ${label.toLowerCase()}.`);
  return result;
}
function paymentDate(value: unknown) {
  const result = text(value);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(result) ||
    Number.isNaN(Date.parse(result)) ||
    new Date(result).toISOString().slice(0, 10) !== result
  )
    throw new ApiError("Enter a valid payment date.");
  return result;
}

/** The caller authorizes finance access and opens the shared write transaction. */
export async function collectPayment(
  user: User,
  body: Record<string, unknown>,
) {
  const db = database();
  const requestId = text(body.requestId);
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      requestId,
    )
  )
    throw new ApiError("Refresh the payment form before recording a payment.");
  const studentId = required(body.studentId, "Student");
  const inputAmount = text(body.amount);
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(inputAmount))
    throw new ApiError(
      "Enter an amount in rupees with at most two decimal places.",
    );
  const amount = Math.round(Number(inputAmount) * 100);
  if (amount < 1 || amount > 1000000000)
    throw new ApiError("Enter an amount between ₹0.01 and ₹1,00,00,000.");
  const method = required(body.method, "Payment method");
  if (
    !["Cash", "UPI", "Bank transfer", "Card"].includes(method) &&
    !(method === "Online" && user.id === "razorpay-webhook")
  )
    throw new ApiError("Choose a valid payment method.");
  const reference = text(body.reference).replace(/\s+/g, "").toUpperCase();
  if (
    (method !== "Cash" && !reference) ||
    (reference && !/^[A-Z0-9._:/-]{3,120}$/.test(reference))
  )
    throw new ApiError(
      "Enter the bank / UPI / card transaction reference (3–120 letters, digits or reference separators).",
    );
  const date = paymentDate(body.date),
    note = text(body.note);
  if (note.length > 1000)
    throw new ApiError("Keep the payment note within 1,000 characters.");
  const fingerprint = await sha(
    JSON.stringify({ studentId, amount, method, reference, date, note }),
  );
  const previous = await db.first("payments", { request_id: requestId });
  if (previous) {
    if (
      previous.request_fingerprint !== fingerprint ||
      previous.created_by !== user.id
    )
      throw new ApiError(
        "This payment request was already used with different details. Refresh the receipt list before starting a new payment.",
        409,
      );
    return {
      ok: true,
      id: previous.id,
      replayed: true,
      voided: !!previous.voided,
    };
  }
  if (
    reference &&
    (await db.first("payments", { transaction_reference: reference }))
  )
    throw new ApiError(
      "This transaction reference is already recorded. Check the existing receipt, including voided payments.",
      409,
    );
  const student = await db.first("students", { id: studentId });
  const paid = await db.sum("payments", "amount", {
    student_id: studentId,
    voided: 0,
  });
  if (!student || student.total_fee - paid < amount)
    throw new ApiError(
      "The payment exceeds the outstanding balance or the student does not exist.",
    );
  const id = "RC-" + crypto.randomUUID().toUpperCase();
  const now = new Date().toISOString();
  await db.insert("payments", {
    id,
    student_id: studentId,
    amount,
    method,
    date,
    note,
    voided: 0,
    request_id: requestId,
    request_fingerprint: fingerprint,
    ...(reference ? { transaction_reference: reference } : {}),
    created_by: user.id,
    created_by_name: user.name,
    created_at: now,
  });
  await audit("college_audit", user.id, id, "payment-recorded", {
    studentId,
    amount,
    method,
    reference,
    date,
  });
  return { ok: true, id, replayed: false };
}

export async function voidPayment(user: User, body: Record<string, unknown>) {
  const db = database(),
    id = required(body.id, "Receipt"),
    reason = required(body.reason, "Reason", 1000);
  const payment = await db.first("payments", { id });
  if (!payment) throw new ApiError("Payment not found.", 404);
  if (
    payment.created_by === "razorpay-webhook" &&
    user.id !== "razorpay-webhook"
  )
    throw new ApiError(
      "Online receipts follow confirmed provider refunds. Use Online fees to request a refund; manual voiding cannot confirm money was returned.",
      403,
    );
  if (payment.voided) {
    if (payment.void_reason === reason && payment.voided_by === user.id)
      return { ok: true, replayed: true };
    throw new ApiError(
      "This receipt has already been voided. Its audit history cannot be overwritten.",
      409,
    );
  }
  const now = new Date().toISOString();
  await db.update(
    "payments",
    { id, voided: 0 },
    {
      voided: 1,
      void_reason: reason,
      voided_by: user.id,
      voided_by_name: user.name,
      voided_at: now,
    },
  );
  await audit("college_audit", user.id, id, "payment-voided", {
    studentId: payment.student_id,
    amount: payment.amount,
    reason,
    before: { voided: 0 },
    after: { voided: 1 },
  });
  return { ok: true };
}
