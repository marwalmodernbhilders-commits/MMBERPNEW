// MARWAL – Architecture & Construction ERP server actions.
// One centralized database: every module is a record in `records`, linked by
// project_id and ids inside `data`. All money math is recomputed here on the
// server (quantity × rate, GAJ/SQ YRD → SQFT, GST, discount, totals, paid /
// outstanding, wages, stock) so hand-typed totals can never drift.

import { defineAction, z, type ActionsModule, type Ctx } from "./sdk";
import { and, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

type Data = Record<string, unknown>;
type Rec = {
  id: number; entity: string; code: string; title: string; status: string;
  projectId: number | null; amount: number; date: string; data: Data;
  createdAt: number; updatedAt: number;
};

const ENTITIES = [
  "project", "client", "payment", "expense", "invoice", "quotation", "task",
  "task_comment", "site_visit", "material", "stock_txn", "employee",
  "attendance", "leave", "salary", "labour", "labour_attendance",
  "labour_payment", "contractor", "supplier", "purchase", "daily_progress",
  "drawing", "document", "notification", "user", "payment_schedule",
] as const;
type Entity = (typeof ENTITIES)[number];

const PREFIX: Record<string, string> = {
  project: "PRJ", client: "CLI", payment: "PAY", expense: "EXP",
  invoice: "INV", quotation: "QT", task: "TSK", task_comment: "CMT",
  site_visit: "SV", material: "MAT", stock_txn: "STK", employee: "EMP",
  attendance: "ATT", leave: "LV", salary: "SAL", labour: "LAB",
  labour_attendance: "LATT", labour_payment: "LPAY", contractor: "CON",
  supplier: "SUP", purchase: "PO", daily_progress: "DPR", drawing: "DRW",
  document: "DOC", notification: "NTF", user: "USR", payment_schedule: "SCH",
};
const YEAR_PREFIX = new Set(["invoice", "quotation", "purchase"]);
const TITLE_FIELD: Record<string, string[]> = {
  project: ["name"], client: ["name"], payment: ["client_name", "project_name"],
  expense: ["description", "category"], invoice: ["client_name"],
  quotation: ["client_name", "project_name"], task: ["title"],
  task_comment: ["comment"], site_visit: ["purpose", "location"],
  material: ["name"], stock_txn: ["material_name", "type"],
  employee: ["name"], attendance: ["employee_name"], leave: ["employee_name"],
  salary: ["employee_name"], labour: ["name"],
  labour_attendance: ["labour_name"], labour_payment: ["labour_name"],
  contractor: ["company_name", "contact_person"], supplier: ["company_name"],
  purchase: ["supplier_name"], daily_progress: ["work_completed", "project_name"],
  drawing: ["title"], document: ["title"], notification: ["title"],
  user: ["name"], payment_schedule: ["description"],
};
const REQUIRED: Record<string, [string, string]> = {
  project: ["name", "Project Name"], client: ["name", "Client Name"],
  payment: ["amount", "Payment Amount"], expense: ["description", "Expense Description"],
  invoice: ["client_name", "Client Name"], quotation: ["client_name", "Client Name"],
  task: ["title", "Task Title"], task_comment: ["comment", "Comment"],
  site_visit: ["purpose", "Visit Purpose"], material: ["name", "Material Name"],
  stock_txn: ["material_id", "Material"], employee: ["name", "Employee Name"],
  attendance: ["employee_name", "Employee"], leave: ["employee_name", "Employee"],
  salary: ["employee_name", "Employee"], labour: ["name", "Labour Name"],
  labour_attendance: ["labour_name", "Labour"], labour_payment: ["labour_name", "Labour"],
  contractor: ["company_name", "Company Name"], supplier: ["company_name", "Company Name"],
  purchase: ["supplier_name", "Supplier"], daily_progress: ["work_completed", "Work Completed Today"],
  drawing: ["title", "Drawing Title"], document: ["title", "Document Title"],
  notification: ["title", "Notification Title"], user: ["name", "User Name"],
  payment_schedule: ["description", "Payment Description"],
};
const DATE_FIELD: Record<string, string> = {
  project: "start_date", payment: "date", expense: "date", invoice: "issue_date",
  quotation: "issue_date", task: "due_date", site_visit: "visit_date",
  employee: "joining_date", attendance: "date", leave: "from_date",
  salary: "month", labour_attendance: "date", labour_payment: "date",
  purchase: "purchase_date", daily_progress: "report_date", drawing: "date",
  document: "date", stock_txn: "date", notification: "date",
  payment_schedule: "due_date",
};
const FINANCE = new Set(["payment", "expense", "invoice", "quotation", "purchase", "salary", "payment_schedule"]);
// Removed from the active UI (records + APIs kept intact for history).
const REMOVED_UI = new Set(["material", "stock_txn", "employee", "attendance", "leave",
  "salary", "labour", "labour_attendance", "labour_payment", "supplier", "purchase"]);
const HR = new Set(["employee", "attendance", "leave", "salary", "labour", "labour_attendance", "labour_payment", "user"]);
const ALLOWED_STATUS: Record<string, string[]> = {
  project: ["Upcoming", "Active", "On Hold", "Completed", "Cancelled"],
  client: ["Active", "Inactive"],
  payment: ["Received", "Pending", "Cancelled"],
  expense: ["Pending", "Approved", "Rejected", "Paid"],
  invoice: ["Draft", "Sent", "Partially Paid", "Paid", "Overdue", "Cancelled"],
  quotation: ["Draft", "Sent", "Accepted", "Rejected", "Expired"],
  task: ["Pending", "In Progress", "Under Review", "Completed", "On Hold"],
  site_visit: ["Scheduled", "Completed", "Cancelled", "Rescheduled"],
  contractor: ["Active", "Inactive", "Blacklisted"],
  daily_progress: ["Submitted", "Reviewed"],
  drawing: ["Draft", "Under Review", "Approved", "Issued", "Revised", "Rejected", "Superseded"],
  document: ["Active", "Archived"],
  notification: ["Unread", "Read"],
  user: ["Active", "Inactive"],
  payment_schedule: ["Pending", "Partially Paid", "Received", "Overdue"],
  material: ["In Stock", "Low Stock", "Out of Stock", "Active", "Inactive"],
  stock_txn: ["Stock In", "Stock Out", "Transfer", "Completed"],
  employee: ["Active", "Inactive", "Terminated"],
  attendance: ["Present", "Absent", "Half Day", "On Leave"],
  leave: ["Pending", "Approved", "Rejected"],
  salary: ["Pending", "Paid"],
  labour: ["Active", "Inactive"],
  labour_attendance: ["Present", "Absent", "Half Day"],
  labour_payment: ["Pending", "Paid"],
  supplier: ["Active", "Inactive", "Blacklisted"],
  purchase: ["Ordered", "Partially Received", "Received", "Cancelled"],
};

export const ROLES = [
  "Super Admin", "Admin", "Project Manager", "Architect", "Accountant",
  "Site Engineer", "Employee", "Viewer",
] as const;
type Perm = { view: boolean; create: boolean; edit: boolean; delete: boolean; approve: boolean; export: boolean; finance: boolean; hr: boolean };
const P = (p: Partial<Perm>): Perm => ({
  view: true, create: false, edit: false, delete: false, approve: false,
  export: false, finance: false, hr: false, ...p,
});
const DEFAULT_ROLES: Record<string, Perm> = {
  "Super Admin": P({ create: true, edit: true, delete: true, approve: true, export: true, finance: true, hr: true }),
  Admin: P({ create: true, edit: true, delete: true, approve: true, export: true, finance: true, hr: true }),
  "Project Manager": P({ create: true, edit: true, approve: true, export: true, finance: true }),
  Architect: P({ create: true, edit: true, export: true }),
  Accountant: P({ create: true, edit: true, export: true, finance: true }),
  "Site Engineer": P({ create: true, edit: true }),
  Employee: P({ create: true, edit: true }),
  Viewer: P({}),
};
const DEFAULT_SETTINGS: Data = {
  company_name: "MARWAL MODERN BUILDERS",
  tagline: "Architect & Civil Engineer",
  owner: "Amit Marwal",
  proprietor: "Amit Marwal",
  address: "Head Office: Chhawani Road, Opp. Modi Hospital, Neem Ka Thana, 332713, Sikar (Raj.)",
  phone: "9024053724",
  email: "", website: "", gstin: "", pan: "BCAPM9434R",
  bank_name: "BARODA RAJASTHAN KSHETRIYA GRAMIN BANK",
  bank_account: "43460200008440",
  bank_ifsc: "BARB0BRGBXX",
  bank_details: "Bank Name: BARODA RAJASTHAN KSHETRIYA GRAMIN BANK\nAccount Number: 43460200008440\nIFSC Code: BARB0BRGBXX",
  bill_footer: "Please Make Cheques in Favor of Marwal Modern Builders.\nAll Disputes Subject to Neemkathana Jurisdiction.",
  currency: "INR ₹", timezone: "Asia/Kolkata", date_format: "DD-MM-YYYY",
  default_gst_pct: 18,
  invoice_prefix: "INV", quotation_prefix: "QT",
  invoice_basic_prefix: "INV-B", invoice_pan_prefix: "INV-P",
  quotation_basic_prefix: "QT-B", quotation_pan_prefix: "QT-P",
  invoice_terms: "Payment due within 15 days of invoice date.",
  quotation_terms: "Quotation valid till the validity date. GST extra as applicable.",
  bigha_sqft: 27225, notify_low_stock: true, notify_overdue: true,
  notify_visits: true, notify_payments: true, logo_file_id: null,
};

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string => (v == null ? "" : String(v));
const r2 = (n: number) => Math.round(n * 100) / 100;
const todayIST = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/* Amount in words (Indian system) — stored on every invoice/quotation. */
const ONES_W = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen"];
const TENS_W = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function twoDigitW(n: number): string {
  if (n < 20) return ONES_W[n] ?? "";
  const t = TENS_W[Math.floor(n / 10)] ?? ""; const o = ONES_W[n % 10] ?? "";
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
  if (lakh > 0) parts.push(`${twoDigitW(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitW(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES_W[hundred] ?? ""} Hundred`);
  if (rest > 0) parts.push(twoDigitW(rest));
  return parts.join(" ");
}
export function amountInWords(amount: number): string {
  const abs = Math.abs(amount);
  let rupees = Math.floor(abs);
  let paise = Math.round((abs - rupees) * 100);
  if (paise === 100) { rupees += 1; paise = 0; }
  let out = `Rupees ${indianWords(rupees)}`;
  if (paise > 0) out += ` and Paise ${twoDigitW(paise)}`;
  return `${out} Only`;
}
export const billTypeOf = (data: Data): "Basic" | "PAN" =>
  str(data.bill_type).toLowerCase().includes("pan") ? "PAN" : "Basic";

// Area conversions: 1 GAJ = 1 SQ YRD = 9 SQFT; 1 SQMTR = 10.7639 SQFT
// (1 SQFT = 0.092903 SQMTR); 1 ACRE = 43,560 SQFT. BIGHA varies by region —
// default Rajasthan pucca bigha 27,225 SQFT, editable in Settings (bigha_sqft).
const AREA_UNITS = ["SQFT", "SQMTR", "GAJ", "SQ YRD", "BIGHA", "ACRE"];
const bighaOf = (settings: Data): number => {
  const v = num(settings.bigha_sqft);
  return v > 0 ? v : 27225;
};
function areaToSqft(value: number, unit: string, bigha: number): number | null {
  if (!(value > 0)) return null;
  switch (unit) {
    case "SQFT": return r2(value);
    case "SQMTR": return r2(value * 10.7639);
    case "GAJ": case "SQ YRD": return r2(value * 9);
    case "BIGHA": return r2(value * bigha);
    case "ACRE": return r2(value * 43560);
    default: return null;
  }
}
function areaEquivs(sqft: number, bigha: number): Data {
  return {
    SQFT: r2(sqft), SQMTR: r2(sqft * 0.092903), GAJ: r2(sqft / 9),
    BIGHA: Math.round((sqft / bigha) * 10000) / 10000, ACRE: Math.round((sqft / 43560) * 10000) / 10000,
  };
}
const fmtN = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
function areaSearchText(d: Data, bigha: number): string {
  const parts: string[] = [];
  for (const [vk, uk, label] of [["plot_area", "plot_area_unit", "plot area"], ["builtup_area", "builtup_area_unit", "built-up area"]] as const) {
    const v = num(d[vk]); const u = str(d[uk]);
    const sqft = areaToSqft(v, u, bigha);
    if (v > 0 && u && sqft != null) {
      const e = areaEquivs(sqft, bigha);
      parts.push(`${label} ${v} ${u} ${fmtN(v)} ${u} ${sqft} SQFT ${fmtN(sqft)} SQFT `
        + `${e.SQMTR} SQMTR ${fmtN(num(e.SQMTR))} SQMTR ${e.GAJ} GAJ ${fmtN(num(e.GAJ))} GAJ `
        + `${e.BIGHA} BIGHA ${e.ACRE} ACRE`);
    }
  }
  return parts.join(" · ");
}
/** Refresh stored area equivalents with the current bigha setting (in memory). */
function enrichArea(rec: Rec, bigha: number): Rec {
  const d: Data = { ...rec.data };
  if (rec.entity === "project") {
    for (const [vk, uk, sk, ek] of [
      ["plot_area", "plot_area_unit", "plot_area_sqft", "plot_area_equivs"],
      ["builtup_area", "builtup_area_unit", "builtup_area_sqft", "builtup_area_equivs"],
    ] as const) {
      const sqft = areaToSqft(num(d[vk]), str(d[uk]), bigha);
      d[sk] = sqft; d[ek] = sqft != null ? areaEquivs(sqft, bigha) : null;
    }
    d.bigha_sqft_used = bigha;
    d.area_search_text = areaSearchText(d, bigha);
    if (num(d.plot_area) > 0 && num(d.area_rate) > 0)
      d.estimated_area_amount = r2(num(d.plot_area) * num(d.area_rate));
  }
  if (Array.isArray(d.items)) {
    d.items = (d.items as Data[]).map((it) => ({
      ...it, sqft_equiv: areaToSqft(num(it.qty), str(it.unit || "Nos"), bigha),
    }));
  }
  if (rec.entity === "expense" && num(d.qty) > 0)
    d.sqft_equiv = areaToSqft(num(d.qty), str(d.unit || "Nos"), bigha);
  return { ...rec, data: d };
}

function itemsCalc(data: Data, bigha = 27225) {
  const items = Array.isArray(data.items) ? (data.items as Data[]) : [];
  if (num(data.discount_pct) < 0 || num(data.discount_pct) > 100)
    throw new Error("Discount % 0 se 100 ke beech hona chahiye.");
  if (num(data.discount_amount) < 0)
    throw new Error("Discount amount negative nahi ho sakta.");
  if (num(data.other_charges) < 0)
    throw new Error("Other Charges negative nahi ho sakte.");
  if (data.gst_pct !== undefined && data.gst_pct !== ""
    && (num(data.gst_pct) < 0 || num(data.gst_pct) > 100))
    throw new Error("GST % 0 se 100 ke beech hona chahiye.");
  for (const it of items) {
    if (num(it.qty) < 0) throw new Error("Line item Area/Qty negative nahi ho sakta.");
    if (num(it.rate) < 0) throw new Error("Line item Rate negative nahi ho sakta.");
    if (it.gst_pct !== undefined && it.gst_pct !== ""
      && (num(it.gst_pct) < 0 || num(it.gst_pct) > 100))
      throw new Error("Line item GST % 0 se 100 ke beech hona chahiye.");
    if (num(it.received_qty) < 0)
      throw new Error("Received Qty negative nahi ho sakta.");
  }
  const gstApplicable = data.gst_applicable !== false;
  const headerGst = !gstApplicable ? 0
    : data.gst_pct === undefined || data.gst_pct === "" ? 0 : num(data.gst_pct);
  let subtotal = 0;
  const out: Data[] = items.map((it) => {
    const qty = num(it.qty); const rate = num(it.rate);
    const unit = str(it.unit || "Nos");
    const amount = r2(qty * rate);
    const sqft = areaToSqft(qty, unit, bigha);
    subtotal += amount;
    return { ...it, qty, rate, unit, amount, sqft_equiv: sqft };
  });
  subtotal = r2(subtotal);
  const discount = num(data.discount_pct) > 0
    ? r2((subtotal * num(data.discount_pct)) / 100) : r2(num(data.discount_amount));
  const taxable = r2(subtotal - discount);
  let gst = 0;
  for (const it of out) {
    const pct = !gstApplicable ? 0
      : it.gst_pct === undefined || it.gst_pct === "" ? headerGst : num(it.gst_pct);
    const share = subtotal > 0 ? (num(it.amount) / subtotal) * taxable : 0;
    gst += (share * pct) / 100;
  }
  gst = gstApplicable ? r2(gst) : 0;
  const otherCharges = r2(num(data.other_charges));
  const gstType = str(data.gst_type).toUpperCase().includes("IGST") ? "IGST" : "CGST + SGST";
  const cgst = gstType === "IGST" ? 0 : r2(gst / 2);
  const sgst = gstType === "IGST" ? 0 : r2(gst - cgst);
  const igst = gstType === "IGST" ? gst : 0;
  const grand = r2(taxable + gst + otherCharges);
  return {
    items: out, subtotal, discount_amount: discount, taxable_amount: taxable, taxable,
    gst_applicable: gstApplicable, gst_pct: headerGst, gst_type: gstType,
    gst_amount: gst, cgst_amount: cgst, sgst_amount: sgst, igst_amount: igst,
    other_charges: otherCharges,
    grand_total: grand, amount_in_words: amountInWords(grand),
  };
}

async function getSettings(ctx: Ctx): Promise<{ settings: Data; roles: Record<string, Perm> }> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  let settings: Data = { ...DEFAULT_SETTINGS };
  let roles: Record<string, Perm> = JSON.parse(JSON.stringify(DEFAULT_ROLES));
  try { if (map.get("company")) settings = { ...settings, ...(JSON.parse(map.get("company")!) as Data) }; } catch { /* keep defaults */ }
  try {
    if (map.get("roles")) {
      const saved = JSON.parse(map.get("roles")!) as Record<string, Partial<Perm>>;
      for (const r of ROLES) if (saved[r]) roles[r] = P({ ...roles[r], ...saved[r] });
    }
  } catch { /* keep defaults */ }
  // Billing details supplied by the owner: fill blanks / old defaults only,
  // never overwrite a value the owner edited in Settings.
  const oldAddresses = [
    "Chhawani Road, Opposite Nehru Park, Abhay Colony, Neem Ka Thana, Rajasthan 332713, India",
  ];
  if (!str(settings.pan).trim()) settings.pan = DEFAULT_SETTINGS.pan;
  if (!str(settings.bank_details).trim()) settings.bank_details = DEFAULT_SETTINGS.bank_details;
  if (!str(settings.bank_name).trim()) settings.bank_name = DEFAULT_SETTINGS.bank_name;
  if (!str(settings.bank_account).trim()) settings.bank_account = DEFAULT_SETTINGS.bank_account;
  if (!str(settings.bank_ifsc).trim()) settings.bank_ifsc = DEFAULT_SETTINGS.bank_ifsc;
  if (!str(settings.bill_footer).trim()) settings.bill_footer = DEFAULT_SETTINGS.bill_footer;
  if (!str(settings.proprietor).trim()) settings.proprietor = str(settings.owner) || DEFAULT_SETTINGS.proprietor;
  if (oldAddresses.includes(str(settings.address).trim())) settings.address = DEFAULT_SETTINGS.address;
  if (str(settings.tagline).trim() === "Architecture · Interior Design · Construction")
    settings.tagline = DEFAULT_SETTINGS.tagline;
  if (["+91 90240 53724", "90240 53724"].includes(str(settings.phone).trim()))
    settings.phone = DEFAULT_SETTINGS.phone;
  // Super Admin can never be locked out by a saved permission matrix.
  roles["Super Admin"] = P({ create: true, edit: true, delete: true, approve: true, export: true, finance: true, hr: true });
  return { settings, roles };
}
/** Role is derived server-side from the authenticated viewer only.
 * The client never supplies a role. Owner = Super Admin; shared/peer
 * viewers get the role their sharing grant allows; anyone else Viewer. */
export function effectiveRole(ctx: Ctx): string {
  const v = ctx.viewer;
  if (!v) return "Viewer";
  if (v.source === "local" && v.onBehalfOf)
    return v.onBehalfOf.role === "edit" ? "Admin"
      : v.onBehalfOf.role === "use" ? "Employee" : "Viewer";
  if (v.isOwner) return "Super Admin";
  if (v.source === "peer")
    return v.role === "edit" ? "Admin" : v.role === "use" ? "Employee" : "Viewer";
  return "Viewer";
}
async function permFor(ctx: Ctx, role: string): Promise<Perm> {
  const { roles } = await getSettings(ctx);
  return roles[role] ?? P({});
}
function canSee(perm: Perm, entity: string): boolean {
  if (!perm.view) return false;
  if (FINANCE.has(entity) && !perm.finance) return false;
  if (HR.has(entity) && !perm.hr) return false;
  return true;
}
function toRec(row: typeof schema.records.$inferSelect): Rec {
  let data: Data = {};
  try { data = JSON.parse(row.data) as Data; } catch { data = {}; }
  return {
    id: row.id, entity: row.entity, code: row.code, title: row.title,
    status: row.status, projectId: row.projectId, amount: row.amount,
    date: row.date, data, createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}
async function allRecords(ctx: Ctx): Promise<Rec[]> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.records)
    .where(eq(schema.records.deleted, 0)).orderBy(desc(schema.records.id));
  return rows.map(toRec);
}
async function log(ctx: Ctx, entity: string, recordId: number | null, action: string, title: string, role: string) {
  const db = ctx.db<typeof schema>();
  await db.insert(schema.activityLogs).values({
    entity, recordId, action, title, actorRole: role, createdAt: Date.now(),
  });
}
async function notify(ctx: Ctx, title: string, message: string, type: string, relEntity: string, relId: number, projectId: number | null) {
  const { settings } = await getSettings(ctx);
  const toggle: Record<string, string> = {
    payment: "notify_payments", visit: "notify_visits", visit_next: "notify_visits",
    task_overdue: "notify_overdue", low_stock: "notify_low_stock",
  };
  const key = toggle[type];
  if (key && settings[key] === false) return;
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  await db.insert(schema.records).values({
    entity: "notification", code: "", title, status: "Unread",
    projectId, ...linkColumns({}), amount: 0, date: todayIST(),
    data: JSON.stringify({ title, message, type, related_entity: relEntity, related_id: relId, status: "Unread", date: todayIST() }),
    deleted: 0, createdAt: now, updatedAt: now,
  });
}
/** Relational link columns extracted from the JSON payload on every write. */
function linkColumns(data: Data) {
  const idOrNull = (v: unknown) => (num(v) > 0 ? num(v) : null);
  return {
    clientId: idOrNull(data.client_id),
    invoiceId: idOrNull(data.invoice_id),
    supplierId: idOrNull(data.supplier_id) ?? idOrNull(data.vendor_id),
    contractorId: idOrNull(data.contractor_id),
    employeeId: idOrNull(data.employee_id) ?? idOrNull(data.assigned_employee_id),
    labourId: idOrNull(data.labour_id),
    materialId: idOrNull(data.material_id),
    taskId: idOrNull(data.task_id),
    sourceQuotationId: idOrNull(data.source_quotation_id),
    quotationId: idOrNull(data.quotation_id),
    scheduleId: idOrNull(data.schedule_id),
    siteVisitId: idOrNull(data.site_visit_id),
  };
}
async function nextCode(ctx: Ctx, entity: string, seriesPrefix?: string): Promise<string> {
  const db = ctx.db<typeof schema>();
  const prefix = seriesPrefix || (PREFIX[entity] ?? "REC");
  const rows = await db.select({ code: schema.records.code }).from(schema.records)
    .where(eq(schema.records.entity, entity));
  // Max numeric suffix + 1 within this series: Basic and PAN bills keep
  // separate numbering, and codes never repeat after deletes or imports.
  const maxSeq = rows.reduce((m, r) => {
    if (seriesPrefix && !r.code.startsWith(prefix + "-")) return m;
    const tail = /-(\d+)$/.exec(r.code);
    return tail ? Math.max(m, parseInt(tail[1]!, 10)) : m;
  }, 0);
  // Persistent counter (settings table) so numbering stays monotonic even
  // if the highest record is later hard-removed from a backup restore.
  const counterKey = `counter:${entity}:${prefix}`;
  const [counterRow] = await db.select().from(schema.settings)
    .where(eq(schema.settings.key, counterKey));
  const next = Math.max(maxSeq, num(counterRow?.value)) + 1;
  if (counterRow)
    await db.update(schema.settings).set({ value: String(next) })
      .where(eq(schema.settings.key, counterKey));
  else
    await db.insert(schema.settings).values({ key: counterKey, value: String(next) });
  const seq = String(next).padStart(4, "0");
  return YEAR_PREFIX.has(entity) ? `${prefix}-${todayIST().slice(0, 4)}-${seq}` : `${prefix}-${seq}`;
}
function seriesPrefixFor(entity: string, data: Data, settings: Data): string | undefined {
  if (entity === "invoice")
    return str(settings[billTypeOf(data) === "PAN" ? "invoice_pan_prefix" : "invoice_basic_prefix"])
      || (billTypeOf(data) === "PAN" ? "INV-P" : "INV-B");
  if (entity === "quotation")
    return str(settings[billTypeOf(data) === "PAN" ? "quotation_pan_prefix" : "quotation_basic_prefix"])
      || (billTypeOf(data) === "PAN" ? "QT-P" : "QT-B");
  return undefined;
}

/** Recompute an invoice's paid/outstanding/status from its received payments. */
async function recomputeInvoice(ctx: Ctx, invoiceId: number) {
  const db = ctx.db<typeof schema>();
  const [inv] = await db.select().from(schema.records)
    .where(and(eq(schema.records.id, invoiceId), eq(schema.records.deleted, 0)));
  if (!inv || inv.entity !== "invoice") return;
  const rec = toRec(inv);
  const pays = (await allRecords(ctx)).filter(
    (p) => p.entity === "payment" && num(p.data.invoice_id) === invoiceId
      && str(p.data.status || "Received") === "Received");
  const paid = r2(pays.reduce((s, p) => s + num(p.data.amount), 0));
  const grand = num(rec.data.grand_total);
  const outstanding = r2(grand - paid);
  let status = str(rec.data.status || "Draft");
  if (status !== "Cancelled" && (status !== "Draft" || paid > 0)) {
    if (grand > 0 && paid >= grand) status = "Paid";
    else if (paid > 0) status = "Partially Paid";
    else if (str(rec.data.due_date) && str(rec.data.due_date) < todayIST()) status = "Overdue";
    else status = "Sent";
  }
  const data = { ...rec.data, paid_amount: paid, outstanding_amount: outstanding, status };
  await db.update(schema.records)
    .set({ data: JSON.stringify(data), status, amount: grand, updatedAt: Date.now() })
    .where(eq(schema.records.id, invoiceId));
}

/** Adjust a material's available quantity and check the low-stock alert. */
async function adjustStock(ctx: Ctx, materialId: number, delta: number, role: string) {
  if (!materialId || delta === 0) return;
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.records)
    .where(and(eq(schema.records.id, materialId), eq(schema.records.deleted, 0)));
  if (!row || row.entity !== "material") return;
  const rec = toRec(row);
  const qty = r2(num(rec.data.available_qty) + delta);
  const data: Data = { ...rec.data, available_qty: qty, stock_value: r2(qty * num(rec.data.purchase_rate)) };
  await db.update(schema.records).set({
    data: JSON.stringify(data), amount: r2(qty * num(data.purchase_rate)),
    updatedAt: Date.now(),
  }).where(eq(schema.records.id, materialId));
  const min = num(data.min_stock);
  if (min > 0 && qty <= min) {
    const existing = (await allRecords(ctx)).some(
      (n) => n.entity === "notification" && n.status === "Unread"
        && str(n.data.type) === "low_stock" && num(n.data.related_id) === materialId);
    if (!existing) {
      await notify(ctx, `Low stock: ${rec.title}`,
        `${rec.title} is at ${qty} ${str(data.unit)} (minimum ${min}).`,
        "low_stock", "material", materialId, rec.projectId);
      await log(ctx, "material", materialId, "low_stock", rec.title, role);
    }
  }
}


/* ---------------- Automatic linking (single source of truth) ----------------
   Records link by ID (client_id, project_id, invoice_id, supplier_id,
   employee_id, labour_id, material_id, contractor_id, ...). Denormalized
   names are resolved from the linked record on every read (enrichRecords)
   and on every save (resolveLinks), so renaming a client/project/supplier
   updates lists, dashboard, search, reports and print everywhere. */
const normName = (v: unknown) => str(v).trim().toLowerCase().replace(/\s+/g, " ");
const digitsOnly = (v: unknown) => str(v).replace(/\D/g, "");

export function projectFinance(all: Rec[], projectId: number) {
  const linked = (e: string) => all.filter((r) => r.entity === e && r.projectId === projectId);
  const project = all.find((r) => r.entity === "project" && r.id === projectId);
  const value = num(project?.data.project_value);
  const billable = (i: Rec) => ["Sent", "Partially Paid", "Paid", "Overdue"].includes(i.status);
  const invoiced = linked("invoice").filter(billable)
    .reduce((sum, i) => sum + num(i.data.grand_total), 0);
  const received = linked("payment").filter((x) => x.status === "Received")
    .reduce((sum, x) => sum + x.amount, 0);
  const expenses = linked("expense").filter((x) => x.status !== "Rejected")
    .reduce((sum, x) => sum + x.amount, 0);
  const purchaseReceived = linked("purchase")
    .filter((x) => x.status === "Received" || x.status === "Partially Received")
    .reduce((sum, x) => sum + num(x.data.grand_total), 0);
  const purchasesTotal = linked("purchase").reduce((sum, x) => sum + num(x.data.grand_total), 0);
  const labourWages = linked("labour_attendance").reduce((sum, x) => sum + x.amount, 0);
  const labourPaid = linked("labour_payment").filter((x) => x.status === "Paid")
    .reduce((sum, x) => sum + x.amount, 0);
  const contractorPaid = linked("expense").filter((x) => num(x.data.contractor_id) > 0 && x.status !== "Rejected")
    .reduce((sum, x) => sum + x.amount, 0);
  // Total cost: expenses already include contractor + salary-auto expenses;
  // labour wages (attendance) and received purchases are separate cost heads.
  const totalCost = r2(expenses + labourWages + purchaseReceived);
  return {
    project_value: value, total_invoiced: r2(invoiced), total_received: r2(received),
    outstanding: r2(value - received),
    invoice_outstanding: r2(linked("invoice").filter(billable)
      .reduce((sum, i) => sum + num(i.data.outstanding_amount), 0)),
    total_expenses: r2(expenses), purchase_received_cost: r2(purchaseReceived),
    purchases_total: r2(purchasesTotal), labour_wages: r2(labourWages),
    labour_paid: r2(labourPaid), contractor_paid: r2(contractorPaid),
    site_visits_count: linked("site_visit").length,
    site_visit_total: r2(linked("site_visit").filter((x) => x.status !== "Cancelled")
      .reduce((sum, x) => sum + x.amount, 0)),
    drawings_count: linked("drawing").length,
    total_cost: totalCost, profit_estimate: r2(value - totalCost),
    cash_net: r2(received - totalCost),
  };
}

function enrichRecords(all: Rec[], bigha: number): Rec[] {
  const byId = new Map(all.map((r) => [r.id, r]));
  return all.map((raw) => {
    const rec = enrichArea(raw, bigha);
    const d: Data = { ...rec.data };
    let title = rec.title;
    const client = byId.get(num(d.client_id));
    if (client && client.entity === "client") {
      d.client_name = client.title;
      if (str(client.data.phone)) d.client_phone = str(client.data.phone);
      if (str(client.data.email)) d.client_email = str(client.data.email);
      if (str(client.data.address)) d.client_address = str(client.data.address);
      if (str(client.data.gstin)) d.client_gstin = str(client.data.gstin);
      if (["payment", "invoice", "quotation"].includes(rec.entity)) title = client.title;
    }
    const project = rec.projectId ? byId.get(rec.projectId) : byId.get(num(d.project_id));
    if (project && project.entity === "project" && rec.entity !== "project") {
      d.project_name = project.title;
      d.project_code = project.code;
      if (!num(d.client_id) && num(project.data.client_id)) d.client_id = num(project.data.client_id);
    }
    const invoice = byId.get(num(d.invoice_id));
    if (invoice && invoice.entity === "invoice") d.invoice_code = invoice.code;
    const quotation = byId.get(num(d.quotation_id));
    if (quotation && quotation.entity === "quotation") d.quotation_code = quotation.code;
    const siteVisit = byId.get(num(d.site_visit_id));
    if (siteVisit && siteVisit.entity === "site_visit") {
      d.site_visit_code = siteVisit.code;
      if (!str(d.site_name)) d.site_name = str(siteVisit.data.site_name) || str(siteVisit.data.location);
    }
    if (rec.entity === "payment_schedule") {
      const receivedAmt = r2(all.filter((x) => x.entity === "payment"
        && num(x.data.schedule_id) === rec.id && x.status === "Received")
        .reduce((sum, x) => sum + x.amount, 0));
      d.received_amount = receivedAmt;
      d.remaining_amount = r2(num(d.due_amount) - receivedAmt);
      d.schedule_status = num(d.due_amount) > 0 && receivedAmt >= num(d.due_amount) ? "Received"
        : str(d.due_date) && str(d.due_date) < todayIST() && num(d.remaining_amount) > 0 ? "Overdue"
        : receivedAmt > 0 ? "Partially Paid" : "Pending";
    }
    const sourceQ = byId.get(num(d.source_quotation_id));
    if (sourceQ && sourceQ.entity === "quotation") d.source_quotation_code = sourceQ.code;
    const supplier = byId.get(num(d.supplier_id)) ?? byId.get(num(d.vendor_id));
    if (supplier && supplier.entity === "supplier") {
      if (num(d.supplier_id)) d.supplier_name = supplier.title;
      if (num(d.vendor_id)) d.vendor = supplier.title;
    }
    const contractor = byId.get(num(d.contractor_id));
    if (contractor && contractor.entity === "contractor") d.contractor_name = contractor.title;
    const employee = byId.get(num(d.employee_id)) ?? byId.get(num(d.assigned_employee_id));
    if (employee && employee.entity === "employee") {
      if (num(d.employee_id)) {
        if (rec.entity === "task") d.assigned_to = employee.title;
        else d.employee_name = employee.title;
      }
      if (num(d.assigned_employee_id)) d.assigned_person = employee.title;
    }
    const labour = byId.get(num(d.labour_id));
    if (labour && labour.entity === "labour") d.labour_name = labour.title;
    const material = byId.get(num(d.material_id));
    if (material && material.entity === "material") d.material_name = material.title;
    const toProject = byId.get(num(d.to_project_id));
    if (toProject && toProject.entity === "project") d.to_project = toProject.title;

    if (rec.entity === "invoice") {
      const paid = r2(all.filter((x) => x.entity === "payment"
        && num(x.data.invoice_id) === rec.id && x.status === "Received")
        .reduce((sum, x) => sum + x.amount, 0));
      d.paid_amount = paid;
      d.outstanding_amount = r2(num(d.grand_total) - paid);
    }
    if (rec.entity === "project") {
      Object.assign(d, projectFinance(all, rec.id));
      const latest = all.filter((x) => x.entity === "daily_progress" && x.projectId === rec.id)
        .sort((a, b) => (str(b.data.report_date).localeCompare(str(a.data.report_date))) || b.id - a.id)[0];
      d.progress_pct = latest ? num(latest.data.work_pct) : num(d.progress_pct);
    }
    if (rec.entity === "contractor") {
      const linkedPaid = all.filter((x) => x.entity === "expense" && x.status !== "Rejected"
        && num(x.data.contractor_id) === rec.id).reduce((sum, x) => sum + x.amount, 0);
      d.paid_total = r2(num(d.paid_amount) + linkedPaid);
      d.balance_payable = r2(num(d.contract_value) - num(d.paid_total));
    }
    if (rec.entity === "supplier") {
      const purchases = all.filter((x) => x.entity === "purchase"
        && (num(x.data.supplier_id) === rec.id
          || (!num(x.data.supplier_id) && normName(x.data.supplier_name) === normName(rec.title))));
      const total = purchases.reduce((sum, x) => sum + num(x.data.grand_total), 0);
      const paid = purchases.reduce((sum, x) => sum + num(x.data.paid_amount), 0);
      d.purchases_total = r2(total);
      d.purchases_paid = r2(paid);
      d.outstanding_payable = r2(num(d.opening_balance) + total - paid);
    }
    if (rec.entity === "employee") {
      const assigned = normName(d.assigned_projects);
      const linkedProjects = all.filter((x) => x.entity === "project" && (
        normName(x.data.architect) === normName(rec.title)
        || normName(x.data.project_manager) === normName(rec.title)
        || (assigned && assigned.split(",").map((t) => t.trim()).includes(normName(x.title)))));
      d.linked_project_ids = linkedProjects.map((x) => x.id);
      d.linked_project_names = linkedProjects.map((x) => x.title).join(", ");
    }
    if (rec.entity === "client") {
      const mine = (e: string) => all.filter((x) => x.entity === e
        && (num(x.data.client_id) === rec.id
          || (!num(x.data.client_id) && normName(x.data.client_name) === normName(rec.title))));
      d.projects_count = mine("project").length;
      d.site_visits_count = mine("site_visit").length;
      d.drawings_count = all.filter((x) => x.entity === "drawing"
        && (num(x.data.client_id) === rec.id
          || mine("project").some((pr) => pr.id === x.projectId))).length;
      d.total_project_value = r2(mine("project")
        .reduce((sum, x) => sum + num(x.data.project_value), 0));
      d.total_invoiced = r2(mine("invoice")
        .filter((x) => ["Sent", "Partially Paid", "Paid", "Overdue"].includes(x.status))
        .reduce((sum, x) => sum + num(x.data.grand_total), 0));
      d.total_quotation_value = r2(mine("quotation")
        .filter((x) => !["Rejected", "Expired"].includes(x.status))
        .reduce((sum, x) => sum + num(x.data.grand_total), 0));
      d.site_visit_total = r2(mine("site_visit").filter((x) => x.status !== "Cancelled")
        .reduce((sum, x) => sum + x.amount, 0));
      d.quotations_count = mine("quotation").length;
      d.invoices_count = mine("invoice").length;
      d.payments_count = mine("payment").length;
      d.total_received = r2(mine("payment").filter((x) => x.status === "Received")
        .reduce((sum, x) => sum + x.amount, 0));
      d.outstanding = r2(mine("invoice")
        .filter((x) => ["Sent", "Partially Paid", "Paid", "Overdue"].includes(x.status))
        .reduce((sum, x) => sum + num(x.data.outstanding_amount), 0));
    }
    return { ...rec, title, data: d };
  });
}

async function createLinkedRecord(ctx: Ctx, entity: string, data: Data, title: string, status: string) {
  const db = ctx.db<typeof schema>();
  const code = await nextCode(ctx, entity);
  const now = Date.now();
  const [ins] = await db.insert(schema.records).values({
    entity, code, title, status, projectId: null, ...linkColumns(data), amount: 0, date: "",
    data: JSON.stringify({ ...data, code }), deleted: 0, createdAt: now, updatedAt: now,
  }).returning({ id: schema.records.id });
  return ins?.id ?? 0;
}

/** Resolve ID links + auto-create Client/Supplier so one entry links everywhere. */
async function resolveLinks(ctx: Ctx, entity: string, data: Data, existing: Rec | null) {
  const db = ctx.db<typeof schema>();
  let all = await allRecords(ctx);
  const byId = (id: unknown) => all.find((r) => r.id === num(id));
  const byName = (e: string, name: unknown) =>
    all.find((r) => r.entity === e && normName(r.title) === normName(name) && normName(name));

  // Payment → Invoice: invoice is authoritative for client + project.
  if (entity === "payment" && num(data.invoice_id) > 0) {
    const inv = byId(data.invoice_id);
    if (!inv || inv.entity !== "invoice") throw new Error("Selected invoice not found — refresh and choose again.");
    if (inv.status === "Cancelled") throw new Error("Ye invoice Cancelled hai — is par payment nahi lag sakta.");
    data.invoice_code = inv.code;
    if (num(inv.data.client_id)) data.client_id = num(inv.data.client_id);
    if (str(inv.data.client_name)) data.client_name = str(inv.data.client_name);
    if (inv.projectId) { data.project_id = inv.projectId; data.project_name = str(inv.data.project_name); }
    const amount = num(data.amount);
    if (!(amount > 0)) throw new Error("Payment Amount 0 se zyada hona chahiye.");
    if (str(data.status || "Received") !== "Cancelled") {
      const paidByOthers = all.filter((x) => x.entity === "payment"
        && num(x.data.invoice_id) === inv.id && x.status === "Received"
        && x.id !== (existing?.id ?? -1)).reduce((sum, x) => sum + x.amount, 0);
      const outstanding = r2(num(inv.data.grand_total) - paidByOthers);
      if (amount > outstanding + 0.01)
        throw new Error("Overpayment: payment ₹" + amount.toLocaleString("en-IN")
          + " invoice " + inv.code + " ke outstanding ₹" + outstanding.toLocaleString("en-IN")
          + " se zyada hai. Amount kam karein ya invoice link hatakar advance record karein.");
    }
  }
  if (entity === "payment" && !(num(data.amount) > 0))
    throw new Error("Payment Amount 0 se zyada hona chahiye.");

  // Linked-record integrity: a supplied ID must exist and be the right type.
  const requireLink = (id: unknown, entityName: string, label: string) => {
    if (!(num(id) > 0)) return undefined;
    const rec = byId(id);
    if (!rec || rec.entity !== entityName)
      throw new Error(`Selected ${label} not found — refresh and choose again.`);
    return rec;
  };
  requireLink(data.project_id, "project", "project");
  requireLink(data.quotation_id, "quotation", "quotation");
  requireLink(data.site_visit_id, "site_visit", "site visit");
  requireLink(data.contractor_id, "contractor", "contractor");
  const scheduleRec = requireLink(data.schedule_id, "payment_schedule", "payment schedule");
  if (entity === "payment" && scheduleRec && str(data.status || "Received") !== "Cancelled") {
    const paidByOthers = all.filter((x) => x.entity === "payment"
      && num(x.data.schedule_id) === scheduleRec.id && x.status === "Received"
      && x.id !== (existing?.id ?? -1)).reduce((sum, x) => sum + x.amount, 0);
    const remaining = r2(num(scheduleRec.data.due_amount) - paidByOthers);
    if (num(data.amount) > remaining + 0.01)
      throw new Error("Overpayment: payment ₹" + num(data.amount).toLocaleString("en-IN")
        + " schedule " + scheduleRec.code + " ke remaining ₹" + remaining.toLocaleString("en-IN")
        + " se zyada hai.");
    if (!num(data.invoice_id) && num(scheduleRec.data.invoice_id))
      data.invoice_id = num(scheduleRec.data.invoice_id);
    if (!num(data.client_id) && num(scheduleRec.data.client_id))
      data.client_id = num(scheduleRec.data.client_id);
    if (!num(data.project_id) && scheduleRec.projectId)
      data.project_id = scheduleRec.projectId;
  }

  // Drawing -> Site Visit: inherit project/site/client from the visit.
  if (entity === "drawing" && num(data.site_visit_id) > 0) {
    const visit = byId(data.site_visit_id);
    if (visit && visit.entity === "site_visit") {
      data.site_visit_code = visit.code;
      if (!num(data.project_id) && visit.projectId) data.project_id = visit.projectId;
      if (!str(data.site_name))
        data.site_name = str(visit.data.site_name) || str(visit.data.location) || str(visit.data.project_name);
      if (!num(data.client_id) && num(visit.data.client_id)) data.client_id = num(visit.data.client_id);
      if (!str(data.client_name)) data.client_name = str(visit.data.client_name);
    }
  }
  // Payment / schedule -> Quotation link.
  if (["payment", "payment_schedule"].includes(entity) && num(data.quotation_id) > 0) {
    const quo = byId(data.quotation_id);
    if (quo && quo.entity === "quotation") {
      data.quotation_code = quo.code;
      if (!num(data.client_id) && num(quo.data.client_id)) data.client_id = num(quo.data.client_id);
      if (!str(data.client_name)) data.client_name = str(quo.data.client_name);
      if (!num(data.project_id) && quo.projectId) data.project_id = quo.projectId;
    }
  }
  if (entity === "payment_schedule" && num(data.invoice_id) > 0) {
    const inv = byId(data.invoice_id);
    if (inv && inv.entity === "invoice") {
      data.invoice_code = inv.code;
      if (!num(data.client_id) && num(inv.data.client_id)) data.client_id = num(inv.data.client_id);
      if (!str(data.client_name)) data.client_name = str(inv.data.client_name);
      if (!num(data.project_id) && inv.projectId) data.project_id = inv.projectId;
      if (!str(data.description)) data.description = "Invoice " + inv.code;
      if (!(num(data.due_amount) > 0)) data.due_amount = num(inv.data.outstanding_amount);
      if (!str(data.due_date)) data.due_date = str(inv.data.due_date);
    }
  }

  // Project link: inherit client + location.
  if (entity !== "project" && num(data.project_id) > 0) {
    const proj = byId(data.project_id);
    if (proj && proj.entity === "project") {
      data.project_name = proj.title;
      if (!num(data.client_id) && num(proj.data.client_id)) data.client_id = num(proj.data.client_id);
      if (!str(data.client_name)) data.client_name = str(proj.data.client_name);
      if (!str(data.client_phone)) data.client_phone = str(proj.data.client_phone);
      if (!str(data.client_email)) data.client_email = str(proj.data.client_email);
      if (!str(data.client_address)) data.client_address = str(proj.data.client_address);
      if (!str(data.location)) data.location = str(proj.data.location);
      if ((entity === "site_visit" || entity === "drawing") && !str(data.site_name))
        data.site_name = str(data.location) || proj.title;
      if (entity === "task") {
        if (!str(data.assigned_to)) data.assigned_to = str(proj.data.architect);
        if (!str(data.assigned_pm)) data.assigned_pm = str(proj.data.project_manager);
      }
      if (entity === "site_visit" && !str(data.assigned_person))
        data.assigned_person = str(proj.data.architect) || str(proj.data.project_manager);
      if (entity === "daily_progress" && !str(data.submitted_by))
        data.submitted_by = str(proj.data.project_manager) || str(proj.data.architect);
    }
  }

  // Client link: select = fill, edited contact = sync back, new name = auto-create.
  if (["project", "quotation", "invoice", "payment", "site_visit", "drawing", "payment_schedule"].includes(entity)) {
    let client = num(data.client_id) > 0 ? byId(data.client_id) : undefined;
    if (num(data.client_id) > 0 && (!client || client.entity !== "client"))
      throw new Error("Selected client not found — refresh and choose again.");
    if (!client && str(data.client_name).trim()) {
      const phone = digitsOnly(data.client_phone);
      const email = str(data.client_email).trim().toLowerCase();
      client = (phone.length >= 10
        ? all.find((r) => r.entity === "client" && digitsOnly(r.data.phone) === phone)
        : undefined)
        ?? (email
          ? all.find((r) => r.entity === "client"
              && str(r.data.email).trim().toLowerCase() === email)
          : undefined)
        ?? byName("client", data.client_name);
    }
    if (client) {
      data.client_id = client.id;
      const sync: Data = {};
      const pairs: [string, string][] = [
        ["client_name", "name"], ["client_phone", "phone"], ["client_email", "email"],
        ["client_address", "address"], ["client_gstin", "gstin"],
      ];
      for (const [from, to] of pairs) {
        if (str(data[from]).trim() && str(data[from]) !== str(client.data[to] ?? (to === "name" ? client.title : "")))
          sync[to] = str(data[from]).trim();
        if (!str(data[from]) && str(client.data[to])) data[from] = str(client.data[to]);
      }
      if (!str(data.client_name)) data.client_name = client.title;
      if (Object.keys(sync).length) {
        const merged = { ...client.data, ...sync };
        await db.update(schema.records).set({
          title: str(merged.name) || client.title,
          data: JSON.stringify(merged), updatedAt: Date.now(),
        }).where(eq(schema.records.id, client.id));
      }
    } else if (str(data.client_name).trim()) {
      const id = await createLinkedRecord(ctx, "client", {
        name: str(data.client_name).trim(), phone: str(data.client_phone),
        email: str(data.client_email), address: str(data.client_address),
        gstin: str(data.client_gstin), status: "Active",
        remarks: "Auto-created from " + entity + " entry (automatic linking).",
      }, str(data.client_name).trim(), "Active");
      if (id) { data.client_id = id; all = await allRecords(ctx); }
    }
  }

  // Supplier link (purchase/material auto-create; expense vendor match-only).
  if (["purchase", "material"].includes(entity)) {
    let supplier = num(data.supplier_id) > 0 ? byId(data.supplier_id) : undefined;
    if (supplier && supplier.entity !== "supplier") supplier = undefined;
    if (!supplier && str(data.supplier_name).trim()) supplier = byName("supplier", data.supplier_name);
    if (supplier) { data.supplier_id = supplier.id; data.supplier_name = supplier.title; }
    else if (str(data.supplier_name).trim()) {
      const id = await createLinkedRecord(ctx, "supplier", {
        company_name: str(data.supplier_name).trim(), status: "Active", opening_balance: 0,
        remarks: "Auto-created from " + entity + " entry (automatic linking).",
      }, str(data.supplier_name).trim(), "Active");
      if (id) data.supplier_id = id;
    }
  }
  if (entity === "expense") {
    const vendor = (num(data.vendor_id) > 0 ? byId(data.vendor_id) : undefined)
      ?? byName("supplier", data.vendor);
    if (vendor && vendor.entity === "supplier") { data.vendor_id = vendor.id; data.vendor = vendor.title; }
    const contractor = (num(data.contractor_id) > 0 ? byId(data.contractor_id) : undefined)
      ?? byName("contractor", data.contractor_name);
    if (contractor && contractor.entity === "contractor") {
      data.contractor_id = contractor.id;
      data.contractor_name = contractor.title;
      if (!str(data.vendor)) data.vendor = contractor.title;
      if (!num(data.project_id) && contractor.projectId) data.project_id = contractor.projectId;
    }
  }

  // People / material / task name resolution.
  const employee = byId(data.employee_id);
  if (employee && employee.entity === "employee") {
    if (entity === "task") data.assigned_to = employee.title;
    else data.employee_name = employee.title;
  }
  const assignedEmp = byId(data.assigned_employee_id);
  if (assignedEmp && assignedEmp.entity === "employee") data.assigned_person = assignedEmp.title;
  const labour = byId(data.labour_id);
  if (labour && labour.entity === "labour") {
    data.labour_name = labour.title;
    if (!num(data.project_id) && labour.projectId) {
      data.project_id = labour.projectId;
      data.project_name = str(labour.data.project_name);
    }
    if (entity === "labour_attendance" && num(data.daily_wage) === 0)
      data.daily_wage = num(labour.data.daily_wage);
  }
  const material = byId(data.material_id);
  if (material && material.entity === "material") {
    data.material_name = material.title;
    if (!str(data.unit)) data.unit = str(material.data.unit);
  }
  if (entity === "purchase" && Array.isArray(data.items)) {
    data.items = (data.items as Data[]).map((it) => {
      const mat = byId(it.material_id);
      if (!mat || mat.entity !== "material") return it;
      return {
        ...it,
        description: str(it.description) || mat.title,
        unit: str(it.unit) && str(it.unit) !== "Nos" ? str(it.unit) : str(mat.data.unit || it.unit || "Nos"),
        rate: num(it.rate) > 0 ? num(it.rate) : num(mat.data.purchase_rate),
      };
    });
  }
  const sourceQ = byId(data.source_quotation_id);
  if (sourceQ && sourceQ.entity === "quotation") data.source_quotation_code = sourceQ.code;
}

async function notifyOnce(ctx: Ctx, type: string, relId: number, title: string,
  message: string, relEntity: string, projectId: number | null) {
  const existing = (await allRecords(ctx)).some((n) => n.entity === "notification"
    && n.status === "Unread" && str(n.data.type) === type
    && num(n.data.related_id) === relId && str(n.data.message) === message);
  if (!existing) await notify(ctx, title, message, type, relEntity, relId, projectId);
}

/** Paid salary auto-creates one linked expense; unpaying/deleting reverses it. */
async function syncSalaryExpense(ctx: Ctx, salaryId: number, data: Data, role: string) {
  const db = ctx.db<typeof schema>();
  const marker = "salary:" + salaryId;
  const existing = (await allRecords(ctx)).find(
    (r) => r.entity === "expense" && str(r.data.auto_source) === marker);
  if (str(data.status) !== "Paid") {
    if (existing) await db.update(schema.records)
      .set({ deleted: 1, updatedAt: Date.now() }).where(eq(schema.records.id, existing.id));
    return;
  }
  const net = r2(num(data.basic) + num(data.allowances) - num(data.deductions));
  const expData: Data = {
    description: "Salary — " + str(data.employee_name) + " (" + str(data.month) + ")",
    category: "Salary", project_id: num(data.project_id) || "",
    project_name: str(data.project_name), amount: net, qty: "", rate: "",
    date: str(data.paid_date) || (str(data.month) ? str(data.month) + "-01" : todayIST()),
    mode: str(data.mode), vendor: str(data.employee_name), status: "Paid",
    remarks: "Auto-linked from salary record SAL (automatic linking).",
    auto_source: marker, employee_id: num(data.employee_id) || "",
  };
  const now = Date.now();
  if (existing) {
    await db.update(schema.records).set({
      title: str(expData.description), status: "Paid",
      projectId: num(data.project_id) || null, ...linkColumns(expData),
      amount: net, date: str(expData.date),
      data: JSON.stringify({ ...existing.data, ...expData, code: existing.code }),
      updatedAt: now,
    }).where(eq(schema.records.id, existing.id));
  } else {
    const code = await nextCode(ctx, "expense");
    await db.insert(schema.records).values({
      entity: "expense", code, title: str(expData.description), status: "Paid",
      projectId: num(data.project_id) || null, ...linkColumns(expData),
      amount: net, date: str(expData.date),
      data: JSON.stringify({ ...expData, code }), deleted: 0,
      createdAt: now, updatedAt: now,
    });
    await log(ctx, "expense", salaryId, "auto_created", code + " · " + str(expData.description), role);
  }
}

async function syncProjectProgress(ctx: Ctx, projectId: number) {
  if (!projectId) return;
  const db = ctx.db<typeof schema>();
  const all = await allRecords(ctx);
  const proj = all.find((r) => r.entity === "project" && r.id === projectId);
  if (!proj) return;
  const latest = all.filter((x) => x.entity === "daily_progress" && x.projectId === projectId)
    .sort((a, b) => (str(b.data.report_date).localeCompare(str(a.data.report_date))) || b.id - a.id)[0];
  const pct = latest ? num(latest.data.work_pct) : 0;
  if (num(proj.data.progress_pct) !== pct)
    await db.update(schema.records).set({
      data: JSON.stringify({ ...proj.data, progress_pct: pct }), updatedAt: Date.now(),
    }).where(eq(schema.records.id, projectId));
}

function computeData(entity: string, data: Data, bigha = 27225): { data: Data; amount: number } {
  const d: Data = { ...data };
  let amount = 0;
  const nonNeg = (key: string, label: string) => {
    if (d[key] !== undefined && d[key] !== "" && num(d[key]) < 0)
      throw new Error(`${label} negative nahi ho sakta.`);
  };
  const pct = (key: string, label: string) => {
    if (d[key] !== undefined && d[key] !== "" && (num(d[key]) < 0 || num(d[key]) > 100))
      throw new Error(`${label} 0 se 100 ke beech hona chahiye.`);
  };
  for (const [k, l] of [
    ["budget", "Project Budget"], ["project_value", "Project Value"],
    ["salary", "Salary"], ["daily_wage", "Daily Wage"],
    ["contract_value", "Contract Value"], ["paid_amount", "Paid Amount"],
    ["opening_balance", "Opening Balance"], ["available_qty", "Available Quantity"],
    ["min_stock", "Minimum Stock"], ["purchase_rate", "Purchase Rate"],
    ["qty", "Quantity"], ["rate", "Rate"], ["basic", "Basic Salary"],
    ["allowances", "Allowances"], ["deductions", "Deductions"],
    ["overtime_hours", "Overtime Hours"], ["overtime_rate", "Overtime Rate"],
    ["labour_present", "Labour Present"],
  ] as [string, string][]) nonNeg(k, l);
  pct("progress_pct", "Progress %");
  pct("work_pct", "Work %");
  // Date / contact format validation (server-side, every module).
  for (const k of ["start_date", "expected_completion", "actual_completion", "date",
    "issue_date", "due_date", "validity_date", "visit_date", "next_visit_date",
    "report_date", "joining_date", "from_date", "to_date", "purchase_date", "paid_date"]) {
    const v = str(d[k]).trim();
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v))
      throw new Error(`Invalid date in ${k.replace(/_/g, " ")} — use DD-MM-YYYY.`);
  }
  const dateOrder = (a: string, b: string, msg: string) => {
    if (str(d[a]) && str(d[b]) && str(d[b]) < str(d[a])) throw new Error(msg);
  };
  dateOrder("start_date", "expected_completion", "Expected Completion Date Start Date se pehle nahi ho sakti.");
  dateOrder("start_date", "actual_completion", "Actual Completion Date Start Date se pehle nahi ho sakti.");
  dateOrder("issue_date", "due_date", "Due Date Invoice Date se pehle nahi ho sakti.");
  dateOrder("issue_date", "validity_date", "Validity Date Quotation Date se pehle nahi ho sakti.");
  dateOrder("start_date", "due_date", "Task Due Date Start Date se pehle nahi ho sakti.");
  dateOrder("visit_date", "next_visit_date", "Next Visit Date Visit Date se pehle nahi ho sakti.");
  for (const k of ["email", "client_email"]) {
    const v = str(d[k]).trim();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
      throw new Error("Email address sahi nahi hai — check karke dobara likhein.");
  }
  for (const k of ["phone", "client_phone"]) {
    const v = str(d[k]).trim();
    if (v) {
      const digits = v.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 13)
        throw new Error("Mobile Number 10 digit ka hona chahiye.");
    }
  }
  switch (entity) {
    case "project": {
      for (const [vk, uk, label] of [
        ["plot_area", "plot_area_unit", "Plot Area"],
        ["builtup_area", "builtup_area_unit", "Built-up Area"],
      ] as const) {
        if (d[vk] !== undefined && d[vk] !== "" && num(d[vk]) < 0)
          throw new Error(`${label} cannot be negative.`);
        if (num(d[vk]) > 0 && !AREA_UNITS.includes(str(d[uk])))
          throw new Error(`${label} Unit is required — choose SQFT, SQMTR, GAJ, SQ YRD, BIGHA or ACRE.`);
        d[vk] = num(d[vk]) > 0 ? num(d[vk]) : "";
        if (!num(d[vk])) d[uk] = str(d[uk]) && AREA_UNITS.includes(str(d[uk])) ? str(d[uk]) : "";
      }
      if (num(d.area_rate) < 0) throw new Error("Area Rate cannot be negative.");
      d.area_rate = num(d.area_rate) > 0 ? num(d.area_rate) : "";
      d.estimated_area_amount = num(d.plot_area) > 0 && num(d.area_rate) > 0
        ? r2(num(d.plot_area) * num(d.area_rate)) : 0;
      if (d.use_as_project_value === true && num(d.estimated_area_amount) > 0)
        d.project_value = num(d.estimated_area_amount);
      const plotSqft = areaToSqft(num(d.plot_area), str(d.plot_area_unit), bigha);
      const builtSqft = areaToSqft(num(d.builtup_area), str(d.builtup_area_unit), bigha);
      d.plot_area_sqft = plotSqft;
      d.plot_area_equivs = plotSqft != null ? areaEquivs(plotSqft, bigha) : null;
      d.builtup_area_sqft = builtSqft;
      d.builtup_area_equivs = builtSqft != null ? areaEquivs(builtSqft, bigha) : null;
      d.bigha_sqft_used = bigha;
      d.area_search_text = areaSearchText(d, bigha);
      // Studio stage pipeline: Concept→Design→Drawings→Approval→Site→Handover.
      const STAGES = ["Concept", "Design", "Drawings", "Approval", "Site", "Handover"];
      if (str(d.stage) && !STAGES.includes(str(d.stage)))
        throw new Error("Stage sahi nahi hai — Concept, Design, Drawings, Approval, Site ya Handover chunein.");
      if (!str(d.stage))
        d.stage = str(d.status) === "Completed" ? "Handover"
          : ["Active", "On Hold"].includes(str(d.status)) ? "Design" : "Concept";
      if (str(d.status) === "Completed") d.stage = "Handover";
      if (str(d.status) === "Completed" && !str(d.actual_completion))
        d.actual_completion = todayIST();
      amount = num(d.project_value); break;
    }
    case "payment": amount = num(d.amount); d.amount = amount; break;
    case "expense": {
      if (num(d.amount) < 0) throw new Error("Expense Amount negative nahi ho sakta.");
      if (num(d.qty) > 0 && num(d.rate) > 0) {
        const unit = str(d.unit || "Nos");
        d.amount = r2(num(d.qty) * num(d.rate));
        d.sqft_equiv = areaToSqft(num(d.qty), unit, bigha);
      } else d.amount = num(d.amount);
      if (!(num(d.amount) > 0))
        throw new Error("Expense Amount 0 se zyada hona chahiye — Quantity × Rate ya direct Amount likhein.");
      amount = num(d.amount); break;
    }
    case "invoice": case "quotation": case "purchase": {
      if (entity !== "purchase") {
        d.bill_type = billTypeOf(d);
        // One GST % (header) with automatic CGST+SGST split; no GST Type,
        // no Additional Charges, no per-item GST in Invoice/Quotation.
        d.gst_type = "CGST + SGST";
        d.other_charges = 0;
        if (Array.isArray(d.items))
          d.items = (d.items as Data[]).map((it) => ({ ...it, gst_pct: "" }));
      }
      const rawItems = Array.isArray(d.items) ? (d.items as Data[]) : [];
      const cleanItems = rawItems.filter((it) =>
        str(it.description).trim() || num(it.qty) * num(it.rate) > 0);
      if (!cleanItems.length)
        throw new Error("Add at least one line item with description, quantity and rate.");
      for (const it of cleanItems) {
        if (!str(it.description).trim())
          throw new Error("Har line item me Description likhna zaroori hai.");
        if (!(num(it.qty) > 0))
          throw new Error("Line item Area/Qty 0 se zyada hona chahiye.");
      }
      d.items = cleanItems;
      const c = itemsCalc(d, bigha);
      Object.assign(d, c);
      if (entity === "invoice") {
        d.paid_amount = num(d.paid_amount);
        d.outstanding_amount = r2(c.grand_total - num(d.paid_amount));
      }
      if (entity === "purchase" && num(d.paid_amount) > c.grand_total + 0.01)
        throw new Error("Paid to Supplier purchase total " + "₹"
          + c.grand_total.toLocaleString("en-IN") + " se zyada nahi ho sakta.");
      amount = c.grand_total; break;
    }
    case "material":
      amount = r2(num(d.available_qty) * num(d.purchase_rate));
      d.stock_value = amount; break;
    case "stock_txn":
      if (!(num(d.qty) > 0)) throw new Error("Stock Quantity 0 se zyada honi chahiye.");
      d.amount = r2(num(d.qty) * num(d.rate)); amount = num(d.amount); break;
    case "employee": amount = num(d.salary); break;
    case "salary": {
      d.gross = r2(num(d.basic) + num(d.allowances));
      d.net = r2(num(d.gross) - num(d.deductions));
      amount = num(d.net); break;
    }
    case "labour": amount = num(d.daily_wage); break;
    case "labour_attendance": {
      const days = str(d.status) === "Present" ? 1 : str(d.status) === "Half Day" ? 0.5 : num(d.days);
      d.days = days;
      d.wage_amount = r2(num(d.daily_wage) * days + num(d.overtime_hours) * num(d.overtime_rate));
      amount = num(d.wage_amount); break;
    }
    case "labour_payment":
      if (!(num(d.amount) > 0)) throw new Error("Labour Payment Amount 0 se zyada hona chahiye.");
      amount = num(d.amount); break;
    case "contractor": amount = num(d.contract_value); break;
    case "supplier": amount = num(d.opening_balance); break;
    case "site_visit": {
      const method = str(d.charge_method).toLowerCase().includes("area")
        ? "Area Based" : "Fixed Amount";
      d.charge_method = method;
      if (num(d.fixed_charge) < 0 || num(d.charge_area) < 0 || num(d.rate_per_sqft) < 0)
        throw new Error("Site visit charge / area / rate negative nahi ho sakta.");
      const visitCharge = method === "Area Based"
        ? r2(num(d.charge_area) * num(d.rate_per_sqft)) : r2(num(d.fixed_charge));
      const expenses = (Array.isArray(d.other_expenses) ? d.other_expenses as Data[] : [])
        .filter((e) => str(e.description).trim() || num(e.amount) > 0)
        .map((e) => {
          if (num(e.amount) < 0)
            throw new Error("Other expense amount negative nahi ho sakta.");
          return { description: str(e.description), amount: r2(num(e.amount)),
            date: str(e.date), remarks: str(e.remarks) };
        });
      const otherTotal = r2(expenses.reduce((sum, e) => sum + num(e.amount), 0));
      d.other_expenses = expenses;
      d.visit_charge = visitCharge;
      d.other_expenses_total = otherTotal;
      d.total_amount = r2(visitCharge + otherTotal);
      if (!str(d.site_name)) d.site_name = str(d.location) || str(d.project_name);
      amount = num(d.total_amount); break;
    }
    case "payment_schedule": {
      if (!(num(d.due_amount) > 0))
        throw new Error("Due Amount 0 se zyada hona chahiye.");
      d.due_amount = r2(num(d.due_amount));
      amount = num(d.due_amount); break;
    }
    case "drawing": {
      if (!str(d.version)) d.version = "R0";
      if (!Array.isArray(d.revision_history)) d.revision_history = [];
      amount = 0; break;
    }
    case "daily_progress": amount = num(d.work_pct); break;
    case "task":
      if (str(d.status) === "Completed") d.progress_pct = 100;
      amount = num(d.progress_pct); break;
    default: amount = num(d.amount);
  }
  return { data: d, amount: r2(amount) };
}

const recSchema = z.object({
  id: z.number(), entity: z.string(), code: z.string(), title: z.string(),
  status: z.string(), projectId: z.number().nullable(), amount: z.number(),
  date: z.string(), data: z.record(z.string(), z.unknown()),
  createdAt: z.number(), updatedAt: z.number(),
});

export const Actions = {
  bootstrap: defineAction({
    description: "Loads all ERP records the role may see, plus company settings, role permissions, files and recent activity.",
    request: z.object({}),
    response: z.object({
      records: z.array(recSchema),
      settings: z.record(z.string(), z.unknown()),
      roles: z.record(z.string(), z.record(z.string(), z.boolean())),
      files: z.array(z.object({
        id: z.number(), recordId: z.number().nullable(), entity: z.string(),
        name: z.string(), mime: z.string(), size: z.number(), createdAt: z.number(),
      })),
      activity: z.array(z.object({
        id: z.number(), entity: z.string(), recordId: z.number().nullable(),
        action: z.string(), title: z.string(), actorRole: z.string(), createdAt: z.number(),
      })),
      today: z.string(),
      effectiveRole: z.string(),
      stats: z.object({
        totalRecords: z.number(), deletedRecords: z.number(),
        totalFiles: z.number(), activityTotal: z.number(),
        settingsRows: z.number(), orphanLinks: z.number(),
        byEntity: z.record(z.string(), z.number()),
      }),
    }),
    async handler(ctx) {
      const role = effectiveRole(ctx);
      const db = ctx.db<typeof schema>();
      const { settings, roles } = await getSettings(ctx);
      const perm = roles[role] ?? P({});
      let records = enrichRecords(await allRecords(ctx), bighaOf(settings))
        .filter((r) => !REMOVED_UI.has(r.entity))
        .filter((r) => canSee(perm, r.entity)
        && (perm.finance || r.entity !== "notification"
          || !["payment", "purchase", "invoice", "quotation"].includes(str(r.data.type))));
      if (!perm.finance) {
        const financeKeys = ["total_invoiced", "total_received", "outstanding",
          "invoice_outstanding", "total_expenses", "total_cost", "profit_estimate",
          "cash_net", "contractor_paid", "site_visit_total", "purchases_total",
          "purchase_received_cost", "labour_wages", "labour_paid",
          "total_quotation_value", "paid_total", "balance_payable"];
        records = records.map((r) => {
          const d = { ...r.data };
          for (const k of financeKeys) delete d[k];
          return { ...r, data: d };
        });
      }
      const fileRows = (await db.select().from(schema.files).orderBy(desc(schema.files.id)))
        .filter((f) => f.entity === "company_logo"
          || !(ENTITIES as readonly string[]).includes(f.entity)
          || canSee(perm, f.entity));
      const actRows = (await db.select().from(schema.activityLogs)
        .orderBy(desc(schema.activityLogs.id)).limit(300))
        .filter((a) => a.entity !== "assistant" || perm.finance)
        .filter((a) => !(ENTITIES as readonly string[]).includes(a.entity)
          || canSee(perm, a.entity))
        .slice(0, 120);
      // Accurate database counts (all entities incl. historical removed
      // modules, soft-deleted rows, orphan ID links) for Settings.
      const allRows = await db.select().from(schema.records);
      const activeRows = allRows.filter((r) => r.deleted === 0);
      const activeIds = new Set(activeRows.map((r) => r.id));
      const byEntity: Record<string, number> = {};
      for (const r of activeRows) byEntity[r.entity] = (byEntity[r.entity] ?? 0) + 1;
      let orphanLinks = 0;
      for (const r of activeRows) {
        const links = [r.projectId, r.clientId, r.invoiceId, r.quotationId,
          r.scheduleId, r.siteVisitId, r.contractorId, r.taskId];
        if (links.some((id) => id != null && id !== r.id && !activeIds.has(id)))
          orphanLinks += 1;
      }
      const activityTotal = (await db.select({ id: schema.activityLogs.id })
        .from(schema.activityLogs)).length;
      const settingsRows = (await db.select({ key: schema.settings.key })
        .from(schema.settings)).length;
      // Sensitive billing identity is finance-only at the API level.
      const safeSettings: Data = perm.finance ? settings : {
        ...settings, pan: "", bank_account: "", bank_details: "", gstin: "",
        bank_name: "", bank_ifsc: "",
      };
      return {
        stats: {
          totalRecords: activeRows.length,
          deletedRecords: allRows.length - activeRows.length,
          totalFiles: (await db.select({ id: schema.files.id }).from(schema.files)).length,
          activityTotal, settingsRows, orphanLinks, byEntity,
        },
        records, settings: safeSettings,
        roles: roles as Record<string, Record<string, boolean>>,
        files: fileRows.map((f) => ({
          id: f.id, recordId: f.recordId, entity: f.entity, name: f.name,
          mime: f.mime, size: f.size, createdAt: f.createdAt,
        })),
        activity: actRows.map((a) => ({
          id: a.id, entity: a.entity, recordId: a.recordId, action: a.action,
          title: a.title, actorRole: a.actorRole, createdAt: a.createdAt,
        })),
        today: todayIST(),
        effectiveRole: role,
      };
    },
  }),

  saveRecord: defineAction({
    description: "Creates or updates one ERP record in any module, recomputing all amounts server-side and applying stock/payment linkages.",
    request: z.object({
      entity: z.enum(ENTITIES),
      id: z.number().int().positive().nullable().default(null),
      data: z.record(z.string(), z.unknown()),
    }),
    response: z.object({ record: recSchema }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      const db = ctx.db<typeof schema>();
      const perm = await permFor(ctx, role);
      const entity = args.entity;
      if (!canSee(perm, entity)) throw new Error(`Role ${role} cannot access ${entity} records.`);
      if (args.id ? !perm.edit : !perm.create)
        throw new Error(`Role ${role} does not have ${args.id ? "Edit" : "Create"} permission. Ask a Super Admin to change it in Settings → Roles & Permissions.`);

      let existing: Rec | null = null;
      if (args.id) {
        const [row] = await db.select().from(schema.records)
          .where(and(eq(schema.records.id, args.id), eq(schema.records.deleted, 0)));
        if (!row || row.entity !== entity) throw new Error("Record not found — it may have been deleted.");
        existing = toRec(row);
      }
      const data: Data = { ...(existing?.data ?? {}), ...args.data };
      if (["invoice", "quotation", "purchase"].includes(entity)
        && "discount_pct" in args.data && !("discount_amount" in args.data))
        data.discount_amount = 0;
      await resolveLinks(ctx, entity, data, existing);
      const [reqField, reqLabel] = REQUIRED[entity] ?? ["name", "Name"];
      if (str(data[reqField]).trim() === "" && num(data[reqField]) === 0)
        throw new Error(`${reqLabel} is required.`);
      const allowed = ALLOWED_STATUS[entity];
      if (allowed && str(data.status) && !allowed.includes(str(data.status)))
        throw new Error(`Invalid status "${str(data.status)}" for ${entity}.`);
      if (existing && (entity === "invoice" || entity === "quotation")
        && billTypeOf(data) !== billTypeOf(existing.data))
        throw new Error("Bill Type (Basic/PAN) save hone ke baad change nahi ho sakta — "
          + "numbering series alag hai. Naya " + entity + " sahi type me banayein.");
      if (str(data.status) === "Approved" && str(existing?.data.status) !== "Approved" && !perm.approve)
        throw new Error(`Role ${role} does not have Approve permission.`);

      if (entity === "client") {
        const others = (await allRecords(ctx)).filter(
          (r) => r.entity === "client" && r.id !== (existing?.id ?? -1));
        const phone = digitsOnly(data.phone);
        const email = str(data.email).trim().toLowerCase();
        const dup = others.find((r) =>
          (phone.length >= 10 && digitsOnly(r.data.phone) === phone)
          || (email && str(r.data.email).trim().toLowerCase() === email));
        if (dup)
          throw new Error("Duplicate client: " + dup.code + " · " + dup.title
            + " pehle se saved hai (same mobile/email). Wahi client select karein.");
      }
      const { settings: saveSettings } = await getSettings(ctx);
      const { data: computed, amount } = computeData(entity, data, bighaOf(saveSettings));
      const titleField = (TITLE_FIELD[entity] ?? ["name"]).find((f) => str(computed[f]).trim());
      const title = titleField ? str(computed[titleField]) : (existing?.title ?? entity);
      const status = str(computed.status ?? existing?.status ?? "");
      const date = str(computed[DATE_FIELD[entity] ?? "date"] ?? "");
      const projectId = entity === "project" ? (args.id ?? null)
        : num(computed.project_id) > 0 ? num(computed.project_id) : null;
      // New records always get a fresh server number (Basic/PAN series for
      // bills); edits keep their original number forever.
      const code = existing?.code
        || (await nextCode(ctx, entity, seriesPrefixFor(entity, computed, saveSettings)));
      computed.code = code;
      const now = Date.now();
      let id = args.id ?? 0;

      if (entity === "invoice" && existing) {
        const paidSoFar = r2((await allRecords(ctx)).filter((x) => x.entity === "payment"
          && num(x.data.invoice_id) === existing.id && x.status === "Received")
          .reduce((sum, x) => sum + x.amount, 0));
        if (amount < paidSoFar - 0.01)
          throw new Error("Invoice total ₹" + amount.toLocaleString("en-IN")
            + " already received payment ₹" + paidSoFar.toLocaleString("en-IN")
            + " se kam nahi ho sakta. Pehle payment edit/delete karein.");
      }
      if (existing) {
        await db.update(schema.records).set({
          code, title, status, projectId, ...linkColumns(computed), amount, date,
          data: JSON.stringify(computed), updatedAt: now,
        }).where(eq(schema.records.id, existing.id));
      } else {
        const [ins] = await db.insert(schema.records).values({
          entity, code, title, status, projectId, ...linkColumns(computed), amount, date,
          data: JSON.stringify(computed), deleted: 0, createdAt: now, updatedAt: now,
        }).returning({ id: schema.records.id });
        if (!ins) throw new Error("Save failed — please try again.");
        id = ins.id;
        if (entity === "project")
          await db.update(schema.records).set({ projectId: id }).where(eq(schema.records.id, id));
      }

      // --- Linkages -------------------------------------------------------
      if (entity === "stock_txn") {
        const sign = (t: string) => (t === "Stock In" ? 1 : t === "Stock Out" ? -1 : 0);
        if (existing)
          await adjustStock(ctx, num(existing.data.material_id),
            -sign(str(existing.data.type)) * num(existing.data.qty), role);
        await adjustStock(ctx, num(computed.material_id),
          sign(str(computed.type)) * num(computed.qty), role);
      }
      if (entity === "purchase") {
        // Inventory follows received quantities; apply only the delta so
        // re-saving a received purchase never double-counts stock.
        const desired = new Map<number, number>();
        if (status === "Received" || status === "Partially Received") {
          for (const it of (computed.items as Data[] | undefined) ?? []) {
            const mid = num(it.material_id); if (!mid) continue;
            const q = status === "Received" ? num(it.qty) : num(it.received_qty);
            desired.set(mid, (desired.get(mid) ?? 0) + q);
          }
        }
        const prev = (existing?.data.stock_applied as Record<string, number> | undefined) ?? {};
        const keys = new Set([...desired.keys(), ...Object.keys(prev).map(Number)]);
        for (const mid of keys) {
          const delta = r2((desired.get(mid) ?? 0) - num(prev[String(mid)]));
          if (delta !== 0) {
            await adjustStock(ctx, mid, delta, role);
            const mat = (await allRecords(ctx)).find((r) => r.id === mid);
            const tNow = Date.now();
            await db.insert(schema.records).values({
              entity: "stock_txn", code: await nextCode(ctx, "stock_txn"),
              title: mat?.title ?? "Material", status: delta > 0 ? "Stock In" : "Stock Out",
              projectId, ...linkColumns({ material_id: mid }), amount: 0, date: todayIST(),
              data: JSON.stringify({
                material_id: mid, material_name: mat?.title ?? "",
                type: delta > 0 ? "Stock In" : "Stock Out", qty: Math.abs(delta),
                unit: str(mat?.data.unit ?? ""), rate: 0, date: todayIST(),
                project_id: projectId, source: `Purchase ${code}`, status: "Completed",
              }),
              deleted: 0, createdAt: tNow, updatedAt: tNow,
            });
          }
        }
        computed.stock_applied = Object.fromEntries(desired);
        await db.update(schema.records)
          .set({ data: JSON.stringify(computed) }).where(eq(schema.records.id, id));
      }
      if (entity === "material" && num(computed.min_stock) > 0
        && num(computed.available_qty) <= num(computed.min_stock))
        await adjustStock(ctx, id, 0.000001, role).catch(() => undefined);
      if (entity === "payment") {
        if (num(computed.invoice_id) > 0) await recomputeInvoice(ctx, num(computed.invoice_id));
        if (existing && num(existing.data.invoice_id) > 0
          && num(existing.data.invoice_id) !== num(computed.invoice_id))
          await recomputeInvoice(ctx, num(existing.data.invoice_id));
      }
      if (entity === "invoice") await recomputeInvoice(ctx, id);
      if (entity === "salary") await syncSalaryExpense(ctx, id, computed, role);
      if (entity === "daily_progress") await syncProjectProgress(ctx, projectId ?? 0);
      if (entity === "stock_txn" && str(computed.type) === "Transfer" && num(computed.to_project_id) > 0) {
        const matRow = (await allRecords(ctx)).find((r) => r.id === num(computed.material_id));
        if (matRow) await db.update(schema.records).set({
          projectId: num(computed.to_project_id),
          data: JSON.stringify({ ...matRow.data, project_id: num(computed.to_project_id), project_name: str(computed.to_project) }),
          updatedAt: Date.now(),
        }).where(eq(schema.records.id, matRow.id));
      }
      // Automatic notifications on create AND on meaningful edits.
      if (entity === "payment" && status === "Received"
        && (!existing || str(existing.data.status) !== "Received" || num(existing.data.amount) !== amount))
        await notifyOnce(ctx, "payment", id,
          "Payment received: ₹" + amount.toLocaleString("en-IN"),
          code + " from " + str(computed.client_name) + " · " + str(computed.mode) + ".",
          entity, projectId);
      if (entity === "task" && status !== "Completed"
        && str(computed.due_date) && str(computed.due_date) < todayIST())
        await notifyOnce(ctx, "task_overdue", id, "Overdue task: " + title,
          "Due " + str(computed.due_date) + " · Assigned to " + (str(computed.assigned_to) || "—") + ".",
          entity, projectId);
      if (entity === "task" && existing && str(existing.data.assigned_to) !== str(computed.assigned_to)
        && str(computed.assigned_to))
        await notify(ctx, "Task assigned: " + title,
          "Assigned to " + str(computed.assigned_to) + ", due " + (str(computed.due_date) || "—") + ".",
          "task", entity, id, projectId);
      if (entity === "site_visit" && str(computed.next_visit_date)
        && str(computed.next_visit_date) >= todayIST())
        await notifyOnce(ctx, "visit_next", id,
          "Next site visit: " + str(computed.project_name || title),
          "Next visit on " + str(computed.next_visit_date) + " · " + (str(computed.assigned_person) || "—") + ".",
          entity, projectId);
      if (entity === "purchase" && (status === "Received" || status === "Partially Received")
        && (!existing || str(existing.data.status) !== status))
        await notifyOnce(ctx, "purchase_received", id,
          "Purchase " + code + " " + status + " — stock updated",
          "Supplier " + str(computed.supplier_name) + ", total ₹" + amount.toLocaleString("en-IN") + ".",
          entity, projectId);
      if (entity === "quotation" && status === "Accepted"
        && (!existing || str(existing.data.status) !== "Accepted"))
        await notifyOnce(ctx, "quotation_accepted", id,
          "Quotation accepted: " + code,
          str(computed.client_name) + " · ₹" + amount.toLocaleString("en-IN") + " — Convert to Invoice/Project.",
          entity, projectId);

      await log(ctx, entity, id, existing ? "updated" : "created", `${code} · ${title}`, role);
      if (!existing) {
        if (entity === "project")
          await notify(ctx, `New project: ${title}`, `${code} created for ${str(computed.client_name)}.`, "project", entity, id, id);
        if (entity === "task")
          await notify(ctx, `Task assigned: ${title}`, `Assigned to ${str(computed.assigned_to) || "—"}, due ${str(computed.due_date) || "—"}.`, "task", entity, id, projectId);
        if (entity === "purchase")
          await notify(ctx, `Purchase ${code}: ${status}`, `Supplier ${str(computed.supplier_name)}, total ₹${amount.toLocaleString("en-IN")}.`, "purchase", entity, id, projectId);
        if (entity === "daily_progress")
          await notify(ctx, `Daily progress: ${str(computed.project_name) || title}`, `${str(computed.work_pct)}% — ${title}`, "progress", entity, id, projectId);
        if (entity === "site_visit")
          await notify(ctx, `Site visit scheduled: ${title}`, `${str(computed.visit_date)} ${str(computed.visit_time)} · ${str(computed.assigned_person)}`, "visit", entity, id, projectId);
      }
      ctx.invalidateQueries();
      const [row] = await db.select().from(schema.records).where(eq(schema.records.id, id));
      if (!row) throw new Error("Saved record could not be reloaded.");
      return { record: toRec(row) };
    },
  }),

  deleteRecord: defineAction({
    description: "Soft-deletes one ERP record after permission checks, reversing stock and invoice linkages.",
    request: z.object({ entity: z.enum(ENTITIES), id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), connected: z.number() }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      const db = ctx.db<typeof schema>();
      const perm = await permFor(ctx, role);
      if (!canSee(perm, args.entity)) throw new Error(`Role ${role} cannot access ${args.entity} records.`);
      if (!perm.delete)
        throw new Error(`Role ${role} does not have Delete permission. Ask a Super Admin to change it in Settings → Roles & Permissions.`);
      const [row] = await db.select().from(schema.records)
        .where(and(eq(schema.records.id, args.id), eq(schema.records.deleted, 0)));
      if (!row || row.entity !== args.entity) throw new Error("Record not found — it may already be deleted.");
      const rec = toRec(row);
      const all = await allRecords(ctx);
      const idKeys = ["project_id", "client_id", "invoice_id", "supplier_id", "vendor_id",
        "contractor_id", "employee_id", "assigned_employee_id", "labour_id",
        "material_id", "task_id", "source_quotation_id", "to_project_id",
        "site_visit_id", "quotation_id", "schedule_id"];
      const connected = all.filter((r) => r.id !== args.id && r.entity !== "notification" && (
        (args.entity === "project" && r.projectId === args.id)
        || idKeys.some((k) => num(r.data[k]) === args.id
          && ((k === "project_id" || k === "to_project_id") === (args.entity === "project")
            || (k === "client_id") === (args.entity === "client")
            || (k === "invoice_id") === (args.entity === "invoice")
            || ((k === "supplier_id" || k === "vendor_id")) === (args.entity === "supplier")
            || (k === "contractor_id") === (args.entity === "contractor")
            || ((k === "employee_id" || k === "assigned_employee_id")) === (args.entity === "employee")
            || (k === "labour_id") === (args.entity === "labour")
            || (k === "material_id") === (args.entity === "material")
            || (k === "task_id") === (args.entity === "task")
            || (k === "source_quotation_id") === (args.entity === "quotation")
            || (k === "site_visit_id") === (args.entity === "site_visit")
            || (k === "quotation_id") === (args.entity === "quotation")
            || (k === "schedule_id") === (args.entity === "payment_schedule")))
        || (Array.isArray(r.data.items)
          && (r.data.items as Data[]).some((it) => num(it.material_id) === args.id)
          && args.entity === "material")
      )).length;

      const guard = (cond: boolean, msg: string) => { if (cond) throw new Error(msg); };
      guard(args.entity === "project" && connected > 0,
        "Project delete nahi ho sakta — " + connected + " connected record(s) "
        + "(quotation/invoice/payment/site visit/drawing/task/expense) is project se linked hain. "
        + "Pehle woh records delete karein, ya project ko Cancelled kar dein.");
      guard(args.entity === "invoice"
        && all.some((r) => r.entity === "payment" && num(r.data.invoice_id) === args.id),
        "Invoice delete nahi ho sakta — is par payment record linked hai. Pehle payment delete karein.");
      guard(args.entity === "quotation"
        && all.some((r) => num(r.data.source_quotation_id) === args.id),
        "Quotation delete nahi ho sakta — ye invoice/project me convert ho chuka hai.");
      guard(args.entity === "contractor"
        && all.some((r) => r.entity === "expense" && num(r.data.contractor_id) === args.id),
        "Contractor delete nahi ho sakta — contractor payment (expense) records linked hain.");
      guard(args.entity === "site_visit"
        && all.some((r) => r.entity === "drawing" && num(r.data.site_visit_id) === args.id),
        "Site Visit delete nahi ho sakta — is visit se drawings linked hain.");
      guard(args.entity === "payment_schedule"
        && all.some((r) => r.entity === "payment" && num(r.data.schedule_id) === args.id),
        "Payment Schedule delete nahi ho sakta — is par payment record linked hai.");
      if (args.entity === "client" && connected > 0)
        throw new Error("Client delete nahi ho sakta — " + connected
          + " connected record(s) (project/quotation/invoice/payment/site visit) is client se linked hain. "
          + "Pehle woh records dusre client par move/delete karein, ya client ko Inactive kar dein.");
      if (args.entity === "stock_txn") {
        const sign = str(rec.data.type) === "Stock In" ? 1 : str(rec.data.type) === "Stock Out" ? -1 : 0;
        await adjustStock(ctx, num(rec.data.material_id), -sign * num(rec.data.qty), role);
      }
      if (args.entity === "purchase") {
        const applied = (rec.data.stock_applied as Record<string, number> | undefined) ?? {};
        for (const [mid, q] of Object.entries(applied))
          await adjustStock(ctx, Number(mid), -num(q), role);
      }
      await db.update(schema.records)
        .set({ deleted: 1, updatedAt: Date.now() }).where(eq(schema.records.id, args.id));
      if (args.entity === "task") {
        for (const c of all.filter((r) => r.entity === "task_comment"
          && num(r.data.task_id) === args.id))
          await db.update(schema.records)
            .set({ deleted: 1, updatedAt: Date.now() }).where(eq(schema.records.id, c.id));
      }
      if (args.entity === "payment" && num(rec.data.invoice_id) > 0)
        await recomputeInvoice(ctx, num(rec.data.invoice_id));
      if (args.entity === "salary")
        await syncSalaryExpense(ctx, args.id, { ...rec.data, status: "Pending" }, role);
      if (args.entity === "daily_progress" && rec.projectId)
        await syncProjectProgress(ctx, rec.projectId);
      await log(ctx, args.entity, args.id, "deleted", `${rec.code} · ${rec.title}`, role);
      ctx.invalidateQueries();
      return { ok: true, connected };
    },
  }),

  convertQuotation: defineAction({
    description: "Converts an accepted quotation into a new project or a draft GST invoice, copying client and line items.",
    request: z.object({
      id: z.number().int().positive(), to: z.enum(["project", "invoice"]),
      billType: z.enum(["Basic", "PAN"]).nullable().default(null),
    }),
    response: z.object({ record: recSchema }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      const db = ctx.db<typeof schema>();
      const perm = await permFor(ctx, role);
      if (!perm.create || !perm.finance) throw new Error(`Role ${role} cannot convert quotations.`);
      const [row] = await db.select().from(schema.records)
        .where(and(eq(schema.records.id, args.id), eq(schema.records.deleted, 0)));
      if (!row || row.entity !== "quotation") throw new Error("Quotation not found.");
      const q = toRec(row);
      if (["Rejected", "Expired"].includes(q.status))
        throw new Error("Quotation " + q.code + " " + q.status
          + " hai — convert nahi ho sakta. Pehle status Accepted/Sent karein.");
      const { settings: convSettings } = await getSettings(ctx);
      const now = Date.now();
      const all = await allRecords(ctx);
      // Duplicate-conversion guard: one quotation -> one invoice / one project.
      const already = all.find((r) => num(r.data.source_quotation_id) === q.id
        && r.entity === args.to);
      if (already)
        throw new Error("Quotation " + q.code + " pehle hi " + args.to + " "
          + already.code + " me convert ho chuka hai — wahi record kholein, duplicate nahi banega.");
      let entity: Entity; let data: Data; let amount: number;
      if (args.to === "project") {
        entity = "project";
        const items = (Array.isArray(q.data.items) ? q.data.items : []) as Data[];
        const areaLine = items.find((it) => AREA_UNITS.includes(str(it.unit)) && num(it.qty) > 0);
        data = {
          name: str(q.data.project_name) || (str(q.data.client_name) + " Project"),
          client_id: num(q.data.client_id) || "", client_name: str(q.data.client_name),
          client_phone: str(q.data.client_phone), client_email: str(q.data.client_email),
          client_address: str(q.data.client_address),
          category: str(q.data.category), location: str(q.data.location),
          address: str(q.data.client_address), status: "Upcoming",
          plot_area: areaLine ? num(areaLine.qty) : "",
          plot_area_unit: areaLine ? str(areaLine.unit) : "",
          builtup_area: "", builtup_area_unit: "",
          area_rate: areaLine ? num(areaLine.rate) : "",
          project_value: num(q.data.grand_total), budget: num(q.data.grand_total),
          description: "Converted from quotation " + q.code + ". " + str(q.data.terms),
          source_quotation_id: q.id, source_quotation_code: q.code,
        };
        const computed = computeData("project", data, bighaOf(convSettings));
        data = computed.data; amount = computed.amount;
      } else {
        entity = "invoice";
        const c = itemsCalc({
          ...q.data, gst_type: "CGST + SGST", other_charges: 0,
          items: (Array.isArray(q.data.items) ? q.data.items as Data[] : [])
            .map((it) => ({ ...it, gst_pct: "" })),
        }, bighaOf(convSettings));
        const [dy = 2026, dm = 1, dd = 1] = todayIST().split("-").map(Number);
        const due = new Date(Date.UTC(dy, dm - 1, dd + 15));
        data = {
          bill_type: args.billType ?? billTypeOf(q.data),
          client_id: num(q.data.client_id) || "", client_name: str(q.data.client_name),
          client_phone: str(q.data.client_phone), client_email: str(q.data.client_email),
          client_gstin: str(q.data.client_gstin), client_address: str(q.data.client_address),
          project_id: num(q.data.project_id) || "", project_name: str(q.data.project_name),
          location: str(q.data.location),
          status: "Sent", issue_date: todayIST(),
          due_date: due.toISOString().slice(0, 10),
          discount_pct: num(q.data.discount_pct), terms: str(q.data.terms),
          paid_amount: 0, ...c, outstanding_amount: c.grand_total,
          source_quotation_id: q.id, source_quotation_code: q.code,
        };
        amount = c.grand_total;
      }
      const code = await nextCode(ctx, entity, seriesPrefixFor(entity, data, convSettings));
      data.code = code;
      const title = entity === "project" ? str(data.name) : str(data.client_name);
      const [ins] = await db.insert(schema.records).values({
        entity, code, title, status: str(data.status),
        projectId: entity === "project" ? null : (num(data.project_id) || null),
        ...linkColumns(data),
        amount, date: todayIST(), data: JSON.stringify(data),
        deleted: 0, createdAt: now, updatedAt: now,
      }).returning({ id: schema.records.id });
      if (!ins) throw new Error("Conversion failed — please try again.");
      if (entity === "project")
        await db.update(schema.records).set({ projectId: ins.id }).where(eq(schema.records.id, ins.id));
      // Quotation stays linked: Accepted + converted record + project link.
      const qData: Data = {
        ...q.data, status: "Accepted", converted_to: entity + ":" + ins.id,
        converted_code: code,
      };
      if (entity === "project") {
        qData.project_id = ins.id;
        qData.project_name = str(data.name);
      }
      await db.update(schema.records).set({
        data: JSON.stringify(qData), status: "Accepted",
        projectId: entity === "project" ? ins.id : q.projectId, updatedAt: now,
      }).where(eq(schema.records.id, q.id));
      await log(ctx, "quotation", q.id, "converted", `${q.code} → ${code}`, role);
      await notify(ctx, `Quotation ${q.code} converted`, `Created ${entity} ${code}.`, "quotation", entity, ins.id, entity === "project" ? ins.id : q.projectId);
      ctx.invalidateQueries();
      const [created] = await db.select().from(schema.records).where(eq(schema.records.id, ins.id));
      if (!created) throw new Error("Converted record could not be reloaded.");
      return { record: toRec(created) };
    },
  }),

  uploadFile: defineAction({
    description: "Stores an uploaded document, drawing, bill or photo against a record and returns its file entry.",
    request: z.object({
      entity: z.string().max(40),
      recordId: z.number().int().positive().nullable().default(null),
      name: z.string().min(1).max(240), mime: z.string().max(120),
      dataBase64: z.string().min(1).max(16_000_000),
    }),
    response: z.object({
      file: z.object({
        id: z.number(), recordId: z.number().nullable(), entity: z.string(),
        name: z.string(), mime: z.string(), size: z.number(), createdAt: z.number(),
      }),
    }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      const perm = await permFor(ctx, role);
      if (!perm.create && !perm.edit) throw new Error(`Role ${role} cannot upload files.`);
      if (args.entity === "company_logo") {
        if (role !== "Super Admin" && role !== "Admin")
          throw new Error("Only Super Admin or Admin can upload the company logo.");
      } else if ((ENTITIES as readonly string[]).includes(args.entity)
        && !canSee(perm, args.entity))
        throw new Error(`Role ${role} cannot upload ${args.entity} files.`);
      const allowedMime = ["application/pdf", "image/jpeg", "image/png", "image/gif",
        "image/webp", "application/octet-stream", "text/plain", "text/csv",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
      if (args.mime && !allowedMime.includes(args.mime))
        throw new Error("This file type is not allowed. Upload PDF, image, DWG/DXF, Word, Excel or CSV.");
      if (args.recordId) {
        const db0 = ctx.db<typeof schema>();
        const [owner] = await db0.select().from(schema.records)
          .where(and(eq(schema.records.id, args.recordId), eq(schema.records.deleted, 0)));
        if (!owner) throw new Error("Record not found — file cannot be attached.");
        if ((ENTITIES as readonly string[]).includes(args.entity) && owner.entity !== args.entity)
          throw new Error("File entity does not match the record.");
      }
      const bytes = Buffer.from(args.dataBase64, "base64");
      if (bytes.length === 0) throw new Error("The selected file is empty.");
      if (bytes.length > 12 * 1024 * 1024) throw new Error("File is larger than 12 MB. Please upload a smaller file.");
      const key = `erp/${args.entity}/${args.recordId ?? "general"}/${Date.now()}-${args.name.replace(/[^\w.\-]+/g, "_")}`;
      await ctx.blobs.put(key, new Uint8Array(bytes), { contentType: args.mime || "application/octet-stream" });
      const db = ctx.db<typeof schema>();
      const [ins] = await db.insert(schema.files).values({
        recordId: args.recordId, entity: args.entity, name: args.name,
        mime: args.mime || "application/octet-stream", size: bytes.length,
        blobKey: key, createdAt: Date.now(),
      }).returning();
      if (!ins) throw new Error("Upload failed — please try again.");
      await log(ctx, args.entity, args.recordId, "file_uploaded", args.name, role);
      ctx.invalidateQueries();
      return {
        file: {
          id: ins.id, recordId: ins.recordId, entity: ins.entity, name: ins.name,
          mime: ins.mime, size: ins.size, createdAt: ins.createdAt,
        },
      };
    },
  }),

  getFileUrl: defineAction({
    description: "Returns a download/preview URL for one uploaded file.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ url: z.string(), name: z.string(), mime: z.string() }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      const perm = await permFor(ctx, role);
      const db = ctx.db<typeof schema>();
      const [f] = await db.select().from(schema.files).where(eq(schema.files.id, args.id));
      if (!f) throw new Error("File not found.");
      if (f.entity !== "company_logo"
        && (ENTITIES as readonly string[]).includes(f.entity)
        && !canSee(perm, f.entity))
        throw new Error(`Role ${role} cannot access ${f.entity} files.`);
      return { url: await ctx.blobs.getUrl(f.blobKey), name: f.name, mime: f.mime };
    },
  }),

  deleteFile: defineAction({
    description: "Deletes one uploaded file and its stored bytes.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      const perm = await permFor(ctx, role);
      if (!perm.delete && !perm.edit) throw new Error(`Role ${role} cannot delete files.`);
      const db = ctx.db<typeof schema>();
      const [f] = await db.select().from(schema.files).where(eq(schema.files.id, args.id));
      if (!f) throw new Error("File not found.");
      if (f.entity === "company_logo"
        && role !== "Super Admin" && role !== "Admin")
        throw new Error("Only Super Admin or Admin can delete the company logo.");
      if (f.entity !== "company_logo"
        && (ENTITIES as readonly string[]).includes(f.entity)
        && !canSee(perm, f.entity))
        throw new Error(`Role ${role} cannot delete ${f.entity} files.`);
      await ctx.blobs.delete(f.blobKey).catch(() => undefined);
      await db.delete(schema.files).where(eq(schema.files.id, args.id));
      await log(ctx, f.entity, f.recordId, "file_deleted", f.name, role);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveSettings: defineAction({
    description: "Saves company profile, tax/invoice settings and the role permission matrix (Admin roles only).",
    request: z.object({
      settings: z.record(z.string(), z.unknown()),
      roles: z.record(z.string(), z.record(z.string(), z.boolean())).nullable().default(null),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      if (role !== "Super Admin" && role !== "Admin")
        throw new Error("Only Super Admin or Admin can change settings.");
      if (args.settings.bigha_sqft !== undefined && args.settings.bigha_sqft !== ""
        && !(num(args.settings.bigha_sqft) > 0))
        throw new Error("1 Bigha = ___ SQFT must be a positive number (default Rajasthan pucca bigha: 27,225 SQFT).");
      if (args.settings.default_gst_pct !== undefined && args.settings.default_gst_pct !== ""
        && (num(args.settings.default_gst_pct) < 0 || num(args.settings.default_gst_pct) > 100))
        throw new Error("Default GST % 0 se 100 ke beech hona chahiye.");
      for (const k of ["invoice_basic_prefix", "invoice_pan_prefix",
        "quotation_basic_prefix", "quotation_pan_prefix"]) {
        const v = str(args.settings[k]).trim();
        if (v && !/^[A-Z0-9-]{1,12}$/i.test(v))
          throw new Error("Numbering prefix me sirf letters, numbers aur hyphen ho sakte hain (max 12).");
      }
      const panV = str(args.settings.pan).trim().toUpperCase();
      if (panV && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panV))
        throw new Error("PAN format sahi nahi hai (example: ABCDE1234F).");
      const ifscV = str(args.settings.bank_ifsc).trim().toUpperCase();
      if (ifscV && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscV))
        throw new Error("IFSC format sahi nahi hai (example: BARB0BRGBXX).");
      const emailV = str(args.settings.email).trim();
      if (emailV && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailV))
        throw new Error("Company Email sahi nahi hai.");
      const db = ctx.db<typeof schema>();
      const upsert = async (key: string, value: string) => {
        const [ex] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
        if (ex) await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, key));
        else await db.insert(schema.settings).values({ key, value });
      };
      await upsert("company", JSON.stringify(args.settings));
      if (args.roles) await upsert("roles", JSON.stringify(args.roles));
      await log(ctx, "settings", null, "settings_updated", "Company settings", role);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  search: defineAction({
    description: "Universal smart search across every module, including intent queries like pending payments, overdue tasks and low stock.",
    request: z.object({ q: z.string().max(200) }),
    response: z.object({ results: z.array(recSchema), intent: z.string() }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      const perm = await permFor(ctx, role);
      const { settings: searchSettings } = await getSettings(ctx);
      const all = enrichRecords(await allRecords(ctx), bighaOf(searchSettings))
        .filter((r) => !REMOVED_UI.has(r.entity))
        .filter((r) => canSee(perm, r.entity) && r.entity !== "notification");
      const q = args.q.trim().toLowerCase().replace(/,/g, "");
      const today = todayIST();
      let intent = ""; let results: Rec[] = [];
      const has = (...ws: string[]) => ws.some((w) => q.includes(w));
      if (has("pending payment", "outstanding", "balance due", "receivable")) {
        intent = "Invoices with outstanding balance & pending payments";
        results = all.filter((r) =>
          (r.entity === "invoice" && num(r.data.outstanding_amount) > 0
            && ["Sent", "Partially Paid", "Overdue"].includes(r.status))
          || (r.entity === "payment" && r.status === "Pending"));
      } else if (has("overdue")) {
        intent = "Overdue tasks, invoices & payment schedules";
        results = all.filter((r) =>
          (r.entity === "task" && r.status !== "Completed" && str(r.data.due_date) && str(r.data.due_date) < today)
          || (r.entity === "invoice" && ["Sent", "Partially Paid", "Overdue"].includes(r.status)
            && num(r.data.outstanding_amount) > 0 && str(r.data.due_date) && str(r.data.due_date) < today)
          || (r.entity === "payment_schedule" && str(r.data.schedule_status) === "Overdue"));
      } else if (has("today") && has("task")) {
        intent = "Today's tasks";
        results = all.filter((r) => r.entity === "task" && str(r.data.due_date) === today);
      } else if (has("upcoming")) {
        intent = "Upcoming site visits";
        results = all.filter((r) => r.entity === "site_visit"
          && str(r.data.visit_date) >= today && r.status !== "Cancelled");
      } else if (has("site visit", "visit charges")) {
        intent = "Site visits";
        results = all.filter((r) => r.entity === "site_visit");
      } else if (has("pending task")) {
        intent = "Pending tasks";
        results = all.filter((r) => r.entity === "task" && r.status !== "Completed");
      } else if (q) {
        results = all.filter((r) =>
          `${r.code} ${r.title} ${r.status} ${JSON.stringify(r.data)}`.toLowerCase().replace(/,/g, "").includes(q));
      }
      return { results: results.slice(0, 60), intent };
    },
  }),

  assistant: defineAction({
    description: "Answers management questions from real ERP records only (rule-based summaries, no external AI key).",
    request: z.object({ question: z.string().min(1).max(500) }),
    response: z.object({
      answer: z.string(),
      facts: z.array(z.object({ label: z.string(), value: z.string() })),
    }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      const perm = await permFor(ctx, role);
      const all = (await allRecords(ctx)).filter((r) => canSee(perm, r.entity));
      const by = (e: string) => all.filter((r) => r.entity === e);
      const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
      const today = todayIST();
      const projects = by("project");
      const received = by("payment").filter((p) => p.status === "Received")
        .reduce((s, p) => s + p.amount, 0);
      const projectValue = projects.reduce((s, p) => s + num(p.data.project_value), 0);
      const expenses = by("expense").filter((e) => e.status !== "Rejected")
        .reduce((s, e) => s + e.amount, 0);
      const billableInv = (i: Rec) =>
        ["Sent", "Partially Paid", "Paid", "Overdue"].includes(i.status);
      const q = args.question.toLowerCase();
      const facts: { label: string; value: string }[] = [];
      let answer: string;
      if (q.includes("payment") || q.includes("outstanding") || q.includes("receiv") || q.includes("balance")) {
        const invOut = by("invoice").filter(billableInv)
          .reduce((s, i) => s + num(i.data.outstanding_amount), 0);
        answer = `Total project value is ${inr(projectValue)}. Payments received so far: ${inr(received)}. `
          + `Project balance still to collect: ${inr(Math.max(0, projectValue - received))}. `
          + `Open invoice outstanding: ${inr(invOut)}.`;
        facts.push(
          { label: "Project value", value: inr(projectValue) },
          { label: "Received", value: inr(received) },
          { label: "Balance to collect", value: inr(Math.max(0, projectValue - received)) },
          { label: "Invoice outstanding", value: inr(invOut) });
      } else if (q.includes("expense") || q.includes("profit") || q.includes("loss") || q.includes("financial")) {
        const byCat = new Map<string, number>();
        for (const e of by("expense").filter((x) => x.status !== "Rejected")) byCat.set(str(e.data.category || "Other"), (byCat.get(str(e.data.category || "Other")) ?? 0) + e.amount);
        const top = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
        const labourWages = by("labour_attendance").reduce((sum, a) => sum + a.amount, 0);
        const purchaseCost = by("purchase")
          .filter((x) => x.status === "Received" || x.status === "Partially Received")
          .reduce((sum, x) => sum + num(x.data.grand_total), 0);
        const totalCost = expenses + labourWages + purchaseCost;
        answer = `Project value ${inr(projectValue)}, received ${inr(received)}. `
          + `Total cost ${inr(totalCost)} = expenses ${inr(expenses)} (contractor + salary auto-expenses included) `
          + `+ labour wages ${inr(labourWages)} + received purchases ${inr(purchaseCost)}. `
          + `Profit estimate (value − cost): ${inr(projectValue - totalCost)}. `
          + `Cash net (received − cost): ${inr(received - totalCost)}.`
          + (top.length ? ` Biggest expense categories: ${top.map(([c, v]) => `${c} ${inr(v)}`).join(", ")}.` : " No expenses recorded yet.");
        facts.push({ label: "Project value", value: inr(projectValue) },
          { label: "Received", value: inr(received) }, { label: "Total cost", value: inr(totalCost) },
          { label: "Profit estimate", value: inr(projectValue - totalCost) },
          { label: "Cash net", value: inr(received - totalCost) },
          ...top.map(([c, v]) => ({ label: c, value: inr(v) })));
      } else if (q.includes("task")) {
        const tasks = by("task");
        const open = tasks.filter((t) => t.status !== "Completed");
        const overdue = open.filter((t) => str(t.data.due_date) && str(t.data.due_date) < today);
        answer = `${open.length} open task(s) out of ${tasks.length}. ${overdue.length} overdue. `
          + (open.length ? `Next due: ${open.filter((t) => str(t.data.due_date)).sort((a, b) => str(a.data.due_date).localeCompare(str(b.data.due_date))).slice(0, 3).map((t) => `${t.title} (${str(t.data.due_date)})`).join("; ") || "no due dates set"}.` : "All tasks are completed.");
        facts.push({ label: "Open tasks", value: String(open.length) },
          { label: "Overdue", value: String(overdue.length) },
          { label: "Completed", value: String(tasks.length - open.length) });
      } else if (q.includes("client") || q.includes("project summary")) {
        // No Clients tab: client details live inside each project.
        const invOut = by("invoice").filter(billableInv)
          .reduce((s, i) => s + num(i.data.outstanding_amount), 0);
        answer = `${projects.length} project(s) saved (client name/mobile har project me hai). `
          + `Invoice outstanding across projects: ${inr(invOut)}. Payments received: ${inr(received)}.`;
        facts.push({ label: "Projects", value: String(projects.length) },
          { label: "Invoice outstanding", value: inr(invOut) },
          { label: "Received", value: inr(received) });
      } else if (q.includes("drawing")) {
        const drawings = by("drawing");
        answer = `${drawings.length} drawing(s) saved project/site-wise. `
          + `${drawings.filter((d) => d.status === "Approved").length} approved, `
          + `${drawings.filter((d) => d.status === "Under Review").length} under review.`;
        facts.push({ label: "Drawings", value: String(drawings.length) },
          { label: "Approved", value: String(drawings.filter((d) => d.status === "Approved").length) });
      } else if (q.includes("visit")) {
        const visits = by("site_visit").filter((v) => str(v.data.visit_date) >= today)
          .sort((a, b) => str(a.data.visit_date).localeCompare(str(b.data.visit_date)));
        answer = visits.length
          ? `${visits.length} upcoming site visit(s). Next: ${visits.slice(0, 3).map((v) => `${v.title} on ${str(v.data.visit_date)} (${str(v.data.assigned_person)})`).join("; ")}.`
          : "No upcoming site visits are scheduled.";
        facts.push({ label: "Upcoming visits", value: String(visits.length) },
          { label: "Total visit charges", value: inr(by("site_visit").filter((v) => v.status !== "Cancelled").reduce((sum, v) => sum + v.amount, 0)) });
      } else if (q.includes("invoice") || q.includes("quotation")) {
        const inv = by("invoice"); const quo = by("quotation");
        answer = `${inv.length} invoice(s), ${inv.filter((i) => ["Sent", "Partially Paid", "Overdue"].includes(i.status)).length} pending collection. `
          + `${quo.length} quotation(s), ${quo.filter((x) => x.status === "Sent").length} awaiting client decision, `
          + `${quo.filter((x) => x.status === "Accepted").length} accepted.`;
        facts.push({ label: "Invoices", value: String(inv.length) },
          { label: "Quotations", value: String(quo.length) });
      } else {
        const active = projects.filter((p) => p.status === "Active").length;
        answer = `MARWAL ERP summary: ${projects.length} project(s) (${active} active), `
          + `project value ${inr(projectValue)}, received ${inr(received)}, `
          + `balance ${inr(Math.max(0, projectValue - received))}, expenses ${inr(expenses)}, `
          + `${by("task").filter((t) => t.status !== "Completed").length} open task(s), `
          + `${by("site_visit").length} site visit(s) (${inr(by("site_visit").filter((v) => v.status !== "Cancelled").reduce((sum, v) => sum + v.amount, 0))} charges), `
          + `${by("drawing").length} drawing(s). `
          + `Ask me about payments, expenses, profit, tasks, projects, visits, drawings, invoices or quotations.`;
        facts.push(
          { label: "Projects", value: `${projects.length} (${active} active)` },
          { label: "Project value", value: inr(projectValue) },
          { label: "Received", value: inr(received) },
          { label: "Expenses", value: inr(expenses) });
      }
      await log(ctx, "assistant", null, "assistant_query", args.question.slice(0, 120), role);
      return { answer, facts };
    },
  }),

  exportData: defineAction({
    description: "Exports the complete ERP database as JSON for backup (Export permission required).",
    request: z.object({}),
    response: z.object({ json: z.string(), count: z.number() }),
    async handler(ctx) {
      const role = effectiveRole(ctx);
      const perm = await permFor(ctx, role);
      if (!perm.export) throw new Error(`Role ${role} does not have Export permission.`);
      const { settings, roles } = await getSettings(ctx);
      const records = (await allRecords(ctx)).filter((r) => canSee(perm, r.entity));
      const isAdmin = role === "Super Admin" || role === "Admin";
      const safeSettings = perm.finance ? settings : {
        ...settings, pan: "", bank_account: "", bank_details: "", gstin: "",
        bank_name: "", bank_ifsc: "",
      };
      await log(ctx, "settings", null, "backup_exported", `${records.length} records`, role);
      return {
        json: JSON.stringify({
          app: "MARWAL Architecture & Construction ERP", exported_at: new Date().toISOString(),
          settings: safeSettings, roles: isAdmin ? roles : {}, records,
        }, null, 2),
        count: records.length,
      };
    },
  }),

  importData: defineAction({
    description: "Restores records from a MARWAL ERP JSON backup, remapping project links (Super Admin only).",
    request: z.object({ json: z.string().min(2).max(20_000_000) }),
    response: z.object({ imported: z.number() }),
    async handler(ctx, args) {
      const role = effectiveRole(ctx);
      if (role !== "Super Admin") throw new Error("Only Super Admin can import a backup.");
      let parsed: { records?: Rec[]; settings?: Data; roles?: Record<string, Partial<Perm>> };
      try { parsed = JSON.parse(args.json) as typeof parsed; }
      catch { throw new Error("That file is not valid JSON. Choose a MARWAL ERP backup file."); }
      const incoming = Array.isArray(parsed.records) ? parsed.records : [];
      if (!incoming.length) throw new Error("No records found in that backup file.");
      if (incoming.length > 10000) throw new Error("Backup file is too large (max 10,000 records).");
      const db = ctx.db<typeof schema>();
      const idMap = new Map<number, number>();
      const now = Date.now();
      let imported = 0;
      const sorted = [...incoming].sort((a, b) => (a.entity === "project" ? -1 : b.entity === "project" ? 1 : 0));
      const inserted: { newId: number; data: Data }[] = [];
      for (const r of sorted) {
        if (!(ENTITIES as readonly string[]).includes(r.entity)) continue;
        const data: Data = { ...(r.data ?? {}) };
        const [ins] = await db.insert(schema.records).values({
          entity: r.entity, code: str(r.code), title: str(r.title), status: str(r.status),
          projectId: r.entity === "project" ? null
            : (num(data.project_id) || (r.projectId && idMap.get(r.projectId)) || null),
          ...linkColumns(data),
          amount: num(r.amount), date: str(r.date), data: JSON.stringify(data),
          deleted: 0, createdAt: now, updatedAt: now,
        }).returning({ id: schema.records.id });
        if (ins) {
          idMap.set(r.id, ins.id); imported++;
          inserted.push({ newId: ins.id, data });
          if (r.entity === "project")
            await db.update(schema.records).set({ projectId: ins.id }).where(eq(schema.records.id, ins.id));
        }
      }
      // Second pass: remap every ID link to the new record ids.
      const remapKeys = ["project_id", "client_id", "invoice_id", "supplier_id", "vendor_id",
        "contractor_id", "employee_id", "assigned_employee_id", "labour_id",
        "material_id", "task_id", "source_quotation_id", "to_project_id",
        "quotation_id", "schedule_id", "site_visit_id"];
      for (const { newId, data } of inserted) {
        const patched: Data = { ...data };
        let changed = false;
        for (const k of remapKeys) {
          if (num(patched[k]) > 0 && idMap.has(num(patched[k]))) {
            patched[k] = idMap.get(num(patched[k])); changed = true;
          }
        }
        if (Array.isArray(patched.items)) {
          patched.items = (patched.items as Data[]).map((it) =>
            num(it.material_id) > 0 && idMap.has(num(it.material_id))
              ? { ...it, material_id: idMap.get(num(it.material_id)) } : it);
          changed = true;
        }
        if (changed) await db.update(schema.records).set({
          data: JSON.stringify(patched), ...linkColumns(patched),
          ...(num(patched.project_id) > 0 ? { projectId: num(patched.project_id) } : {}),
        }).where(eq(schema.records.id, newId));
      }
      if (parsed.settings && typeof parsed.settings === "object") {
        const { settings: current } = await getSettings(ctx);
        const merged = { ...current, ...parsed.settings };
        const [ex] = await db.select().from(schema.settings)
          .where(eq(schema.settings.key, "company"));
        if (ex) await db.update(schema.settings)
          .set({ value: JSON.stringify(merged) }).where(eq(schema.settings.key, "company"));
        else await db.insert(schema.settings)
          .values({ key: "company", value: JSON.stringify(merged) });
      }
      if (parsed.roles && typeof parsed.roles === "object"
        && Object.keys(parsed.roles).length) {
        const [ex] = await db.select().from(schema.settings)
          .where(eq(schema.settings.key, "roles"));
        if (ex) await db.update(schema.settings)
          .set({ value: JSON.stringify(parsed.roles) }).where(eq(schema.settings.key, "roles"));
        else await db.insert(schema.settings)
          .values({ key: "roles", value: JSON.stringify(parsed.roles) });
      }
      await log(ctx, "settings", null, "backup_imported", `${imported} records`, role);
      ctx.invalidateQueries();
      return { imported };
    },
  }),

  markAllRead: defineAction({
    description: "Marks every unread notification as read.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const role = effectiveRole(ctx);
      const perm = await permFor(ctx, role);
      if (!perm.edit) throw new Error(`Role ${role} cannot update notifications.`);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.records)
        .where(and(eq(schema.records.entity, "notification"), eq(schema.records.deleted, 0)));
      for (const row of rows) {
        if (row.status === "Read") continue;
        const rec = toRec(row);
        await db.update(schema.records).set({
          status: "Read", updatedAt: Date.now(),
          data: JSON.stringify({ ...rec.data, status: "Read" }),
        }).where(eq(schema.records.id, row.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
