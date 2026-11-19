import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { getMyPayment } from './payment.service';

// PDF receipt for a completed (or refunded) purchase. Built into a buffer so a
// failure never leaves a half-written response. Reuses the same pdfkit tooling
// and vertical logo as the certificate PDF.

const LOGO_PATH = path.resolve(__dirname, '../../../frontend/public/brand/altitude-vertical.png');

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(amount);

const longDate = (d: Date | null) =>
  d ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(d) : 'Not available';

export const buildReceiptPdf = async (userId: string | null, transactionId: string) => {
  const receipt = await getMyPayment(userId, transactionId);
  const refunded = receipt.status === 'REFUNDED';

  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;

  if (fs.existsSync(LOGO_PATH)) doc.image(LOGO_PATH, doc.page.width / 2 - 45, 48, { width: 90 });

  doc.font('Helvetica-Bold').fontSize(24).fillColor('#161B26').text('Receipt', left, 150);
  doc.font('Helvetica').fontSize(11).fillColor('#626B7A')
    .text(`Order ${receipt.orderRef}  ·  ${longDate(receipt.paidAt)}`, left, 182);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(refunded ? '#626B7A' : '#1F7A4E')
    .text(refunded ? 'REFUNDED' : 'PAID', left, 150, { width: right - left, align: 'right' });

  if (refunded) {
    doc.font('Helvetica').fontSize(10).fillColor('#525B6B')
      .text(`Refunded in full on ${longDate(receipt.refundedAt)}. It can take 5 to 10 working days to reach your account.`, left, 205, { width: right - left });
  }

  const partlyRefunded = !refunded && receipt.amountRefunded > 0;
  if (partlyRefunded) {
    doc.font('Helvetica').fontSize(10).fillColor('#525B6B')
      .text(`${money(receipt.amountRefunded, receipt.currency)} of this payment has been refunded. It can take 5 to 10 working days to reach your account.`, left, 205, { width: right - left });
  }

  let y = refunded || partlyRefunded ? 240 : 225;
  const colWidth = (right - left) / 2;

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#838B99').text('BILLED TO', left, y);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#161B26').text(receipt.billedTo.name, left, y + 14);
  doc.font('Helvetica').fontSize(10).fillColor('#525B6B').text(receipt.billedTo.email, left, y + 30);

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#838B99').text('PAYMENT METHOD', left + colWidth, y);
  if (receipt.cardLast4) {
    const brand = receipt.cardBrand ? receipt.cardBrand.charAt(0).toUpperCase() + receipt.cardBrand.slice(1) : 'Card';
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#161B26').text(`${brand} ending ${receipt.cardLast4}`, left + colWidth, y + 14);
  } else {
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#161B26').text('Card', left + colWidth, y + 14);
  }
  doc.font('Helvetica').fontSize(10).fillColor('#525B6B').text('Processed by Stripe', left + colWidth, y + 30);

  y += 80;
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor('#E2E9F3').stroke();
  y += 16;

  doc.font('Helvetica-Bold').fontSize(12).fillColor('#161B26').text(receipt.course.title, left, y, { width: right - left - 120 });
  doc.font('Helvetica').fontSize(10).fillColor('#626B7A')
    .text(`Lifetime access${receipt.course.category ? ` · ${receipt.course.category}` : ''}`, left, y + 18, { width: right - left - 120 });
  doc.font('Helvetica').fontSize(12).fillColor('#161B26')
    .text(money(receipt.originalAmount, receipt.currency), left, y, { width: right - left, align: 'right' });
  y += 56;

  if (receipt.discountAmount > 0) {
    doc.font('Helvetica').fontSize(11).fillColor('#1F7A4E').text('Discount', left, y);
    doc.text(`-${money(receipt.discountAmount, receipt.currency)}`, left, y, { width: right - left, align: 'right' });
    y += 24;
  }

  doc.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor('#E2E9F3').stroke();
  y += 14;
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#161B26').text(refunded ? 'Total refunded' : 'Total paid', left, y);
  doc.fontSize(18).text(money(receipt.amount, receipt.currency), left, y - 3, { width: right - left, align: 'right' });

  doc.font('Helvetica').fontSize(9).fillColor('#838B99')
    .text('Altitude Learning Lab · Questions about this order? Contact support through the website.', left, doc.page.height - 80, {
      width: right - left, align: 'center',
    });

  doc.end();
  return { buffer: await done, fileName: `receipt-${receipt.orderRef}.pdf` };
};
