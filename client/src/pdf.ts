// Minimal client-side PDF writer (Helvetica, A4) for downloadable
// invoices, quotations, receipts and reports — no external dependency.

type Line = { text: string; size?: number; bold?: boolean; gap?: number; right?: string };

const esc = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, (c) => (c === "₹" ? "Rs. " : ""));

export function downloadPdf(filename: string, title: string, lines: Line[]) {
  const pages: string[][] = [];
  let page: string[] = [];
  let y = 800;
  const push = (s: string) => page.push(s);
  const newPage = () => { pages.push(page); page = []; y = 800; };
  push(`BT /F2 17 Tf 48 ${y} Td (${esc(title)}) Tj ET`);
  y -= 14;
  push(`0.69 0.50 0.14 RG 1.6 w 48 ${y} m 547 ${y} l S`);
  y -= 26;
  for (const ln of lines) {
    const size = ln.size ?? 10.5;
    if (y < 56) newPage();
    if (ln.text === "---") {
      push(`0.85 0.88 0.91 RG 0.7 w 48 ${y + 4} m 547 ${y + 4} l S`);
      y -= 12; continue;
    }
    const font = ln.bold ? "F2" : "F1";
    const wrapped = wrap(ln.text, ln.right ? 62 : 92);
    wrapped.forEach((w, i) => {
      if (y < 56) newPage();
      push(`BT /${font} ${size} Tf 48 ${y} Td (${esc(w)}) Tj ET`);
      if (i === 0 && ln.right) {
        const rx = 547 - ln.right.length * size * 0.52;
        push(`BT /${font} ${size} Tf ${rx.toFixed(0)} ${y} Td (${esc(ln.right)}) Tj ET`);
      }
      y -= size + 5;
    });
    y -= ln.gap ?? 2;
  }
  pages.push(page);

  const objects: string[] = [];
  const add = (body: string) => { objects.push(body); return objects.length; };
  const font1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const font2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const pageIds: number[] = [];
  for (const content of pages) {
    const stream = content.join("\n");
    const cid = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pageIds.push(add(
      `<< /Type /Page /Parent PAGES /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> >> /Contents ${cid} 0 R >>`));
  }
  const pagesId = add(`<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  const fixed = objects.map((o) => o.replace("PAGES", `${pagesId} 0 R`));

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  fixed.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${fixed.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${fixed.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`;

  const blob = new Blob([pdf], { type: "application/pdf" });
  triggerDownload(URL.createObjectURL(blob), filename);
}

function wrap(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const words = text.split(" ");
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) { out.push(cur.trim()); cur = w; }
    else cur += " " + w;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.length ? out : [text];
}

export function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(filename: string, text: string, mime = "text/plain") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  triggerDownload(URL.createObjectURL(blob), filename);
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const cell = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "﻿" + [headers.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n");
  downloadText(filename, csv, "text/csv");
}

/* ------------------------------------------------------------------ */
/* Light-blue MARWAL bill PDF — the SAME template/layout as the print  */
/* preview (print.tsx): pale blue page, navy headings, blue borders,  */
/* light-blue badge + table header, BILL TO / meta boxes, items table, */
/* totals, amount-in-words box, bank box, terms + signature, footer.  */
/* Invoice and Quotation differ only in badge/meta labels.            */
/* ------------------------------------------------------------------ */
export type BillPdfTotal = {
  label: string; value: string; bold?: boolean;
  color?: "navy" | "blue" | "ink"; ruleBefore?: boolean;
};
export type BillPdfModel = {
  company: string; tagline: string; proprietorLine: string;
  mobileLine: string; address: string; extraHeaderLines?: string[];
  title: string;
  billToLabel: string; billToName: string; billToLines: string[];
  meta: [string, string][];
  projectLine?: string;
  items?: { desc: string; qty: string; qtySub?: string; unit: string; rate: string; amount: string }[];
  amountBox?: { label: string; amount: string; words: string };
  detailRows?: [string, string][];
  totals: BillPdfTotal[];
  words?: string;
  bankLines?: string[];
  terms?: string;
  receivedBy?: string;
  footer: string;
};

const RGB = {
  navy: "0.078 0.149 0.247", blue: "0.114 0.435 0.722",
  ink: "0.086 0.196 0.310", soft: "0.890 0.933 0.976",
  head: "0.812 0.890 0.961", page: "0.949 0.969 0.992",
  border: "0.498 0.690 0.847", white: "1 1 1",
};
const clean = (s: string) => s.replace(/₹/g, "Rs. ").replace(/[—–]/g, "-")
  .replace(/·/g, "|").replace(/[^\x20-\x7E]/g, "").replace(/\s+/g, " ").trim();
function textWidth(s: string, size: number, bold = false): number {
  let w = 0;
  for (const c of clean(s)) {
    if ("ilj.,:;'|! ".includes(c)) w += 0.28;
    else if ("MW@".includes(c)) w += 0.88;
    else if (c >= "0" && c <= "9") w += 0.556;
    else if (c >= "A" && c <= "Z") w += 0.68;
    else if ("-/()".includes(c)) w += 0.36;
    else w += 0.52;
  }
  return w * size * (bold ? 1.04 : 1);
}
function wrapWidth(s: string, size: number, maxW: number, bold = false): string[] {
  const words = clean(s).split(" ").filter(Boolean);
  if (!words.length) return [""];
  const out: string[] = []; let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && textWidth(next, size, bold) > maxW) { out.push(cur); cur = word; }
    else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

export function downloadBillPdf(filename: string, m: BillPdfModel) {
  const PW = 595, PH = 842, X = 52, W = 491, RIGHT = X + W;
  const pages: string[][] = [];
  let page: string[] = [];
  let y = 0;
  const push = (s: string) => page.push(s);
  const frame = () => {
    push(`${RGB.page} rg 0 0 ${PW} ${PH} re f`);
    push(`${RGB.blue} RG 1.6 w 24 24 ${PW - 48} ${PH - 48} re S`);
  };
  const newPage = () => { pages.push(page); page = []; frame(); y = PH - 56; };
  frame(); y = PH - 56;
  const ensure = (need: number) => { if (y - need < 64) newPage(); };
  const text = (x: number, ty: number, s: string, size: number,
    bold = false, color = RGB.ink, align: "l" | "c" | "r" = "l") => {
    const t = clean(s); if (!t) return;
    const w = textWidth(t, size, bold);
    const tx = align === "c" ? x - w / 2 : align === "r" ? x - w : x;
    push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${color} rg ${tx.toFixed(1)} ${ty.toFixed(1)} Td (${esc(t)}) Tj ET`);
  };
  const line = (x1: number, y1: number, x2: number, y2: number,
    color = RGB.blue, width = 1) =>
    push(`${color} RG ${width} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
  const rrect = (x: number, top: number, w: number, h: number, r: number,
    fill: string, stroke: string, sw = 1.2) => {
    const b = top - h, k = r * 0.5523;
    push(`${fill} rg ${stroke} RG ${sw} w ` +
      `${x + r} ${top} m ${x + w - r} ${top} l ` +
      `${x + w - r + k} ${top} ${x + w} ${top - r + k} ${x + w} ${top - r} c ` +
      `${x + w} ${b + r} l ${x + w} ${b + r - k} ${x + w - r + k} ${b} ${x + w - r} ${b} c ` +
      `${x + r} ${b} l ${x + r - k} ${b} ${x} ${b + r - k} ${x} ${b + r} c ` +
      `${x} ${top - r} l ${x} ${top - r + k} ${x + r - k} ${top} ${x + r} ${top} c B`);
  };
  const centerLines = (s: string, size: number, bold: boolean, color: string, lh: number) => {
    for (const ln of wrapWidth(s, size, W, bold)) { text(PW / 2, y, ln, size, bold, color, "c"); y -= lh; }
  };

  /* Header */
  centerLines(m.company, 21, true, RGB.navy, 25);
  centerLines(m.tagline, 11.5, true, RGB.blue, 15);
  y -= 1;
  centerLines(m.proprietorLine, 10, true, RGB.ink, 13.5);
  centerLines(m.mobileLine, 10, true, RGB.ink, 13.5);
  centerLines(m.address, 10, false, RGB.ink, 13.5);
  for (const extra of m.extraHeaderLines ?? []) centerLines(extra, 9.5, false, RGB.ink, 12.5);
  y -= 3; line(X, y, RIGHT, y, RGB.blue, 1.4); y -= 20;

  /* Badge */
  const badgeText = m.title;
  const bw = Math.max(130, textWidth(badgeText, 12, true) + 44);
  rrect(PW / 2 - bw / 2, y + 16, bw, 24, 12, RGB.head, RGB.blue, 1.3);
  text(PW / 2, y + 0.5, badgeText, 12, true, RGB.navy, "c");
  y -= 26;

  /* BILL TO + meta boxes */
  const boxW = (W - 14) / 2;
  const leftLines: { s: string; bold?: boolean; size?: number; color?: string }[] = [
    { s: m.billToLabel, bold: true, size: 8.5, color: RGB.blue },
    { s: m.billToName || "—", bold: true, size: 11.5, color: RGB.navy },
    ...m.billToLines.filter(Boolean).map((s) => ({ s })),
  ];
  const leftWrapped = leftLines.flatMap((l) =>
    wrapWidth(l.s, l.size ?? 10, boxW - 22, !!l.bold)
      .map((s) => ({ ...l, s })));
  const boxH = Math.max(leftWrapped.length * 13.5, m.meta.length * 15) + 16;
  ensure(boxH + 10);
  const boxTop = y + 12;
  rrect(X, boxTop, boxW, boxH, 7, RGB.white, RGB.blue, 1.3);
  rrect(X + boxW + 14, boxTop, boxW, boxH, 7, RGB.white, RGB.blue, 1.3);
  let ly = boxTop - 17;
  for (const l of leftWrapped) {
    text(X + 11, ly, l.s, l.size ?? 10, !!l.bold, l.color ?? RGB.ink); ly -= 13.5;
  }
  let my = boxTop - 18;
  for (const [k, v] of m.meta) {
    text(X + boxW + 25, my, k, 10, false, RGB.ink);
    text(RIGHT - 11, my, v, 10, true, RGB.navy, "r");
    my -= 15;
  }
  y = boxTop - boxH - 14;

  if (m.projectLine) {
    const lines = wrapWidth(m.projectLine, 10, W - 22);
    const h = lines.length * 13.5 + 12;
    ensure(h + 8);
    rrect(X, y + 12, W, h, 7, RGB.soft, RGB.blue, 1);
    let py = y - 4;
    for (const ln of lines) { text(X + 11, py, ln, 10, false, RGB.ink); py -= 13.5; }
    y -= h + 4;
  }

  /* Payment amount box + details */
  if (m.amountBox) {
    ensure(86);
    rrect(X, y + 12, W, 74, 9, RGB.soft, RGB.blue, 1.5);
    text(PW / 2, y - 8, m.amountBox.label, 9, true, RGB.navy, "c");
    text(PW / 2, y - 34, m.amountBox.amount, 22, true, RGB.navy, "c");
    const wl = wrapWidth(m.amountBox.words, 10, W - 30);
    let wy = y - 50;
    for (const ln of wl.slice(0, 2)) { text(PW / 2, wy, ln, 10, false, RGB.ink, "c"); wy -= 13; }
    y -= 84;
  }
  for (const [k, v] of m.detailRows ?? []) {
    ensure(20);
    text(X, y, k, 10, false, RGB.ink);
    const vl = wrapWidth(v, 10, 300, true);
    vl.forEach((ln, i) => text(RIGHT, y - i * 13, ln, 10, true, RGB.navy, "r"));
    y -= Math.max(17, vl.length * 13 + 4);
    line(X, y + 5, RIGHT, y + 5, RGB.soft, 1);
  }
  if (m.detailRows?.length) y -= 6;

  /* Items table */
  if (m.items) {
    const cols = [34, 159, 86, 56, 68, 88];
    const colX: number[] = []; let cx = X;
    for (const c of cols) { colX.push(cx); cx += c; }
    const header = () => {
      const top = y + 12, h = 23;
      push(`${RGB.head} rg ${X} ${top - h} ${W} ${h} re f`);
      const labels = ["S.No", "Description", "Quantity / Area", "Unit", "Rate (Rs.)", "Amount (Rs.)"];
      labels.forEach((label, i) => {
        const x0 = colX[i] ?? X, cw = cols[i] ?? 0;
        if (i === 2 || i === 4 || i === 5)
          text(x0 + cw - 7, top - 16, label, 9.5, true, RGB.navy, "r");
        else text(x0 + 7, top - 16, label, 9.5, true, RGB.navy);
      });
      push(`${RGB.blue} RG 1.3 w ${X} ${top - h} ${W} ${h} re S`);
      for (let i = 1; i < cols.length; i++)
        line(colX[i] ?? X, top, colX[i] ?? X, top - h, RGB.blue, 1);
      y = top - h;
    };
    ensure(60); header();
    const rows = m.items.length ? m.items
      : [{ desc: "No line items.", qty: "", unit: "", rate: "", amount: "" }];
    rows.forEach((it, idx) => {
      const descLines = wrapWidth(it.desc || "—", 9.5, (cols[1] ?? 159) - 14);
      const h = Math.max(26, descLines.length * 12.5 + (it.qtySub ? 22 : 12));
      if (y - h < 64) { newPage(); header(); }
      const top = y;
      push(`${RGB.white} rg ${X} ${top - h} ${W} ${h} re f`);
      text((colX[0] ?? X) + 7, top - 16, String(idx + 1), 9.5);
      descLines.forEach((ln, i) =>
        text((colX[1] ?? X) + 7, top - 16 - i * 12.5, ln, 9.5, false, RGB.ink));
      text((colX[2] ?? X) + (cols[2] ?? 86) - 7, top - 16, it.qty, 9.5, false, RGB.ink, "r");
      if (it.qtySub)
        text((colX[2] ?? X) + (cols[2] ?? 86) - 7, top - 28, it.qtySub, 7.5, false, RGB.blue, "r");
      text((colX[3] ?? X) + 7, top - 16, it.unit, 9.5, true, RGB.ink);
      text((colX[4] ?? X) + (cols[4] ?? 68) - 7, top - 16, it.rate, 9.5, false, RGB.ink, "r");
      text((colX[5] ?? X) + (cols[5] ?? 88) - 7, top - 16, it.amount, 9.5, true, RGB.navy, "r");
      push(`${RGB.border} RG 0.9 w ${X} ${top - h} ${W} ${h} re S`);
      for (let i = 1; i < cols.length; i++)
        line(colX[i] ?? X, top, colX[i] ?? X, top - h, RGB.border, 0.9);
      y = top - h;
    });
    y -= 16;
  }

  /* Totals (right block) */
  const totX = RIGHT - 252;
  for (const t of m.totals) {
    ensure(20);
    if (t.ruleBefore) { line(totX, y + 9, RIGHT, y + 9, RGB.blue, 1.5); y -= 3; }
    const color = t.color === "blue" ? RGB.blue : t.color === "navy" ? RGB.navy : RGB.ink;
    text(totX, y, t.label, t.bold ? 11 : 10, !!t.bold, color);
    text(RIGHT, y, t.value, t.bold ? 11 : 10, !!t.bold, color, "r");
    y -= t.bold ? 18 : 15.5;
  }
  y -= 4;

  /* Amount in words */
  if (m.words) {
    const lines = wrapWidth(`Amount in Words: ${m.words}`, 10, W - 22, true);
    const h = lines.length * 13.5 + 14;
    ensure(h + 8);
    rrect(X, y + 12, W, h, 7, RGB.soft, RGB.blue, 1.1);
    let wy = y - 4;
    for (const ln of lines) { text(X + 11, wy, ln, 10, true, RGB.navy); wy -= 13.5; }
    y -= h + 6;
  }

  /* Bank details */
  if (m.bankLines?.length) {
    const lines = m.bankLines.flatMap((l) => wrapWidth(l, 10, W - 22));
    const h = (lines.length + 1) * 13.5 + 14;
    ensure(h + 8);
    rrect(X, y + 12, W, h, 7, RGB.white, RGB.blue, 1.3);
    text(X + 11, y - 4, "Bank Details", 10.5, true, RGB.navy);
    let by = y - 18;
    for (const ln of lines) { text(X + 11, by, ln, 10, false, RGB.ink); by -= 13.5; }
    y -= h + 8;
  }

  /* Terms left, signature right */
  const termLines = m.terms ? wrapWidth(m.terms, 9.5, 238) : [];
  ensure(Math.max(96, termLines.length * 12.5 + 70));
  const sigTop = y;
  if (m.terms) {
    text(X, y, "Terms & Conditions", 10, true, RGB.navy);
    let ty = y - 14;
    for (const ln of termLines) { text(X, ty, ln, 9.5, false, RGB.ink); ty -= 12.5; }
  }
  if (m.receivedBy !== undefined) {
    const ry = y - (m.terms ? termLines.length * 12.5 + 30 : 0);
    text(X, ry, "Received By", 9.5, false, RGB.ink);
    if (m.receivedBy) text(X, ry - 14, m.receivedBy, 10, true, RGB.ink);
    line(X, ry - 44, X + 130, ry - 44, RGB.ink, 1.2);
    text(X, ry - 57, "Signature", 9.5, false, RGB.ink);
  }
  text(RIGHT, sigTop, `For ${m.company}`, 10, false, RGB.ink, "r");
  line(RIGHT - 160, sigTop - 52, RIGHT, sigTop - 52, RGB.ink, 1.2);
  text(RIGHT, sigTop - 65, "Authorised Signature", 9.5, false, RGB.ink, "r");
  y = sigTop - 84;

  /* Footer */
  ensure(44);
  line(X, y + 10, RIGHT, y + 10, RGB.blue, 1.5);
  y -= 6;
  for (const fl of m.footer.split("\n")) {
    if (fl.trim()) { text(PW / 2, y, fl.trim(), 9.5, true, RGB.navy, "c"); y -= 13; }
  }
  pages.push(page);

  const objects: string[] = [];
  const add = (body: string) => { objects.push(body); return objects.length; };
  const font1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const font2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const pageIds: number[] = [];
  for (const content of pages) {
    const stream = content.join("\n");
    const cid = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pageIds.push(add(
      `<< /Type /Page /Parent PAGES /MediaBox [0 0 ${PW} ${PH}] ` +
      `/Resources << /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> >> /Contents ${cid} 0 R >>`));
  }
  const pagesId = add(`<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  const fixed = objects.map((o) => o.replace("PAGES", `${pagesId} 0 R`));
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  fixed.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${fixed.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${fixed.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const blob = new Blob([pdf], { type: "application/pdf" });
  triggerDownload(URL.createObjectURL(blob), filename);
}
