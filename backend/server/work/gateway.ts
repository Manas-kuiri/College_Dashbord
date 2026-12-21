import { createHmac, timingSafeEqual } from "node:crypto";
import { transaction } from "@/backend/db";
import type { User } from "@/lib/types";
import { collectPayment, voidPayment } from "../payments";
import {
  ApiError,
  change,
  create,
  date,
  dayIST,
  db,
  finance,
  get,
  money,
  now,
  requireRoles,
  rows,
  student,
  text,
  type Row,
} from "./common";
const systemUser = {
  id: "razorpay-webhook",
  name: "Verified payment gateway",
  role: "admin",
} as User;
export const gatewayConfigured = () =>
  !!(
    process.env.RAZORPAY_KEY_ID &&
    process.env.RAZORPAY_KEY_SECRET &&
    process.env.RAZORPAY_WEBHOOK_SECRET
  );
export async function gatewayData(u: User) {
  requireRoles(u, [...finance, "student"]);
  const orders = await rows(
    "gateway-order",
    u.role === "student" ? { studentId: u.studentId } : {},
  );
  return {
    items: orders,
    keyId: gatewayConfigured() ? process.env.RAZORPAY_KEY_ID : "",
    enabled: gatewayConfigured(),
    settlements: u.role === "student" ? [] : await rows("settlement"),
    jobs: u.role === "student" ? [] : await rows("gateway-job"),
  };
}
export async function gatewayAction(u: User, action: string, b: Row) {
  if (action === "create-payment-order") {
    requireRoles(u, [...finance, "student"]);
    if (!gatewayConfigured())
      throw new ApiError(
        "Online payments are not configured. Contact the college Accounts office.",
        503,
      );
    const s = await student(
        u,
        u.role === "student" ? u.studentId : b.studentId,
        true,
      ),
      amount = money(b.amount, "payment amount", 0.01),
      paid = await db.sum("payments", "amount", {
        student_id: s.id,
        voided: 0,
      });
    const existing = await rows("gateway-order", {
      studentId: s.id,
      status: {
        $in: ["Queued", "Processing", "Ready", "Needs reconciliation"],
      },
    });
    if (existing.length)
      throw new ApiError(
        "A payment order is already open. Continue it or ask Accounts to reconcile it before creating another.",
        409,
      );
    if (amount > s.total_fee - paid)
      throw new ApiError("Amount exceeds the outstanding fee balance.");
    const r = await create(u, "gateway-order", {
      studentId: s.id,
      name: s.name,
      ownerId: u.id,
      amount,
      currency: "INR",
      status: "Queued",
      requestId: crypto.randomUUID(),
    });
    await create(u, "gateway-job", {
      orderId: r.id,
      operation: "order",
      status: "Queued",
    });
    return { ok: true, id: r.id };
  }
  if (action === "request-refund") {
    requireRoles(u, ["principal"]);
    const r = await get(b.id, "gateway-order");
    if (
      !["Captured", "Captured - review required"].includes(r.status) ||
      !r.providerPaymentId
    )
      throw new ApiError("Only captured orders can be refunded.");
    if (
      await db.first("work_items", {
        kind: "gateway-job",
        orderId: r.id,
        operation: "refund",
      })
    )
      throw new ApiError("This order already has a refund request.", 409);
    const reason = text(b.reason, "refund authorization", 1500);
    await create(u, "gateway-job", {
      orderId: r.id,
      operation: "refund",
      reason,
      status: "Queued",
      requestedBy: u.id,
    });
    return change(u, r, b.version, {
      refundStatus: "Requested",
      refundReason: reason,
    });
  }
  if (action === "record-settlement") {
    requireRoles(u, ["principal", "accountant"]);
    const r = await get(b.id, "gateway-order");
    if (r.status !== "Captured")
      throw new ApiError("Reconcile a captured payment.");
    const net = money(b.net, "bank credit"),
      fees = money(b.fees, "gateway fees"),
      adjustment = money(b.adjustment || "0", "other deductions");
    if (net + fees + adjustment !== r.amount)
      throw new ApiError(
        "Bank credit, gateway fees and deductions must equal the captured amount.",
      );
    return create(
      u,
      "settlement",
      {
        orderId: r.id,
        studentId: r.studentId,
        gross: r.amount,
        net,
        fees,
        adjustment,
        date: date(b.date),
        reference: text(b.reference, "bank settlement reference", 120),
        status: "Reconciled",
        note: text(b.reason, "statement reference / note", 1500),
      },
      `settlement:${r.id}`,
    );
  }
  throw new ApiError("Unknown online payment action.");
}

/** Raw body is authenticated before trusting any provider field. No browser callback can create receipts. */
export async function gatewayWebhook(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new ApiError("Webhook unavailable.", 503);
  const bytes = Buffer.from(await req.arrayBuffer()),
    signature = req.headers.get("x-razorpay-signature") || "";
  const expected = createHmac("sha256", secret).update(bytes).digest("hex");
  if (
    !/^[a-f0-9]{64}$/i.test(signature) ||
    !timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(expected, "hex"),
    )
  )
    throw new ApiError("Invalid webhook signature.", 401);
  let body: Row;
  try {
    body = JSON.parse(bytes.toString());
  } catch {
    throw new ApiError("Invalid webhook JSON.");
  }
  const eventId = text(req.headers.get("x-razorpay-event-id"), "event id", 200);
  const key = `gateway-event:${eventId}`;
  if (await db.first("work_items", { key }))
    return { ok: true, replayed: true };
  const payment = body.payload?.payment?.entity,
    refund = body.payload?.refund?.entity;
  const r = payment?.order_id
    ? await db.first("work_items", {
        kind: "gateway-order",
        providerOrderId: payment.order_id,
      })
    : refund?.payment_id
      ? await db.first("work_items", {
          kind: "gateway-order",
          providerPaymentId: refund.payment_id,
        })
      : null;
  // Retry unmatched known money events: the order worker may not yet have committed its provider ID.
  if (!r && ["payment.captured", "refund.processed"].includes(body.event))
    throw new ApiError("Order mapping not ready. Retry delivery.", 503);
  if (r && body.event === "payment.captured") {
    if (
      payment.amount !== r.amount ||
      payment.currency !== "INR" ||
      payment.status !== "captured" ||
      typeof payment.id !== "string"
    )
      throw new ApiError("Payment does not match the college order.", 409);
    if (r.providerPaymentId && r.providerPaymentId !== payment.id)
      throw new ApiError(
        "A different payment is already attached to this order.",
        409,
      );
    if (
      !["Captured", "Refunded", "Captured - review required"].includes(r.status)
    ) {
      const s = await db.first("students", { id: r.studentId }),
        paid = await db.sum("payments", "amount", {
          student_id: r.studentId,
          voided: 0,
        });
      let receiptId = "";
      if (s && r.amount <= s.total_fee - paid) {
        const method =
          payment.method === "upi"
            ? "UPI"
            : payment.method === "netbanking"
              ? "Bank transfer"
              : payment.method === "card"
                ? "Card"
                : "Online";
        const receipt = await collectPayment(systemUser, {
          requestId: r.requestId,
          studentId: r.studentId,
          amount: (r.amount / 100).toFixed(2),
          method,
          reference: payment.id,
          date: dayIST(),
          note: `Provider-verified online payment (${String(payment.method || "unspecified").slice(0, 40)})`,
        });
        receiptId = receipt.id;
      }
      await change(systemUser, r, r.version, {
        status: receiptId ? "Captured" : "Captured - review required",
        providerPaymentId: payment.id,
        receiptId,
        capturedAt: now(),
      });
    }
  }
  if (r && body.event === "payment.failed" && !r.providerPaymentId)
    await change(systemUser, r, r.version, {
      status: "Failed",
      failureCode: String(payment?.error_code || "payment_failed").slice(
        0,
        100,
      ),
    });
  if (r && body.event === "refund.processed") {
    if (
      refund.currency !== "INR" ||
      !Number.isSafeInteger(refund.amount) ||
      refund.amount <= 0 ||
      typeof refund.id !== "string"
    )
      throw new ApiError("Invalid confirmed refund.", 409);
    const refundKey = `payment-refund:${refund.id}`;
    if (!(await db.first("work_items", { key: refundKey }))) {
      const refundedAmount = (r.refundedAmount || 0) + refund.amount;
      if (refundedAmount > r.amount)
        throw new ApiError("Refund exceeds the captured amount.", 409);
      await create(
        systemUser,
        "payment-refund",
        {
          orderId: r.id,
          studentId: r.studentId,
          providerRefundId: refund.id,
          amount: refund.amount,
          status: "Processed",
        },
        refundKey,
      );
      if (r.receiptId) {
        await db.update(
          "payments",
          { id: r.receiptId },
          { refunded_amount: refundedAmount },
        );
        if (refundedAmount === r.amount)
          await voidPayment(systemUser, {
            id: r.receiptId,
            reason: `Full provider refund ${refund.id}`,
          });
      }
      await change(systemUser, r, r.version, {
        status: refundedAmount === r.amount ? "Refunded" : r.status,
        refundedAmount,
        refundStatus:
          refundedAmount === r.amount ? "Processed" : "Partially refunded",
        refundProviderId: refund.id,
        refundedAt: now(),
      });
    }
  }
  await create(
    systemUser,
    "gateway-event",
    { event: body.event, orderId: r?.id || "", status: "Processed" },
    key,
  );
  return { ok: true };
}

/** An outbox worker performs external POSTs outside retryable MongoDB transactions.
 * Ambiguous network failures are never automatically retried: reconcile in provider dashboard first. */
export async function runGatewayJobs() {
  if (!gatewayConfigured()) return { processed: 0 };
  let processed = 0;
  for (const candidate of await rows("gateway-job", { status: "Queued" })) {
    const claimed = await transaction(async () => {
      const j = await get(candidate.id, "gateway-job");
      if (j.status !== "Queued") return null;
      await change(systemUser, j, j.version, {
        status: "Processing",
        startedAt: now(),
      });
      return { job: j, order: await get(j.orderId, "gateway-order") };
    });
    if (!claimed) continue;
    const { job, order } = claimed;
    try {
      const endpoint =
        job.operation === "order"
          ? "orders"
          : `payments/${encodeURIComponent(order.providerPaymentId)}/refund`;
      const payload =
        job.operation === "order"
          ? {
              amount: order.amount,
              currency: "INR",
              receipt: order.id,
              notes: { college_order: order.id },
            }
          : {
              amount: order.amount - (order.refundedAmount || 0),
              notes: { college_order: order.id, authorization: job.id },
            };
      const response = await fetch(`https://api.razorpay.com/v1/${endpoint}`, {
        method: "POST",
        headers: {
          Authorization:
            "Basic " +
            Buffer.from(
              process.env.RAZORPAY_KEY_ID +
                ":" +
                process.env.RAZORPAY_KEY_SECRET,
            ).toString("base64"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      });
      const result = (await response.json()) as Row;
      if (!response.ok || typeof result.id !== "string")
        throw new Error("Provider response needs reconciliation.");
      await transaction(async () => {
        const j = await get(job.id),
          r = await get(order.id);
        await change(systemUser, j, j.version, {
          status: "Sent",
          providerId: result.id,
        });
        if (job.operation === "order")
          await change(systemUser, r, r.version, {
            status: "Ready",
            providerOrderId: result.id,
          });
        else
          await change(systemUser, r, r.version, {
            refundStatus: "Processing",
            refundProviderId: result.id,
          });
      });
      processed++;
    } catch {
      await transaction(async () => {
        const j = await get(job.id),
          r = await get(order.id);
        await change(systemUser, j, j.version, {
          status: "Needs reconciliation",
          error:
            "Provider call failed or timed out. Do not repeat the POST until the provider account is reconciled.",
        });
        if (job.operation === "order")
          await change(systemUser, r, r.version, {
            status: "Needs reconciliation",
          });
      });
    }
  }
  return { processed };
}
