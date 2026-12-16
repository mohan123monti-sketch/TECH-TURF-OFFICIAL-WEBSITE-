// Builds the internship offer letter (PDF) and the welcome email that carries it.
// The letter follows Tech Turf's offer letter template: a centred letterhead with an orange
// rule, a faded logo watermark, an "Internship details" table, terms, the signed closing
// and a candidate acceptance block.
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { COMPANY, DOMAINS, DEFAULT_DOMAIN, TERMS } from '../config/offer-letter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const asset = (name) => [
    path.resolve(__dirname, '../assets/offer-letter', name),
    path.resolve(process.cwd(), 'backend/assets/offer-letter', name),
    path.resolve(process.cwd(), 'assets/offer-letter', name)
].find(p => fs.existsSync(p));
const HEADER_LOGO = asset('header-logo.png');
const WATERMARK = asset('watermark.jpg');
const SIGNATURE = asset('signature.png');

const ORANGE = '#F15A24';
const BLUE = '#0B5FD9';
const NAVY = '#1E3A7B';
const INK = '#2B2F36';
const MUTED = '#5B6270';
const SHADE = '#EEF3FA';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The PDF's built-in font has no rupee sign.
const pdfText = (v) => String(v ?? '').replace(/₹\s?/g, 'Rs. ');

const formatDate = (value) => {
    const d = value ? new Date(value) : new Date();
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
};

// Calendar days (YYYY-MM-DD) are handled in UTC so no time zone can shift them.
const parseDay = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
};
const formatDay = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const addDays = (d, n) => new Date(d.getTime() + n * 864e5);

// "15 days", "6 weeks", "3 Months" -> the last day of an internship starting on `start`.
function endFromDuration(start, duration) {
    const m = /(\d+)\s*(day|week|month)/i.exec(String(duration || ''));
    if (!m) return null;
    const n = Number(m[1]);
    if (!n) return null;
    const unit = m[2].toLowerCase();
    if (unit === 'day') return addDays(start, n - 1);
    if (unit === 'week') return addDays(start, n * 7 - 1);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + n);
    return addDays(end, -1);
}

/** The internship period: { text for the details table, phrase for the acceptance, start, end }. */
export function internshipPeriod(offer) {
    const start = parseDay(offer.startDate);
    let end = parseDay(offer.endDate);
    if (start && (!end || end < start)) end = endFromDuration(start, offer.duration);
    if (start && end) {
        const days = Math.round((end - start) / 864e5) + 1;
        return {
            start, end,
            text: `${formatDay(start)} to ${formatDay(end)} (${days} day${days === 1 ? '' : 's'})`,
            phrase: ` for the period from ${formatDay(start)} to ${formatDay(end)}`
        };
    }
    if (start) {
        return { start, end: null, text: `From ${formatDay(start)}${offer.duration ? ` (${offer.duration})` : ''}`, phrase: ` from ${formatDay(start)}` };
    }
    return { start: null, end: null, text: offer.duration ? `${offer.duration} (start date to be confirmed)` : 'To be confirmed', phrase: '' };
}

/** Reads the internship answers stored with an application (the ticket's `details`). */
export function readApplication(ticket) {
    let fields = [];
    try { fields = JSON.parse(ticket.details || '[]') || []; } catch { fields = []; }
    const find = (re) => (fields.find(f => re.test(f.label || '')) || {}).value || '';
    const name = (ticket.name || '').trim();
    return {
        name: name || String(ticket.userEmail || '').split('@')[0],
        firstName: (name.split(/\s+/)[0]) || 'there',
        email: ticket.userEmail,
        domain: find(/domain/i),
        duration: find(/duration/i),
        availableFrom: find(/available|start/i),
        college: find(/college|university/i),
        course: find(/course/i)
    };
}

/** The role, team and responsibilities for a domain name. */
export function domainProfile(domainName) {
    const domain = String(domainName || '').trim() || 'General';
    const lower = domain.toLowerCase();
    const words = lower.split(/[^a-z0-9]+/).filter(Boolean);
    const hit = DOMAINS.find(d => d.match.some(m => (m.includes(' ') ? lower.includes(m) : words.includes(m) || words.some(w => w.startsWith(m) && m.length >= 3))));
    const base = hit || DEFAULT_DOMAIN;
    const fill = (s) => s.replace(/\{domain\}/g, domain);
    return { domain, role: fill(base.role), team: fill(base.team), responsibilities: fill(base.responsibilities) };
}

export const offerReference = (ticketId, date = new Date()) =>
    `TT/INT/${date.getFullYear()}/${String(ticketId).padStart(4, '0')}`;

/**
 * offer = { ticketId, name, college, course, domain, duration, startDate, endDate, mode, stipend, reportTo, issuedAt }
 * Resolves to a PDF Buffer.
 */
export function buildOfferLetterPdf(offer) {
    const p = domainProfile(offer.domain);
    const period = internshipPeriod(offer);
    const issued = offer.issuedAt ? new Date(offer.issuedAt) : new Date();
    const name = pdfText(offer.name);
    const roleTitle = p.role.replace(/\s+Intern$/i, '');
    const TOP = 118;

    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'A4', bufferPages: true, margins: { top: TOP, bottom: 62, left: 60, right: 55 }, info: {
            Title: `Internship Offer Letter - ${offer.name}`, Author: COMPANY.name, Subject: p.role
        } });
        const chunks = [];
        doc.on('data', c => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        const W = doc.page.width;
        const H = doc.page.height;
        const left = doc.page.margins.left;
        const width = W - left - doc.page.margins.right;
        const right = left + width;

        // ---- Letterhead and watermark, on every page ----
        const decorate = () => {
            if (WATERMARK) doc.image(WATERMARK, 49, 205, { width: 503 });
            if (HEADER_LOGO) doc.image(HEADER_LOGO, 146, 42, { width: 48 });
            doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(16).text(COMPANY.name.toUpperCase(), 0, 54, { width: W, align: 'center', lineBreak: false });
            doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(COMPANY.tagline, 0, 77, { width: W, align: 'center', lineBreak: false });
            doc.moveTo(58, 108).lineTo(541, 108).lineWidth(1.6).strokeColor(ORANGE).stroke();
            doc.x = left;
            doc.y = TOP;
        };
        decorate();
        doc.on('pageAdded', decorate);

        const body = (size = 10) => doc.font('Helvetica').fontSize(size).fillColor(INK);
        const para = (t) => { body().text(pdfText(t), left, doc.y, { width, lineGap: 3.6 }); doc.moveDown(0.6); };
        const heading = (t) => { doc.font('Helvetica-Bold').fontSize(10.5).fillColor(NAVY).text(t, left, doc.y, { width }); doc.moveDown(0.3); };

        // ---- Date and title ----
        body(9.5).text(`Date: ${formatDate(issued)}`, left, 120, { width, align: 'right' });
        doc.font('Helvetica-Bold').fontSize(14.5).fillColor(NAVY).text('INTERNSHIP OFFER LETTER', 0, 146, { width: W, align: 'center' });

        // ---- Addressee and opening ----
        doc.y = 176;
        doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text('To', left, doc.y);
        doc.moveDown(0.25);
        body().text(name, left, doc.y);
        doc.moveDown(0.7);
        doc.font('Helvetica-Bold').fillColor(INK).text('Subject: ', left, doc.y, { continued: true })
            .font('Helvetica').text(pdfText(`Offer of Internship – ${roleTitle}`));
        doc.moveDown(0.7);
        para(`Dear ${name},`);
        para(`We are pleased to offer you an internship with ${COMPANY.name} in the role of ${p.role}. We appreciate your interest in working with us and look forward to your contribution to our technical initiatives.`);

        // ---- Internship details ----
        heading('INTERNSHIP DETAILS');
        const rows = [
            ['Organization', COMPANY.name],
            ['Position', p.role],
            ['Internship period', period.text],
            ['Work arrangement', offer.mode],
            ['Stipend', offer.stipend],
            ['Reporting to', offer.reportTo]
        ].filter(r => r[1]);
        const rowH = 21.5;
        let y = doc.y;
        rows.forEach(([k, v], i) => {
            if (i % 2 === 0) doc.rect(49, y, 502, rowH).fill(SHADE);
            doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(10).text(k, 58, y + 6, { width: 110, lineBreak: false });
            doc.fillColor(INK).font('Helvetica').fontSize(10).text(pdfText(v), 174, y + 6, { width: right - 174, lineBreak: false, ellipsis: true });
            y += rowH;
        });
        doc.y = y + 12;

        // ---- Role and responsibilities ----
        heading('ROLE AND RESPONSIBILITIES');
        para(p.responsibilities);

        // ---- Terms and conditions ----
        heading('TERMS AND CONDITIONS');
        TERMS.forEach(([label, text]) => {
            const by = doc.y;
            doc.circle(left + 14, by + 5, 2).fill(INK);
            doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(`${label}: `, left + 26, by, { width: width - 26, lineGap: 3.6, continued: true })
                .font('Helvetica').text(pdfText(text));
            doc.moveDown(0.25);
        });
        doc.moveDown(0.4);
        para('Please indicate your acceptance by signing the acknowledgement below and returning a scanned copy of this letter, or by confirming your acceptance by email.');
        para('We look forward to working with you and wish you a productive internship.');

        // ---- Closing and candidate acceptance ----
        // If the block does not fit on this page it goes to the foot of the next one.
        const acceptance = pdfText(`I, ${offer.name}, acknowledge that I have read and understood the terms of this internship offer and accept the position of ${p.role} at ${COMPANY.name}${period.phrase}.`);
        body();
        const blockH = 236 + doc.heightOfString(acceptance, { width, lineGap: 3.6 });
        const limit = H - doc.page.margins.bottom;
        if (doc.y + 10 + blockH > limit) { doc.addPage(); doc.y = limit - blockH; } else doc.y += 10;

        if (SIGNATURE) doc.image(SIGNATURE, left - 2, doc.y, { width: 60 });
        doc.y += 40;
        doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text('Sincerely,', left, doc.y);
        doc.moveDown(1.4);
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor(NAVY).text(COMPANY.signatoryName, left, doc.y);
        doc.moveDown(0.2);
        body().text(COMPANY.signatoryTitle, left, doc.y);
        doc.moveDown(0.2);
        body().text(COMPANY.name, left, doc.y);
        doc.moveDown(0.8);
        heading('CANDIDATE ACCEPTANCE');
        body().text(acceptance, left, doc.y, { width, lineGap: 3.6 });

        const sy = doc.y + 42;
        body().text('Signature:', 58, sy, { lineBreak: false });
        doc.moveTo(105, sy + 10).lineTo(232, sy + 10).lineWidth(0.7).strokeColor(INK).stroke();
        body().text('Date:', 305, sy, { lineBreak: false });
        doc.moveTo(332, sy + 10).lineTo(478, sy + 10).lineWidth(0.7).strokeColor(INK).stroke();

        // ---- Footer on every page ----
        doc.removeAllListeners('pageAdded');
        const range = doc.bufferedPageRange();
        for (let i = range.start; i < range.start + range.count; i++) {
            doc.switchToPage(i);
            doc.page.margins.bottom = 0; // writing inside the bottom margin must not open a new page
            doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
                .text(`${COMPANY.name.toUpperCase()}  |  ${COMPANY.tagline}`, 0, H - 36, { width: W, align: 'center', lineBreak: false });
        }
        doc.end();
    });
}

/** Subject, plain text and HTML of the welcome email. */
export function buildOfferEmail(offer, note = '') {
    const p = domainProfile(offer.domain);
    const period = internshipPeriod(offer).text;
    const subject = `Congratulations ${offer.firstName}! Your ${p.role} offer from ${COMPANY.name}`;
    const extra = String(note || '').trim();
    const text = [
        `Dear ${offer.firstName},`,
        '',
        `Congratulations and welcome to ${COMPANY.name}! We are happy to offer you the role of ${p.role} in our ${p.team}.`,
        '',
        `Domain: ${p.domain}`,
        `Internship period: ${period}`,
        offer.mode ? `Work mode: ${offer.mode}` : '',
        '',
        extra,
        extra ? '' : null,
        'Your offer letter is attached to this email.',
        `To accept, simply reply to this email within ${COMPANY.acceptWithinDays} days. We will then send your onboarding details.`,
        '',
        'We are excited to have you with us.',
        '',
        'Warm regards,',
        `${COMPANY.signatoryName}`,
        `${COMPANY.signatoryTitle}, ${COMPANY.name}`,
        `${COMPANY.phone} · ${COMPANY.email}`
    ].filter(l => l !== null && l !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');

    const row = (k, v) => v ? `<tr><td style="padding:8px 12px;color:#6b7280;font-size:12px;text-transform:uppercase;letter-spacing:1px;white-space:nowrap">${esc(k)}</td><td style="padding:8px 12px;color:#111827;font-size:14px;font-weight:600">${esc(v)}</td></tr>` : '';
    const html = `
<div style="background:#f3f4f6;padding:28px 12px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb">
    <div style="height:6px;background:linear-gradient(90deg,${ORANGE},${BLUE})"></div>
    <div style="padding:28px 30px 8px">
      <p style="margin:0;color:${ORANGE};font-size:12px;font-weight:700;letter-spacing:2px">${esc(COMPANY.name.toUpperCase())} · INTERNSHIP</p>
      <h1 style="margin:10px 0 0;color:#111827;font-size:24px;line-height:1.3">Congratulations, ${esc(offer.firstName)}! 🎉</h1>
      <p style="margin:6px 0 0;color:#4b5563;font-size:15px">Welcome to the ${esc(COMPANY.name)} family.</p>
    </div>
    <div style="padding:12px 30px 4px;color:#1f2937;font-size:15px;line-height:1.65">
      <p>We loved your application and are delighted to offer you the role of <strong>${esc(p.role)}</strong> in our <strong>${esc(p.team)}</strong>. We can't wait to see what you build with us.</p>
      ${extra ? `<p style="background:#fff7ed;border-left:3px solid ${ORANGE};padding:10px 14px;border-radius:6px;white-space:pre-wrap">${esc(extra)}</p>` : ''}
    </div>
    <div style="padding:4px 30px">
      <table role="presentation" style="width:100%;border-collapse:collapse;background:#f9fafb;border-radius:10px">
        ${row('Domain', p.domain)}${row('Internship period', period)}${row('Work mode', offer.mode)}${row('Stipend', offer.stipend)}
      </table>
    </div>
    <div style="padding:16px 30px 6px;color:#1f2937;font-size:15px;line-height:1.65">
      <p style="margin:0 0 6px"><strong>Next steps</strong></p>
      <ol style="margin:0;padding-left:20px">
        <li>Read the offer letter attached to this email (PDF).</li>
        <li>Reply to this email within ${COMPANY.acceptWithinDays} days to accept the offer.</li>
        <li>We'll send your onboarding details and introduce you to your mentor.</li>
      </ol>
    </div>
    <div style="padding:18px 30px 26px;color:#1f2937;font-size:15px;line-height:1.6">
      <p style="margin:0">Warm regards,<br><strong>${esc(COMPANY.signatoryName)}</strong><br><span style="color:#6b7280">${esc(COMPANY.signatoryTitle)}, ${esc(COMPANY.name)}</span></p>
    </div>
    <div style="padding:14px 30px;background:#111827;color:#9ca3af;font-size:12px;text-align:center">
      ${esc(COMPANY.name)} · ${esc(COMPANY.address)} · ${esc(COMPANY.phone)}
    </div>
  </div>
</div>`;
    return { subject, text, html };
}

export const offerFileName = (name) =>
    `Tech_Turf_Offer_Letter_${String(name || 'Intern').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Intern'}.pdf`;
