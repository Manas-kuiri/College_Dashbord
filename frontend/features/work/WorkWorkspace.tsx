import { workText } from "@/lib/work-language";
import { useCallback, useEffect, useState } from "react";
import type { User } from "@/lib/types";
import { workModules, type WorkAction } from "@/lib/workspace";
import { api, csvDownload, money } from "@/lib/utils";
import { Modal } from "@/components/ui/Primitives";
import { WorkForm } from "./WorkForm";
import { BulkImport } from "./BulkImport";
type Row = Record<string, any>;
const label = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
const visible = [
  "name",
  "title",
  "documentType",
  "className",
  "subject",
  "date",
  "from",
  "to",
  "period",
  "start",
  "end",
  "room",
  "seat",
  "status",
  "eligibility",
  "attendancePercent",
  "duePaise",
  "grade",
  "score",
  "maxScore",
  "percentage",
  "passed",
  "credits",
  "days",
  "allowance",
  "leaveType",
  "net",
  "basic",
  "allowances",
  "deductions",
  "amount",
  "refundStatus",
  "reference",
  "barcode",
  "code",
  "condition",
  "location",
  "assignedTo",
  "dueDate",
  "resolution_due",
  "assignee_name",
  "case_stage",
  "requirements",
  "reason",
  "response",
  "detail",
  "note",
  "verificationNote",
  "calculationNote",
  "validUntil",
  "serial",
  "source",
  "total",
  "present",
  "excused",
  "hours",
  "rowCount",
  "error",
];
const amounts = new Set([
  "net",
  "basic",
  "allowances",
  "deductions",
  "amount",
  "duePaise",
]);
function display(k: string, v: any) {
  if (v === null) return "Not available";
  if (amounts.has(k) && typeof v === "number") return money(v);
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.join(" · ");
  return String(v);
}
function permitted(a: WorkAction, r: Row, u: User) {
  if (
    a.target !== r.kind ||
    !a.roles.includes(u.role) ||
    (a.statuses && !a.statuses.includes(r.status))
  )
    return false;
  if (a.name === "cancel-leave") return r.ownerId === u.id;
  if (a.name === "case-evidence") return r.owner_id === u.id;
  if (["review-leave", "review-attendance-correction"].includes(a.name))
    return r.ownerId !== u.id;
  if (a.name === "manage-case")
    return (
      r.owner_id !== u.id &&
      (r.type !== "Grievance" || ["principal", "admin"].includes(u.role))
    );
  if (a.name === "complete-task")
    return (
      r.ownerId === u.id ||
      r.createdBy === u.id ||
      ["principal", "admin"].includes(u.role)
    );
  return true;
}
async function checkout(row: Row, keyId: string, onComplete: () => void) {
  if (!(window as any).Razorpay)
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => resolve();
      s.onerror = () => {
        s.remove();
        reject(
          new Error("Could not load the payment provider. Please try again."),
        );
      };
      document.head.appendChild(s);
    });
  const payment = new (window as any).Razorpay({
    key: keyId,
    order_id: row.providerOrderId,
    amount: row.amount,
    currency: "INR",
    name: "Raghunathpur College",
    description: "College fees",
    handler: onComplete,
    modal: { ondismiss: onComplete },
  });
  payment.open();
}
export function WorkWorkspace({
  module,
  user,
  language = "en",
}: {
  module: string;
  user: User;
  language?: string;
}) {
  const t = (v: string) => workText(v, language);
  const def = workModules[module],
    [data, setData] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState<{
      action: WorkAction;
      row?: Row;
    } | null>(null),
    [limit, setLimit] = useState(30);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api(`/api/work?module=${encodeURIComponent(module)}`));
      setError("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [module]);
  useEffect(() => {
    void load();
  }, [load]);
  async function save(values: Row) {
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/work", {
        ...values,
        module,
        action: selected!.action.name,
      });
      setSelected(null);
      setMessage(result.message || "Saved successfully.");
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const tableGroups = data
    ? Object.entries(data).filter(
        ([k, v]) => Array.isArray(v) && !["timetable"].includes(k),
      )
    : [];
  const flat = tableGroups
    .flatMap(([, v]) => v as Row[])
    .filter((r) => r && typeof r === "object");
  const globals = def.actions.filter(
    (a) => !a.target && a.roles.includes(user.role),
  );
  const filtered = (items: Row[]) =>
    items.filter(
      (r) =>
        visible.some(
          (k) =>
            r[k] !== undefined &&
            display(k, r[k]).toLowerCase().includes(search.toLowerCase()),
        ) ||
        String(r.id || "")
          .toLowerCase()
          .includes(search.toLowerCase()),
    );
  return (
    <section className="work-space" aria-label={def.title}>
      <div className="work-intro">
        <div>
          <span className="work-eyebrow">RAGHUNATHPUR COLLEGE · WORKSPACE</span>
          <h2>{language === "bn" ? def.bn : def.title}</h2>
          <p>{def.description}</p>
        </div>
        <button className="btn secondary" disabled={loading} onClick={load}>
          {language === "bn" ? "রিফ্রেশ" : "Refresh"}
        </button>
      </div>
      {error && (
        <div className="work-alert" role="alert">
          {error}
        </div>
      )}
      {message && (
        <p className="work-success" role="status">
          {message}
        </p>
      )}
      {loading && !data ? (
        <p role="status">Loading your workspace…</p>
      ) : (
        data && (
          <>
            {data.metrics && (
              <div className="work-metrics">
                {Object.entries(data.metrics).map(([k, v]) => (
                  <div key={k}>
                    <strong>{String(v)}</strong>
                    <span>{label(k)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="work-toolbar">
              {globals.map((a) => (
                <button
                  className="btn primary"
                  key={a.name}
                  onClick={() => {
                    setError("");
                    setSelected({ action: a });
                  }}
                >
                  {t(a.label)}
                </button>
              ))}
              <label className="work-search">
                <span className="sr-only">Search this workspace</span>
                <input
                  type="search"
                  placeholder={
                    language === "bn" ? "খুঁজুন…" : "Search records…"
                  }
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setLimit(30);
                  }}
                />
              </label>
              <button
                className="btn secondary"
                disabled={!flat.length}
                onClick={() =>
                  csvDownload(
                    "college-" + module,
                    filtered(flat).map((r) =>
                      Object.fromEntries(
                        ["id", ...visible].map((k) => [
                          k,
                          r[k] === undefined ? "" : display(k, r[k]),
                        ]),
                      ),
                    ),
                  )
                }
              >
                {t("Export CSV")}
              </button>
            </div>
            {module === "data-import" && (
              <BulkImport user={user} onChanged={load} />
            )}
            {module === "online-fees" && !data.enabled && (
              <p className="work-alert">
                Online payment is not enabled. Accounts can continue using the
                existing fee collection screen. Configure the gateway and worker
                before accepting payments here.
              </p>
            )}
            {data.policy && (
              <details className="work-policy">
                <summary>
                  Current working-week policy (version {data.policy.version})
                </summary>
                <p>
                  Weekdays: {data.policy.workingDays.join(", ")} (0 = Sunday).
                  Holidays: {data.policy.holidays.join(", ") || "None saved"}.
                </p>
                <p>{data.policy.note}</p>
              </details>
            )}
            {data.configuration && (
              <div className="work-policy">
                <h3>Configuration checks</h3>
                {Object.entries(data.configuration).map(([k, v]) => (
                  <p key={k}>
                    <strong>{label(k)}:</strong>{" "}
                    {typeof v === "boolean"
                      ? v
                        ? "Configured"
                        : "Not configured"
                      : String(v)}
                  </p>
                ))}
                <p>
                  Run the scheduled operations check to populate backup status.
                  Recording a restore drill is evidence tracking; it does not
                  perform a restore.
                </p>
                <button
                  className="btn secondary"
                  onClick={async () => {
                    try {
                      const result = await api("/api/work", {
                        module: "operations",
                        action: "export-awards",
                      });
                      csvDownload("institution-awards-staging", result.rows);
                    } catch (e: any) {
                      setError(e.message);
                    }
                  }}
                >
                  Export published awards for institutional mapping
                </button>
              </div>
            )}
            {tableGroups.map(([group, raw]) => {
              const items = filtered(raw as Row[]);
              if (!items.length && group !== "items") return null;
              return (
                <section className="work-group" key={group}>
                  <div className="work-group-heading">
                    <h3>
                      {group === "items" ? t("Records") : t(label(group))}
                    </h3>
                    <span>{items.length} records</span>
                  </div>
                  {!items.length ? (
                    <p className="work-empty">
                      No records to show.{" "}
                      {globals.length
                        ? "Use an action above to get started."
                        : "Updates will appear here when they are available."}
                    </p>
                  ) : (
                    <div className="work-cards">
                      {items.slice(0, limit).map((r, i) => {
                        const actions = def.actions.filter((a) =>
                          permitted(a, r, user),
                        );
                        const download =
                          (r.kind === "document" && r.status === "Issued") ||
                          (r.kind === "payslip" && r.status === "Approved") ||
                          (r.kind === "exam-application" &&
                            r.status === "Approved");
                        return (
                          <article
                            key={r.id || i}
                            className={
                              "work-card " + (r.overdue ? "is-overdue" : "")
                            }
                          >
                            <div className="work-card-heading">
                              <h4>
                                {r.title ||
                                  r.name ||
                                  r.documentType ||
                                  r.subject ||
                                  r.code ||
                                  (r.kind && label(r.kind)) ||
                                  "Record"}
                              </h4>
                              {r.status && (
                                <span
                                  className={
                                    "work-status " +
                                    ([
                                      "Approved",
                                      "Issued",
                                      "Published",
                                      "Completed",
                                      "Reconciled",
                                    ].includes(r.status)
                                      ? "positive"
                                      : "")
                                  }
                                >
                                  {t(r.status)}
                                </span>
                              )}
                            </div>
                            <dl>
                              {visible
                                .filter(
                                  (k) =>
                                    r[k] !== undefined &&
                                    !["title", "status"].includes(k),
                                )
                                .map((k) => (
                                  <div key={k}>
                                    <dt>{t(label(k))}</dt>
                                    <dd>{t(display(k, r[k]))}</dd>
                                  </div>
                                ))}
                            </dl>
                            {Array.isArray(r.marks) && r.marks.length > 0 && (
                              <details>
                                <summary>
                                  Attendance entries ({r.marks.length})
                                </summary>
                                {r.marks.map((m: Row) => (
                                  <div className="work-mark" key={m.id}>
                                    <span>
                                      {m.name}: <strong>{m.status}</strong>
                                    </span>
                                    {def.actions
                                      .filter(
                                        (a) =>
                                          a.target === "lesson-mark" &&
                                          a.roles.includes(user.role),
                                      )
                                      .map((a) => (
                                        <button
                                          className="btn secondary small"
                                          key={a.name}
                                          onClick={() =>
                                            setSelected({
                                              action: a,
                                              row: {
                                                ...m,
                                                kind: "lesson-mark",
                                              },
                                            })
                                          }
                                        >
                                          {t(a.label)}
                                        </button>
                                      ))}
                                  </div>
                                ))}
                              </details>
                            )}
                            <div className="work-card-actions">
                              {actions.map((a) => (
                                <button
                                  className="btn secondary small"
                                  key={a.name}
                                  onClick={() => {
                                    setError("");
                                    setSelected({ action: a, row: r });
                                  }}
                                >
                                  {t(a.label)}
                                </button>
                              ))}
                              {download && (
                                <a
                                  className="btn primary small"
                                  href={`/api/document-pdf?id=${encodeURIComponent(r.id)}`}
                                >
                                  {t("Download PDF")}
                                </a>
                              )}
                              {r.page && (
                                <a
                                  className="btn secondary small"
                                  href={"#" + r.page}
                                >
                                  {t("Open workspace")}
                                </a>
                              )}
                              {module === "tasks" &&
                                r.kind === "task" &&
                                !r.read && (
                                  <button
                                    className="btn secondary small"
                                    onClick={async () => {
                                      try {
                                        await api("/api/work", {
                                          module,
                                          action: "read-task",
                                          id: r.id,
                                        });
                                        await load();
                                      } catch (e: any) {
                                        setError(e.message);
                                      }
                                    }}
                                  >
                                    {t("Mark read")}
                                  </button>
                                )}
                              {r.kind === "gateway-order" &&
                                r.status === "Ready" && (
                                  <button
                                    className="btn primary"
                                    onClick={async () => {
                                      try {
                                        await checkout(r, data.keyId, () => {
                                          setMessage(
                                            "Checking payment status. Your receipt appears after gateway verification; refresh shortly.",
                                          );
                                          void load();
                                        });
                                      } catch (e: any) {
                                        setError(e.message);
                                      }
                                    }}
                                  >
                                    {t("Pay securely")}
                                  </button>
                                )}
                              {r.url && (
                                <a
                                  href={r.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Open submitted document link
                                </a>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
            {flat.length > limit && (
              <button
                className="btn secondary"
                onClick={() => setLimit((v) => v + 30)}
              >
                {t("Show more records")}
              </button>
            )}
          </>
        )
      )}
      {selected && data && (
        <Modal
          title={t(selected.action.label)}
          onClose={() => {
            if (!busy) setSelected(null);
          }}
        >
          <div className="padded">
            {selected.row && (
              <p>
                {selected.row.title ||
                  selected.row.name ||
                  selected.row.className}
              </p>
            )}
            {error && (
              <p role="alert" className="work-alert">
                {error}
              </p>
            )}
            <WorkForm
              key={selected.action.name + selected.row?.id}
              action={selected.action}
              row={selected.row}
              data={data}
              user={user}
              language={language}
              onSubmit={save}
              busy={busy}
            />
          </div>
        </Modal>
      )}
    </section>
  );
}
