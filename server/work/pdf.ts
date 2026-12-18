import "regenerator-runtime/runtime.js";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { User } from "@/lib/types";
import { protectedAccountIds } from "../account-protection";
import { ApiError, db, get, office, scope, text, type Row } from "./common";
const require = createRequire(import.meta.url);
const escape = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

export async function verifyDocument(token: string) {
  if (!/^[a-f0-9]{48}$/.test(token))
    throw new ApiError("Document not found.", 404);
  const d = await db.first("work_items", {
    kind: "document",
    verificationToken: token,
  });
  if (!d) throw new ApiError("Document not found.", 404);
  const enrolled =
    d.documentType !== "Student ID" ||
    !!(await db.first("students", { id: d.studentId, status: "Active" }));
  const valid =
    d.status === "Issued" &&
    enrolled &&
    d.validUntil >=
      new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  // Public bearer verification reveals only the serial/type/status, never the student's identity or college records.
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verify college document</title><body style="font:18px system-ui;max-width:560px;margin:10vh auto;padding:24px"><h1>Raghunathpur College</h1><h2>${valid ? "Valid document" : "Document not currently valid"}</h2><p>${escape(d.documentType)}</p><p>Serial: ${escape(d.serial)}</p><p>Status: ${escape(d.status)} · Valid until ${escape(d.validUntil)}</p><p>Compare this serial with the PDF. This lookup does not disclose student details.</p></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
export async function makePDF(
  title: string,
  lines: string[],
  qr?: string,
  photo?: { bytes: Uint8Array; type: string },
) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(title);
  doc.setAuthor("Raghunathpur College");
  const en = await doc.embedFont(
    await readFile(
      require.resolve("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff"),
    ),
    { subset: true },
  );
  const bn = await doc.embedFont(
    await readFile(
      require.resolve("@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-400-normal.woff"),
    ),
    { subset: true },
  );
  let page = doc.addPage([595, 842]),
    y = 790;
  if (photo) {
    const img =
      photo.type === "image/png"
        ? await doc.embedPng(photo.bytes)
        : await doc.embedJpg(photo.bytes);
    const fitted = img.scaleToFit(64, 70);
    page.drawImage(img, {
      x: 475,
      y: 755,
      width: fitted.width,
      height: fitted.height,
    });
  }
  const newPage = () => {
    page = doc.addPage([595, 842]);
    y = 790;
  };
  function line(value: string, size = 11) {
    let x = 48;
    const parts = value
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
      .split(/(\s+|[\u0980-\u09ff]+)/);
    for (const part of parts.filter(Boolean)) {
      const font = /[\u0980-\u09ff]/.test(part) ? bn : en;
      const width = font.widthOfTextAtSize(part, size);
      if (x + width > 545 && x > 48) {
        y -= 20;
        x = 48;
      }
      if (y < 65) newPage();
      page.drawText(part, { x, y, size, font, color: rgb(0.1, 0.17, 0.22) });
      x += width;
    }
    y -= 25;
  }
  line("Raghunathpur College", 23);
  line(title, 17);
  y -= 15;
  for (const l of lines) line(l);
  if (qr) {
    if (y < 170) newPage();
    const png = await doc.embedPng(
      await QRCode.toBuffer(qr, { width: 160, margin: 1 }),
    );
    page.drawImage(png, { x: 48, y: y - 110, width: 100, height: 100 });
    y -= 135;
    line("Scan to check the document serial and current validity.", 9);
  }
  for (const [i, p] of doc.getPages().entries())
    p.drawText(`Raghunathpur College | ${i + 1} / ${doc.getPageCount()}`, {
      x: 48,
      y: 30,
      size: 9,
      font: en,
      color: rgb(0.4, 0.45, 0.5),
    });
  return doc.save();
}
async function makeStudentID(
  r: Row,
  photo: { bytes: Uint8Array; type: string },
  qr: string,
) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle("Raghunathpur College student ID");
  const en = await doc.embedFont(
    await readFile(
      require.resolve("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff"),
    ),
    { subset: true },
  );
  const bn = await doc.embedFont(
    await readFile(
      require.resolve("@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-400-normal.woff"),
    ),
    { subset: true },
  );
  const front = doc.addPage([243, 153]),
    back = doc.addPage([243, 153]);
  const green = rgb(0.08, 0.28, 0.22),
    muted = rgb(0.35, 0.44, 0.4);
  for (const p of [front, back]) {
    p.drawRectangle({ x: 0, y: 119, width: 243, height: 34, color: green });
    p.drawText("Raghunathpur College", {
      x: 12,
      y: 133,
      size: 12,
      font: en,
      color: rgb(1, 1, 1),
    });
    p.drawText("STUDENT IDENTITY CARD", {
      x: 12,
      y: 123,
      size: 5.7,
      font: en,
      color: rgb(0.8, 0.94, 0.87),
    });
  }
  const wrap = (
    page: typeof front,
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
  ) => {
    const parts = (v: string) =>
      v
        .split(/([\u0980-\u09ff]+)/)
        .filter(Boolean)
        .map((text) => ({
          text,
          font: /[\u0980-\u09ff]/.test(text) ? bn : en,
        }));
    const measure = (v: string) =>
      parts(v).reduce((n, p) => n + p.font.widthOfTextAtSize(p.text, size), 0);
    const draw = (v: string, y: number) => {
      let dx = x;
      const fittedSize = Math.min(
        size,
        (size * width) / Math.max(1, measure(v)),
      );
      for (const p of parts(v)) {
        page.drawText(p.text, {
          x: dx,
          y,
          size: fittedSize,
          font: p.font,
          color: green,
        });
        dx += p.font.widthOfTextAtSize(p.text, fittedSize);
      }
    };
    let line = "",
      cursor = y;
    for (const word of value.split(/\s+/)) {
      const candidate = line ? line + " " + word : word;
      if (measure(candidate) > width && line) {
        draw(line, cursor);
        cursor -= size + 3;
        line = word;
      } else line = candidate;
    }
    if (line) draw(line, cursor);
    return cursor - size - 5;
  };
  const image =
    photo.type === "image/png"
      ? await doc.embedPng(photo.bytes)
      : await doc.embedJpg(photo.bytes);
  const fit = image.scaleToFit(57, 70);
  front.drawImage(image, {
    x: 171,
    y: 36,
    width: fit.width,
    height: fit.height,
  });
  let y = wrap(front, r.name, 12, 101, 147, 9);
  y = wrap(front, `Admission: ${r.roll}`, 12, y, 147, 7);
  wrap(front, r.className, 12, y, 147, 7);
  front.drawText(r.serial, { x: 12, y: 14, size: 7, font: en, color: muted });
  front.drawText(`Valid: ${r.validUntil}`, {
    x: 145,
    y: 14,
    size: 6,
    font: en,
    color: muted,
  });
  wrap(back, r.statement, 12, 105, 219, 6.3);
  const code = await doc.embedPng(
    await QRCode.toBuffer(qr, { width: 256, margin: 1 }),
  );
  back.drawImage(code, { x: 12, y: 10, width: 64, height: 64 });
  wrap(back, "Scan to check this card's current validity.", 87, 66, 142, 6.8);
  wrap(back, `Issued: ${r.issuedAt.slice(0, 10)}`, 87, 38, 142, 6.5);
  wrap(back, r.serial, 87, 22, 142, 6.5);
  return doc.save();
}
export async function privatePDF(u: User, id: string) {
  const r = await get(id);
  let title = "",
    lines: string[] = [],
    qr: string | undefined,
    photo: { bytes: Uint8Array; type: string } | undefined;
  if (r.kind === "document") {
    if (
      !office.includes(u.role) &&
      !(u.role === "student" && r.studentId === u.studentId)
    )
      throw new ApiError("Document access denied.", 403);
    if (r.status !== "Issued")
      throw new ApiError(
        "This document is not issued or has been revoked.",
        409,
      );
    title = r.documentType;
    lines = [
      `Serial: ${r.serial}`,
      `Name: ${r.name}`,
      `Admission number: ${r.roll}`,
      `Semester: ${r.className}`,
      "",
      r.statement,
      "",
      `Issued: ${r.issuedAt.slice(0, 10)} | Valid until: ${r.validUntil}`,
      `Authorized by: ${r.issuerName}`,
      "Issued through the college portal. No handwritten signature is reproduced.",
    ];
    qr = new URL(
      `/api/document-verify?token=${r.verificationToken}`,
      process.env.APP_ORIGIN || "http://localhost:5173",
    ).href;
    if (r.documentType === "Student ID" && r.photoId) {
      const f = await db.first("student_files", {
          id: r.photoId,
          student_id: r.studentId,
        }),
        object = f
          ? await db.first("student_file_data", { id: r.photoId })
          : null;
      if (object && ["image/png", "image/jpeg"].includes(f.mime_type))
        photo = {
          bytes: new Uint8Array(object.bytes.buffer),
          type: f.mime_type,
        };
      else
        throw new ApiError(
          "Ask the Office to upload a PNG/JPEG ID photograph and reissue this ID.",
        );
    }
  } else if (r.kind === "payslip") {
    if (
      r.ownerId !== u.id &&
      !(
        ["principal", "accountant"].includes(u.role) &&
        !r.principalPrivate &&
        !(await protectedAccountIds()).has(r.ownerId)
      )
    )
      throw new ApiError("Payslip access denied.", 403);
    if (r.status !== "Approved")
      throw new ApiError("Payslip is not approved.", 409);
    title = `Payslip - ${r.period}`;
    lines = [
      `Employee: ${r.name}`,
      `Reference: ${r.id}`,
      `Basic: INR ${(r.basic / 100).toFixed(2)}`,
      `Allowances: INR ${(r.allowances / 100).toFixed(2)}`,
      `Deductions: INR ${(r.deductions / 100).toFixed(2)}`,
      `Net payable: INR ${(r.net / 100).toFixed(2)}`,
      r.calculationNote,
      "Approval does not itself confirm a bank transfer.",
    ];
  } else if (r.kind === "exam-application") {
    if (
      u.role === "student"
        ? r.studentId !== u.studentId
        : !["principal", "admin", "exam_officer"].includes(u.role)
    )
      throw new ApiError("Admit card access denied.", 403);
    if (r.status !== "Approved")
      throw new ApiError("Application is not approved.", 409);
    title = "Examination admit card";
    lines = [
      r.title,
      `Candidate: ${r.name}`,
      `Admission number: ${r.roll}`,
      `Batch: ${r.className}`,
      `Subject: ${r.subject}`,
      `Exam date: ${r.date}`,
      `Room: ${r.room} | Seat: ${r.seat}`,
      `Admit number: ${r.admitNumber}`,
      "Bring your college ID and follow the examination office instructions.",
    ];
  } else
    throw new ApiError("This record does not have a downloadable PDF.", 404);
  const bytes =
    r.kind === "document" && r.documentType === "Student ID" && photo && qr
      ? await makeStudentID(r, photo, qr)
      : await makePDF(title, lines, qr, photo);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="college-${r.kind}-${r.id}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
