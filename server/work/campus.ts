import type { User } from "@/lib/types";
import { collegeData } from "../college";
import { recordById } from "../catalog";
import {
  ApiError,
  change,
  choice,
  create,
  date,
  dayIST,
  db,
  get,
  library,
  office,
  records,
  requireRoles,
  rows,
  staff,
  text,
  type Row,
} from "./common";

export async function assetsData(u: User) {
  requireRoles(u, [...office, "librarian"]);
  return {
    items: await rows("asset-unit"),
    copies: await rows("book-copy"),
    loans: (await db.find("book_loans"))
      .filter((r) => r.copy_id)
      .map((r) => ({ ...r, overdue: !r.returned_at && r.due_date < dayIST() })),
  };
}
export async function assetsAction(u: User, action: string, b: Row) {
  if (action === "add-book-copy") {
    requireRoles(u, library);
    const book = await recordById(b.bookId, "books"),
      barcode = text(b.barcode, "accession / barcode", 80).toUpperCase();
    if (
      (await rows("book-copy", { bookId: book.id, status: { $ne: "Retired" } }))
        .length >= Number(book.copies)
    )
      throw new ApiError(
        "Increase the verified catalogue copy count before adding another physical copy.",
      );
    return create(
      u,
      "book-copy",
      {
        bookId: book.id,
        title: book.title,
        barcode,
        status: "Available",
        condition: "Good",
      },
      `barcode:${barcode}`,
    );
  }
  if (action === "issue-copy") {
    requireRoles(u, library);
    const c = await get(b.id, "book-copy"),
      borrower = await db.first("users", {
        id: text(b.borrowerId, "borrower"),
        status: "approved",
      });
    if (!borrower) throw new ApiError("Select an approved borrower.");
    if (
      c.status !== "Available" ||
      (await db.first("book_loans", { copy_id: c.id, returned_at: null }))
    )
      throw new ApiError("This copy is not available.", 409);
    const book = await recordById(c.bookId, "books"),
      active = await db.count("book_loans", {
        book_id: c.bookId,
        returned_at: null,
      });
    if (
      active >= Number(book.copies) ||
      (await db.first("book_loans", {
        book_id: c.bookId,
        borrower_id: borrower.id,
        returned_at: null,
      }))
    )
      throw new ApiError(
        "All copies are issued or this borrower already has the title.",
        409,
      );
    const due = date(b.dueDate);
    if (due < dayIST()) throw new ApiError("Due date cannot be in the past.");
    const id = crypto.randomUUID();
    await db.insert("book_loans", {
      id,
      book_id: c.bookId,
      copy_id: c.id,
      borrower_id: borrower.id,
      issued_at: new Date().toISOString(),
      due_date: due,
      issued_by: u.id,
      returned_at: null,
    });
    await change(u, c, b.version, { lastLoanId: id });
    return { ok: true, id };
  }
  if (action === "return-copy") {
    requireRoles(u, library);
    const c = await get(b.id, "book-copy"),
      loan = await db.first("book_loans", { copy_id: c.id, returned_at: null });
    if (!loan) throw new ApiError("This copy has no open loan.", 409);
    const condition = choice(b.condition, ["Good", "Damaged", "Lost"]),
      note = text(b.reason, "return / loss note", 1000);
    await db.update(
      "book_loans",
      { id: loan.id, returned_at: null },
      {
        returned_at: new Date().toISOString(),
        returned_by: u.id,
        return_condition: condition,
        return_note: note,
      },
    );
    return change(u, c, b.version, {
      condition,
      status:
        condition === "Good"
          ? "Available"
          : condition === "Lost"
            ? "Lost"
            : "Maintenance",
    });
  }
  if (action === "repair-copy") {
    requireRoles(u, library);
    const c = await get(b.id, "book-copy");
    if (!["Maintenance", "Lost"].includes(c.status))
      throw new ApiError("Only damaged or recovered copies can be restored.");
    return change(u, c, b.version, {
      status: "Available",
      condition: "Good",
      repairNote: text(b.reason, "repair / recovery note", 1000),
    });
  }
  if (action === "add-asset-unit") {
    requireRoles(u, office);
    const asset = await recordById(b.assetId, "inventory"),
      code = text(b.code, "unit code", 80).toUpperCase();
    if (
      (
        await rows("asset-unit", {
          assetId: asset.id,
          status: { $ne: "Retired" },
        })
      ).length >= Number(asset.quantity)
    )
      throw new ApiError(
        "Increase the verified inventory quantity before registering another unit.",
      );
    return create(
      u,
      "asset-unit",
      {
        assetId: asset.id,
        title: asset.name,
        code,
        status: "Available",
        ownerId: "",
        condition: "Good",
        location: text(b.location, "location", 200),
      },
      `asset-unit:${code}`,
    );
  }
  if (action === "allocate-asset" || action === "service-asset") {
    requireRoles(u, office);
    const r = await get(b.id, "asset-unit"),
      reason = text(b.reason, "handover / maintenance note", 1500);
    if (action === "allocate-asset") {
      if (r.status !== "Available")
        throw new ApiError("This unit is not available.", 409);
      const owner = await staff(b.ownerId);
      return change(u, r, b.version, {
        status: "Allocated",
        ownerId: owner.id,
        assignedTo: owner.name,
        assignedAt: new Date().toISOString(),
        reason,
      });
    }
    const status = choice(b.status, ["Available", "Maintenance", "Retired"]),
      nextService = b.nextService ? date(b.nextService) : "";
    return change(u, r, b.version, {
      status,
      ownerId: "",
      assignedTo: "",
      nextService,
      reason,
    });
  }
  throw new ApiError("Unknown resource action.");
}
export async function supportData(u: User) {
  const data = await collegeData(u),
    requests = data.requests.filter((r) =>
      ["Scholarship", "Placement", "Grievance"].includes(r.type),
    );
  // Extra case notes have exactly the same visibility as the original request.
  return {
    items: requests.map((r) => ({
      ...r,
      kind: "support-request",
      version: r.case_version || 0,
    })),
    checklists: await rows("opportunity-checklist"),
    notes: await rows("case-note", {
      requestId: { $in: requests.map((r) => r.id) },
    }),
  };
}
export async function supportAction(u: User, action: string, b: Row) {
  if (action === "save-checklist") {
    requireRoles(u, office);
    const type = choice(b.type, ["scholarships", "placements"]),
      op = await recordById(b.referenceId, type);
    const requirements = text(b.requirements, "document checklist", 2000)
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (requirements.length > 20)
      throw new ApiError("Use at most 20 checklist items.");
    const key = `checklist:${op.id}`,
      old = await db.first("work_items", { key });
    const values = {
      referenceId: op.id,
      title: op.title,
      requirements,
      status: "Active",
    };
    return old
      ? change(u, old, b.version, values)
      : create(u, "opportunity-checklist", values, key);
  }
  const data = await supportData(u),
    r = data.items.find((r) => r.id === b.id);
  if (!r)
    throw new ApiError("Application not found or outside your access.", 403);
  if (action === "case-evidence") {
    if (r.owner_id !== u.id)
      throw new ApiError("Only the applicant can submit evidence.", 403);
    const url = text(b.url, "document link", 1000);
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new ApiError("Use an HTTPS document link.");
    }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password)
      throw new ApiError("Use an HTTPS document link without credentials.");
    return create(u, "case-note", {
      requestId: r.id,
      ownerId: u.id,
      status: "Submitted",
      title: text(b.title, "document / evidence title"),
      url,
      note: text(b.note, "note", 1000, true),
    });
  }
  if (action === "manage-case") {
    requireRoles(u, r.type === "Grievance" ? ["principal", "admin"] : office);
    if (r.owner_id === u.id)
      throw new ApiError("You cannot manage your own case.", 403);
    if (Number(b.version) !== r.version)
      throw new ApiError("Application changed. Refresh first.", 409);
    const assignee = await staff(b.assigneeId);
    if (
      r.type === "Grievance"
        ? !["principal", "admin"].includes(assignee.role)
        : !office.includes(assignee.role)
    )
      throw new ApiError("Choose an authorized case handler.");
    const values = {
      case_version: r.version + 1,
      assignee_id: assignee.id,
      assignee_name: assignee.name,
      resolution_due: date(b.dueDate),
      case_stage: choice(b.stage, [
        "Document check",
        "Under review",
        "Interview scheduled",
        "Selected",
        "Not selected",
        "Resolved",
      ]),
      checklist_note: text(
        b.checklistNote,
        "document verification / resolution note",
        2000,
      ),
      interview_at: b.interviewAt ? date(b.interviewAt) : "",
      updated_at: new Date().toISOString(),
    };
    // Resolution does not change approval status; the existing authorized review remains the approval gate.
    await db.update("service_requests", { id: r.id }, values);
    return create(u, "case-note", {
      requestId: r.id,
      ownerId: r.owner_id,
      status: values.case_stage,
      title: "Case update",
      note: values.checklist_note,
      assigneeName: assignee.name,
      dueDate: values.resolution_due,
    });
  }
  throw new ApiError("Unknown student-support action.");
}
