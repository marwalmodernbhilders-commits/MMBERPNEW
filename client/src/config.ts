// Module + field configuration driving every ERP list, form and detail view.
export type Data = Record<string, unknown>;
export type Rec = {
  id: number; entity: string; code: string; title: string; status: string;
  projectId: number | null; amount: number; date: string; data: Data;
  createdAt: number; updatedAt: number;
};
export type Perm = {
  view: boolean; create: boolean; edit: boolean; delete: boolean;
  approve: boolean; export: boolean; finance: boolean; hr: boolean;
};
export type FileMeta = {
  id: number; recordId: number | null; entity: string; name: string;
  mime: string; size: number; createdAt: number;
};
export type Field = {
  key: string; label: string;
  type: "text" | "number" | "date" | "time" | "month" | "select" | "textarea" | "ref" | "checkbox";
  options?: string[]; ref?: string; nameKey?: string;
  required?: boolean; hint?: string; wide?: boolean; step?: string;
};
export type Col = { key: string; label: string; fmt?: "inr" | "date" | "pct" | "num" | "status" | "area" };
export type ModuleDef = {
  id: string; label: string; hi: string; group: string; entity: string;
  singular: string; desc: string; fields: Field[]; cols: Col[];
  statuses: string[]; items?: boolean; fileLabel?: string;
};

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
export const str = (v: unknown): string => (v == null ? "" : String(v));
export const inr = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: n % 1 ? 2 : 0 });
export const fmtDate = (iso: string) => {
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
};
export const AREA_UNITS = ["SQFT", "SQMTR", "GAJ", "SQ YRD", "BIGHA", "ACRE"];
export const UNITS = ["SQFT", "SQMTR", "GAJ", "SQ YRD", "BIGHA", "ACRE", "Nos", "RFT", "Cum", "Cft", "Kg", "Ton", "Bag", "Litre", "Set", "Job", "Day", "Month", "Hour", "Lot"];
// Area conversions. 1 GAJ = 1 SQ YRD = 9 SQFT; 1 SQMTR = 10.7639 SQFT
// (1 SQFT = 0.092903 SQMTR); 1 ACRE = 43,560 SQFT. BIGHA varies by region:
// default Rajasthan pucca bigha = 27,225 SQFT, editable in Settings.
export const DEFAULT_BIGHA_SQFT = 27225;
export const bighaSqft = (settings?: Data): number => {
  const v = num(settings?.bigha_sqft);
  return v > 0 ? v : DEFAULT_BIGHA_SQFT;
};
export const areaToSqft = (value: number, unit: string, bigha = DEFAULT_BIGHA_SQFT): number | null => {
  if (!(value > 0)) return null;
  switch (unit) {
    case "SQFT": return value;
    case "SQMTR": return value * 10.7639;
    case "GAJ": case "SQ YRD": return value * 9;
    case "BIGHA": return value * (bigha > 0 ? bigha : DEFAULT_BIGHA_SQFT);
    case "ACRE": return value * 43560;
    default: return null;
  }
};
export type AreaEquivs = { SQFT: number; SQMTR: number; GAJ: number; BIGHA: number; ACRE: number };
export const areaEquivs = (sqft: number, bigha = DEFAULT_BIGHA_SQFT): AreaEquivs => ({
  SQFT: sqft,
  SQMTR: sqft * 0.092903,
  GAJ: sqft / 9,
  BIGHA: sqft / (bigha > 0 ? bigha : DEFAULT_BIGHA_SQFT),
  ACRE: sqft / 43560,
});
export const fmtArea = (n: number): string => {
  if (!Number.isFinite(n) || n === 0) return "0";
  const dec = Math.abs(n) < 1 ? 4 : 2;
  const fixed = n.toFixed(dec);
  const trimmed = Number(fixed) % 1 === 0 ? String(Math.round(Number(fixed))) : fixed;
  const [int, frac] = trimmed.split(".");
  return Number(int).toLocaleString("en-IN") + (frac ? `.${frac}` : "");
};
export const areaEquivsText = (value: number, unit: string, bigha = DEFAULT_BIGHA_SQFT): string => {
  const sqft = areaToSqft(value, unit, bigha);
  if (sqft == null) return "";
  const e = areaEquivs(sqft, bigha);
  return `${fmtArea(e.SQFT)} SQFT · ${fmtArea(e.SQMTR)} SQMTR · ${fmtArea(e.GAJ)} GAJ · ${fmtArea(e.BIGHA)} BIGHA · ${fmtArea(e.ACRE)} ACRE`;
};
export const projectAreaText = (data: Data, bigha = DEFAULT_BIGHA_SQFT): string => {
  const v = num(data.plot_area); const u = str(data.plot_area_unit);
  if (v > 0 && u) {
    const sqft = areaToSqft(v, u, bigha);
    return sqft != null && u !== "SQFT"
      ? `${fmtArea(v)} ${u} · ${fmtArea(sqft)} SQFT` : `${fmtArea(v)} ${u}`;
  }
  const bv = num(data.builtup_area); const bu = str(data.builtup_area_unit);
  if (bv > 0 && bu) {
    const sqft = areaToSqft(bv, bu, bigha);
    return sqft != null && bu !== "SQFT"
      ? `Built-up ${fmtArea(bv)} ${bu} · ${fmtArea(sqft)} SQFT` : `Built-up ${fmtArea(bv)} ${bu}`;
  }
  return "";
};
export const PAY_MODES = ["Cash", "Bank Transfer", "UPI", "Cheque", "Other"];
export const BILL_TYPES = ["Basic", "PAN"];
// Architecture studio pipeline. Stored on the project; when absent it is
// derived from status (Upcoming→Concept, Active→Design, Completed→Handover).
export const STAGES = ["Concept", "Design", "Drawings", "Approval", "Site", "Handover"];
export const stageOf = (data: Data, status: string): string => {
  const st = str(data.stage);
  if (STAGES.includes(st)) return st;
  if (status === "Completed") return "Handover";
  if (status === "Active" || status === "On Hold") return "Design";
  return "Concept";
};

const projectRef: Field = { key: "project_id", label: "Project", type: "ref", ref: "project", nameKey: "project_name" };
// One Client field everywhere: pick a saved client (details auto-fill) or
// type a new name (client is created + linked on save).
const clientRef: Field = { key: "client_id", label: "Client", type: "ref", ref: "client", nameKey: "client_name", required: true };

export const MODULES: ModuleDef[] = [
  {
    id: "projects", label: "Projects", hi: "परियोजनाएँ", group: "WORKSPACES", entity: "project",
    singular: "Project", desc: "",
    statuses: ["Upcoming", "Active", "On Hold", "Completed", "Cancelled"],
    fields: [
      { key: "name", label: "Name", type: "text", required: true, wide: true },
      { key: "category", label: "Category", type: "select", options: ["Residential", "Commercial", "Interior", "Industrial", "Institutional", "Renovation", "Architecture Consultancy", "Turnkey Construction", "Other"] },
      { key: "status", label: "Status", type: "select", options: ["Upcoming", "Active", "On Hold", "Completed", "Cancelled"] },
      { key: "stage", label: "Stage", type: "select", options: STAGES },
      { key: "progress_pct", label: "Progress %", type: "number" },
      clientRef,
      { key: "client_phone", label: "Mobile", type: "text" },
      { key: "client_email", label: "Email", type: "text" },
      { key: "client_address", label: "Address", type: "textarea", wide: true },
      { key: "location", label: "Location", type: "text" },
      { key: "address", label: "Site Address", type: "textarea", wide: true },
      { key: "plot_area", label: "Plot Area", type: "number" },
      { key: "plot_area_unit", label: "Unit", type: "select", options: AREA_UNITS },
      { key: "builtup_area", label: "Built-up Area", type: "number" },
      { key: "builtup_area_unit", label: "Unit", type: "select", options: AREA_UNITS },
      { key: "area_rate", label: "Rate ₹", type: "number" },
      { key: "use_as_project_value", label: "Use as Value", type: "checkbox" },
      { key: "start_date", label: "Start Date", type: "date" },
      { key: "expected_completion", label: "Completion", type: "date" },
      { key: "actual_completion", label: "Completed", type: "date" },
      { key: "budget", label: "Budget ₹", type: "number" },
      { key: "project_value", label: "Value ₹", type: "number" },
      { key: "architect", label: "Architect", type: "text" },
      { key: "project_manager", label: "Project Manager", type: "text" },
      { key: "description", label: "Description", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "Project" },
      { key: "client_name", label: "Client" }, { key: "client_phone", label: "Mobile" },
      { key: "client_email", label: "Email" }, { key: "location", label: "Location" },
      { key: "plot_area", label: "Area", fmt: "area" },
      { key: "stage", label: "Stage", fmt: "status" },
      { key: "status", label: "Status", fmt: "status" },
      { key: "project_value", label: "Value", fmt: "inr" },
      { key: "expected_completion", label: "Expected", fmt: "date" },
    ],
    fileLabel: "Files",
  },
  {
    id: "payments", label: "Payments", hi: "भुगतान", group: "FINANCE", entity: "payment",
    singular: "Payment", desc: "",
    statuses: ["Received", "Pending", "Cancelled"],
    fields: [
      projectRef, clientRef,
      { key: "invoice_id", label: "Invoice", type: "ref", ref: "invoice", nameKey: "invoice_code" },
      { key: "quotation_id", label: "Quotation", type: "ref", ref: "quotation", nameKey: "quotation_code" },
      { key: "schedule_id", label: "Schedule", type: "ref", ref: "payment_schedule", nameKey: "schedule_description" },
      { key: "date", label: "Date", type: "date" },
      { key: "amount", label: "Amount ₹", type: "number", required: true },
      { key: "mode", label: "Mode", type: "select", options: PAY_MODES },
      { key: "type", label: "Type", type: "select", options: ["Regular", "Advance", "Milestone", "Final"] },
      { key: "status", label: "Status", type: "select", options: ["Received", "Pending", "Cancelled"] },
      { key: "reference", label: "Reference", type: "text" },
      { key: "description", label: "Description", type: "text", wide: true },
      { key: "received_by", label: "Received By", type: "text" },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "Receipt" }, { key: "client_name", label: "Client" },
      { key: "project_name", label: "Project" }, { key: "invoice_code", label: "Invoice" },
      { key: "date", label: "Date", fmt: "date" },
      { key: "mode", label: "Mode" }, { key: "status", label: "Status", fmt: "status" },
      { key: "amount", label: "Amount", fmt: "inr" },
    ],
    fileLabel: "Proof",
  },
  {
    id: "expenses", label: "Expenses", hi: "खर्च", group: "FINANCE", entity: "expense",
    singular: "Expense", desc: "",
    statuses: ["Pending", "Approved", "Rejected", "Paid"],
    fields: [
      { key: "description", label: "Description", type: "text", required: true, wide: true },
      { key: "category", label: "Category", type: "select", options: ["Material", "Labour", "Contractor", "Transport", "Site Expense", "Office", "Salary", "Rent", "Utilities", "Equipment", "Travel", "Marketing", "Tax / GST", "Miscellaneous"] },
      projectRef,
      { key: "qty", label: "Qty / Area", type: "number" },
      { key: "unit", label: "Unit", type: "select", options: UNITS },
      { key: "rate", label: "Rate ₹", type: "number" },
      { key: "amount", label: "Amount ₹", type: "number" },
      { key: "date", label: "Date", type: "date" },
      { key: "mode", label: "Mode", type: "select", options: PAY_MODES },
      { key: "vendor", label: "Vendor", type: "text" },
      { key: "contractor_id", label: "Contractor", type: "ref", ref: "contractor", nameKey: "contractor_name" },
      { key: "status", label: "Status", type: "select", options: ["Pending", "Approved", "Rejected", "Paid"] },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "Description" },
      { key: "category", label: "Category" }, { key: "project_name", label: "Project" },
      { key: "date", label: "Date", fmt: "date" }, { key: "status", label: "Status", fmt: "status" },
      { key: "amount", label: "Amount", fmt: "inr" },
    ],
    fileLabel: "Bill",
  },
  {
    id: "invoices", label: "Invoices", hi: "चालान", group: "FINANCE", entity: "invoice",
    singular: "Invoice", desc: "",
    statuses: ["Draft", "Sent", "Partially Paid", "Paid", "Overdue", "Cancelled"], items: true,
    fields: [
      { key: "bill_type", label: "Type", type: "select", options: BILL_TYPES },
      projectRef, clientRef,
      { key: "issue_date", label: "Date", type: "date" },
      { key: "due_date", label: "Due Date", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Draft", "Sent", "Partially Paid", "Paid", "Overdue", "Cancelled"] },
      { key: "gst_applicable", label: "GST", type: "checkbox" },
      { key: "gst_pct", label: "GST %", type: "number" },
      { key: "discount_pct", label: "Discount %", type: "number" },
      { key: "terms", label: "Terms", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "Invoice No" }, { key: "bill_type", label: "Type", fmt: "status" },
      { key: "client_name", label: "Client" },
      { key: "project_name", label: "Project" }, { key: "due_date", label: "Due", fmt: "date" },
      { key: "status", label: "Status", fmt: "status" },
      { key: "grand_total", label: "Total", fmt: "inr" },
      { key: "outstanding_amount", label: "Outstanding", fmt: "inr" },
    ],
    fileLabel: "File",
  },
  {
    id: "quotations", label: "Quotations", hi: "कोटेशन", group: "FINANCE", entity: "quotation",
    singular: "Quotation", desc: "",
    statuses: ["Draft", "Sent", "Accepted", "Rejected", "Expired"], items: true,
    fields: [
      { key: "bill_type", label: "Type", type: "select", options: BILL_TYPES },
      projectRef, clientRef,
      { key: "issue_date", label: "Date", type: "date" },
      { key: "validity_date", label: "Valid Till", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Draft", "Sent", "Accepted", "Rejected", "Expired"] },
      { key: "gst_applicable", label: "GST", type: "checkbox" },
      { key: "gst_pct", label: "GST %", type: "number" },
      { key: "discount_pct", label: "Discount %", type: "number" },
      { key: "terms", label: "Terms", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "Quotation No" }, { key: "bill_type", label: "Type", fmt: "status" },
      { key: "client_name", label: "Client" },
      { key: "project_name", label: "Work" }, { key: "validity_date", label: "Valid Till", fmt: "date" },
      { key: "status", label: "Status", fmt: "status" },
      { key: "grand_total", label: "Total", fmt: "inr" },
    ],
    fileLabel: "File",
  },
  {
    id: "tasks", label: "Tasks", hi: "कार्य", group: "OPERATIONS", entity: "task",
    singular: "Task", desc: "",
    statuses: ["Pending", "In Progress", "Under Review", "Completed", "On Hold"],
    fields: [
      { key: "title", label: "Task", type: "text", required: true, wide: true },
      projectRef,
      { key: "assigned_to", label: "Assigned To", type: "text" },
      { key: "assigned_pm", label: "Project Manager", type: "text" },
      { key: "priority", label: "Priority", type: "select", options: ["Low", "Medium", "High", "Urgent"] },
      { key: "status", label: "Status", type: "select", options: ["Pending", "In Progress", "Under Review", "Completed", "On Hold"] },
      { key: "start_date", label: "Start Date", type: "date" },
      { key: "due_date", label: "Due Date", type: "date" },
      { key: "progress_pct", label: "Progress %", type: "number" },
      { key: "description", label: "Description", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "Task" },
      { key: "project_name", label: "Project" }, { key: "assigned_to", label: "Assigned" },
      { key: "priority", label: "Priority", fmt: "status" },
      { key: "due_date", label: "Due", fmt: "date" },
      { key: "status", label: "Status", fmt: "status" },
      { key: "progress_pct", label: "Progress", fmt: "pct" },
    ],
    fileLabel: "File",
  },
  {
    id: "site-visits", label: "Site Visits", hi: "साइट विज़िट", group: "OPERATIONS", entity: "site_visit",
    singular: "Site Visit", desc: "",
    statuses: ["Scheduled", "Completed", "Cancelled", "Rescheduled"],
    fields: [
      { key: "purpose", label: "Visit", type: "text", required: true, wide: true },
      projectRef, clientRef,
      { key: "site_name", label: "Site", type: "text" },
      { key: "location", label: "Location", type: "text" },
      { key: "visit_date", label: "Date", type: "date" },
      { key: "visit_time", label: "Time", type: "time" },
      { key: "assigned_person", label: "Assigned", type: "text" },
      { key: "status", label: "Status", type: "select", options: ["Scheduled", "Completed", "Cancelled", "Rescheduled"] },
      { key: "charge_method", label: "Charge", type: "select", options: ["Fixed Amount", "Area Based"] },
      { key: "charge_description", label: "Charge Note", type: "text" },
      { key: "fixed_charge", label: "Amount ₹", type: "number" },
      { key: "charge_area", label: "Area SQFT", type: "number" },
      { key: "rate_per_sqft", label: "Rate ₹/SQFT", type: "number" },
      { key: "observations", label: "Observations", type: "textarea", wide: true },
      { key: "action_required", label: "Action Required", type: "textarea", wide: true },
      { key: "next_visit_date", label: "Next Visit", type: "date" },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "Description" },
      { key: "client_name", label: "Client" }, { key: "project_name", label: "Project" },
      { key: "site_name", label: "Site" }, { key: "visit_date", label: "Date", fmt: "date" },
      { key: "total_amount", label: "Total", fmt: "inr" },
      { key: "status", label: "Status", fmt: "status" },
    ],
    fileLabel: "Photos",
  },
  {
    id: "contractors", label: "Contractors", hi: "ठेकेदार", group: "OPERATIONS", entity: "contractor",
    singular: "Contractor", desc: "",
    statuses: ["Active", "Inactive", "Blacklisted"],
    fields: [
      { key: "company_name", label: "Company", type: "text", required: true },
      { key: "contact_person", label: "Contact Person", type: "text" },
      { key: "phone", label: "Phone", type: "text" },
      { key: "email", label: "Email", type: "text" },
      { key: "gst_number", label: "GSTIN", type: "text" },
      { key: "service_category", label: "Service", type: "select", options: ["Civil", "Electrical", "Plumbing", "Painting", "Carpentry", "Flooring", "False Ceiling", "Aluminium & Glass", "Waterproofing", "Interior", "Other"] },
      projectRef,
      { key: "contract_value", label: "Contract ₹", type: "number" },
      { key: "assigned_projects", label: "Assigned Projects", type: "text", wide: true },
      { key: "paid_amount", label: "Paid ₹", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["Active", "Inactive", "Blacklisted"] },
      { key: "address", label: "Address", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "Contractor" },
      { key: "service_category", label: "Service" }, { key: "project_name", label: "Project" },
      { key: "phone", label: "Phone" }, { key: "contract_value", label: "Contract", fmt: "inr" },
      { key: "status", label: "Status", fmt: "status" },
    ],
    fileLabel: "Files",
  },
  {
    id: "daily-progress", label: "Progress", hi: "दैनिक प्रगति", group: "OPERATIONS", entity: "daily_progress",
    singular: "Progress", desc: "",
    statuses: ["Submitted", "Reviewed"],
    fields: [
      projectRef,
      { key: "report_date", label: "Date", type: "date" },
      { key: "submitted_by", label: "Submitted By", type: "text" },
      { key: "work_completed", label: "Work Done", type: "textarea", required: true, wide: true },
      { key: "work_in_progress", label: "In Progress", type: "textarea", wide: true },
      { key: "labour_present", label: "Labour Present", type: "number" },
      { key: "materials_used", label: "Materials Used", type: "textarea", wide: true },
      { key: "work_pct", label: "Work %", type: "number" },
      { key: "issues", label: "Issues", type: "textarea", wide: true },
      { key: "next_day_plan", label: "Tomorrow", type: "textarea", wide: true },
      { key: "status", label: "Status", type: "select", options: ["Submitted", "Reviewed"] },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "project_name", label: "Project" },
      { key: "report_date", label: "Date", fmt: "date" }, { key: "title", label: "Work" },
      { key: "labour_present", label: "Labour", fmt: "num" },
      { key: "work_pct", label: "Work %", fmt: "pct" },
      { key: "status", label: "Status", fmt: "status" },
    ],
    fileLabel: "Photos",
  },
  {
    id: "drawings", label: "Drawings", hi: "ड्राइंग", group: "OPERATIONS", entity: "drawing",
    singular: "Drawing", desc: "",
    statuses: ["Draft", "Under Review", "Approved", "Issued", "Revised", "Rejected", "Superseded"],
    fields: [
      { key: "title", label: "Drawing", type: "text", required: true, wide: true },
      projectRef,
      { key: "site_name", label: "Site", type: "text" },
      { key: "site_visit_id", label: "Site Visit", type: "ref", ref: "site_visit", nameKey: "site_visit_code" },
      { key: "drawing_number", label: "Sheet No.", type: "text" },
      { key: "category", label: "Category", type: "select", options: ["Architectural", "Structural", "Electrical", "Plumbing", "Interior", "Other"] },
      { key: "drawing_type", label: "Type", type: "select", options: ["Floor Plan", "Elevation", "Section", "Structural", "Electrical", "Plumbing", "Interior", "2D Drawing", "3D Render", "Site Plan", "Detail Drawing", "Other"] },
      { key: "version", label: "Revision", type: "text" },
      { key: "date", label: "Date", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Draft", "Under Review", "Approved", "Issued", "Revised", "Rejected", "Superseded"] },
      { key: "prepared_by", label: "Prepared By", type: "text" },
      { key: "revision_notes", label: "Notes", type: "textarea", wide: true },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "Drawing" },
      { key: "drawing_number", label: "Sheet" }, { key: "category", label: "Category" },
      { key: "project_name", label: "Project" }, { key: "site_name", label: "Site" },
      { key: "version", label: "Revision" }, { key: "status", label: "Status", fmt: "status" },
    ],
    fileLabel: "Drawing File",
  },
];

// Secondary entities (tabs inside modules / project detail / settings).
export const SECONDARY: Record<string, ModuleDef> = {
  // Client records live in the database for billing/linking only — there is
  // no Clients tab. Client details are seen/edited inside each Project.
  client: {
    id: "client-details", label: "Client", hi: "ग्राहक विवरण", group: "", entity: "client",
    singular: "Client", desc: "",
    statuses: ["Active", "Inactive"],
    fields: [
      { key: "name", label: "Name", type: "text", required: true },
      { key: "contact_person", label: "Contact Person", type: "text" },
      { key: "phone", label: "Mobile", type: "text" },
      { key: "email", label: "Email", type: "text" },
      { key: "company_name", label: "Company", type: "text" },
      { key: "gstin", label: "GSTIN", type: "text" },
      { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
      { key: "address", label: "Address", type: "textarea", wide: true },
      { key: "notes", label: "Notes", type: "textarea", wide: true },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "Client" },
      { key: "phone", label: "Mobile" }, { key: "email", label: "Email" },
      { key: "projects_count", label: "Projects", fmt: "num" },
      { key: "outstanding", label: "Outstanding", fmt: "inr" },
      { key: "status", label: "Status", fmt: "status" },
    ],
    fileLabel: "Files",
  
  },
  payment_schedule: {
    id: "payment-schedule", label: "Schedule", hi: "भुगतान अनुसूची", group: "",
    entity: "payment_schedule", singular: "Schedule", desc: "",
    statuses: ["Pending", "Partially Paid", "Received", "Overdue"],
    fields: [
      { key: "description", label: "Description", type: "text", required: true, wide: true },
      projectRef, clientRef,
      { key: "invoice_id", label: "Invoice", type: "ref", ref: "invoice", nameKey: "invoice_code" },
      { key: "quotation_id", label: "Quotation", type: "ref", ref: "quotation", nameKey: "quotation_code" },
      { key: "due_amount", label: "Due ₹", type: "number", required: true },
      { key: "due_date", label: "Due Date", type: "date" },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "title", label: "Description" }, { key: "client_name", label: "Client" },
      { key: "project_name", label: "Project" }, { key: "due_date", label: "Due Date", fmt: "date" },
      { key: "due_amount", label: "Due Amount", fmt: "inr" },
      { key: "received_amount", label: "Received", fmt: "inr" },
      { key: "remaining_amount", label: "Remaining", fmt: "inr" },
      { key: "schedule_status", label: "Status", fmt: "status" },
    ],
  },
  document: {
    id: "documents", label: "Documents", hi: "दस्तावेज़", group: "", entity: "document", singular: "Document",
    desc: "", statuses: ["Active", "Archived"],
    fields: [
      { key: "title", label: "Document", type: "text", required: true, wide: true },
      projectRef,
      { key: "doc_type", label: "Type", type: "select", options: ["Agreement", "Approval", "Drawing", "Bill / Invoice", "Photo", "ID Proof", "Certificate", "Report", "Other"] },
      { key: "date", label: "Date", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Active", "Archived"] },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "Document" },
      { key: "doc_type", label: "Type" }, { key: "project_name", label: "Project" },
      { key: "date", label: "Date", fmt: "date" }, { key: "status", label: "Status", fmt: "status" },
    ],
    fileLabel: "File",
  },
  task_comment: {
    id: "comments", label: "Task Comments", hi: "टिप्पणी", group: "", entity: "task_comment", singular: "Comment",
    desc: "", statuses: [],
    fields: [
      { key: "comment", label: "Comment", type: "textarea", required: true, wide: true },
      { key: "author", label: "Author", type: "text" },
    ],
    cols: [{ key: "title", label: "Comment" }, { key: "author", label: "Author" }],
  },
  notification: {
    id: "notifications-list", label: "Notifications", hi: "सूचनाएँ", group: "", entity: "notification", singular: "Notification",
    desc: "", statuses: ["Unread", "Read"],
    fields: [
      { key: "title", label: "Title", type: "text", required: true, wide: true },
      { key: "message", label: "Message", type: "textarea", wide: true },
      { key: "type", label: "Type", type: "select", options: ["general", "project", "task", "payment", "invoice", "visit", "drawing", "progress"] },
      { key: "date", label: "Date", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Unread", "Read"] },
    ],
    cols: [
      { key: "title", label: "Notification" }, { key: "type", label: "Type" },
      { key: "date", label: "Date", fmt: "date" }, { key: "status", label: "Status", fmt: "status" },
    ],
  },
  user: {
    id: "users", label: "Users", hi: "उपयोगकर्ता", group: "", entity: "user", singular: "User",
    desc: "", statuses: ["Active", "Inactive"],
    fields: [
      { key: "name", label: "Name", type: "text", required: true },
      { key: "email", label: "Email", type: "text" },
      { key: "phone", label: "Phone", type: "text" },
      { key: "role", label: "Role", type: "select", options: ["Super Admin", "Admin", "Project Manager", "Architect", "Accountant", "Site Engineer", "Employee", "Viewer"] },
      { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
    cols: [
      { key: "code", label: "ID" }, { key: "title", label: "User" },
      { key: "email", label: "Email" }, { key: "role", label: "Role", fmt: "status" },
      { key: "status", label: "Status", fmt: "status" },
    ],
  },
};

export const ALL_DEFS: Record<string, ModuleDef> = {};
for (const m of MODULES) ALL_DEFS[m.entity] = m;
for (const [k, v] of Object.entries(SECONDARY)) ALL_DEFS[k] = v;

export const NAV: { group: string; hi: string; items: { id: string; label: string; hi: string }[] }[] = [
  { group: "STUDIO", hi: "स्टूडियो", items: [
    { id: "dashboard", label: "Studio", hi: "स्टूडियो" },
    { id: "projects", label: "Projects", hi: "परियोजनाएँ" },
    { id: "drawings", label: "Drawings", hi: "ड्राइंग" },
    { id: "tasks", label: "Tasks", hi: "कार्य" },
  ]},
  { group: "SITE", hi: "साइट", items: [
    { id: "site-visits", label: "Site Visits", hi: "साइट विज़िट" },
    { id: "daily-progress", label: "Progress", hi: "दैनिक प्रगति" },
    { id: "contractors", label: "Contractors", hi: "ठेकेदार" },
  ]},
  { group: "FINANCE", hi: "वित्त", items: [
    { id: "quotations", label: "Quotations", hi: "कोटेशन" },
    { id: "invoices", label: "Invoices", hi: "चालान" },
    { id: "payments", label: "Payments", hi: "भुगतान" },
    { id: "expenses", label: "Expenses", hi: "खर्च" },
  ]},
  { group: "INSIGHTS", hi: "जानकारी", items: [
    { id: "reports", label: "Reports", hi: "रिपोर्ट" },
    { id: "assistant", label: "Assistant", hi: "व्यवसाय सहायक" },
    { id: "notifications", label: "Notifications", hi: "सूचनाएँ" },
  ]},
  { group: "SYSTEM", hi: "सिस्टम", items: [
    { id: "settings", label: "Settings", hi: "सेटिंग्स" },
  ]},
];

export const ROLES = ["Super Admin", "Admin", "Project Manager", "Architect", "Accountant", "Site Engineer", "Employee", "Viewer"];
