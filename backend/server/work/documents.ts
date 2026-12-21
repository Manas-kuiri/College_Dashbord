import { randomBytes } from "node:crypto";
import type { User } from "@/lib/types";
import {
  ApiError,
  change,
  choice,
  create,
  date,
  db,
  get,
  now,
  office,
  requireRoles,
  rows,
  student,
  text,
  type Row,
} from "./common";

export async function documentsData(u: User) {
  requireRoles(u, [...office, "student"]);
  const items = await rows(
    "document",
    u.role === "student" ? { studentId: u.studentId } : {},
  );
  return { items: items.map(({ verificationToken, ...r }) => r) };
}
export async function documentsAction(u: User, action: string, b: Row) {
  if (action === "request-document") {
    requireRoles(u, [...office, "student"]);
    const s = await student(
      u,
      u.role === "student" ? u.studentId : b.studentId,
      true,
    );
    const documentType = choice(b.documentType, [
      "Student ID",
      "Bonafide certificate",
      "Enrollment certificate",
      "Course completion certificate",
    ]);
    if (
      await db.first("work_items", {
        kind: "document",
        studentId: s.id,
        documentType,
        status: { $in: ["Pending", "Verified"] },
      })
    )
      throw new ApiError("This document request is already pending.", 409);
    return create(u, "document", {
      studentId: s.id,
      name: s.name,
      className: s.class_name,
      roll: s.roll,
      documentType,
      purpose: text(b.purpose, "purpose", 1000),
      ownerId: u.id,
      status: "Pending",
    });
  }
  if (action === "verify-document") {
    requireRoles(u, office);
    const r = await get(b.id, "document");
    if (r.status !== "Pending")
      throw new ApiError("Only pending documents can be verified.", 409);
    return change(u, r, b.version, {
      status: choice(b.status, ["Verified", "Rejected"]),
      verificationNote: text(b.reason, "office verification note", 1500),
      verifiedBy: u.id,
    });
  }
  if (action === "issue-document") {
    requireRoles(u, ["principal"]);
    const r = await get(b.id, "document");
    if (r.status !== "Verified")
      throw new ApiError("Office verification is required before issue.", 409);
    const s = await student(u, r.studentId, true),
      validUntil = date(b.validUntil, "valid-until date");
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    if (validUntil < today)
      throw new ApiError("Validity cannot be in the past.");
    const profile = JSON.parse(s.profile || "{}");
    if (r.documentType === "Student ID") {
      const photo = await db.first("student_files", {
        id: profile.photoId,
        student_id: s.id,
        kind: "photo",
      });
      if (!photo || !["image/png", "image/jpeg"].includes(photo.mime_type))
        throw new ApiError(
          "Student ID requires a verified PNG or JPEG photograph. The Office can update the admission photograph.",
        );
    }
    return change(u, r, b.version, {
      status: "Issued",
      name: s.name,
      roll: s.roll,
      className: s.class_name,
      photoId:
        profile.documents?.photo?.id ||
        profile.photo?.id ||
        profile.photoId ||
        "",
      statement: text(
        b.statement,
        "approved certificate wording",
        r.documentType === "Student ID" ? 180 : 1500,
      ),
      validUntil,
      issuedAt: now(),
      issuedBy: u.id,
      issuerName: u.name,
      serial: "RC-" + r.id.slice(0, 8).toUpperCase(),
      verificationToken: randomBytes(24).toString("hex"),
    });
  }
  if (action === "revoke-document") {
    requireRoles(u, ["principal"]);
    const r = await get(b.id, "document");
    if (r.status !== "Issued")
      throw new ApiError("Only an issued document can be revoked.", 409);
    return change(u, r, b.version, {
      status: "Revoked",
      revokedAt: now(),
      revocationReason: text(b.reason, "revocation reason", 1000),
    });
  }
  throw new ApiError("Unknown document action.");
}
