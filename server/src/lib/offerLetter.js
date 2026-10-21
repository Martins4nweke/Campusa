// Offer-letter PDF generation (see PLATFORM_BLUEPRINT.md §3, DECISIONS.md
// "Phase 5" / "Phase 5b"). letterheadBuffer/signatureBuffer are optional
// PNG/JPEG image bytes (see routes/admission.js — fetched from the
// institution-assets bucket via lib/storage.js) — when present, the
// letterhead is drawn across the top of the page and the signature
// image is placed above the signatory's typed name. When either is
// missing (nothing uploaded yet in Institution admin → branding), this
// falls back to the plain typed-name placeholder it always used, so a
// fresh institution isn't blocked from sending offers before it gets
// around to uploading branding assets.

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// Embeds a PNG or JPEG buffer, scaled to fit within maxWidth/maxHeight
// while keeping aspect ratio — pdf-lib only speaks these two raster
// formats (no SVG), which is why routes/institutionAdmin.js's upload
// route rejects anything else at upload time rather than failing here
// at generation time.
async function embedScaledImage(doc, buffer, maxWidth, maxHeight) {
  if (!buffer) return null;
  let image;
  try {
    image = await doc.embedPng(buffer);
  } catch {
    image = await doc.embedJpg(buffer);
  }
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
  return { image, width: image.width * scale, height: image.height * scale };
}

export async function generateOfferLetterPdf({
  institutionName,
  departmentName,
  facultyName,
  candidateName,
  level,
  academicSessionName,
  acceptUrl,
  // viaPortal (2026-10-21): the candidate applied through the applicant portal, so they accept and pay there
  // (the link is their portal); otherwise the link is their personal offer page. hodApproval: the institution
  // still has the department HOD approve each admission before the matric number is issued.
  viaPortal = false,
  hodApproval = false,
  registrarName,
  letterheadBuffer,
  signatureBuffer,
  // Acceptance fee + bank details (Institution admin -> Settings) and a
  // per-candidate payment reference code — all optional, since an
  // institution may not have configured them yet (see schema.sql's
  // admission_fee_amount comment). When feeAmount is present the letter
  // states an exact amount and account to pay into; when it's absent,
  // the letter falls back to the original generic wording so nothing
  // breaks for an institution that hasn't set this up.
  feeAmount,
  feeCurrency,
  bankName,
  bankAccountName,
  bankAccountNumber,
  paymentCode,
  // Institution stamp (Institution admin -> Branding -> "stamp" slot) —
  // previously only used on the transcript PDF; the offer letter never
  // referenced it at all. Placed beside the signature, same "optional,
  // falls back gracefully" treatment as letterhead/signature above.
  stampBuffer,
  // School fees (confirmed with Uchay: a second, separate payment, due
  // AFTER the acceptance fee and BEFORE the HOD desk — see schema.sql's
  // school_fee_schedule and admission_candidates.school_fees_confirmed).
  // Looked up per candidate by department + level, so it's optional here
  // too — an institution that hasn't set a schedule row for this
  // candidate's department/level just gets the original generic
  // wording for this step.
  schoolFeeAmount,
}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const pageWidth = 595.28;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const left = 60;
  const lineHeight = 20;
  let y = 780;

  function draw(text, { size = 11, useFont = font, color = rgb(0, 0, 0), gap = lineHeight } = {}) {
    page.drawText(text, { x: left, y, size, font: useFont, color });
    y -= gap;
  }

  const letterhead = await embedScaledImage(doc, letterheadBuffer, pageWidth - 2 * left, 90);
  if (letterhead) {
    page.drawImage(letterhead.image, {
      x: (pageWidth - letterhead.width) / 2,
      y: y - letterhead.height + 20,
      width: letterhead.width,
      height: letterhead.height,
    });
    y -= letterhead.height + 10;
  } else {
    draw(institutionName.toUpperCase(), { size: 16, useFont: bold, gap: 26 });
    draw("OFFICE OF THE REGISTRAR", { size: 10, gap: 30 });
  }

  draw(`Date: ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}`, { gap: 26 });

  draw(`Dear ${candidateName},`, { gap: 24 });
  draw("OFFER OF ADMISSION", { size: 13, useFont: bold, gap: 22 });

  const feeStep =
    feeAmount != null
      ? `  2. Pay the acceptance fee of ${feeCurrency || "NGN"} ${Number(feeAmount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })},`
      : "  2. Pay the prescribed acceptance fee, confirmed by the Accounts office.";
  const schoolFeeStep =
    schoolFeeAmount != null
      ? `  3. Pay your school fees of ${feeCurrency || "NGN"} ${Number(schoolFeeAmount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })},`
      : "  3. Pay your school fees in full, confirmed by the Accounts office.";

  const bodyLines = [
    `We are pleased to offer you admission into the ${departmentName} department`,
    `(${facultyName}) for the ${academicSessionName} academic session, at ${level} level.`,
    "",
    "This offer is provisional until you:",
    ...(viaPortal
      ? ["  1. Sign in to your applicant portal (link below), accept this offer and", "     upload a signed copy of your acceptance letter there."]
      : ["  1. Accept this offer using the link below and upload a signed copy of the", "     acceptance letter it takes you to."]),
    feeStep,
    ...(feeAmount != null ? ["     quoting the payment reference below, into the account details shown."] : []),
    schoolFeeStep,
    ...(schoolFeeAmount != null ? ["     which must clear AFTER your acceptance fee, before your admission proceeds."] : []),
    "",
    ...(hodApproval
      ? ["Once both payments are confirmed, your department's Head of Department", "completes your admission and your matric number is issued, after which you", "may proceed with course registration."]
      : ["Once both payments are confirmed by the Accounts office, your admission is", "completed and your matric number is issued, after which you may proceed", "with course registration."]),
    "",
    viaPortal ? "Your applicant portal (accept, pay and upload receipts here):" : "Accept your offer here:",
  ];
  for (const line of bodyLines) draw(line, { gap: 16 });

  y -= 4;
  draw(acceptUrl, { size: 10, color: rgb(0.1, 0.1, 0.6), gap: 30 });

  if ((feeAmount != null || schoolFeeAmount != null) && (bankName || bankAccountNumber)) {
    draw("PAYMENT DETAILS", { size: 11, useFont: bold, gap: 18 });
    if (bankName) draw(`Bank: ${bankName}`, { gap: 16 });
    if (bankAccountName) draw(`Account name: ${bankAccountName}`, { gap: 16 });
    if (bankAccountNumber) draw(`Account number: ${bankAccountNumber}`, { gap: 16 });
    if (schoolFeeAmount != null) {
      draw(
        `School fees (pay only after your acceptance fee clears): ${feeCurrency || "NGN"} ${Number(schoolFeeAmount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        { gap: 16 }
      );
    }
    if (paymentCode) draw(`Payment reference (quote this exactly for both payments): ${paymentCode}`, { useFont: bold, gap: 16 });
    y -= 14;
  }

  draw("Congratulations, and welcome.", { gap: 30 });
  draw("Yours faithfully,", { gap: 12 });

  // Stamp anchored to this y (right before the signature block), so it
  // sits beside the signature/name/title rather than pushed below them —
  // the usual look of a stamped physical letter.
  const stampAnchorY = y;

  const signature = await embedScaledImage(doc, signatureBuffer, 160, 50);
  if (signature) {
    page.drawImage(signature.image, { x: left, y: y - signature.height + 6, width: signature.width, height: signature.height });
    y -= signature.height + 4;
  } else {
    y -= 28; // blank space standing in for a scanned signature, same as before
  }

  draw(registrarName || "The Registrar", { useFont: bold, gap: 14 });
  draw("Registrar", { size: 10 });

  const stamp = await embedScaledImage(doc, stampBuffer, 90, 90);
  if (stamp) {
    page.drawImage(stamp.image, {
      x: pageWidth - left - stamp.width,
      y: stampAnchorY - stamp.height + 6,
      width: stamp.width,
      height: stamp.height,
    });
  }

  y -= 20;
  page.drawText(
    signature && stamp
      ? "This is a system-generated offer letter, bearing the institution's registered signature and stamp on file."
      : signature
      ? "This is a system-generated offer letter, stamped with the institution's registered signature on file."
      : "This is a system-generated offer letter. A physical signature/stamp is applied separately by the institution where required.",
    { x: left, y, size: 8, font, color: rgb(0.4, 0.4, 0.4) }
  );

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
