import "dotenv/config";
import { createHmac } from "node:crypto";
import { closeDatabase, transaction } from "../db";
import { db, get, change, rows } from "../server/work/common";
import { gatewayConfigured, gatewayWebhook } from "../server/work/gateway";
import type { User } from "../../lib/types";
const actor = {
  id: "owner-gateway-reconciliation",
  name: "Server owner reconciliation",
  role: "admin",
} as User;
const [localId, providerId] = process.argv.slice(2);
try {
  if (!localId || !/^order_[A-Za-z0-9]+$/.test(providerId || ""))
    throw new Error(
      "Use npm run payments:reconcile -- COLLEGE_ORDER_ID PROVIDER_ORDER_ID",
    );
  if (!gatewayConfigured())
    throw new Error("Configure gateway server credentials first.");
  const auth =
    "Basic " +
    Buffer.from(
      process.env.RAZORPAY_KEY_ID + ":" + process.env.RAZORPAY_KEY_SECRET,
    ).toString("base64");
  async function fetchProvider(path: string) {
    const response = await fetch("https://api.razorpay.com/v1/" + path, {
      headers: { Authorization: auth },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error("Provider lookup failed. Check the account and IDs.");
    return (await response.json()) as any;
  }
  const provider = await fetchProvider("orders/" + providerId),
    local = await get(localId, "gateway-order");
  if (
    provider.id !== providerId ||
    provider.receipt !== local.id ||
    provider.amount !== local.amount ||
    provider.currency !== "INR"
  )
    throw new Error(
      "Provider order does not match the college receipt reference, amount and currency. Nothing was changed.",
    );
  await transaction(async () => {
    const r = await get(localId, "gateway-order");
    if (r.providerOrderId && r.providerOrderId !== providerId)
      throw new Error(
        "College order already points to a different provider order.",
      );
    if (
      await db.first("work_items", {
        kind: "gateway-order",
        providerOrderId: providerId,
        id: { $ne: localId },
      })
    )
      throw new Error("Provider order is already linked elsewhere.");
    await change(actor, r, r.version, {
      providerOrderId: providerId,
      status: [
        "Queued",
        "Processing",
        "Needs reconciliation",
        "Failed",
      ].includes(r.status)
        ? "Ready"
        : r.status,
    });
    for (const j of await rows("gateway-job", {
      orderId: localId,
      operation: "order",
    }))
      if (j.status !== "Sent")
        await change(actor, j, j.version, {
          status: "Sent",
          providerId,
          reconciled: true,
        });
  });
  const result = await fetchProvider("orders/" + providerId + "/payments");
  for (const payment of result.items || [])
    if (payment.status === "captured") {
      const body = JSON.stringify({
          event: "payment.captured",
          payload: { payment: { entity: payment } },
        }),
        signature = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET!)
          .update(body)
          .digest("hex");
      await transaction(() =>
        gatewayWebhook(
          new Request("http://localhost/api/gateway-webhook", {
            method: "POST",
            headers: {
              "x-razorpay-signature": signature,
              "x-razorpay-event-id": "owner-reconciled-" + payment.id,
            },
            body,
          }),
        ),
      );
    }
  console.log(
    "Provider order verified and linked. Captured payments were reconciled. Review Online fees and the provider refund ledger for any outstanding refunds.",
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Gateway reconciliation failed.",
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
