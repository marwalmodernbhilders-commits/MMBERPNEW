// Light-blue MARWAL bill print preview: Invoice + Quotation share the exact
// same A4 design/layout (one shared template, only the badge/meta labels
// change); Payment Receipt and Site Visit bill use the same sheet.
// Basic bills never render the PAN; PAN bills show it in the header.
import { useEffect, useState } from "react";
import { Download, Printer, X } from "lucide-react";
import { api } from "./api";
import {
bighaSqft, fmtArea, fmtDate, inr, num, projectAreaText, str,
type Data, type Rec,
} from "./config";

export const PRINTABLE_ENTITIES = ["quotation", "invoice", "payment", "site_visit"];
export const isPrintable = (entity: string) => PRINTABLE_ENTITIES.includes(entity);

/* ---------------- Amount in words (Indian system: lakh / crore) ---------------- */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigit(n: number): string {
  if (n < 20) return ONES[n] ?? "";
  const t = TENS[Math.floor(n / 10)] ?? "";
  const o = ONES[n % 10] ?? "";
  return o ? `${t} ${o}` : t;
}
function indianWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore > 0) parts.push(`${indianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigit(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigit(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred] ?? ""} Hundred`);
  if (rest > 0) parts.push(twoDigit(rest));
  return parts.join(" ");
}
export function amountInWords(amount: number): string {
  const abs = Math.abs(amount);
  let rupees = Math.floor(abs);
  let paise = Math.round((abs - rupees) * 100);
  if (paise === 100) { rupees += 1; paise = 0; }
  let out = `Rupees ${indianWords(rupees)}`;
  if (paise > 0) out += ` and Paise ${twoDigit(paise)}`;
  return `${out} Only`;
}

// Light-blue scheme: pale blue page, navy headings/text, blue borders,
// light-blue table header + badge. No pink/maroon anywhere on the bill.
const BLUE = "#1d6fb8";
const NAVY = "#14263f";
const BLUE_SOFT = "#e3eef9";
const BLUE_HEAD = "#cfe3f5";
const INK = "#16324f";

export function PrintPreview(props: {
  settings: Data; records: Rec[]; role: string; record: Rec;
  onClose: () => void; onDownloadPdf: () => void; onPrintPdf: () => void;
}) {
  const { settings: s, records, record: rec } = props;
  const d = rec.data;
  const bigha = bighaSqft(s);
  const [logoUrl, setLogoUrl] = useState("");
  // Inside the Muse app (embedded iframe) window.print() is blocked and the
  // click looks dead, so Print downloads the same light-blue bill as PDF
  // there; in a normal browser tab it opens the real print dialog.
  const [embedded] = useState(() => {
    try { return window.self !== window.top; } catch { return true; }
  });
  const handlePrint = () => {
    if (embedded) props.onPrintPdf();
    else window.print();
  };

  useEffect(() => {
    document.body.classList.add("printing-doc");
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") props.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("printing-doc");
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const logoId = num(s.logo_file_id);
    if (!(logoId > 0)) return;
    let alive = true;
    api.getFileUrl({ id: logoId })
      .then((res) => { if (alive) setLogoUrl(res.url); })
      .catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.logo_file_id]);

  const company = str(s.company_name) || "MARWAL MODERN BUILDERS";
  const tagline = str(s.tagline) || "Architect & Civil Engineer";
  const proprietor = str(s.proprietor) || str(s.owner) || "Amit Marwal";
  const address = str(s.address)
    || "Head Office: Chhawani Road, Opp. Modi Hospital, Neem Ka Thana, 332713, Sikar (Raj.)";
  const phone = str(s.phone) || "9024053724";
  const isPanBill = str(d.bill_type).toLowerCase().includes("pan");
  const pan = str(s.pan);

  const project = rec.projectId
    ? records.find((r) => r.id === rec.projectId && r.entity === "project") : undefined;
  const clientRec = num(d.client_id) > 0
    ? records.find((r) => r.id === num(d.client_id) && r.entity === "client")
    : records.find((r) => r.entity === "client" && r.title === str(d.client_name));
  const clientName = str(d.client_name) || str(project?.data.client_name) || clientRec?.title || "";
  const clientPhone = str(d.client_phone) || str(project?.data.client_phone)
    || str(clientRec?.data.phone);
  const clientEmail = str(d.client_email) || str(project?.data.client_email)
    || str(clientRec?.data.email);
  const clientAddress = str(d.client_address) || str(project?.data.client_address)
    || str(clientRec?.data.address);
  const clientGstin = str(d.client_gstin) || str(clientRec?.data.gstin);
  const projectName = str(d.project_name) || project?.title || "";
  const projectLocation = str(d.location) || str(project?.data.location);
  const projectArea = project ? projectAreaText(project.data, bigha) : "";

  const isPayment = rec.entity === "payment";
  const isInvoice = rec.entity === "invoice";
  const isQuotation = rec.entity === "quotation";
  const isVisit = rec.entity === "site_visit";
  const gstOn = d.gst_applicable !== false;
  const title = isPayment ? "PAYMENT RECEIPT"
    : isVisit ? "SITE VISIT BILL"
    : isInvoice ? (gstOn ? "TAX INVOICE" : "INVOICE") : "QUOTATION";
  const docDate = fmtDate(str(d.issue_date) || str(d.visit_date) || str(d.date) || rec.date);
  const items = (Array.isArray(d.items) ? d.items : []) as Data[];
  const grandTotal = isVisit ? num(d.total_amount) || rec.amount
    : num(d.grand_total) || rec.amount;

  const linkedInvoice = num(d.invoice_id) > 0
    ? records.find((r) => r.id === num(d.invoice_id) && r.entity === "invoice") : undefined;
  const projectPayments = project
    ? records.filter((r) => r.entity === "payment" && r.projectId === project.id
        && r.status === "Received") : [];
  const receivedTillDate = projectPayments.reduce((sum, p) => sum + p.amount, 0);
  const projectValue = project ? num(project.data.project_value) : 0;
  const balanceAfter = projectValue - receivedTillDate;

  const bankLines = [
    str(s.bank_name) ? `Bank Name: ${str(s.bank_name)}` : "",
    str(s.bank_account) ? `Account Number: ${str(s.bank_account)}` : "",
    str(s.bank_ifsc) ? `IFSC Code: ${str(s.bank_ifsc)}` : "",
  ].filter(Boolean);
  const bankText = bankLines.length ? bankLines.join("\n") : str(s.bank_details);
  const footerText = str(s.bill_footer)
    || "Please Make Cheques in Favor of Marwal Modern Builders.\nAll Disputes Subject to Neemkathana Jurisdiction.";

  const meta: [string, string][] = isPayment
    ? [
        ["Receipt No", rec.code], ["Date", docDate],
        ["Payment Type", str(d.type) || "Regular"], ["Status", rec.status],
      ]
    : isVisit
      ? [
          ["Visit No", rec.code], ["Visit Date", docDate],
          ...(str(d.visit_time) ? [["Visit Time", str(d.visit_time)] as [string, string]] : []),
          ["Status", rec.status],
        ]
      : [
          // Invoice and Quotation: identical 3-row meta box, only labels change.
          [isInvoice ? "Invoice No" : "Quotation No", rec.code],
          ["Date", docDate],
          isQuotation && str(d.validity_date)
            ? ["Validity", fmtDate(str(d.validity_date))] as [string, string]
            : ["Status", rec.status] as [string, string],
        ];

  const totalRow = (label: string, value: string, bold = false, color?: string) => (
    <div className={`flex justify-between gap-6 py-1 ${bold ? "font-bold text-[15px]" : ""}`}
      style={color ? { color } : undefined}>
      <span className={bold ? "" : "opacity-70"}>{label}</span>
      <span className="tnum whitespace-nowrap">{value}</span>
    </div>
  );

  const visitExpenses = (Array.isArray(d.other_expenses) ? d.other_expenses : []) as Data[];

  return (
    <div className="print-overlay fixed inset-0 z-[90] overflow-y-auto"
      style={{ background: "#e8ecf1" }} role="dialog" aria-modal="true"
      aria-label={`Print preview ${rec.code}`}>
      <div className="print-toolbar sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-[var(--border)] no-print">
        <div className="max-w-[210mm] mx-auto flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5">
          <div className="flex-1 min-w-[160px] font-display font-bold leading-tight">
            {rec.code}
          </div>
          <button className="btn btn-primary min-h-[44px]" aria-label={`Print ${rec.code}`}
            onClick={handlePrint}>
            <Printer size={16} /> Print
          </button>
          <button className="btn btn-brass min-h-[44px]" aria-label={`Download PDF ${rec.code}`}
            onClick={props.onDownloadPdf}>
            <Download size={16} /> PDF
          </button>
          <button className="icon-btn" aria-label="Close print preview" onClick={props.onClose}
            style={{ width: 44, height: 44 }}>
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="print-sheet bill-sheet shadow-xl mx-auto my-3 sm:my-6"
        style={{
          width: "min(210mm, calc(100vw - 16px))",
          minHeight: "min(297mm, auto)",
          background: "#f2f7fd", color: INK,
          border: `2px solid ${BLUE}`,
        }}>
        <div className="p-5 sm:p-[12mm]">
          {/* Bill header */}
          <div className="text-center pb-3" style={{ borderBottom: `1.5px solid ${BLUE}` }}>
            {logoUrl && (
              <img src={logoUrl} alt={`${company} logo`}
                className="h-14 w-auto max-w-[140px] object-contain mx-auto mb-1" />
            )}
            <div className="font-display font-black text-[24px] sm:text-[30px] leading-tight tracking-wide"
              style={{ color: NAVY }}>
              {company}
            </div>
            <div className="text-[14px] font-bold" style={{ color: BLUE }}>{tagline}</div>
            <div className="text-[13px] font-semibold mt-1">
              Proprietor: {proprietor}
              {isPanBill && pan ? <> &nbsp;|&nbsp; PAN No.: {pan}</> : null}
            </div>
            <div className="text-[13px] font-semibold">Mobile: {phone}</div>
            <div className="text-[13px]">{address}</div>
            {str(s.email) && <div className="text-[12.5px]">Email: {str(s.email)}</div>}
            {str(s.gstin) && <div className="text-[12.5px] font-semibold">GSTIN: {str(s.gstin)}</div>}
          </div>

          <div className="text-center mt-3">
            <span className="inline-block font-display font-extrabold text-[17px] tracking-[0.16em] px-5 py-1 rounded-full"
              style={{ background: BLUE_HEAD, color: NAVY, border: `1.5px solid ${BLUE}` }}>
              {title}
            </span>
            {isPayment && str(d.type) === "Advance" && (
              <span className="chip ml-2 align-middle"
                style={{ background: BLUE_SOFT, color: NAVY }}>ADVANCE</span>
            )}
          </div>

          {/* Customer + document meta */}
          <div className="grid sm:grid-cols-2 gap-4 mt-4 text-[13.5px]">
            <div className="rounded-lg px-3.5 py-3" style={{ border: `1.5px solid ${BLUE}`, background: "#ffffff" }}>
              <div className="text-[11px] font-extrabold tracking-[0.1em]" style={{ color: BLUE }}>
                {isPayment ? "RECEIVED FROM" : isVisit ? "CLIENT" : "BILL TO"}
              </div>
              <div className="font-display font-bold text-[15px] mt-0.5">{clientName || "—"}</div>
              {clientPhone && <div>Mobile: {clientPhone}</div>}
              {clientEmail && <div>Email: {clientEmail}</div>}
              {clientAddress && <div className="whitespace-pre-wrap">{clientAddress}</div>}
              {clientGstin && <div>GST Number: {clientGstin}</div>}
            </div>
            <div className="rounded-lg px-3.5 py-3" style={{ border: `1.5px solid ${BLUE}`, background: "#ffffff" }}>
              {meta.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-0.5">
                  <span className="opacity-70">{k}</span><b className="tnum text-right">{v}</b>
                </div>
              ))}
            </div>
          </div>

          {/* Invoice/Quotation keep the exact reference layout (no extra strip);
              payment receipt / site-visit bill show the linked project/site. */}
          {(isPayment || isVisit)
            && (projectName || projectLocation || projectArea || str(d.site_name)) && (
            <div className="mt-3 text-[13.5px] rounded-lg px-3.5 py-2.5"
              style={{ background: BLUE_SOFT, border: `1px solid ${BLUE}` }}>
              {projectName && <>Project: <b>{projectName}</b>{project ? ` (${project.code})` : ""}</>}
              {str(d.site_name) && <> · Site: <b>{str(d.site_name)}</b></>}
              {projectLocation && <> · Location: <b>{projectLocation}</b></>}
              {projectArea && <> · Area: <b className="tnum">{projectArea}</b></>}
            </div>
          )}

          {isPayment ? (
            <>
              <div className="mt-5 rounded-xl px-4 py-4 text-center"
                style={{ border: `2px solid ${BLUE}`, background: BLUE_SOFT }}>
                <div className="text-[11px] font-extrabold tracking-[0.12em]" style={{ color: NAVY }}>
                  AMOUNT RECEIVED{str(d.type) === "Advance" ? " (ADVANCE)" : ""}
                </div>
                <div className="font-display font-extrabold text-[30px] leading-tight tnum">
                  {inr(rec.amount)}
                </div>
                <div className="text-[13px] font-medium">{amountInWords(rec.amount)}</div>
              </div>
              <div className="mt-5 text-[13.5px]">
                {([
                  ["Payment Mode", str(d.mode)],
                  ["Transaction Reference", str(d.reference)],
                  ["Against Invoice", linkedInvoice ? linkedInvoice.code : str(d.invoice_code)],
                  ["Description", str(d.description)],
                  ["Remarks", str(d.remarks)],
                ] as [string, string][]).filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-6 py-2"
                    style={{ borderBottom: `1px solid ${BLUE_SOFT}` }}>
                    <span className="opacity-70">{k}</span>
                    <b className="text-right whitespace-pre-wrap">{v}</b>
                  </div>
                ))}
              </div>
              {(project || linkedInvoice) && (
                <div className="mt-4 ml-auto max-w-sm text-[13.5px] rounded-lg px-3.5 py-2.5"
                  style={{ border: `1.5px solid ${BLUE}`, background: "#ffffff" }}>
                  {project && <>
                    {totalRow("Total Project Amount", inr(projectValue))}
                    {totalRow("Total Amount Received", inr(receivedTillDate), false, BLUE)}
                    <div className="mt-1 pt-1" style={{ borderTop: `1px solid ${BLUE_SOFT}` }}>
                      {totalRow("Project Balance / Due", inr(balanceAfter), true,
                        balanceAfter > 0 ? NAVY : BLUE)}
                    </div>
                  </>}
                  {!project && linkedInvoice && <>
                    {totalRow(`Invoice ${linkedInvoice.code} Total`, inr(num(linkedInvoice.data.grand_total)))}
                    {totalRow("Invoice Paid", inr(num(linkedInvoice.data.paid_amount)), false, BLUE)}
                    <div className="mt-1 pt-1" style={{ borderTop: `1px solid ${BLUE_SOFT}` }}>
                      {totalRow("Invoice Outstanding", inr(num(linkedInvoice.data.outstanding_amount)), true)}
                    </div>
                  </>}
                </div>
              )}
            </>
          ) : isVisit ? (
            <>
              <div className="mt-5 overflow-x-auto scroll-thin print-table-wrap">
                <table className="print-table bill-table w-full text-[11.5px] sm:text-[13px]">
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}>S.No</th>
                      <th>Description</th>
                      <th style={{ textAlign: "right" }}>Area / Qty</th>
                      <th style={{ textAlign: "right" }}>Rate ₹</th>
                      <th style={{ textAlign: "right" }}>Amount ₹</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="tnum">1</td>
                      <td className="font-medium whitespace-pre-wrap">
                        {str(d.charge_description) || str(d.purpose) || "Site Visit Charges"}
                        <span className="block text-[11.5px] opacity-70">
                          {str(d.charge_method) || "Fixed Amount"}
                        </span>
                      </td>
                      <td className="tnum" style={{ textAlign: "right" }}>
                        {str(d.charge_method) === "Area Based" ? `${fmtArea(num(d.charge_area))} Sq. Ft.` : "—"}
                      </td>
                      <td className="tnum" style={{ textAlign: "right" }}>
                        {str(d.charge_method) === "Area Based"
                          ? num(d.rate_per_sqft).toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "—"}
                      </td>
                      <td className="tnum font-bold" style={{ textAlign: "right" }}>
                        {num(d.visit_charge).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                    {visitExpenses.map((e, i) => (
                      <tr key={i}>
                        <td className="tnum">{i + 2}</td>
                        <td className="font-medium whitespace-pre-wrap">
                          {str(e.description) || "Other Expense"}
                          {str(e.date) && <span className="block text-[11.5px] opacity-70">{fmtDate(str(e.date))}</span>}
                        </td>
                        <td style={{ textAlign: "right" }}>—</td>
                        <td style={{ textAlign: "right" }}>—</td>
                        <td className="tnum font-bold" style={{ textAlign: "right" }}>
                          {num(e.amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 ml-auto max-w-sm text-[13.5px]">
                {totalRow("Site Visit Charges", inr(num(d.visit_charge)))}
                {totalRow("Other Expenses Total", inr(num(d.other_expenses_total)))}
                <div className="mt-1 pt-1" style={{ borderTop: `2px solid ${BLUE}` }}>
                  {totalRow("Final Site Visit Total", inr(grandTotal), true, NAVY)}
                </div>
              </div>
              <div className="mt-4 rounded-lg px-3.5 py-2.5 text-[13px]"
                style={{ background: BLUE_SOFT, border: `1px solid ${BLUE}` }}>
                <span className="font-semibold" style={{ color: NAVY }}>Amount in Words: </span>
                <b>{amountInWords(grandTotal)}</b>
              </div>
              {str(d.observations) && (
                <div className="mt-4 text-[12.5px]">
                  <div className="font-display font-bold">Site Observations</div>
                  <div className="whitespace-pre-wrap">{str(d.observations)}</div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="mt-5 overflow-x-auto scroll-thin print-table-wrap">
                <table className="print-table bill-table w-full text-[11.5px] sm:text-[13px]">
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}>S.No</th>
                      <th>Description</th>
                      <th style={{ textAlign: "right" }}>Quantity / Area</th>
                      <th>Unit</th>
                      <th style={{ textAlign: "right" }}>Rate ₹</th>
                      <th style={{ textAlign: "right" }}>Amount ₹</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it, i) => (
                      <tr key={i}>
                        <td className="tnum">{i + 1}</td>
                        <td className="font-medium whitespace-pre-wrap">{str(it.description) || "—"}</td>
                        <td className="tnum" style={{ textAlign: "right" }}>
                          {fmtArea(num(it.qty))}
                          {it.sqft_equiv != null && str(it.unit) !== "SQFT" && (
                            <span className="block text-[11px] opacity-70">
                              = {fmtArea(num(it.sqft_equiv))} SQFT
                            </span>
                          )}
                        </td>
                        <td className="font-semibold">{str(it.unit) || "Nos"}</td>
                        <td className="tnum" style={{ textAlign: "right" }}>
                          {num(it.rate).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                        </td>
                        <td className="tnum font-bold" style={{ textAlign: "right" }}>
                          {num(it.amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                    {items.length === 0 && (
                      <tr><td colSpan={6} className="text-center opacity-70">
                        No line items.
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 ml-auto max-w-sm text-[13.5px]">
                {totalRow("Subtotal", inr(num(d.subtotal)))}
                {num(d.discount_amount) > 0 && totalRow(
                  `Discount${num(d.discount_pct) > 0 ? ` (${fmtArea(num(d.discount_pct))}%)` : ""}`,
                  `− ${inr(num(d.discount_amount))}`)}
                {gstOn && totalRow("Taxable Amount", inr(num(d.taxable_amount) || num(d.taxable)))}
                {gstOn ? (
                  str(d.gst_type).toUpperCase().includes("IGST")
                    ? totalRow(`IGST (${fmtArea(num(d.gst_pct))}%)`, `+ ${inr(num(d.igst_amount) || num(d.gst_amount))}`)
                    : <>
                        {totalRow(`CGST (${fmtArea(num(d.gst_pct) / 2)}%)`, `+ ${inr(num(d.cgst_amount))}`)}
                        {totalRow(`SGST (${fmtArea(num(d.gst_pct) / 2)}%)`, `+ ${inr(num(d.sgst_amount))}`)}
                      </>
                ) : (
                  <div className="flex justify-between gap-6 py-1">
                    <span className="opacity-70">GST</span>
                    <b>—</b>
                  </div>
                )}
                <div className="mt-1 pt-1" style={{ borderTop: `2px solid ${BLUE}` }}>
                  {totalRow("Grand Total", inr(grandTotal), true, NAVY)}
                </div>
                {isInvoice && <>
                  {totalRow("Paid Amount", inr(num(d.paid_amount)), false, BLUE)}
                  {totalRow("Outstanding / Balance Due", inr(num(d.outstanding_amount)), true,
                    num(d.outstanding_amount) > 0 ? NAVY : BLUE)}
                </>}
              </div>

              <div className="mt-4 rounded-lg px-3.5 py-2.5 text-[13px]"
                style={{ background: BLUE_SOFT, border: `1px solid ${BLUE}` }}>
                <span className="font-semibold" style={{ color: NAVY }}>Amount in Words: </span>
                <b>{str(d.amount_in_words) || amountInWords(grandTotal)}</b>
              </div>
            </>
          )}

          {(isInvoice || isQuotation) && bankText && (
            <div className="mt-4 text-[13px] rounded-lg px-3.5 py-3"
              style={{ border: `1.5px solid ${BLUE}`, background: "#ffffff" }}>
              <div className="font-display font-bold" style={{ color: NAVY }}>Bank Details</div>
              <div className="whitespace-pre-wrap">{bankText}</div>
            </div>
          )}

          {/* Terms left, signature right — same row as the reference layout. */}
          <div className="grid sm:grid-cols-2 gap-6 mt-5 text-[13px]">
            <div>
              {str(d.terms) && (
                <div className="text-[12.5px]">
                  <div className="font-display font-bold">Terms &amp; Conditions</div>
                  <div className="whitespace-pre-wrap">{str(d.terms)}</div>
                </div>
              )}
              {isPayment && (
                <div className="mt-4">
                  <div className="opacity-70">Received By</div>
                  <div className="font-semibold mt-1">{str(d.received_by) || " "}</div>
                  <div className="mt-8 pt-1 w-44" style={{ borderTop: `1.5px solid ${INK}` }}>Signature</div>
                </div>
              )}
            </div>
            <div className="text-right">
              <div>For <b>{company}</b></div>
              <div className="mt-12 pt-1 w-52 ml-auto" style={{ borderTop: `1.5px solid ${INK}` }}>
                Authorised Signature
              </div>
            </div>
          </div>

          <div className="mt-8 pt-2 text-center text-[12px] font-semibold whitespace-pre-wrap"
            style={{ borderTop: `2px solid ${BLUE}`, color: NAVY }}>
            {footerText}
          </div>
        </div>
      </div>
    </div>
  );
}
