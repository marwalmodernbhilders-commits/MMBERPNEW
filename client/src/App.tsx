import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
LayoutDashboard, FolderKanban, IndianRupee, Receipt, FileText, FileCheck2,
CheckSquare, MapPin, Package, Building2,
ClipboardList, DraftingCompass, BarChart3, Sparkles, Bell, Settings as SettingsIcon,
Search, Plus, Menu, X, Eye, Pencil, Trash2, ChevronLeft, ChevronRight,
Download, Upload, Printer, ArrowLeft, CalendarDays, KanbanSquare, List,
AlertTriangle, CheckCircle2, Clock, Wallet, TrendingUp, FileDown, RefreshCw,
ShieldCheck, Database, Globe, ChevronDown, Paperclip, MessageSquare,
} from "lucide-react";
import {
BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
Legend, CartesianGrid,
} from "recharts";
import { PdfViewer } from "./pdf-viewer";
import { api, fileToBase64 } from "./api";
import {
ALL_DEFS, MODULES, NAV, ROLES, SECONDARY, STAGES, UNITS, stageOf, areaEquivs, areaEquivsText,
areaToSqft, bighaSqft, fmtArea, fmtDate, inr, num, projectAreaText, str,
type Data, type FileMeta, type ModuleDef, type Perm, type Rec,
} from "./config";
import { downloadBillPdf, downloadCsv, downloadPdf, downloadText, type BillPdfModel, type BillPdfTotal } from "./pdf";
import { PrintPreview, amountInWords, isPrintable } from "./print";

const ICONS: Record<string, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard, projects: FolderKanban, payments: IndianRupee,
  expenses: Receipt, invoices: FileText, quotations: FileCheck2, tasks: CheckSquare,
  "site-visits": MapPin, contractors: Building2,
  "daily-progress": ClipboardList, drawings: DraftingCompass, reports: BarChart3,
  assistant: Sparkles, notifications: Bell, settings: SettingsIcon,
};
const HI: Record<string, string> = {
  Add: "à¤œà¥‹à¤¡à¤¼à¥‡à¤‚", Search: "à¤–à¥‹à¤œà¥‡à¤‚", Save: "à¤¸à¤¹à¥‡à¤œà¥‡à¤‚", Cancel: "à¤°à¤¦à¥à¤¦ à¤•à¤°à¥‡à¤‚",
  Delete: "à¤¹à¤Ÿà¤¾à¤à¤", Edit: "à¤¬à¤¦à¤²à¥‡à¤‚", View: "à¤¦à¥‡à¤–à¥‡à¤‚", Print: "à¤ªà¥à¤°à¤¿à¤‚à¤Ÿ", "Global search": "à¤–à¥‹à¤œà¥‡à¤‚ (Ctrl+K)",
  "New Project": "à¤¨à¤¯à¤¾ à¤ªà¥à¤°à¥‹à¤œà¥‡à¤•à¥à¤Ÿ", "Studio Board": "à¤¸à¥à¤Ÿà¥‚à¤¡à¤¿à¤¯à¥‹ à¤¬à¥‹à¤°à¥à¤¡", "Open Sheet": "à¤¶à¥€à¤Ÿ à¤–à¥‹à¤²à¥‡à¤‚",
  Duplicate: "à¤•à¥‰à¤ªà¥€", Retry: "à¤«à¤¿à¤° à¤•à¥‹à¤¶à¤¿à¤¶", "Load failed": "à¤²à¥‹à¤¡ à¤¨à¤¹à¥€à¤‚ à¤¹à¥à¤†",
};
type Lang = "en" | "hi";
const t = (lang: Lang, s: string) => (lang === "hi" ? HI[s] ?? s : s);

export type DbStats = {
  totalRecords: number; deletedRecords: number; totalFiles: number;
  activityTotal: number; settingsRows: number; orphanLinks: number;
  byEntity: Record<string, number>;
};
export type Ctx = {
  records: Rec[]; files: FileMeta[]; settings: Data; roles: Record<string, Perm>;
  stats?: DbStats;
  activity: { id: number; entity: string; recordId: number | null; action: string; title: string; actorRole: string; createdAt: number }[];
  perm: Perm; role: string; lang: Lang; today: string;
  by: (entity: string) => Rec[];
  openForm: (def: ModuleDef, record?: Rec | null, prefill?: Data) => void;
  createRecord: (def: ModuleDef, data: Data, file?: File | null) => Promise<Rec>;
  openView: (def: ModuleDef, record: Rec) => void;
  openPrint: (def: ModuleDef, record: Rec) => void;
  uploadLogo: (file: File) => Promise<void>;
  askDelete: (def: ModuleDef, record: Rec) => void;
  openRecord: (rec: Rec) => void;
  duplicateRecord: (def: ModuleDef, rec: Rec) => Promise<void>;
  updateRecord: (def: ModuleDef, rec: Rec, data: Data) => Promise<boolean>;
  openProject: (id: number) => void;
  navigate: (page: string) => void;
  toast: (msg: string, ok?: boolean) => void;
  refresh: () => void;
};

function statusStyle(s: string): React.CSSProperties {
  const green = ["PAN", "Active", "Paid", "Received", "Completed", "Approved", "Accepted", "Present", "In Stock", "Read", "Reviewed", "Issued", "Handover", "Site"];
  const red = ["Overdue", "Cancelled", "Rejected", "Absent", "Out of Stock", "Blacklisted", "Urgent", "Terminated"];
  const amber = ["Basic", "Concept", "Design", "Drawings", "Approval", "Revised", "Pending", "Partially Paid", "On Hold", "Under Review", "Scheduled", "Half Day", "Unread", "High", "Draft", "Sent", "Upcoming", "Ordered", "Partially Received", "Submitted", "Rescheduled", "On Leave"];
  if (green.includes(s)) return { background: "var(--green-soft)", color: "var(--green)" };
  if (red.includes(s)) return { background: "var(--red-soft)", color: "var(--red)" };
  if (amber.includes(s)) return { background: "var(--amber-soft)", color: "var(--amber)" };
  return { background: "var(--blue-soft)", color: "var(--accent)" };
}
export const Chip = ({ s }: { s: string }) =>
  s ? <span className="chip" style={statusStyle(s)}>{s}</span> : <span className="text-[var(--dim)]">â€”</span>;


/* ---- Architecture studio pieces: elevation line art, stage pipeline ---- */
export function ElevationArt({ seed = 0, className = "" }: { seed?: number; className?: string }) {
  const v = Math.abs(seed) % 3;
  return (
    <svg viewBox="0 0 320 120" className={className} aria-hidden="true" focusable="false"
      preserveAspectRatio="xMidYMax meet">
      <g fill="none" stroke="#1d6fb8" strokeWidth="1.4">
        <line x1="6" y1="108" x2="314" y2="108" stroke="#12263f" strokeWidth="1.8" />
        {v === 0 && (<>
          <path d="M52 108 V58 L118 30 L184 58 V108" />
          <path d="M40 62 L118 26 L196 62" />
          <rect x="100" y="76" width="34" height="32" />
          <rect x="66" y="68" width="22" height="22" /><line x1="77" y1="68" x2="77" y2="90" />
          <rect x="148" y="68" width="22" height="22" /><line x1="148" y1="79" x2="170" y2="79" />
          <path d="M208 108 V74 h56 v34" /><path d="M200 74 h72" />
          <rect x="222" y="84" width="26" height="24" />
          <circle cx="272" cy="38" r="13" stroke="#9db8d2" />
        </>)}
        {v === 1 && (<>
          <path d="M64 108 V34 h96 v74" /><path d="M56 34 h112" />
          <path d="M160 108 V58 h72 v50" /><path d="M152 58 h88" />
          {[46, 62, 78].map((y) => <line key={y} x1="64" y1={y} x2="160" y2={y} stroke="#9db8d2" strokeWidth="1" />)}
          {[84, 112, 140].map((x) => <line key={x} x1={x} y1="34" x2={x} y2="108" stroke="#9db8d2" strokeWidth="1" />)}
          <rect x="182" y="72" width="30" height="36" />
          <path d="M252 108 v-26 M240 108 a12 14 0 1 1 24 0" stroke="#137a5c" />
        </>)}
        {v === 2 && (<>
          <path d="M40 108 V70 h70 V44 h84 v64" />
          <path d="M32 70 h86 M102 44 h100" />
          <rect x="56" y="82" width="36" height="26" />
          <rect x="126" y="58" width="24" height="24" /><rect x="160" y="58" width="24" height="24" />
          <path d="M220 108 V82 l34-16 v42" /><path d="M214 84 l46-22" />
          <line x1="40" y1="118" x2="254" y2="118" stroke="#9db8d2" strokeWidth="1" />
        </>)}
        <g stroke="#9db8d2" strokeWidth="1">
          <line x1="16" y1="108" x2="16" y2="24" strokeDasharray="3 4" />
          <line x1="10" y1="24" x2="22" y2="24" /><line x1="10" y1="108" x2="22" y2="108" />
        </g>
      </g>
    </svg>
  );
}

export function StageTracker(props: {
  ctx: Ctx; project: Rec; compact?: boolean;
}) {
  const { ctx, project: p } = props;
  const stage = stageOf(p.data, p.status);
  const idx = STAGES.indexOf(stage);
  const setStage = async (st: string) => {
    if (!ctx.perm.edit || st === stage) return;
    await ctx.updateRecord(ALL_DEFS.project!, p, { ...p.data, stage: st });
  };
  return (
    <div className="stage-rail" role="group" aria-label={`Stage: ${stage}`}>
      <span className="stage-rail-fill" style={{ width: `${(idx / (STAGES.length - 1)) * 83.34}%` }} />
      <div className="stage-track">
        {STAGES.map((st, i) => (
          <button key={st} type="button" disabled={!ctx.perm.edit}
            aria-label={`Set stage ${st}`} aria-current={i === idx ? "step" : undefined}
            title={ctx.perm.edit ? st : undefined}
            className={`stage-step ${i < idx ? "done" : i === idx ? "now" : ""}`}
            onClick={() => setStage(st)}>
            <span className="stage-dot" />
            <span className="truncate w-full text-center">{props.compact && st === "Drawings" ? "Dwgs" : st}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function SheetHead(props: { no: string; title: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="sheet-no">{props.no}</div>
        <h1 className="font-display font-extrabold text-[28px] sm:text-[32px] leading-[1.08] mt-1.5">{props.title}</h1>
      </div>
      {props.right}
    </div>
  );
}

export function ProjectSheetCard({ ctx, p }: { ctx: Ctx; p: Rec }) {
  const received = ctx.by("payment").filter((x) => x.projectId === p.id && x.status === "Received")
    .reduce((s, x) => s + x.amount, 0);
  const dwgs = ctx.by("drawing").filter((x) => x.projectId === p.id).length;
  const pct = num(p.data.progress_pct);
  const balance = Math.max(0, num(p.data.project_value) - received);
  const stage = stageOf(p.data, p.status);
  return (
    <article className="card project-card overflow-hidden flex flex-col">
      <button className="sheet-band block w-full text-left px-4 pt-3 pb-0"
        aria-label={`Open ${p.title}`} onClick={() => ctx.openProject(p.id)}>
        <span className="flex items-center justify-between gap-2">
          <span className="sheet-no">{p.code}{str(p.data.category) ? ` Â· ${str(p.data.category)}` : ""}</span>
          <span className="flex gap-1.5"><Chip s={stage} /><Chip s={p.status} /></span>
        </span>
        <ElevationArt seed={p.id} className="w-full h-[104px] mt-1" />
      </button>
      <div className="p-4 pt-3 flex flex-col gap-2.5 flex-1">
        <div>
          <button className="font-display font-bold text-[18px] leading-snug text-left hover:underline"
            onClick={() => ctx.openProject(p.id)}>{p.title}</button>
          <div className="text-[13px] text-[var(--dim)] mt-0.5">
            <span className="font-semibold text-[var(--text)]">{str(p.data.client_name) || "â€”"}</span>
            {str(p.data.location) ? ` Â· ${str(p.data.location)}` : ""}
          </div>
          <div className="mono text-[12px] mt-1" style={{ color: "#4a6b8a" }}>
            {projectAreaText(p.data, bighaSqft(ctx.settings)) || "â€”"}
            {dwgs ? ` Â· DWG ${dwgs}` : ""}
            {str(p.data.expected_completion) ? ` Â· ${fmtDate(str(p.data.expected_completion))}` : ""}
          </div>
        </div>
        <StageTracker ctx={ctx} project={p} compact />
        <div className="flex items-center gap-2">
          <div className="progress-track flex-1" role="progressbar" aria-valuenow={pct}
            aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
            <div className="progress-fill" style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <span className="mono text-xs">{pct}%</span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-[13px] border-t border-[var(--border)] pt-2.5 mt-auto">
          <span className="text-[var(--dim)]">Value<br /><b className="tnum text-[var(--text)]">{inr(num(p.data.project_value))}</b></span>
          <span className="text-[var(--dim)]">Received<br /><b className="tnum" style={{ color: "var(--green)" }}>{inr(received)}</b></span>
          <span className="text-[var(--dim)]">Due<br /><b className="tnum" style={{ color: balance > 0 ? "var(--red)" : "var(--green)" }}>{inr(balance)}</b></span>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-primary btn-sm flex-1" onClick={() => ctx.openProject(p.id)}>Open Sheet</button>
          <button className="icon-btn" aria-label={`View ${p.title}`}
            onClick={() => ctx.openView(ALL_DEFS.project!, p)}><Eye size={16} /></button>
          {ctx.perm.edit && <button className="icon-btn" aria-label={`Edit ${p.title}`}
            onClick={() => ctx.openForm(ALL_DEFS.project!, p)}><Pencil size={16} /></button>}
          {ctx.perm.delete && <button className="icon-btn" aria-label={`Delete ${p.title}`}
            onClick={() => ctx.askDelete(ALL_DEFS.project!, p)}><Trash2 size={16} /></button>}
        </div>
      </div>
    </article>
  );
}

/* Totals semantics â€” one definition everywhere (dashboard, lists, reports):
   Draft/Cancelled invoices are not billing/outstanding; Rejected expenses
   and Cancelled site visits never count; only Received payments count. */
export const isBillableInvoice = (r: Rec) =>
  ["Sent", "Partially Paid", "Paid", "Overdue"].includes(r.status);
export const countsInTotals = (r: Rec): boolean => {
  switch (r.entity) {
    case "invoice": return isBillableInvoice(r);
    case "quotation": return !["Rejected", "Expired"].includes(r.status);
    case "payment": return r.status === "Received";
    case "expense": return r.status !== "Rejected";
    case "site_visit": return r.status !== "Cancelled";
    default: return true;
  }
};
const NO_MONEY_TOTAL = new Set(["task", "daily_progress", "drawing", "document",
  "user", "notification", "task_comment", "client"]);

function cellVal(rec: Rec, key: string): unknown {
  if (key === "code") return rec.code;
  if (key === "title") return rec.title;
  if (key === "status") return rec.status;
  if (key === "amount") return rec.amount;
  if (key === "date") return rec.date;
  return rec.data[key];
}
function renderCell(rec: Rec, col: { key: string; fmt?: string }, bigha = 27225): ReactNode {
  if (col.fmt === "area") {
    const txt = projectAreaText(rec.data, bigha);
    return txt ? <span className="tnum font-medium">{txt}</span>
      : <span className="text-[var(--dim)]">â€”</span>;
  }
  const v = cellVal(rec, col.key);
  if (col.fmt === "status") return <Chip s={str(v)} />;
  if (col.fmt === "inr") return <span className="tnum font-semibold">{inr(num(v))}</span>;
  if (col.fmt === "date") return fmtDate(str(v));
  if (col.fmt === "pct") return `${num(v)}%`;
  if (col.fmt === "num") return <span className="tnum">{num(v).toLocaleString("en-IN")}</span>;
  const s = str(v);
  return s ? <span className={col.key === "title" || col.key === "code" ? "font-medium" : ""}>{s}</span>
    : <span className="text-[var(--dim)]">â€”</span>;
}

/* ---------------- Generic list with search/filter/sort/pagination + CRUD ---------------- */
export function ListView(props: {
  ctx: Ctx; def: ModuleDef; records: Rec[]; prefill?: Data;
  hideProjectFilter?: boolean; compact?: boolean;
}) {
  const { ctx, def } = props;
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [projectId, setProjectId] = useState("");
  const [sort, setSort] = useState<"new" | "old" | "amount" | "title">("new");
  const [page, setPage] = useState(1);
  const PER = 12;
  const projects = ctx.by("project");
  const filtered = useMemo(() => {
    let rows = props.records.filter((r) => {
      if (status && r.status !== status) return false;
      if (projectId && r.projectId !== Number(projectId)) return false;
      if (q && !`${r.code} ${r.title} ${r.status} ${JSON.stringify(r.data)}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
    rows = [...rows].sort((a, b) =>
      sort === "old" ? a.id - b.id : sort === "amount" ? b.amount - a.amount
        : sort === "title" ? a.title.localeCompare(b.title) : b.id - a.id);
    return rows;
  }, [props.records, q, status, projectId, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PER));
  const cur = Math.min(page, pages);
  const pageRows = filtered.slice((cur - 1) * PER, cur * PER);
  const totalAmount = NO_MONEY_TOTAL.has(def.entity) ? 0
    : filtered.filter(countsInTotals).reduce((s, r) => s + r.amount, 0);
  const [billChooser, setBillChooser] = useState(false);
  const isBill = def.entity === "invoice" || def.entity === "quotation";
  const openAdd = () => {
    if (isBill) setBillChooser(true);
    else ctx.openForm(def, null, props.prefill);
  };
  const addBtn = ctx.perm.create ? (
    <button className="btn btn-brass" onClick={openAdd}>
      <Plus size={17} /> {t(ctx.lang, "Add")} {def.singular}
    </button>
  ) : null;

  return (
    <div>
      <div className="toolbar-card flex flex-wrap items-center gap-2 mb-3">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label={`Search ${def.label}`} className="inp pl-9" placeholder="Search"
            value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        {def.statuses.length > 0 && (
          <select aria-label="Filter by status" className="inp" style={{ width: "auto" }} value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Status</option>
            {def.statuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
        {!props.hideProjectFilter && projects.length > 0 && def.entity !== "project" && (
          <select aria-label="Filter by project" className="inp" style={{ width: "auto", maxWidth: 220 }} value={projectId}
            onChange={(e) => { setProjectId(e.target.value); setPage(1); }}>
            <option value="">Project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        )}
        <select aria-label="Sort records" className="inp" style={{ width: "auto" }} value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="new">Newest</option>
          <option value="old">Oldest</option>
          <option value="amount">Amount</option>
          <option value="title">Name</option>
        </select>
        {addBtn}
      </div>

      <div className="text-[13px] text-[var(--dim)] mb-2">
        {filtered.length}
        {totalAmount !== 0 && <> Â· Total <span className="tnum font-semibold text-[var(--text)]">{inr(totalAmount)}</span></>}

      </div>

      {filtered.length === 0 ? (
        <div className="empty-state p-8 text-center">
          <ElevationArt seed={def.entity.length} className="w-[220px] max-w-full h-[82px] mx-auto mb-2" />
          <div className="font-display font-bold text-lg mb-3">No {def.label.toLowerCase()}</div>
          {addBtn}
        </div>
      ) : (
        <>
          <div className="card overflow-hidden hidden md:block">
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full" style={{ minWidth: 720 }}>
                <thead><tr>
                  {def.cols.map((c) => <th key={c.key}>{c.label}</th>)}
                  <th />
                </tr></thead>
                <tbody>
                  {pageRows.map((r) => (
                    <tr key={r.id} className="hover:bg-[#fbfcfd]">
                      {def.cols.map((c) => <td key={c.key}>{renderCell(r, c, bighaSqft(ctx.settings))}</td>)}
                      <td>
                        <div className="flex gap-1.5 justify-end">
                          <button className="btn btn-ghost btn-sm" aria-label={`View ${r.title}`} title="View"
                            onClick={() => ctx.openView(def, r)}><Eye size={15} /> {t(ctx.lang, "View")}</button>
                          {isPrintable(def.entity) && ctx.perm.export && (
                            <button className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} aria-label={`Print ${r.code}`}
                              title={def.entity === "payment" ? "Print receipt" : `Print ${def.singular.toLowerCase()}`}
                              onClick={() => ctx.openPrint(def, r)}>
                              <Printer size={15} /> {t(ctx.lang, "Print")}</button>
                          )}
                          {ctx.perm.edit && (
                            <button className="btn btn-ghost btn-sm" aria-label={`Edit ${r.title}`} title="Edit"
                              onClick={() => ctx.openForm(def, r)}><Pencil size={15} /> {t(ctx.lang, "Edit")}</button>
                          )}
                          {def.entity === "quotation" && ctx.perm.create && (
                            <button className="btn btn-ghost btn-sm" aria-label={`Duplicate ${r.code}`} title="Duplicate"
                              onClick={() => ctx.duplicateRecord(def, r)}>Duplicate</button>
                          )}
                          {ctx.perm.delete && (
                            <button className="btn btn-ghost btn-sm" aria-label={`Delete ${r.title}`} title="Delete"
                              style={{ color: "var(--red)" }}
                              onClick={() => ctx.askDelete(def, r)}><Trash2 size={15} /> {t(ctx.lang, "Delete")}</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="grid gap-2.5 md:hidden">
            {pageRows.map((r) => (
              <div key={r.id} className="card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{r.title || def.singular}</div>
                    <div className="text-xs text-[var(--dim)]">{r.code}{r.date ? ` Â· ${fmtDate(r.date)}` : ""}</div>
                  </div>
                  <Chip s={r.status} />
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 text-[13px]">
                  {def.cols.filter((c) => !["code", "title", "status"].includes(c.key)).slice(0, 4).map((c) => (
                    <div key={c.key} className="flex justify-between gap-2">
                      <span className="text-[var(--dim)]">{c.label}</span>
                      <span className="text-right truncate">{renderCell(r, c, bighaSqft(ctx.settings))}</span>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 mt-3">
                  <button className="btn btn-ghost btn-sm flex-1" onClick={() => ctx.openView(def, r)}>
                    <Eye size={15} /> {t(ctx.lang, "View")}</button>
                  {isPrintable(def.entity) && ctx.perm.export && (
                    <button className="btn btn-ghost btn-sm flex-1" style={{ minHeight: 44 }} aria-label={`Print ${r.code}`}
                      onClick={() => ctx.openPrint(def, r)}>
                      <Printer size={15} /> {t(ctx.lang, "Print")}</button>
                  )}
                  {ctx.perm.edit && (
                    <button className="btn btn-ghost btn-sm flex-1" onClick={() => ctx.openForm(def, r)}>
                      <Pencil size={15} /> {t(ctx.lang, "Edit")}</button>
                  )}
                  {ctx.perm.delete && (
                    <button className="btn btn-ghost btn-sm" aria-label={`Delete ${r.title}`}
                      onClick={() => ctx.askDelete(def, r)}><Trash2 size={15} /></button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 mt-4">
              <button className="icon-btn" aria-label="Previous page" disabled={cur <= 1}
                onClick={() => setPage(cur - 1)}><ChevronLeft size={17} /></button>
              <span className="text-sm text-[var(--dim)]">Page {cur} of {pages}</span>
              <button className="icon-btn" aria-label="Next page" disabled={cur >= pages}
                onClick={() => setPage(cur + 1)}><ChevronRight size={17} /></button>
            </div>
          )}
        </>
      )}
      {billChooser && (
        <Modal title={def.entity === "invoice" ? "New Invoice" : "New Quotation"}
          onClose={() => setBillChooser(false)}>
          <div className="grid sm:grid-cols-2 gap-3">
            <button className="rounded-xl p-5 text-left border hover:bg-[#f2f7fd] transition-colors"
              style={{ borderColor: "#b9d2ea", background: "#f7fbff" }}
              aria-label={def.entity === "invoice" ? "Basic Bill â€“ Without PAN" : "Basic Quotation â€“ Without PAN"}
              onClick={() => {
                setBillChooser(false);
                ctx.openForm(def, null, { ...(props.prefill ?? {}), bill_type: "Basic" });
              }}>
              <div className="font-display font-bold text-lg" style={{ color: "#14263f" }}>
                {def.entity === "invoice" ? "Basic Bill" : "Basic Quotation"}
              </div>
              <div className="text-sm mt-1" style={{ color: "#16324f" }}>Without PAN</div>
              <div className="text-xs mt-2 opacity-70">
                {def.entity === "invoice" ? "INV-B" : "QT-B"} numbering
              </div>
            </button>
            <button className="rounded-xl p-5 text-left border hover:bg-[#f2f7fd] transition-colors"
              style={{ borderColor: "#b9d2ea", background: "#eef5fc" }}
              aria-label={def.entity === "invoice" ? "PAN Bill â€“ With PAN" : "PAN Quotation â€“ With PAN"}
              onClick={() => {
                setBillChooser(false);
                ctx.openForm(def, null, { ...(props.prefill ?? {}), bill_type: "PAN" });
              }}>
              <div className="font-display font-bold text-lg" style={{ color: "#14263f" }}>
                {def.entity === "invoice" ? "PAN Bill" : "PAN Quotation"}
              </div>
              <div className="text-sm mt-1" style={{ color: "#16324f" }}>With PAN</div>
              <div className="text-xs mt-2 opacity-70">
                {def.entity === "invoice" ? "INV-P" : "QT-P"} numbering
              </div>
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function Modal(props: { title: string; sub?: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={props.title}
      onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div className="modal-panel" style={{ maxWidth: props.wide ? 880 : 640 }}>
        <div className="sticky top-0 bg-white z-10 flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--border)]">
          <div>
            <div className="font-display font-bold text-[17px] leading-tight">{props.title}</div>
            {props.sub && <div className="text-[13px] text-[var(--dim)] mt-0.5">{props.sub}</div>}
          </div>
          <button className="icon-btn" aria-label="Close dialog" onClick={props.onClose}><X size={18} /></button>
        </div>
        <div className="px-5 py-4 pb-safe">{props.children}</div>
      </div>
    </div>
  );
}

/* ---------------- Create / Edit form (config-driven, auto calculations) ---------------- */
type Item = Data;
function calcItems(data: Data, bigha = 27225) {
  const items = (Array.isArray(data.items) ? data.items : []) as Item[];
  const gstApplicable = data.gst_applicable !== false;
  const headerGst = gstApplicable ? num(data.gst_pct) : 0;
  let subtotal = 0;
  const lines: Data[] = items.map((it) => {
    const qty = num(it.qty); const rate = num(it.rate); const unit = str(it.unit || "Nos");
    const amount = Math.round(qty * rate * 100) / 100;
    subtotal += amount;
    const sqft = areaToSqft(qty, unit, bigha);
    return { ...it, amount, sqft_equiv: sqft };
  });
  const discount = num(data.discount_pct) > 0 ? subtotal * num(data.discount_pct) / 100 : num(data.discount_amount);
  const taxable = subtotal - discount;
  let gst = 0;
  for (const it of lines) {
    const pct = headerGst;
    gst += (subtotal > 0 ? (num(it.amount) / subtotal) * taxable : 0) * pct / 100;
  }
  gst = gstApplicable ? gst : 0;
  const otherCharges = 0;
  const isIgst = false;
  const cgst = isIgst ? 0 : gst / 2;
  const sgst = isIgst ? 0 : gst - cgst;
  const igst = isIgst ? gst : 0;
  return { lines, subtotal, discount, taxable, gst, cgst, sgst, igst, isIgst,
    otherCharges, gstApplicable, grand: taxable + gst + otherCharges };
}

export function FormModal(props: {
  ctx: Ctx; def: ModuleDef; record: Rec | null; prefill?: Data;
  onClose: () => void;
  onSave: (data: Data, file: File | null) => Promise<void>;
}) {
  const { ctx, def } = props;
  const [form, setForm] = useState<Data>(() => {
    const base: Data = { ...(props.record?.data ?? {}), ...(props.prefill ?? {}) };
    if ((def.entity === "invoice" || def.entity === "quotation")
      && base.gst_applicable === undefined) base.gst_applicable = true;
    if ((def.entity === "invoice" || def.entity === "quotation") && !base.bill_type)
      base.bill_type = "Basic";
    if (def.entity === "site_visit" && !base.charge_method) base.charge_method = "Fixed Amount";
    if (def.entity === "site_visit" && !Array.isArray(base.other_expenses))
      base.other_expenses = [];
    if (!props.record) {
      const statusField = def.fields.find((f) => f.key === "status");
      if (statusField?.options?.length && !base.status) base.status = statusField.options[0];
      for (const f of def.fields) {
        if (f.type === "date" && !base[f.key] && ["date", "issue_date", "report_date", "visit_date"].includes(f.key))
          base[f.key] = ctx.today;
        if (f.key === "gst_pct" && base[f.key] === undefined) base[f.key] = num(ctx.settings.default_gst_pct) || 18;
        if (f.key === "terms" && !base[f.key])
          base[f.key] = def.entity === "invoice" ? str(ctx.settings.invoice_terms)
            : def.entity === "quotation" ? str(ctx.settings.quotation_terms) : base[f.key];
      }
      if (def.entity === "project") {
        if (!base.plot_area_unit) base.plot_area_unit = "SQFT";
        if (!base.builtup_area_unit) base.builtup_area_unit = "SQFT";
      }
      if (def.entity === "drawing" && !base.version) base.version = "R0";
      if (def.items && !Array.isArray(base.items))
        base.items = [{ description: "", qty: 1, unit: "Nos", rate: 0, gst_pct: "" }];
    }
    return base;
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [openRef, setOpenRef] = useState("");
  const [addNew, setAddNew] = useState<{ field: (typeof def.fields)[number]; prefill: Data } | null>(null);
  const suppressOpen = useRef("");
  const [file, setFile] = useState<File | null>(null);
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  const items = (Array.isArray(form.items) ? form.items : []) as Item[];
  const setItem = (i: number, k: string, v: unknown) =>
    set("items", items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const calc = def.items ? calcItems(form, bighaSqft(ctx.settings)) : null;

  /* --- Automatic linking: selecting a linked record auto-fills the form --- */
  const linkedProject = num(form.project_id) > 0
    ? ctx.by("project").find((r) => r.id === num(form.project_id)) : undefined;
  const linkedInvoice = num(form.invoice_id) > 0
    ? ctx.by("invoice").find((r) => r.id === num(form.invoice_id)) : undefined;
  const linkedClient = num(form.client_id) > 0
    ? ctx.by("client").find((r) => r.id === num(form.client_id)) : undefined;
  const applyRef = (f: { key: string; ref?: string; nameKey?: string }, rec: Rec | null) => {
    const id: number | "" = rec ? rec.id : "";
    setForm((prev) => {
      const next: Data = { ...prev, [f.key]: id };
      if (f.nameKey) next[f.nameKey] = rec ? (f.ref === "invoice" ? rec.code : rec.title) : "";
      if (!rec) return next;
      if (f.ref === "client") {
        next.client_name = rec.title;
        next.client_phone = str(rec.data.phone);
        next.client_email = str(rec.data.email);
        next.client_address = str(rec.data.address);
        next.client_gstin = str(rec.data.gstin);
      }
      if (f.ref === "project") {
        next.project_name = rec.title;
        if (num(rec.data.client_id)) next.client_id = num(rec.data.client_id);
        const projClient = num(rec.data.client_id)
          ? ctx.by("client").find((c) => c.id === num(rec.data.client_id)) : undefined;
        next.client_name = str(rec.data.client_name) || projClient?.title || next.client_name;
        next.client_phone = str(rec.data.client_phone) || str(projClient?.data.phone) || next.client_phone;
        next.client_email = str(rec.data.client_email) || str(projClient?.data.email) || next.client_email;
        next.client_address = str(rec.data.client_address) || str(projClient?.data.address) || next.client_address;
        next.client_gstin = str(projClient?.data.gstin) || next.client_gstin;
        if (!str(next.location)) next.location = str(rec.data.location);
        if ((def.entity === "site_visit" || def.entity === "drawing") && !str(next.site_name))
          next.site_name = str(next.location) || rec.title;
        if (def.entity === "task") {
          if (!str(next.assigned_to)) next.assigned_to = str(rec.data.architect);
          if (!str(next.assigned_pm)) next.assigned_pm = str(rec.data.project_manager);
        }
        if (def.entity === "site_visit" && !str(next.assigned_person))
          next.assigned_person = str(rec.data.architect) || str(rec.data.project_manager);
        if (def.entity === "daily_progress" && !str(next.submitted_by))
          next.submitted_by = str(rec.data.project_manager) || str(rec.data.architect);
        if (def.entity === "payment" && num(next.invoice_id) > 0) {
          const inv = ctx.by("invoice").find((r) => r.id === num(next.invoice_id));
          if (inv && inv.projectId !== rec.id) { next.invoice_id = ""; next.invoice_code = ""; }
        }
        if ((def.entity === "quotation" || def.entity === "invoice") && def.items) {
          const cur = (Array.isArray(next.items) ? next.items : []) as Data[];
          const blank = cur.length === 0
            || (cur.length === 1 && !str(cur[0]?.description).trim() && !(num(cur[0]?.rate) > 0));
          const area = num(rec.data.plot_area) > 0 ? num(rec.data.plot_area) : num(rec.data.builtup_area);
          const unit = num(rec.data.plot_area) > 0 ? str(rec.data.plot_area_unit) : str(rec.data.builtup_area_unit);
          if (blank && area > 0 && unit) {
            next.items = [{
              description: rec.title + " â€” project work", qty: area, unit,
              rate: num(rec.data.area_rate) > 0 ? num(rec.data.area_rate) : 0, gst_pct: "",
            }];
          }
        }
      }
      if (f.ref === "invoice") {
        next.invoice_code = rec.code;
        if (num(rec.data.client_id)) next.client_id = num(rec.data.client_id);
        next.client_name = str(rec.data.client_name);
        next.client_phone = str(rec.data.client_phone) || next.client_phone;
        if (rec.projectId) {
          next.project_id = rec.projectId;
          next.project_name = str(rec.data.project_name);
        }
      }
      if (f.ref === "quotation") {
        next.quotation_code = rec.code;
        if (num(rec.data.client_id)) next.client_id = num(rec.data.client_id);
        next.client_name = str(rec.data.client_name) || next.client_name;
        if (rec.projectId) {
          next.project_id = rec.projectId;
          next.project_name = str(rec.data.project_name);
        }
      }
      if (f.ref === "payment_schedule") {
        next.schedule_description = rec.title;
        if (num(rec.data.client_id)) next.client_id = num(rec.data.client_id);
        next.client_name = str(rec.data.client_name) || next.client_name;
        if (rec.projectId) {
          next.project_id = rec.projectId;
          next.project_name = str(rec.data.project_name);
        }
        if (num(rec.data.invoice_id)) {
          next.invoice_id = num(rec.data.invoice_id);
          next.invoice_code = str(rec.data.invoice_code);
        }
        if (!(num(next.amount) > 0) && num(rec.data.remaining_amount) > 0)
          next.amount = num(rec.data.remaining_amount);
      }
      if (f.ref === "site_visit") {
        next.site_visit_code = rec.code;
        if (!str(next.site_name))
          next.site_name = str(rec.data.site_name) || str(rec.data.location) || str(rec.data.project_name);
        if (rec.projectId) {
          next.project_id = rec.projectId;
          next.project_name = str(rec.data.project_name);
        }
        if (num(rec.data.client_id)) next.client_id = num(rec.data.client_id);
        if (!str(next.client_name)) next.client_name = str(rec.data.client_name);
      }
      if (f.ref === "contractor") {
        next.contractor_name = rec.title;
        if (!str(next.vendor)) next.vendor = rec.title;
        if (!num(next.project_id) && rec.projectId) {
          next.project_id = rec.projectId;
          next.project_name = str(rec.data.project_name);
        }
      }
      return next;
    });
  };
  const refOptions = (f: { key: string; ref?: string }): Rec[] => {
    const all = ctx.by(f.ref ?? "");
    if ((def.entity === "payment" || def.entity === "payment_schedule")
      && f.key === "invoice_id" && (num(form.project_id) > 0 || num(form.client_id) > 0)) {
      return all.filter((r) => r.status !== "Cancelled"
        && (num(form.project_id) === 0 || r.projectId === num(form.project_id))
        && (num(form.client_id) === 0 || num(r.data.client_id) === num(form.client_id))
        && (num(r.data.outstanding_amount) > 0 || r.id === num(form.invoice_id)));
    }
    if (f.key === "site_visit_id" && num(form.project_id) > 0)
      return all.filter((r) => r.projectId === num(form.project_id));
    return all;
  };
  const refLabel = (r: Rec): string => {
    if (r.entity === "invoice")
      return `${r.code} Â· ${r.title} Â· Total ${inr(num(r.data.grand_total))} Â· Outstanding ${inr(num(r.data.outstanding_amount))} Â· ${r.status}`;
    if (r.entity === "project")
      return `${r.code} Â· ${r.title}${str(r.data.client_name) ? ` Â· ${str(r.data.client_name)}` : ""}${projectAreaText(r.data, bighaSqft(ctx.settings)) ? ` Â· ${projectAreaText(r.data, bighaSqft(ctx.settings))}` : ""}`;
    if (r.entity === "client")
      return `${r.code} Â· ${r.title}${str(r.data.phone) ? ` Â· ${str(r.data.phone)}` : ""}`;
    if (r.entity === "quotation")
      return `${r.code} Â· ${r.title} Â· ${inr(num(r.data.grand_total))} Â· ${r.status}`;
    if (r.entity === "site_visit")
      return `${r.code} Â· ${str(r.data.site_name) || r.title} Â· ${fmtDate(str(r.data.visit_date))}`;
    if (r.entity === "payment_schedule")
      return `${r.code} Â· ${r.title} Â· Due ${inr(num(r.data.due_amount))} Â· ${fmtDate(str(r.data.due_date))}`;
    return `${r.code} Â· ${r.title}`;
  };

  /* --- Plain-text linked fields: type to search, no dropdown arrow.
     Suggestions appear while typing / on click; if the record does not
     exist, "Add New" opens its form right here and links it on save. --- */
  const refText = (f: (typeof def.fields)[number]): string => {
    const named = f.nameKey ? str(form[f.nameKey]) : "";
    if (named) return named;
    if (num(form[f.key]) > 0) {
      const rec = ctx.by(f.ref ?? "").find((r) => r.id === num(form[f.key]));
      if (rec) return f.ref === "invoice" || f.ref === "quotation" || f.ref === "site_visit"
        ? rec.code : rec.title;
    }
    return "";
  };
  const refMatches = (f: (typeof def.fields)[number]): Rec[] => {
    const q = refText(f).trim().toLowerCase();
    const linked = num(form[f.key]) > 0;
    return refOptions(f).filter((r) => {
      if (!q || linked) return true;
      const hay = (`${r.code} ${r.title} ${str(r.data.client_name)} ${str(r.data.project_name)} `
        + `${str(r.data.phone)} ${str(r.data.site_name)}`).toLowerCase();
      return hay.includes(q);
    }).slice(0, 8);
  };
  const onRefText = (f: (typeof def.fields)[number], value: string) => {
    setOpenRef(f.key);
    const v = value.trim().toLowerCase();
    const exact = v ? refOptions(f).find((r) =>
      r.title.toLowerCase() === v || r.code.toLowerCase() === v
      || refLabel(r).toLowerCase() === v) : undefined;
    if (exact) { applyRef(f, exact); return; }
    setForm((prev) => ({
      ...prev, [f.key]: "",
      ...(f.nameKey ? { [f.nameKey]: value } : {}),
    }));
  };
  const openAddNew = (f: (typeof def.fields)[number]) => {
    const target = ALL_DEFS[f.ref ?? ""];
    if (!target) return;
    const typed = refText(f).trim();
    const prefill: Data = {};
    if (f.ref === "client") {
      prefill.name = typed;
      prefill.phone = str(form.client_phone); prefill.email = str(form.client_email);
      prefill.address = str(form.client_address);
    } else if (f.ref === "project") {
      prefill.name = typed;
      if (num(form.client_id)) prefill.client_id = num(form.client_id);
      prefill.client_name = str(form.client_name);
      prefill.client_phone = str(form.client_phone);
      prefill.client_email = str(form.client_email);
      prefill.client_address = str(form.client_address);
      prefill.location = str(form.location);
    } else if (f.ref === "invoice" || f.ref === "quotation") {
      prefill.bill_type = "Basic";
      if (num(form.project_id)) prefill.project_id = num(form.project_id);
      prefill.project_name = str(form.project_name);
      if (num(form.client_id)) prefill.client_id = num(form.client_id);
      prefill.client_name = str(form.client_name);
      prefill.client_phone = str(form.client_phone);
      prefill.client_email = str(form.client_email);
      prefill.client_address = str(form.client_address);
    } else if (f.ref === "contractor") {
      prefill.company_name = typed;
      if (num(form.project_id)) prefill.project_id = num(form.project_id);
      prefill.project_name = str(form.project_name);
    } else if (f.ref === "payment_schedule") {
      prefill.description = typed;
      if (num(form.project_id)) prefill.project_id = num(form.project_id);
      prefill.project_name = str(form.project_name);
      if (num(form.client_id)) prefill.client_id = num(form.client_id);
      prefill.client_name = str(form.client_name);
      if (num(form.invoice_id)) prefill.invoice_id = num(form.invoice_id);
      prefill.invoice_code = str(form.invoice_code);
    } else if (f.ref === "site_visit") {
      prefill.purpose = typed;
      if (num(form.project_id)) prefill.project_id = num(form.project_id);
      prefill.project_name = str(form.project_name);
      if (num(form.client_id)) prefill.client_id = num(form.client_id);
      prefill.client_name = str(form.client_name);
      prefill.site_name = str(form.site_name);
    } else {
      const firstText = target.fields.find((x) => x.type === "text" && x.required)
        ?? target.fields.find((x) => x.type === "text");
      if (firstText) prefill[firstText.key] = typed;
    }
    setOpenRef("");
    setAddNew({ field: f, prefill });
  };
  const linkedInfo: { text: string; danger?: boolean }[] = [];
  if (linkedProject && def.entity !== "project") {
    const fin = linkedProject.data;
    linkedInfo.push({ text: `${linkedProject.code} Â· Balance ${inr(num(fin.outstanding))}`
      + `${projectAreaText(fin, bighaSqft(ctx.settings)) ? ` Â· ${projectAreaText(fin, bighaSqft(ctx.settings))}` : ""}` });
  }
  if (linkedInvoice && def.entity === "payment") {
    const outstanding = num(linkedInvoice.data.outstanding_amount)
      + (props.record && num(props.record.data.invoice_id) === linkedInvoice.id
        && props.record.status === "Received" ? props.record.amount : 0);
    linkedInfo.push({ text: `${linkedInvoice.code} Â· Outstanding ${inr(num(linkedInvoice.data.outstanding_amount))}` });
    if (num(form.amount) > outstanding + 0.01 && str(form.status || "Received") !== "Cancelled")
      linkedInfo.push({ danger: true, text: `Overpayment â€” outstanding ${inr(outstanding)}.` });
  }
  if (linkedClient) {
    linkedInfo.push({ text: `${linkedClient.code} Â· Outstanding ${inr(num(linkedClient.data.outstanding))}` });
  }
  if (num(form.contractor_id) > 0) {
    const con = ctx.by("contractor").find((r) => r.id === num(form.contractor_id));
    if (con) linkedInfo.push({ text: `${con.code} Â· Balance ${inr(num(con.data.balance_payable))}` });
  }

  const submit = async () => {
    for (const f of def.fields) {
      if (f.key === "client_id" && f.required && !str(form.client_name).trim()) {
        setError("Client is required."); return;
      }
      if (f.key !== "client_id" && f.required && str(form[f.key]).trim() === "" && num(form[f.key]) === 0) {
        setError(`${f.label} required.`);
        return;
      }
    }
    if (def.entity === "project") {
      for (const [vk, uk, label] of [
        ["plot_area", "plot_area_unit", "Plot"],
        ["builtup_area", "builtup_area_unit", "Built-up"],
      ] as const) {
        if (str(form[vk]) !== "" && num(form[vk]) < 0) {
          setError(`${label} cannot be negative.`); return;
        }
        if (num(form[vk]) > 0 && !str(form[uk])) {
          setError(`${label} unit required.`); return;
        }
      }
      if (num(form.area_rate) < 0) { setError("Area Rate cannot be negative."); return; }
    }
    if (def.items) {
      const valid = items.filter((it) => str(it.description).trim() || num(it.qty) * num(it.rate) > 0);
      if (!valid.length) { setError("Add an item."); return; }
      if (valid.some((it) => !str(it.description).trim() || !(num(it.qty) > 0))) {
        setError("Item: description + qty required."); return;
      }
    }
    if (file && file.size > 12 * 1024 * 1024) {
      setError("File over 12 MB."); return;
    }
    if (file && file.size === 0) { setError("File empty."); return; }
    setError(""); setSaving(true);
    const payload: Data = { ...form };
    if (def.entity === "invoice" || def.entity === "quotation") {
      payload.other_charges = 0;
      delete payload.gst_type;
      if (Array.isArray(payload.items))
        payload.items = (payload.items as Data[]).map((it) => ({ ...it, gst_pct: "" }));
    }
    try { await props.onSave(payload, file); }
    catch (e) { setError(e instanceof Error ? e.message : "Save failed."); }
    finally { setSaving(false); }
  };

  const preview = (() => {
    if (calc) return null;
    if (def.entity === "expense" && num(form.qty) > 0 && num(form.rate) > 0) {
      const unit = str(form.unit || "Nos");
      const sq = areaToSqft(num(form.qty), unit, bighaSqft(ctx.settings));
      const sqft = sq != null && unit !== "SQFT" ? ` Â· = ${fmtArea(sq)} SQFT` : "";
      return `${num(form.qty)} ${unit} Ã— ${inr(num(form.rate))} = ${inr(num(form.qty) * num(form.rate))}${sqft}`;
    }
    if (def.entity === "project" && num(form.plot_area) > 0 && str(form.plot_area_unit)) {
      const bigha = bighaSqft(ctx.settings);
      const est = num(form.area_rate) > 0
        ? ` Â· = ${inr(num(form.plot_area) * num(form.area_rate))}`
        : "";
      return `${areaEquivsText(num(form.plot_area), str(form.plot_area_unit), bigha)}${est}`;
    }
    if (def.entity === "site_visit") {
      const charge = str(form.charge_method) === "Area Based"
        ? num(form.charge_area) * num(form.rate_per_sqft) : num(form.fixed_charge);
      const other = (Array.isArray(form.other_expenses) ? form.other_expenses as Data[] : [])
        .reduce((sum, e) => sum + num(e.amount), 0);
      return `${inr(charge)} + ${inr(other)} = ${inr(charge + other)}`;
    }
    return null;
  })();


  return (
    <Modal wide={!!def.items || def.entity === "site_visit"}
      title={props.record ? `Edit ${def.singular} Â· ${props.record.code}`
        : (def.entity === "invoice" || def.entity === "quotation")
          ? `${def.singular} â€” ${str(form.bill_type) === "PAN" ? "PAN" : "Basic"}`
          : def.singular}
      onClose={props.onClose}>
      <div className="grid sm:grid-cols-2 gap-3.5">
        {def.fields.map((f) => (
          <Fragment key={f.key}>
          {(
          f.key === "gst_pct" && form.gst_applicable === false ? (
            <div key={f.key} className="rounded-xl px-3.5 py-3 text-sm font-medium self-end"
              style={{ background: "var(--amber-soft)", color: "#7a5a16" }}>
              GST â€”
            </div>
          ) : def.entity === "site_visit"
            && ((f.key === "fixed_charge" && str(form.charge_method) === "Area Based")
              || ((f.key === "charge_area" || f.key === "rate_per_sqft")
                && str(form.charge_method) !== "Area Based")) ? null : (
(
          <div key={f.key} className={f.wide ? "sm:col-span-2" : ""}>
            {f.type === "checkbox"
              ? <span className="lbl" aria-hidden="true">&nbsp;</span>
              : <label className="lbl" htmlFor={`f-${f.key}`}>{f.label}{f.required ? " *" : ""}</label>}
            {f.type === "textarea" ? (
              <textarea id={`f-${f.key}`} aria-label={f.label} className="inp" rows={3} value={str(form[f.key])}
                onChange={(e) => set(f.key, e.target.value)} />
            ) : f.type === "select" ? (
              <select id={`f-${f.key}`} aria-label={f.label} className="inp" value={str(form[f.key])}
                disabled={f.key === "bill_type" && !!props.record}
                title={f.key === "bill_type" && props.record
                  ? "Bill Type numbering series ke saath fixed hai" : undefined}
                onChange={(e) => set(f.key, e.target.value)}>
                <option value="">Selectâ€¦</option>
                {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.type === "ref" ? (
              <div className="relative"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                    setOpenRef((cur) => (cur === f.key ? "" : cur));
                }}>
                <input id={`f-${f.key}`} aria-label={f.label} className="inp"
                  type="text" autoComplete="off"
                  placeholder={f.label}
                  value={refText(f)}
                  onFocus={() => { if (suppressOpen.current !== f.key) setOpenRef(f.key); }}
                  onClick={() => setOpenRef(f.key)}
                  onChange={(e) => onRefText(f, e.target.value)} />
                {openRef === f.key && (() => {
                  const matches = refMatches(f);
                  const target = ALL_DEFS[f.ref ?? ""];
                  const exact = matches.some((r) =>
                    r.title.toLowerCase() === refText(f).trim().toLowerCase()
                    || r.code.toLowerCase() === refText(f).trim().toLowerCase());
                  return (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 card shadow-xl p-1.5 max-h-64 overflow-y-auto scroll-thin"
                      role="listbox" aria-label={`${f.label} suggestions`}>
                      {matches.map((r) => (
                        <button key={r.id} type="button" role="option"
                          aria-selected={num(form[f.key]) === r.id}
                          aria-label={`${f.label}: ${refLabel(r)}`}
                          className="nav-item"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => { applyRef(f, r); setOpenRef(""); }}>
                          <span className="truncate">{refLabel(r)}</span>
                        </button>
                      ))}
                      {matches.length === 0 && (
                        <div className="text-[13px] text-[var(--dim)] px-2.5 py-2">
                          No match
                        </div>
                      )}
                      {ctx.perm.create && target && !exact && (
                        <button type="button" className="nav-item font-bold"
                          style={{ color: "var(--brass)" }}
                          aria-label={`Add New ${target.singular}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => openAddNew(f)}>
                          <Plus size={15} /> Add New {target.singular}
                          {refText(f).trim() ? ` â€œ${refText(f).trim()}â€` : ""}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : f.type === "checkbox" ? (
              <label className="flex items-center gap-2 text-sm py-2">
                <input type="checkbox" aria-label={f.label} className="w-5 h-5" checked={!!form[f.key]}
                  onChange={(e) => {
                    if (f.key === "gst_applicable") {
                      setForm((prev) => ({ ...prev, gst_applicable: e.target.checked,
                        gst_pct: e.target.checked && !(num(prev.gst_pct) > 0)
                          ? (num(ctx.settings.default_gst_pct) || 18) : prev.gst_pct }));
                    } else if (f.key === "use_as_project_value" && e.target.checked
                      && num(form.plot_area) > 0 && num(form.area_rate) > 0) {
                      setForm((prev) => ({ ...prev, [f.key]: true,
                        project_value: Math.round(num(form.plot_area) * num(form.area_rate) * 100) / 100 }));
                    } else set(f.key, e.target.checked);
                  }} /> {f.label}
              </label>
            ) : (
              <input id={`f-${f.key}`} aria-label={f.label} className="inp"
                type={f.type === "number" ? "number" : f.type}
                min={f.type === "number" ? 0 : undefined}
                inputMode={f.type === "number" ? "decimal" : undefined}
                step={f.type === "number" ? "any" : undefined}
                value={str(form[f.key])}
                onChange={(e) => f.key === "discount_pct"
                  ? setForm((prev) => ({ ...prev, discount_pct: e.target.value, discount_amount: "" }))
                  : set(f.key, e.target.value)} />
            )}
            {def.entity === "project" && (f.key === "plot_area" || f.key === "builtup_area")
              && num(form[f.key]) > 0 && str(form[f.key === "plot_area" ? "plot_area_unit" : "builtup_area_unit"]) && (
              <div className="text-xs font-semibold mt-1.5 rounded-lg px-2.5 py-2"
                style={{ background: "var(--brass-soft)", color: "#7a5a16" }}>
                = {areaEquivsText(num(form[f.key]),
                    str(form[f.key === "plot_area" ? "plot_area_unit" : "builtup_area_unit"]),
                    bighaSqft(ctx.settings))}
              </div>
            )}
            {def.entity === "project" && f.key === "area_rate"
              && num(form.plot_area) > 0 && num(form.area_rate) > 0 && (
              <div className="text-xs font-semibold mt-1.5 rounded-lg px-2.5 py-2"
                style={{ background: "var(--green-soft)", color: "var(--green)" }}>
                {fmtArea(num(form.plot_area))} {str(form.plot_area_unit)} Ã— {inr(num(form.area_rate))} = {inr(num(form.plot_area) * num(form.area_rate))}
              </div>
            )}
          </div>
          )))}
          </Fragment>
        ))}
      </div>

      {linkedInfo.length > 0 && (
        <div className="grid gap-2 mt-4">
          {linkedInfo.map((info, i) => (
            <div key={i} className="rounded-xl px-3.5 py-2.5 text-sm font-medium"
              style={info.danger
                ? { background: "var(--red-soft)", color: "var(--red)" }
                : { background: "var(--blue-soft)", color: "var(--accent)" }}>
              {info.text}
            </div>
          ))}
        </div>
      )}

      {def.items && calc && (
        <div className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <div className="font-display font-bold">Items</div>
            <button className="btn btn-ghost btn-sm" onClick={() =>
              set("items", [...items, { description: "", qty: 1, unit: "Nos", rate: 0, gst_pct: "" }])}>
              <Plus size={15} /> Item
            </button>
          </div>
          <div className="grid gap-2.5">
            {items.map((it, i) => {
              const line = calc.lines[i];
              return (
                <div key={i} className="rounded-xl border border-[var(--border)] p-3">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <div className="col-span-2">
                      <label className="lbl" htmlFor={`it-desc-${i}`}>Description</label>
                      <input id={`it-desc-${i}`} className="inp" value={str(it.description)}
                        onChange={(e) => setItem(i, "description", e.target.value)}
                        placeholder="Description" />
                    </div>
                    <div>
                      <label className="lbl" htmlFor={`it-qty-${i}`}>Qty</label>
                      <input id={`it-qty-${i}`} aria-label="Area / Qty" className="inp" type="number" step="any" value={str(it.qty)}
                        onChange={(e) => setItem(i, "qty", e.target.value)} />
                    </div>
                    <div>
                      <label className="lbl" htmlFor={`it-unit-${i}`}>Unit</label>
                      <select id={`it-unit-${i}`} aria-label="Unit" className="inp" value={str(it.unit || "Nos")}
                        onChange={(e) => setItem(i, "unit", e.target.value)}>
                        {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="lbl" htmlFor={`it-rate-${i}`}>Rate â‚¹</label>
                      <input id={`it-rate-${i}`} aria-label="Rate per unit" className="inp" type="number" step="any" value={str(it.rate)}
                        onChange={(e) => setItem(i, "rate", e.target.value)} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-2 text-sm">
                    <span className="text-[var(--dim)]">
                      {line?.sqft_equiv != null && str(it.unit) !== "SQFT"
                        ? `= ${fmtArea(num(line.sqft_equiv))} SQFT (${str(it.unit) === "BIGHA"
                            ? `1 BIGHA = ${fmtArea(bighaSqft(ctx.settings))} SQFT`
                            : str(it.unit) === "SQMTR" ? "1 SQMTR = 10.7639 SQFT"
                            : str(it.unit) === "ACRE" ? "1 ACRE = 43,560 SQFT"
                            : "1 GAJ = 9 SQFT"})` : ""}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-[var(--dim)]">Amount</span>
                      <span className="tnum font-bold">{inr(num(line?.amount))}</span>
                      {items.length > 1 && (
                        <button className="icon-btn" aria-label={`Remove item ${i + 1}`}
                          onClick={() => set("items", items.filter((_, j) => j !== i))}>
                          <Trash2 size={15} /></button>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 ml-auto max-w-sm text-sm grid gap-1">
            <div className="flex justify-between"><span className="text-[var(--dim)]">Subtotal</span><span className="tnum font-semibold">{inr(calc.subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-[var(--dim)]">Discount</span><span className="tnum">âˆ’ {inr(calc.discount)}</span></div>
            {calc.gstApplicable
              ? calc.isIgst
                ? <div className="flex justify-between"><span className="text-[var(--dim)]">IGST ({fmtArea(num(form.gst_pct))}%)</span><span className="tnum">+ {inr(calc.igst)}</span></div>
                : <>
                    <div className="flex justify-between"><span className="text-[var(--dim)]">CGST ({fmtArea(num(form.gst_pct) / 2)}%)</span><span className="tnum">+ {inr(calc.cgst)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--dim)]">SGST ({fmtArea(num(form.gst_pct) / 2)}%)</span><span className="tnum">+ {inr(calc.sgst)}</span></div>
                  </>
              : <div className="flex justify-between"><span className="text-[var(--dim)]">GST</span><span>â€”</span></div>}
            <div className="flex justify-between border-t border-[var(--border)] pt-1.5 text-base">
              <span className="font-bold">Total</span><span className="tnum font-bold">{inr(calc.grand)}</span>
            </div>
          </div>
        </div>
      )}

      {def.entity === "site_visit" && (
        <div className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <div className="font-display font-bold">Expenses</div>
            <button className="btn btn-ghost btn-sm" onClick={() => set("other_expenses", [
              ...((Array.isArray(form.other_expenses) ? form.other_expenses : []) as Data[]),
              { description: "", amount: "", date: ctx.today, remarks: "" },
            ])}>
              <Plus size={15} /> Expense
            </button>
          </div>
          <div className="grid gap-2.5">
            {((Array.isArray(form.other_expenses) ? form.other_expenses : []) as Data[]).map((e, i) => {
              const setExp = (k: string, v: unknown) => set("other_expenses",
                ((Array.isArray(form.other_expenses) ? form.other_expenses : []) as Data[])
                  .map((x, j) => (j === i ? { ...x, [k]: v } : x)));
              return (
                <div key={i} className="rounded-xl border border-[var(--border)] p-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="col-span-2">
                      <label className="lbl" htmlFor={`exp-desc-${i}`}>Description</label>
                      <input id={`exp-desc-${i}`} className="inp" value={str(e.description)}
                        placeholder="Travel, Foodâ€¦"
                        onChange={(ev) => setExp("description", ev.target.value)} />
                    </div>
                    <div>
                      <label className="lbl" htmlFor={`exp-amt-${i}`}>Amount â‚¹</label>
                      <input id={`exp-amt-${i}`} className="inp" type="number" step="any" value={str(e.amount)}
                        onChange={(ev) => setExp("amount", ev.target.value)} />
                    </div>
                    <div>
                      <label className="lbl" htmlFor={`exp-date-${i}`}>Date</label>
                      <input id={`exp-date-${i}`} className="inp" type="date" value={str(e.date)}
                        onChange={(ev) => setExp("date", ev.target.value)} />
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <label className="lbl" htmlFor={`exp-rem-${i}`}>Remarks</label>
                      <input id={`exp-rem-${i}`} className="inp" value={str(e.remarks)}
                        onChange={(ev) => setExp("remarks", ev.target.value)} />
                    </div>
                    <div className="flex items-end justify-end">
                      <button className="icon-btn" aria-label={`Remove expense ${i + 1}`}
                        onClick={() => set("other_expenses",
                          ((Array.isArray(form.other_expenses) ? form.other_expenses : []) as Data[])
                            .filter((_, j) => j !== i))}>
                        <Trash2 size={15} /></button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {preview && (
        <div className="mt-4 rounded-xl px-3.5 py-2.5 text-sm font-medium"
          style={{ background: "var(--brass-soft)", color: "#7a5a16" }}>{preview}</div>
      )}

      {def.fileLabel && (
        <div className="mt-4">
          <label className="lbl" htmlFor="f-file">{def.fileLabel}</label>
          <input id="f-file" type="file" className="inp" style={{ paddingTop: 8 }}
            accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.csv,.txt"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {file && <div className="text-xs text-[var(--dim)] mt-1">{file.name} Â· {(file.size / 1024).toFixed(0)} KB</div>}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl px-3.5 py-2.5 text-sm font-medium flex gap-2"
          style={{ background: "var(--red-soft)", color: "var(--red)" }}>
          <AlertTriangle size={17} className="flex-none mt-0.5" /> {error}
        </div>
      )}
      <div className="flex gap-2 mt-5 sticky bottom-0 bg-white py-2">
        <button className="btn btn-ghost flex-1" onClick={props.onClose}>{t(ctx.lang, "Cancel")}</button>
        <button className="btn btn-primary flex-[2]" disabled={saving} onClick={submit}>
          {saving ? "Savingâ€¦" : t(ctx.lang, "Save")}
        </button>
      </div>
      {addNew && ALL_DEFS[addNew.field.ref ?? ""] && (
        <FormModal ctx={ctx} def={ALL_DEFS[addNew.field.ref ?? ""]!} record={null}
          prefill={addNew.prefill}
          onClose={() => setAddNew(null)}
          onSave={async (data, file) => {
            const target = ALL_DEFS[addNew.field.ref ?? ""]!;
            const created = await ctx.createRecord(target, data, file);
            applyRef(addNew.field, created);
            suppressOpen.current = addNew.field.key;
            setTimeout(() => { suppressOpen.current = ""; }, 800);
            setOpenRef("");
            setAddNew(null);
            ctx.toast(`${created.code} added.`);
          }} />
      )}
    </Modal>
  );
}

/* ---------------- Record detail view ---------------- */
function docLines(ctx: Ctx, def: ModuleDef, rec: Rec) {
  const s = ctx.settings; const d = rec.data;
  const isPanBill = str(d.bill_type).toLowerCase().includes("pan");
  const rs = (n: number) => `Rs. ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  const lines: { text: string; size?: number; bold?: boolean; gap?: number; right?: string }[] = [
    { text: str(s.company_name) || "MARWAL MODERN BUILDERS", size: 16, bold: true },
    { text: str(s.tagline) || "Architect & Civil Engineer", bold: true },
    { text: `Proprietor: ${str(s.proprietor) || str(s.owner) || "Amit Marwal"}${isPanBill && str(s.pan) ? ` | PAN No.: ${str(s.pan)}` : ""}` },
    { text: `Mobile: ${str(s.phone)}` },
    { text: str(s.address) },
    ...(str(s.email) ? [{ text: `Email: ${str(s.email)}` }] : []),
    ...(str(s.gstin) ? [{ text: `GSTIN: ${str(s.gstin)}` }] : []),
    { text: "---" },
    { text: `${def.singular} No: ${rec.code}`, bold: true,
      right: `Date: ${fmtDate(str(d.issue_date) || str(d.visit_date) || rec.date)}` },
  ];
  if (str(d.client_name)) lines.push({ text: `Client: ${str(d.client_name)}${str(d.client_phone) ? ` | Mobile: ${str(d.client_phone)}` : ""}` });
  if (str(d.client_address)) lines.push({ text: str(d.client_address) });
  if (str(d.client_gstin)) lines.push({ text: `Client GST Number: ${str(d.client_gstin)}` });
  if (str(d.project_name)) lines.push({ text: `Project: ${str(d.project_name)}` });
  if (str(d.site_name)) lines.push({ text: `Site: ${str(d.site_name)}` });
  if (str(d.due_date)) lines.push({ text: `Due Date: ${fmtDate(str(d.due_date))}` });
  if (str(d.validity_date)) lines.push({ text: `Valid Till: ${fmtDate(str(d.validity_date))}` });
  if (str(d.source_quotation_code)) lines.push({ text: `Against Quotation: ${str(d.source_quotation_code)}` });
  lines.push({ text: "---" });
  const items = (Array.isArray(d.items) ? d.items : []) as Data[];
  items.forEach((it, i) => {
    lines.push({
      text: `${i + 1}. ${str(it.description)} â€” ${fmtArea(num(it.qty))} ${str(it.unit)} x ${rs(num(it.rate))}`
        + (it.sqft_equiv != null && str(it.unit) !== "SQFT"
          ? ` (= ${fmtArea(num(it.sqft_equiv))} SQFT)` : ""),
      right: rs(num(it.amount)),
    });
  });
  if (def.entity === "site_visit") {
    lines.push({
      text: `1. ${str(d.charge_description) || str(d.purpose) || "Site Visit Charges"} (${str(d.charge_method) || "Fixed Amount"}`
        + (str(d.charge_method) === "Area Based"
          ? `: ${fmtArea(num(d.charge_area))} Sq. Ft. x ${rs(num(d.rate_per_sqft))}` : "") + ")",
      right: rs(num(d.visit_charge)),
    });
    ((Array.isArray(d.other_expenses) ? d.other_expenses : []) as Data[]).forEach((e, i) => {
      lines.push({ text: `${i + 2}. ${str(e.description) || "Other Expense"}${str(e.date) ? ` (${fmtDate(str(e.date))})` : ""}`,
        right: rs(num(e.amount)) });
    });
    lines.push({ text: "---" });
    lines.push({ text: "Site Visit Charges", right: rs(num(d.visit_charge)) });
    lines.push({ text: "Expenses", right: rs(num(d.other_expenses_total)) });
    lines.push({ text: "Final Site Visit Total", bold: true, size: 12, right: rs(num(d.total_amount)) });
  }
  if (!items.length && def.entity !== "site_visit" && rec.amount
    && def.entity !== "payment")
    lines.push({ text: rec.title, right: rs(rec.amount) });
  if (items.length) {
    lines.push({ text: "---" });
    lines.push({ text: "Subtotal", right: rs(num(d.subtotal)) });
    if (num(d.discount_amount)) lines.push({ text: "Discount", right: `- ${rs(num(d.discount_amount))}` });
    if (d.gst_applicable === false) {
      lines.push({ text: "GST", right: "â€”" });
    } else {
      if (str(d.gst_type).toUpperCase().includes("IGST"))
        lines.push({ text: `IGST (${fmtArea(num(d.gst_pct))}%)`, right: rs(num(d.igst_amount) || num(d.gst_amount)) });
      else {
        lines.push({ text: `CGST (${fmtArea(num(d.gst_pct) / 2)}%)`, right: rs(num(d.cgst_amount)) });
        lines.push({ text: `SGST (${fmtArea(num(d.gst_pct) / 2)}%)`, right: rs(num(d.sgst_amount)) });
      }
    }
    lines.push({ text: "Grand Total", bold: true, size: 12, right: rs(num(d.grand_total)) });
  }
  if (def.entity === "invoice") {
    lines.push({ text: "Paid Amount", right: rs(num(d.paid_amount)) });
    lines.push({ text: "Outstanding / Balance Due", bold: true, right: rs(num(d.outstanding_amount)) });
  }
  if (def.entity === "payment") {
    if (str(d.type)) lines.push({ text: `Payment Type: ${str(d.type)}` });
    if (str(d.mode)) lines.push({ text: `Payment Mode: ${str(d.mode)}` });
    if (str(d.reference)) lines.push({ text: `Transaction Reference: ${str(d.reference)}` });
    if (str(d.description)) lines.push({ text: `Description: ${str(d.description)}` });
    const inv = num(d.invoice_id) > 0
      ? ctx.by("invoice").find((r) => r.id === num(d.invoice_id)) : undefined;
    if (inv || str(d.invoice_code))
      lines.push({ text: `Against Invoice: ${inv ? inv.code : str(d.invoice_code)}` });
    lines.push({ text: "Amount Received", bold: true, size: 12, right: rs(rec.amount) });
    const proj = rec.projectId
      ? ctx.by("project").find((r) => r.id === rec.projectId) : undefined;
    if (proj) {
      const receivedTill = ctx.by("payment")
        .filter((x) => x.projectId === proj.id && x.status === "Received")
        .reduce((sum, x) => sum + x.amount, 0);
      lines.push({ text: "Total Project Amount", right: rs(num(proj.data.project_value)) });
      lines.push({ text: "Total Amount Received", right: rs(receivedTill) });
      lines.push({ text: "Project Balance / Due", bold: true,
        right: rs(num(proj.data.project_value) - receivedTill) });
    }
    if (str(d.remarks)) lines.push({ text: `Remarks: ${str(d.remarks)}` });
    if (str(d.received_by)) lines.push({ text: `Received By: ${str(d.received_by)}` });
  }
  const wordsAmount = def.entity === "payment" ? rec.amount
    : def.entity === "site_visit" ? num(d.total_amount) : num(d.grand_total);
  if (wordsAmount > 0)
    lines.push({ text: `Amount in Words: ${str(d.amount_in_words) || amountInWords(wordsAmount)}` });
  if ((def.entity === "invoice" || def.entity === "quotation")) {
    const bank = [
      str(s.bank_name) ? `Bank Name: ${str(s.bank_name)}` : "",
      str(s.bank_account) ? `Account Number: ${str(s.bank_account)}` : "",
      str(s.bank_ifsc) ? `IFSC Code: ${str(s.bank_ifsc)}` : "",
    ].filter(Boolean).join(" | ") || str(s.bank_details).replace(/\n/g, " | ");
    if (bank) lines.push({ text: "---" }, { text: "Bank Details", bold: true }, { text: bank });
  }
  if (str(d.terms)) lines.push({ text: "---" }, { text: `Terms: ${str(d.terms)}` });
  lines.push({ text: "---" },
    { text: `For ${str(s.company_name) || "MARWAL MODERN BUILDERS"}`, gap: 18 },
    { text: "Authorised Signature" });
  const footer = str(s.bill_footer)
    || "Please Make Cheques in Favor of Marwal Modern Builders.\nAll Disputes Subject to Neemkathana Jurisdiction.";
  lines.push({ text: "---" });
  for (const fl of footer.split("\n")) if (fl.trim()) lines.push({ text: fl.trim(), bold: true });
  return lines;
}

export function docTitle(def: ModuleDef, rec: Rec): string {
  if (def.entity === "payment") return "PAYMENT RECEIPT";
  if (def.entity === "site_visit") return "SITE VISIT BILL";
  if (def.entity === "invoice")
    return rec.data.gst_applicable === false ? "INVOICE" : "TAX INVOICE";
  return def.singular.toUpperCase();
}
/* PDF uses the exact same light-blue bill template/layout as the print
   preview for Invoice, Quotation, Payment Receipt and Site Visit bill. */
export function billPdfModel(ctx: Ctx, def: ModuleDef, rec: Rec): BillPdfModel {
  const s = ctx.settings; const d = rec.data;
  const isPanBill = str(d.bill_type).toLowerCase().includes("pan");
  const isInvoice = def.entity === "invoice";
  const isQuotation = def.entity === "quotation";
  const isPayment = def.entity === "payment";
  const isVisit = def.entity === "site_visit";
  const gstOn = d.gst_applicable !== false;
  const project = rec.projectId
    ? ctx.records.find((r) => r.id === rec.projectId && r.entity === "project") : undefined;
  const clientRec = num(d.client_id) > 0
    ? ctx.records.find((r) => r.id === num(d.client_id) && r.entity === "client")
    : ctx.records.find((r) => r.entity === "client" && r.title === str(d.client_name));
  const clientName = str(d.client_name) || str(project?.data.client_name) || clientRec?.title || "";
  const clientPhone = str(d.client_phone) || str(project?.data.client_phone) || str(clientRec?.data.phone);
  const clientEmail = str(d.client_email) || str(project?.data.client_email) || str(clientRec?.data.email);
  const clientAddress = str(d.client_address) || str(project?.data.client_address) || str(clientRec?.data.address);
  const clientGstin = str(d.client_gstin) || str(clientRec?.data.gstin);
  const docDate = fmtDate(str(d.issue_date) || str(d.visit_date) || str(d.date) || rec.date);
  const plain = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const items = (Array.isArray(d.items) ? d.items : []) as Data[];
  const grandTotal = isVisit ? num(d.total_amount) || rec.amount : num(d.grand_total) || rec.amount;

  const totals: BillPdfTotal[] = [];
  let pdfItems: BillPdfModel["items"];
  let amountBox: BillPdfModel["amountBox"];
  let detailRows: BillPdfModel["detailRows"];
  if (isPayment) {
    amountBox = {
      label: `AMOUNT RECEIVED${str(d.type) === "Advance" ? " (ADVANCE)" : ""}`,
      amount: inr(rec.amount), words: amountInWords(rec.amount),
    };
    const inv = num(d.invoice_id) > 0
      ? ctx.by("invoice").find((r) => r.id === num(d.invoice_id)) : undefined;
    detailRows = ([
      ["Payment Mode", str(d.mode)],
      ["Transaction Reference", str(d.reference)],
      ["Against Invoice", inv ? inv.code : str(d.invoice_code)],
      ["Description", str(d.description)],
      ["Remarks", str(d.remarks)],
    ] as [string, string][]).filter(([, v]) => v);
    if (project) {
      const receivedTill = ctx.by("payment")
        .filter((x) => x.projectId === project.id && x.status === "Received")
        .reduce((sum, x) => sum + x.amount, 0);
      const pv = num(project.data.project_value);
      totals.push(
        { label: "Total Project Amount", value: inr(pv) },
        { label: "Total Amount Received", value: inr(receivedTill), color: "blue" },
        { label: "Project Balance / Due", value: inr(pv - receivedTill), bold: true, color: "navy", ruleBefore: true },
      );
    } else if (inv) {
      totals.push(
        { label: `Invoice ${inv.code} Total`, value: inr(num(inv.data.grand_total)) },
        { label: "Invoice Paid", value: inr(num(inv.data.paid_amount)), color: "blue" },
        { label: "Invoice Outstanding", value: inr(num(inv.data.outstanding_amount)), bold: true, color: "navy", ruleBefore: true },
      );
    }
  } else if (isVisit) {
    pdfItems = [{
      desc: `${str(d.charge_description) || str(d.purpose) || "Site Visit Charges"} (${str(d.charge_method) || "Fixed Amount"})`,
      qty: str(d.charge_method) === "Area Based" ? fmtArea(num(d.charge_area)) : "â€”",
      unit: str(d.charge_method) === "Area Based" ? "Sq. Ft." : "â€”",
      rate: str(d.charge_method) === "Area Based" ? plain(num(d.rate_per_sqft)) : "â€”",
      amount: plain(num(d.visit_charge)),
    }, ...((Array.isArray(d.other_expenses) ? d.other_expenses : []) as Data[]).map((e) => ({
      desc: `${str(e.description) || "Other Expense"}${str(e.date) ? ` (${fmtDate(str(e.date))})` : ""}`,
      qty: "â€”", unit: "â€”", rate: "â€”", amount: plain(num(e.amount)),
    }))];
    totals.push(
      { label: "Site Visit Charges", value: inr(num(d.visit_charge)) },
      { label: "Expenses", value: inr(num(d.other_expenses_total)) },
      { label: "Final Site Visit Total", value: inr(grandTotal), bold: true, color: "navy", ruleBefore: true },
    );
  } else {
    pdfItems = items.map((it) => ({
      desc: str(it.description) || "â€”",
      qty: fmtArea(num(it.qty)),
      qtySub: it.sqft_equiv != null && str(it.unit) !== "SQFT"
        ? `= ${fmtArea(num(it.sqft_equiv))} SQFT` : undefined,
      unit: str(it.unit) || "Nos",
      rate: plain(num(it.rate)),
      amount: plain(num(it.amount)),
    }));
    totals.push({ label: "Subtotal", value: inr(num(d.subtotal)) });
    if (num(d.discount_amount) > 0) totals.push({
      label: `Discount${num(d.discount_pct) > 0 ? ` (${fmtArea(num(d.discount_pct))}%)` : ""}`,
      value: `- ${inr(num(d.discount_amount))}`,
    });
    if (gstOn) {
      if (str(d.gst_type).toUpperCase().includes("IGST"))
        totals.push({ label: `IGST (${fmtArea(num(d.gst_pct))}%)`, value: `+ ${inr(num(d.igst_amount) || num(d.gst_amount))}` });
      else totals.push(
        { label: `CGST (${fmtArea(num(d.gst_pct) / 2)}%)`, value: `+ ${inr(num(d.cgst_amount))}` },
        { label: `SGST (${fmtArea(num(d.gst_pct) / 2)}%)`, value: `+ ${inr(num(d.sgst_amount))}` },
      );
    } else totals.push({ label: "GST", value: "â€”", bold: true });
    totals.push({ label: "Grand Total", value: inr(grandTotal), bold: true, color: "navy", ruleBefore: true });
    if (isInvoice) totals.push(
      { label: "Paid Amount", value: inr(num(d.paid_amount)), color: "blue" },
      { label: "Outstanding / Balance Due", value: inr(num(d.outstanding_amount)), bold: true, color: "navy" },
    );
  }

  const bankLines = (isInvoice || isQuotation) ? [
    str(s.bank_name) ? `Bank Name: ${str(s.bank_name)}` : "",
    str(s.bank_account) ? `Account Number: ${str(s.bank_account)}` : "",
    str(s.bank_ifsc) ? `IFSC Code: ${str(s.bank_ifsc)}` : "",
  ].filter(Boolean) : [];
  const projectName = str(d.project_name) || project?.title || "";
  const projectLine = (isPayment || isVisit) && (projectName || str(d.site_name))
    ? [projectName ? `Project: ${projectName}${project ? ` (${project.code})` : ""}` : "",
       str(d.site_name) ? `Site: ${str(d.site_name)}` : ""].filter(Boolean).join("  |  ")
    : undefined;

  return {
    company: str(s.company_name) || "MARWAL MODERN BUILDERS",
    tagline: str(s.tagline) || "Architect & Civil Engineer",
    proprietorLine: `Proprietor: ${str(s.proprietor) || str(s.owner) || "Amit Marwal"}`
      + (isPanBill && str(s.pan) ? `  |  PAN No.: ${str(s.pan)}` : ""),
    mobileLine: `Mobile: ${str(s.phone) || "9024053724"}`,
    address: str(s.address)
      || "Head Office: Chhawani Road, Opp. Modi Hospital, Neem Ka Thana, 332713, Sikar (Raj.)",
    extraHeaderLines: [
      str(s.email) ? `Email: ${str(s.email)}` : "",
      str(s.gstin) ? `GSTIN: ${str(s.gstin)}` : "",
    ].filter(Boolean),
    title: docTitle(def, rec),
    billToLabel: isPayment ? "RECEIVED FROM" : isVisit ? "CLIENT" : "BILL TO",
    billToName: clientName,
    billToLines: [
      clientPhone ? `Mobile: ${clientPhone}` : "",
      clientEmail ? `Email: ${clientEmail}` : "",
      clientAddress,
      clientGstin ? `GST Number: ${clientGstin}` : "",
    ].filter(Boolean),
    meta: isPayment
      ? [["Receipt No", rec.code], ["Date", docDate],
         ["Payment Type", str(d.type) || "Regular"], ["Status", rec.status]]
      : isVisit
        ? [["Visit No", rec.code], ["Visit Date", docDate],
           ...(str(d.visit_time) ? [["Visit Time", str(d.visit_time)] as [string, string]] : []),
           ["Status", rec.status]]
        : [[isInvoice ? "Invoice No" : "Quotation No", rec.code], ["Date", docDate],
           isQuotation && str(d.validity_date)
             ? ["Validity", fmtDate(str(d.validity_date))] as [string, string]
             : ["Status", rec.status] as [string, string]],
    projectLine,
    items: pdfItems, amountBox, detailRows, totals,
    words: isPayment ? undefined : str(d.amount_in_words) || amountInWords(grandTotal),
    bankLines: bankLines.length ? bankLines
      : (isInvoice || isQuotation) && str(s.bank_details)
        ? str(s.bank_details).split("\n").filter(Boolean) : undefined,
    terms: str(d.terms) || undefined,
    receivedBy: isPayment ? str(d.received_by) : undefined,
    footer: str(s.bill_footer)
      || "Please Make Cheques in Favor of Marwal Modern Builders.\nAll Disputes Subject to Neemkathana Jurisdiction.",
  };
}
export function downloadDocPdf(ctx: Ctx, def: ModuleDef, rec: Rec, toastMsg?: string) {
  if (isPrintable(def.entity)) downloadBillPdf(`${rec.code}.pdf`, billPdfModel(ctx, def, rec));
  else downloadPdf(`${rec.code}.pdf`, docTitle(def, rec), docLines(ctx, def, rec));
  ctx.toast(toastMsg ?? `${rec.code}.pdf downloaded.`);
}

export function AreaCard({ ctx, data }: { ctx: Ctx; data: Data }) {
  const bigha = bighaSqft(ctx.settings);
  const rows: { label: string; value: number; unit: string }[] = [];
  if (num(data.plot_area) > 0 && str(data.plot_area_unit))
    rows.push({ label: "Plot", value: num(data.plot_area), unit: str(data.plot_area_unit) });
  if (num(data.builtup_area) > 0 && str(data.builtup_area_unit))
    rows.push({ label: "Built-up", value: num(data.builtup_area), unit: str(data.builtup_area_unit) });
  if (!rows.length) return null;
  const est = num(data.estimated_area_amount) > 0 ? num(data.estimated_area_amount)
    : num(data.plot_area) > 0 && num(data.area_rate) > 0
      ? Math.round(num(data.plot_area) * num(data.area_rate) * 100) / 100 : 0;
  return (
    <div className="card side-panel p-5">
      <div className="font-display font-bold mb-3">Area</div>
      <div className="grid gap-4">
        {rows.map((r) => {
          const sqft = areaToSqft(r.value, r.unit, bigha) ?? 0;
          const e = areaEquivs(sqft, bigha);
          return (
            <div key={r.label}>
              <div className="text-sm font-semibold">
                {r.label}: <span className="tnum">{fmtArea(r.value)} {r.unit}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-2">
                {([["SQFT", e.SQFT], ["SQMTR", e.SQMTR], ["GAJ", e.GAJ],
                   ["BIGHA", e.BIGHA], ["ACRE", e.ACRE]] as [string, number][]).map(([u, v]) => (
                  <div key={u} className="rounded-xl px-3 py-2.5" style={{ background: "var(--brass-soft)" }}>
                    <div className="text-[11px] font-bold text-[var(--dim)]">{u}</div>
                    <div className="font-display font-bold tnum">{fmtArea(v)}</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {num(data.area_rate) > 0 && (
        <div className="text-sm mt-3 flex flex-wrap justify-between gap-2 border-t border-[#eef1f5] pt-2.5">
          <span className="text-[var(--dim)]">
            Area Rate {inr(num(data.area_rate))} per {str(data.plot_area_unit) || "unit"}
          </span>
          <b className="tnum">Estimated Area Amount {inr(est)}</b>
        </div>
      )}
      <div className="text-xs text-[var(--dim)] mt-2">
        1 GAJ = 9 SQFT Â· 1 SQMTR = 10.7639 SQFT Â· 1 ACRE = 43,560 SQFT Â·
        1 BIGHA = {fmtArea(bigha)} SQFT
      </div>
    </div>
  );
}

export function ViewModal(props: {
  ctx: Ctx; def: ModuleDef; record: Rec; onClose: () => void;
  onConvert: (rec: Rec, to: "project" | "invoice", billType?: "Basic" | "PAN") => void;
  onUpload: (def: ModuleDef, rec: Rec, file: File) => Promise<void>;
  onDeleteFile: (f: FileMeta) => void;
  onPreviewFile: (f: FileMeta) => void;
  onSaveChild: (entity: string, data: Data) => Promise<void>;
}) {
  const { ctx, def, record: rec } = props;
  const d = rec.data;
  const recFiles = ctx.files.filter((f) => f.recordId === rec.id);
  const [comment, setComment] = useState("");
  const [uploading, setUploading] = useState(false);
  const items = (Array.isArray(d.items) ? d.items : []) as Data[];

  const summary: [string, string][] = [];
  if (def.entity === "project") {
    summary.push(["Value", inr(num(d.project_value))],
      ["Total Invoiced", inr(num(d.total_invoiced))],
      ["Received", inr(num(d.total_received))],
      ["Project Balance", inr(num(d.outstanding))],
      ["Expenses", inr(num(d.total_expenses))],
      ["Site Visit Charges", inr(num(d.site_visit_total))],
      ["Contractor Paid", inr(num(d.contractor_paid))],
      ["Total Cost", inr(num(d.total_cost))],
      ["Profit Estimate", inr(num(d.profit_estimate))],
      ["Progress", `${num(d.progress_pct)}%`],
      ["Budget", inr(num(d.budget))]);
    const areaTxt = projectAreaText(d, bighaSqft(ctx.settings));
    if (areaTxt) summary.push(["Plot", areaTxt]);
    if (num(d.estimated_area_amount) > 0)
      summary.push(["Area Amount", inr(num(d.estimated_area_amount))]);
  }
  if (def.entity === "contractor")
    summary.push(["Contract", inr(num(d.contract_value))],
      ["Paid (opening + ERP expenses)", inr(num(d.paid_total))],
      ["Balance Payable", inr(num(d.balance_payable))]);
  if (def.entity === "site_visit")
    summary.push(["Charge", str(d.charge_method) || "Fixed Amount"],
      ["Site Visit Charges", inr(num(d.visit_charge))],
      ["Other Expenses", inr(num(d.other_expenses_total))],
      ["Final Total", inr(num(d.total_amount))]);
  if (def.entity === "drawing")
    summary.push(["Project", str(d.project_name) || "â€”"],
      ["Site", str(d.site_name) || "â€”"],
      ["Category", str(d.category) || "â€”"],
      ["Revision", str(d.version) || "R0"],
      ["Files", String(recFiles.length)]);
  if (def.entity === "payment_schedule")
    summary.push(["Due", inr(num(d.due_amount))],
      ["Received", inr(num(d.received_amount))],
      ["Remaining", inr(num(d.remaining_amount))],
      ["Status", str(d.schedule_status) || "Pending"]);
  if (def.entity === "invoice" || def.entity === "quotation")
    summary.push(["Type", str(d.bill_type) === "PAN" ? "PAN" : "Basic"],
      ["Grand Total", inr(num(d.grand_total))],
      ...(def.entity === "invoice"
        ? [["Paid", inr(num(d.paid_amount))], ["Outstanding", inr(num(d.outstanding_amount))]] as [string, string][]
        : []));
  const comments = def.entity === "task"
    ? ctx.by("task_comment").filter((c) => num(c.data.task_id) === rec.id) : [];

  return (
    <Modal wide={items.length > 0}
      title={`${rec.title || def.singular}`}
      sub={`${def.singular} Â· ${rec.code}${rec.status ? ` Â· ${rec.status}` : ""}`}
      onClose={props.onClose}>
      {summary.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-4">
          {summary.map(([k, v]) => (
            <div key={k} className="rounded-xl px-3.5 py-3" style={{ background: "var(--blue-soft)" }}>
              <div className="text-xs font-semibold text-[var(--dim)]">{k}</div>
              <div className="font-display font-bold tnum">{v}</div>
            </div>
          ))}
        </div>
      )}
      {def.entity === "project" && (
        <div className="mb-4"><AreaCard ctx={ctx} data={d} /></div>
      )}
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
        {def.fields.filter((f) => str(d[f.key]) !== "" && f.type !== "ref" && f.type !== "checkbox"
          && !(f.key === "gst_pct" && d.gst_applicable === false)).map((f) => (
          <div key={f.key} className={f.wide ? "sm:col-span-2" : ""}>
            <div className="text-xs font-semibold text-[var(--dim)]">{f.label}</div>
            <div className="whitespace-pre-wrap">
              {f.type === "date" ? fmtDate(str(d[f.key]))
                : f.key.includes("amount") || f.key.includes("value") || f.key.includes("salary")
                  || f.key.includes("budget") || f.key.includes("wage") || f.key.includes("rate")
                  || f.key.includes("balance") || f.key === "basic" || f.key === "allowances" || f.key === "deductions"
                  ? inr(num(d[f.key])) : str(d[f.key])}
            </div>
          </div>
        ))}
        {str(d.project_name) && (
          <div><div className="text-xs font-semibold text-[var(--dim)]">Project</div>
            <button className="font-semibold underline decoration-[var(--brass)] underline-offset-2"
              onClick={() => { if (rec.projectId) { props.onClose(); ctx.openProject(rec.projectId); } }}>
              {str(d.project_name)}</button></div>
        )}
        {num(d.sqft_equiv) > 0 && (
          <div><div className="text-xs font-semibold text-[var(--dim)]">Area</div>
            <div>{fmtArea(num(d.sqft_equiv))} SQFT</div></div>
        )}
      </div>

      {items.length > 0 && (
        <div className="mt-5">
          <div className="font-display font-bold mb-2">Items</div>
          <div className="grid gap-1.5 text-sm">
            {items.map((it, i) => (
              <div key={i} className="flex justify-between gap-3 border-b border-[#eef1f5] pb-1.5">
                <span>{i + 1}. {str(it.description)}
                  <span className="text-[var(--dim)]"> Â· {fmtArea(num(it.qty))} {str(it.unit)} Ã— {inr(num(it.rate))}
                    {it.sqft_equiv != null
                      ? ` (= ${areaEquivsText(num(it.qty), str(it.unit), bighaSqft(ctx.settings))})` : ""}</span></span>
                <span className="tnum font-semibold">{inr(num(it.amount))}</span>
              </div>
            ))}
            <div className="ml-auto max-w-xs w-full grid gap-1 mt-1">
              <div className="flex justify-between"><span className="text-[var(--dim)]">Subtotal</span><span className="tnum">{inr(num(d.subtotal))}</span></div>
              {num(d.discount_amount) > 0 && <div className="flex justify-between"><span className="text-[var(--dim)]">Discount</span><span className="tnum">âˆ’ {inr(num(d.discount_amount))}</span></div>}
              {d.gst_applicable === false
                ? <div className="flex justify-between"><span className="text-[var(--dim)]">GST</span>
                    <span>â€”</span></div>
                : str(d.gst_type).toUpperCase().includes("IGST")
                  ? <>
                      <div className="flex justify-between"><span className="text-[var(--dim)]">IGST ({fmtArea(num(d.gst_pct))}%)</span><span className="tnum">+ {inr(num(d.igst_amount) || num(d.gst_amount))}</span></div>
                    </>
                  : <>
                      <div className="flex justify-between"><span className="text-[var(--dim)]">CGST ({fmtArea(num(d.gst_pct) / 2)}%)</span><span className="tnum">+ {inr(num(d.cgst_amount))}</span></div>
                      <div className="flex justify-between"><span className="text-[var(--dim)]">SGST ({fmtArea(num(d.gst_pct) / 2)}%)</span><span className="tnum">+ {inr(num(d.sgst_amount))}</span></div>
                    </>}
              <div className="flex justify-between border-t border-[var(--border)] pt-1 font-bold">
                <span>Total</span><span className="tnum">{inr(num(d.grand_total))}</span></div>
              {def.entity === "invoice" && <>
                <div className="flex justify-between"><span className="text-[var(--dim)]">Paid</span><span className="tnum" style={{ color: "var(--green)" }}>{inr(num(d.paid_amount))}</span></div>
                <div className="flex justify-between font-bold"><span>Outstanding</span><span className="tnum">{inr(num(d.outstanding_amount))}</span></div>
              </>}
            </div>
          </div>
        </div>
      )}

      {def.entity === "site_visit" && (
        <div className="mt-5">
          <div className="font-display font-bold mb-2">Charges</div>
          <div className="grid gap-1.5 text-sm">
            <div className="flex justify-between border-b border-[#eef1f5] pb-1.5">
              <span>{str(d.charge_description) || "Site Visit Charges"} ({str(d.charge_method) || "Fixed Amount"}
                {str(d.charge_method) === "Area Based"
                  ? `: ${fmtArea(num(d.charge_area))} Sq. Ft. Ã— ${inr(num(d.rate_per_sqft))}` : ""})</span>
              <span className="tnum font-semibold">{inr(num(d.visit_charge))}</span>
            </div>
            {((Array.isArray(d.other_expenses) ? d.other_expenses : []) as Data[]).map((e, i) => (
              <div key={i} className="flex justify-between border-b border-[#eef1f5] pb-1.5">
                <span>{str(e.description) || "Other Expense"}
                  {str(e.date) ? <span className="text-[var(--dim)]"> Â· {fmtDate(str(e.date))}</span> : null}
                  {str(e.remarks) ? <span className="text-[var(--dim)]"> Â· {str(e.remarks)}</span> : null}</span>
                <span className="tnum font-semibold">{inr(num(e.amount))}</span>
              </div>
            ))}
            <div className="flex justify-between"><span className="text-[var(--dim)]">Expenses</span>
              <span className="tnum">{inr(num(d.other_expenses_total))}</span></div>
            <div className="flex justify-between border-t border-[var(--border)] pt-1.5 font-bold">
              <span>Total</span><span className="tnum">{inr(num(d.total_amount))}</span></div>
          </div>
        </div>
      )}

      {def.entity === "drawing" && Array.isArray(d.revision_history)
        && (d.revision_history as Data[]).length > 0 && (
        <div className="mt-5">
          <div className="font-display font-bold mb-2">Revisions</div>
          <div className="grid gap-1.5 text-sm">
            {(d.revision_history as Data[]).map((r, i) => (
              <div key={i} className="flex flex-wrap justify-between gap-2 border-b border-[#eef1f5] pb-1.5">
                <span><b>{str(r.version)}</b> Â· {str(r.file_name) || "File replaced"}
                  {str(r.notes) ? <span className="text-[var(--dim)]"> Â· {str(r.notes)}</span> : null}</span>
                <span className="text-[var(--dim)]">{fmtDate(str(r.date))} Â· {str(r.by)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {def.entity === "task" && (
        <div className="mt-5">
          <div className="font-display font-bold mb-2 flex items-center gap-2">
            <MessageSquare size={17} /> Comments ({comments.length})</div>
          <div className="grid gap-2 mb-3">
            {comments.length === 0 && <div className="text-sm text-[var(--dim)]">No comments.</div>}
            {comments.map((c) => (
              <div key={c.id} className="rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-sm">
                <div>{str(c.data.comment)}</div>
                <div className="text-xs text-[var(--dim)] mt-1">
                  {str(c.data.author) || ctx.role} Â· {new Date(c.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                </div>
                <div className="flex gap-2 mt-1.5">
                  {ctx.perm.edit && <button className="text-xs font-semibold underline"
                    onClick={() => { props.onClose(); ctx.openForm(SECONDARY.task_comment!, c); }}>Edit</button>}
                  {ctx.perm.delete && <button className="text-xs font-semibold underline" style={{ color: "var(--red)" }}
                    onClick={() => ctx.askDelete(SECONDARY.task_comment!, c)}>Delete</button>}
                </div>
              </div>
            ))}
          </div>
          {ctx.perm.create && (
            <div className="flex gap-2">
              <input aria-label="Add a comment" className="inp" placeholder="Comment"
                value={comment} onChange={(e) => setComment(e.target.value)} />
              <button className="btn btn-primary" onClick={async () => {
                if (!comment.trim()) { ctx.toast("Write a comment.", false); return; }
                await props.onSaveChild("task_comment", {
                  comment: comment.trim(), author: ctx.role, task_id: rec.id,
                  project_id: rec.projectId ?? "", project_name: str(d.project_name),
                });
                setComment("");
              }}>Add</button>
            </div>
          )}
        </div>
      )}


      {(() => {
        const links: { label: string; rec: Rec }[] = [];
        const addLink = (label: string, entity: string, id: unknown) => {
          const r = ctx.by(entity).find((x) => x.id === num(id));
          if (r && r.id !== rec.id) links.push({ label, rec: r });
        };
        if (rec.projectId && def.entity !== "project") addLink("Project", "project", rec.projectId);
        addLink("Invoice", "invoice", d.invoice_id);
        addLink("Quotation", "quotation", d.source_quotation_id);
        addLink("Contractor", "contractor", d.contractor_id);
        addLink("Quotation", "quotation", d.quotation_id);
        addLink("Site Visit", "site_visit", d.site_visit_id);
        addLink("Schedule", "payment_schedule", d.schedule_id);
        addLink("Task", "task", d.task_id);
        // Children / connected records (same database record, clickable).
        const children: { label: string; rec: Rec }[] = [];
        const addChildren = (label: string, rows: Rec[]) =>
          rows.slice(0, 8).forEach((r) => children.push({ label, rec: r }));
        if (def.entity === "invoice")
          addChildren("Payment", ctx.by("payment").filter((x) => num(x.data.invoice_id) === rec.id));
        if (def.entity === "quotation") {
          addChildren("Converted", ctx.records.filter((x) => num(x.data.source_quotation_id) === rec.id));
          if (rec.projectId) addLink("Project", "project", rec.projectId);
        }
        if (def.entity === "contractor")
          addChildren("Expense", ctx.by("expense")
            .filter((x) => num(x.data.contractor_id) === rec.id));
        if (def.entity === "project") {
          addChildren("Quotation", ctx.by("quotation").filter((x) => x.projectId === rec.id));
          addChildren("Invoice", ctx.by("invoice").filter((x) => x.projectId === rec.id));
          addChildren("Payment", ctx.by("payment").filter((x) => x.projectId === rec.id));
          addChildren("Site Visit", ctx.by("site_visit").filter((x) => x.projectId === rec.id));
          addChildren("Drawing", ctx.by("drawing").filter((x) => x.projectId === rec.id));
        }
        if (def.entity === "site_visit")
          addChildren("Drawing", ctx.by("drawing").filter((x) => num(x.data.site_visit_id) === rec.id));
        if (def.entity === "payment_schedule")
          addChildren("Payment", ctx.by("payment").filter((x) => num(x.data.schedule_id) === rec.id));
        const allLinks = [...links, ...children];
        if (!allLinks.length) return null;
        return (
          <div className="mt-5">
            <div className="font-display font-bold mb-2">Linked</div>
            <div className="flex flex-wrap gap-2">
              {allLinks.map((l, i) => (
                <button key={`${l.label}-${l.rec.entity}-${l.rec.id}-${i}`}
                  className="btn btn-ghost btn-sm"
                  aria-label={`Open linked ${l.label} ${l.rec.code}`}
                  onClick={() => { props.onClose(); ctx.openRecord(l.rec); }}>
                  {l.label}: {l.rec.code} Â· {l.rec.title}
                  {l.rec.amount ? ` Â· ${inr(l.rec.amount)}` : ""}
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      <div className="mt-5">
        <div className="font-display font-bold mb-2 flex items-center gap-2">
          <Paperclip size={17} /> Files ({recFiles.length})</div>
        {recFiles.length === 0 && (
          <div className="text-sm text-[var(--dim)] mb-2">
            No files.
          </div>
        )}
        <div className="grid gap-2 mb-3">
          {recFiles.map((f) => (
            <div key={f.id} className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-sm">
              <FileText size={17} className="text-[var(--dim)] flex-none" />
              <span className="flex-1 min-w-0 truncate font-medium">{f.name}</span>
              <span className="text-xs text-[var(--dim)]">{(f.size / 1024).toFixed(0)} KB</span>
              <button className="btn btn-ghost btn-sm" onClick={() => props.onPreviewFile(f)}>
                {f.mime.startsWith("image/") || f.mime === "application/pdf" ? "Preview" : "Download"}
              </button>
              {(ctx.perm.delete || ctx.perm.edit) && (
                <button className="icon-btn" aria-label={`Delete file ${f.name}`}
                  onClick={() => props.onDeleteFile(f)}><Trash2 size={15} /></button>
              )}
            </div>
          ))}
        </div>
        {(ctx.perm.create || ctx.perm.edit) && def.entity === "drawing" && recFiles.length > 0 && (
          <label className="btn btn-primary cursor-pointer mr-2">
            <Upload size={16} /> {uploading ? "Uploadingâ€¦" : "New Revision"}
            <input type="file" className="hidden" aria-label="Replace drawing file"
              accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploading(true);
                try {
                  await props.onUpload(def, rec, file);
                  const cur = str(d.version) || "R0";
                  const m = /^R(\d+)$/i.exec(cur.trim());
                  const next = m ? `R${Number(m[1]) + 1}` : `${cur}-R1`;
                  await ctx.updateRecord(def, rec, {
                    ...d, version: next, date: ctx.today,
                    revision_history: [
                      ...((Array.isArray(d.revision_history) ? d.revision_history : []) as Data[]),
                      { version: cur, file_name: recFiles[0]?.name ?? "", date: ctx.today,
                        by: ctx.role, notes: str(d.revision_notes) },
                    ],
                  });
                  ctx.toast(`Revision ${next}.`);
                } finally { setUploading(false); }
                e.target.value = "";
              }} />
          </label>
        )}
        {(ctx.perm.create || ctx.perm.edit) && (
          <label className="btn btn-ghost cursor-pointer">
            <Upload size={16} /> {uploading ? "Uploadingâ€¦" : "Upload"}
            <input type="file" className="hidden" aria-label="Upload file"
              accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploading(true);
                try { await props.onUpload(def, rec, file); } finally { setUploading(false); }
                e.target.value = "";
              }} />
          </label>
        )}
      </div>

      <div className="flex flex-wrap gap-2 mt-6 sticky bottom-0 bg-white py-2">
        {isPrintable(def.entity) && ctx.perm.export && (
          <button className="btn btn-primary min-h-[44px]" aria-label={`Print ${rec.code}`}
            onClick={() => ctx.openPrint(def, rec)}>
            <Printer size={16} /> {t(ctx.lang, "Print")}
            {def.entity === "payment" ? " Receipt" : ""}</button>
        )}
        {["invoice", "quotation", "payment", "site_visit"].includes(def.entity)
          && (!isPrintable(def.entity) || ctx.perm.export) && (
          <button className="btn btn-brass" aria-label={`Download PDF ${rec.code}`}
            onClick={() => downloadDocPdf(ctx, def, rec)}>
            <Download size={16} /> PDF</button>
        )}
        {def.entity === "quotation" && ctx.perm.create && (
          <>
            {!ctx.records.some((x) => x.entity === "project" && num(x.data.source_quotation_id) === rec.id)
              && !rec.projectId && (
              <button className="btn btn-primary" onClick={() => props.onConvert(rec, "project")}>
                To Project</button>
            )}
            <button className="btn btn-ghost" onClick={() => ctx.duplicateRecord(def, rec)}>
              Duplicate</button>
            {!ctx.records.some((x) => x.entity === "invoice" && num(x.data.source_quotation_id) === rec.id) && (
              <>
                <button className="btn btn-ghost" aria-label="Convert to Basic Invoice"
                  onClick={() => props.onConvert(rec, "invoice", "Basic")}>
                  Basic Invoice</button>
                <button className="btn btn-ghost" aria-label="Convert to PAN Invoice"
                  onClick={() => props.onConvert(rec, "invoice", "PAN")}>
                  PAN Invoice</button>
              </>
            )}
            {str(d.converted_code) && (
              <span className="chip" style={{ background: "var(--green-soft)", color: "var(--green)" }}>
                Converted â†’ {str(d.converted_code)}</span>
            )}
          </>
        )}
        {def.entity === "project" && (
          <button className="btn btn-primary" onClick={() => { props.onClose(); ctx.openProject(rec.id); }}>
            Open</button>
        )}
        {ctx.perm.edit && (
          <button className="btn btn-ghost" onClick={() => { props.onClose(); ctx.openForm(def, rec); }}>
            <Pencil size={16} /> Edit</button>
        )}
        {ctx.perm.delete && (
          <button className="btn btn-ghost" style={{ color: "var(--red)" }}
            onClick={() => ctx.askDelete(def, rec)}><Trash2 size={16} /> Delete</button>
        )}
        <button className="btn btn-ghost ml-auto" onClick={props.onClose}>Close</button>
      </div>
    </Modal>
  );
}

/* ---------------- Dashboard ---------------- */
function Kpi(props: { label: string; value: string; sub?: string; icon: typeof Wallet; color?: string; onClick?: () => void }) {
  const Icon = props.icon;
  const color = props.color ?? "var(--brass)";
  return (
    <button onClick={props.onClick} className="card kpi-card p-4 text-left min-w-0 w-full overflow-hidden">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] font-semibold text-[var(--dim)] pt-1">{props.label}</span>
        <span className="kpi-icon" style={{ background: "var(--surface-alt)", color }}>
          <Icon size={17} />
        </span>
      </div>
      <div className="font-display font-bold text-[22px] leading-tight mt-1 tnum break-words">{props.value}</div>
      {props.sub && <div className="text-xs text-[var(--dim)] mt-1 break-words leading-snug">{props.sub}</div>}
    </button>
  );
}

export type ScheduleRow = {
  key: string; description: string; client: string; project: string;
  dueAmount: number; dueDate: string; received: number; remaining: number;
  status: string; rec: Rec;
 countsInTotal?: boolean };
export function paymentScheduleRows(ctx: Ctx): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  for (const inv of ctx.by("invoice")) {
    if (!isBillableInvoice(inv)) continue;
    const remaining = num(inv.data.outstanding_amount);
    const receivedAmt = num(inv.data.paid_amount);
    const status = remaining <= 0 ? "Received"
      : str(inv.data.due_date) && str(inv.data.due_date) < ctx.today ? "Overdue"
      : receivedAmt > 0 ? "Partially Paid" : "Pending";
    rows.push({
      key: `inv-${inv.id}`,
      description: `Invoice ${inv.code}`,
      client: str(inv.data.client_name), project: str(inv.data.project_name),
      dueAmount: num(inv.data.grand_total), dueDate: str(inv.data.due_date),
      received: receivedAmt, remaining, status, rec: inv,
    });
  }
  for (const sch of ctx.by("payment_schedule")) {
    rows.push({
      key: `sch-${sch.id}`,
      description: sch.title,
      client: str(sch.data.client_name), project: str(sch.data.project_name),
      dueAmount: num(sch.data.due_amount), dueDate: str(sch.data.due_date),
      received: num(sch.data.received_amount), remaining: num(sch.data.remaining_amount),
      status: str(sch.data.schedule_status) || "Pending", rec: sch,
      // Invoice-linked schedule stages are already inside the invoice row's
      // outstanding, so totals must not count them twice.
      countsInTotal: !(num(sch.data.invoice_id) > 0),
    });
  }
  return rows.sort((a, b) =>
    (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31"));
}

function Dashboard({ ctx }: { ctx: Ctx }) {
  const projects = ctx.by("project");
  const active = projects.filter((x) => ["Active", "Upcoming", "On Hold"].includes(x.status));
  const board = (active.length ? active : projects).slice(0, 6);
  const payments = ctx.by("payment").filter((x) => x.status === "Received");
  const received = payments.reduce((sum, x) => sum + x.amount, 0);
  const projectValue = projects.reduce((sum, x) => sum + num(x.data.project_value), 0);
  const drawings = ctx.by("drawing");
  const issued = drawings.filter((d) => ["Issued", "Approved"].includes(d.status));
  const upcomingVisits = ctx.by("site_visit")
    .filter((v) => str(v.data.visit_date) >= ctx.today && v.status !== "Cancelled")
    .sort((a, b) => str(a.data.visit_date).localeCompare(str(b.data.visit_date)));
  const pendingTasks = ctx.by("task").filter((t) => t.status !== "Completed")
    .sort((a, b) => str(a.data.due_date || "9999").localeCompare(str(b.data.due_date || "9999")));
  const invoices = ctx.by("invoice").filter(isBillableInvoice);
  const invoiceOutstanding = invoices.reduce((sum, i) => sum + num(i.data.outstanding_amount), 0);
  const schedule = paymentScheduleRows(ctx);
  const overduePayments = schedule.filter((r) => r.remaining > 0 && r.status === "Overdue" && r.countsInTotal !== false);
  const empty = ctx.records.filter((r) => r.entity !== "notification").length === 0;
  const stats: [string, string, string][] = [
    ["Active", String(active.length), "projects"],
    ["Drawings", String(drawings.length), "drawings"],
    ["Visits", String(upcomingVisits.length), "site-visits"],
    ["Due", inr(invoiceOutstanding), "payments"],
  ];
  return (
    <div className="grid gap-6">
      <SheetHead no={`Studio Â· ${fmtDate(ctx.today)}`} title="Studio Board"
        right={ctx.perm.create ? (
          <button className="btn btn-primary" onClick={() => ctx.openForm(ALL_DEFS.project!)}>
            <Plus size={17} /> New Project</button>
        ) : undefined} />
      <div className="dim-line mono text-[11px] tracking-[.14em] uppercase">
        <span>Concept â€” Design â€” Drawings â€” Approval â€” Site â€” Handover</span>
      </div>

      <div className="card kpi-strip grid grid-cols-2 lg:grid-cols-4 overflow-hidden">
        {stats.map(([label, value, page], i) => (
          <button key={label} onClick={() => ctx.navigate(page)}
            className={`px-5 py-4 text-left hover:bg-[var(--surface-alt)] ${i > 0 ? "border-l border-[var(--border)]" : ""} ${i === 2 ? "max-lg:border-l-0" : ""} ${i >= 2 ? "max-lg:border-t max-lg:border-[var(--border)]" : ""}`}>
            <span className="sheet-no block">{label}</span>
            <span className="block font-display font-extrabold text-[26px] leading-none tnum mt-2">{value}</span>
            {label === "Drawings" && <span className="text-xs text-[var(--dim)]">{issued.length} issued</span>}
            {label === "Due" && overduePayments.length > 0 &&
              <span className="text-xs font-semibold" style={{ color: "var(--red)" }}>{overduePayments.length} overdue</span>}
            {label === "Active" && <span className="text-xs text-[var(--dim)]">{inr(projectValue)} Â· {inr(received)} received</span>}
            {label === "Visits" && <span className="text-xs text-[var(--dim)]">{upcomingVisits[0] ? fmtDate(str(upcomingVisits[0].data.visit_date)) : "â€”"}</span>}
            {label === "Due" && overduePayments.length === 0 && <span className="text-xs text-[var(--dim)]">{invoices.length} invoices</span>}
          </button>
        ))}
      </div>

      {empty ? (
        <div className="empty-state p-10 text-center">
          <ElevationArt seed={1} className="w-[280px] max-w-full h-[104px] mx-auto" />
          <div className="font-display font-bold text-lg mt-3 mb-4">No projects</div>
          {ctx.perm.create && (
            <button className="btn btn-primary" onClick={() => ctx.openForm(ALL_DEFS.project!)}>
              <Plus size={17} /> New Project</button>
          )}
        </div>
      ) : (
        <div className="grid xl:grid-cols-3 gap-5 items-start">
          <section className="xl:col-span-2 grid gap-3">
            <div className="flex items-center justify-between">
              <span className="sheet-no">PRJ Â· Projects</span>
              <button className="text-sm font-semibold text-[var(--dim)] hover:text-[var(--text)]"
                onClick={() => ctx.navigate("projects")}>All {projects.length}</button>
            </div>
            {board.length === 0
              ? <div className="empty-state p-8 text-center">
                  <ElevationArt seed={1} className="w-[280px] max-w-full h-[104px] mx-auto" />
                  <div className="font-display font-bold mt-2">No projects</div>
                </div>
              : <div className="grid sm:grid-cols-2 gap-4">
                  {board.map((pr) => <ProjectSheetCard key={pr.id} ctx={ctx} p={pr} />)}
                </div>}
          </section>
          <aside className="grid gap-4">
            <div className="card side-panel p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="sheet-no">DWG Â· Issued</span>
                <button className="text-sm font-semibold text-[var(--dim)]"
                  onClick={() => ctx.navigate("drawings")}>Register</button>
              </div>
              {drawings.length === 0
                ? <div className="text-sm text-[var(--dim)]">None</div>
                : drawings.slice(0, 5).map((d) => (
                  <button key={d.id} className="row-link block w-full text-left py-2.5 border-b border-[#eef1f5] last:border-0"
                    onClick={() => ctx.openRecord(d)}>
                    <span className="flex justify-between gap-2">
                      <span className="text-sm font-medium truncate">{d.title}</span><Chip s={d.status} />
                    </span>
                    <span className="mono block text-[11px] mt-0.5" style={{ color: "#4a6b8a" }}>
                      {str(d.data.drawing_number) || d.code} Â· {str(d.data.version) || "R0"} Â· {str(d.data.project_name)}
                    </span>
                  </button>))}
            </div>
            <div className="card side-panel p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="sheet-no">Site Â· Visits</span>
                <button className="text-sm font-semibold text-[var(--dim)]"
                  onClick={() => ctx.navigate("site-visits")}>Diary</button>
              </div>
              {upcomingVisits.length === 0
                ? <div className="text-sm text-[var(--dim)]">None</div>
                : upcomingVisits.slice(0, 4).map((v) => (
                  <button key={v.id} className="row-link block w-full text-left py-2.5 border-b border-[#eef1f5] last:border-0"
                    onClick={() => ctx.openRecord(v)}>
                    <span className="block text-sm font-medium truncate">{v.title}</span>
                    <span className="mono block text-[11px] mt-0.5" style={{ color: "#4a6b8a" }}>
                      {fmtDate(str(v.data.visit_date))} Â· {str(v.data.project_name)}</span>
                  </button>))}
            </div>
            <div className="card side-panel p-5">
              <span className="sheet-no">Studio Â· Tasks</span>
              <div className="mt-2">
              {pendingTasks.length === 0
                ? <div className="text-sm text-[var(--dim)]">None</div>
                : pendingTasks.slice(0, 4).map((tk) => (
                  <button key={tk.id} className="row-link block w-full text-left py-2.5 border-b border-[#eef1f5] last:border-0"
                    onClick={() => ctx.openRecord(tk)}>
                    <span className="block text-sm font-medium truncate">{tk.title}</span>
                    <span className="mono block text-[11px] mt-0.5"
                      style={{ color: str(tk.data.due_date) && str(tk.data.due_date) < ctx.today ? "var(--red)" : "#4a6b8a" }}>
                      {fmtDate(str(tk.data.due_date))} Â· {tk.status} Â· {str(tk.data.project_name)}</span>
                  </button>))}
              </div>
            </div>
            <div className="card side-panel p-5">
              <span className="sheet-no">Activity</span>
              <div className="mt-2">
              {ctx.activity.length === 0
                ? <div className="text-sm text-[var(--dim)]">None</div>
                : ctx.activity.slice(0, 4).map((a) => (
                  <div key={a.id} className="py-2.5 border-b border-[#eef1f5] last:border-0">
                    <span className="block text-sm font-medium truncate">{a.title || a.entity}</span>
                    <span className="mono block text-[11px] mt-0.5" style={{ color: "#4a6b8a" }}>
                      {a.action} Â· {new Date(a.createdAt).toLocaleDateString("en-IN")}</span>
                  </div>))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

/* ---------------- Project detail ---------------- */
function ProjectDetail(props: { ctx: Ctx; project: Rec; onBack: () => void }) {
  const { ctx, project: p } = props;
  const [tab, setTab] = useState("Overview");
  const tabs = ["Overview", "Drawings", "Site Visits", "Tasks", "Quotations",
    "Invoices", "Payments", "Documents", "Progress", "Expenses",
    "Contractors", "Client", "Reports"];
  const linked = (entity: string) => ctx.by(entity).filter((r) => r.projectId === p.id);
  const prefill: Data = { project_id: p.id, project_name: p.title,
    client_id: num(p.data.client_id) || "", client_name: str(p.data.client_name),
    client_phone: str(p.data.client_phone), client_email: str(p.data.client_email),
    client_address: str(p.data.client_address), location: str(p.data.location),
    site_name: str(p.data.location) || p.title };
  const received = linked("payment").filter((x) => x.status === "Received").reduce((s, x) => s + x.amount, 0);
  const expTotal = linked("expense").filter((x) => x.status !== "Rejected")
    .reduce((s, x) => s + x.amount, 0);
  const visitTotal = linked("site_visit").filter((x) => x.status !== "Cancelled")
    .reduce((s, x) => s + x.amount, 0);

  const list = (entity: string) => (
    <ListView ctx={ctx} def={ALL_DEFS[entity]!} records={linked(entity)}
      prefill={prefill} hideProjectFilter />
  );

  const tabCounts: Record<string, number> = {
    Tasks: linked("task").length, "Site Visits": linked("site_visit").length,
    Quotations: linked("quotation").length, Invoices: linked("invoice").length,
    Payments: linked("payment").length,
    Expenses: linked("expense").length,
    Contractors: ctx.by("contractor").filter((c) => c.projectId === p.id).length,
    Drawings: linked("drawing").length, Documents: linked("document").length,
    Progress: linked("daily_progress").length,
  };
  const tb: [string, string][] = [
    ["Project", p.code], ["Client", str(p.data.client_name) || "â€”"],
    ["Location", str(p.data.location) || "â€”"],
    ["Area", projectAreaText(p.data, bighaSqft(ctx.settings)) || "â€”"],
    ["Stage", stageOf(p.data, p.status)],
    ["Value", inr(num(p.data.project_value))],
  ];
  return (
    <div className="grid gap-4">
      <section className="card overflow-hidden">
        <div className="sheet-band px-4 sm:px-6 pt-4 pb-0">
          <div className="flex flex-wrap items-start gap-3">
            <button className="icon-btn bg-white" aria-label="Back to projects" onClick={props.onBack}><ArrowLeft size={18} /></button>
            <div className="flex-1 min-w-[220px]">
              <div className="sheet-no">{p.code}{str(p.data.category) ? ` Â· ${str(p.data.category)}` : ""}</div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <h1 className="font-display font-bold text-[28px] leading-tight">{p.title}</h1>
                <Chip s={p.status} />
              </div>
              <div className="text-sm text-[var(--dim)] mt-1">
                <b className="text-[var(--text)]">{str(p.data.client_name) || "â€”"}</b>
                {str(p.data.location) ? ` Â· ${str(p.data.location)}` : ""}
                {(str(p.data.client_phone) || str(p.data.client_email)) && (
                  <span className="mono block text-[12px] mt-0.5">
                    {[str(p.data.client_phone), str(p.data.client_email)].filter(Boolean).join(" Â· ")}
                  </span>
                )}
              </div>
            </div>
            <ElevationArt seed={p.id} className="w-[240px] h-[86px] hidden md:block" />
            <div className="flex flex-wrap gap-2">
              {ctx.perm.edit && (
                <button className="btn btn-ghost bg-white" onClick={() => ctx.openForm(ALL_DEFS.project!, p)}>
                  <Pencil size={16} /> Edit</button>
              )}
              {ctx.perm.delete && (
                <button className="btn btn-ghost bg-white" style={{ color: "var(--red)" }}
                  onClick={() => ctx.askDelete(ALL_DEFS.project!, p)}><Trash2 size={16} /> Delete</button>
              )}
            </div>
          </div>
        </div>
        <div className="px-4 sm:px-6 py-4 grid lg:grid-cols-[1fr_300px] gap-5 items-start">
          <div>
            <StageTracker ctx={ctx} project={p} />
            <div className="flex items-center gap-3 mt-4">
              <div className="progress-track flex-1" role="progressbar" aria-valuenow={num(p.data.progress_pct)}
                aria-valuemin={0} aria-valuemax={100} aria-label="Project work progress">
                <div className="progress-fill" style={{ width: `${Math.min(100, num(p.data.progress_pct))}%` }} />
              </div>
              <span className="mono text-sm font-semibold">{num(p.data.progress_pct)}%</span>
            </div>
            <div className="dim-line mono text-[11px] mt-3">
              <span>{projectAreaText(p.data, bighaSqft(ctx.settings)) || p.code}</span>
            </div>
          </div>
          <div className="title-block">
            {tb.map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3 px-3 py-1.5">
                <span className="tb-k">{k}</span>
                <span className="mono text-[12.5px] font-medium text-right truncate">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Kpi label="Value" value={inr(num(p.data.project_value))} icon={TrendingUp} />
        <Kpi label="Invoiced" value={inr(num(p.data.total_invoiced))} icon={FileText}
          sub={`Outstanding ${inr(num(p.data.invoice_outstanding))}`} />
        <Kpi label="Received" value={inr(received)} icon={IndianRupee} color="var(--green)" />
        <Kpi label="Balance" value={inr(num(p.data.outstanding))} icon={Wallet} color="var(--red)" />
        <Kpi label="Profit" value={inr(num(p.data.profit_estimate))} icon={TrendingUp}
          color={num(p.data.profit_estimate) >= 0 ? "var(--green)" : "var(--red)"} />
      </div>

      <div className="flex gap-2 overflow-x-auto scroll-thin pb-1 -mx-1 px-1">
        {tabs.map((tb) => (
          <button key={tb} className={`tab-btn ${tab === tb ? "active" : ""}`} onClick={() => setTab(tb)}>
            {tb}{tabCounts[tb] ? <span className="ml-1.5 opacity-75 tnum">({tabCounts[tb]})</span> : null}
          </button>
        ))}
      </div>

      {tab === "Overview" && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="card side-panel p-5">
            <div className="font-display font-bold mb-3">Overview</div>
            <div className="grid gap-2.5 text-sm">
              {([
                ["Category", str(p.data.category)], ["Status", p.status], ["Stage", stageOf(p.data, p.status)],
                ["Location", str(p.data.location)], ["Address", str(p.data.address)],
                ["Start", fmtDate(str(p.data.start_date))],
                ["Completion", fmtDate(str(p.data.expected_completion))],
                ["Completed", fmtDate(str(p.data.actual_completion))],
                ["Budget", inr(num(p.data.budget))], ["Value", inr(num(p.data.project_value))],
                ["Plot", num(p.data.plot_area) > 0
                  ? `${fmtArea(num(p.data.plot_area))} ${str(p.data.plot_area_unit)} = ${areaEquivsText(num(p.data.plot_area), str(p.data.plot_area_unit), bighaSqft(ctx.settings))}` : ""],
                ["Built-up", num(p.data.builtup_area) > 0
                  ? `${fmtArea(num(p.data.builtup_area))} ${str(p.data.builtup_area_unit)} = ${areaEquivsText(num(p.data.builtup_area), str(p.data.builtup_area_unit), bighaSqft(ctx.settings))}` : ""],
                ["Area Amount", num(p.data.estimated_area_amount) > 0
                  ? inr(num(p.data.estimated_area_amount)) : ""],
                ["Architect", str(p.data.architect)], ["Manager", str(p.data.project_manager)],
                ["Description", str(p.data.description)],
              ] as [string, string][]).filter(([, v]) => v && v !== "â€”").map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-[#eef1f5] pb-1.5">
                  <span className="text-[var(--dim)]">{k}</span><span className="text-right font-medium whitespace-pre-wrap">{v}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              {ctx.perm.create && <>
                <button className="btn btn-brass btn-sm" onClick={() => ctx.openForm(ALL_DEFS.payment!, null, prefill)}>Payment</button>
                <button className="btn btn-ghost btn-sm" onClick={() => ctx.openForm(ALL_DEFS.task!, null, prefill)}>Task</button>
                <button className="btn btn-ghost btn-sm" onClick={() => ctx.openForm(ALL_DEFS.daily_progress!, null, prefill)}>Progress</button>
                <button className="btn btn-ghost btn-sm" onClick={() => ctx.openForm(ALL_DEFS.drawing!, null, prefill)}>Drawing</button>
              </>}
            </div>
          </div>
          <div className="grid gap-4">
            <AreaCard ctx={ctx} data={p.data} />
            <div className="card side-panel p-5">
              <div className="font-display font-bold mb-2">Records</div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {([["Quotations", "quotation", "Quotations"], ["Invoices", "invoice", "Invoices"],
                  ["Payments", "payment", "Payments"], ["Site Visits", "site_visit", "Site Visits"],
                  ["Drawings", "drawing", "Drawings"], ["Tasks", "task", "Tasks"],
                  ["Expenses", "expense", "Expenses"], ["Documents", "document", "Documents"],
                  ["Progress", "daily_progress", "Progress"],
                ] as [string, string, string][]).map(([label, entity, target]) => (
                  <button key={entity} className="flex justify-between rounded-lg bg-[var(--surface-alt)] px-3 py-2"
                    onClick={() => setTab(target)}>
                    <span>{label}</span><b>{linked(entity).length}</b>
                  </button>
                ))}
              </div>
            </div>
            <div className="card side-panel p-5">
              <div className="font-display font-bold mb-2">Progress</div>
              {linked("daily_progress").length === 0
                ? <div className="text-sm text-[var(--dim)]">No progress.</div>
                : linked("daily_progress").slice(0, 3).map((r) => (
                  <button key={r.id} className="block w-full text-left py-1.5 border-b border-[#eef1f5] last:border-0"
                    onClick={() => ctx.openRecord(r)}>
                    <div className="text-sm font-medium">{fmtDate(str(r.data.report_date))} Â· {num(r.data.work_pct)}% complete</div>
                    <div className="text-[13px] text-[var(--dim)] truncate">{str(r.data.work_completed)}</div>
                  </button>))}
            </div>
          </div>
        </div>
      )}
      {tab === "Client" && (
        <div className="grid gap-4 max-w-2xl">
        <AreaCard ctx={ctx} data={p.data} />
        <div className="card side-panel p-5">
          <div className="font-display font-bold mb-3">Client</div>
          <div className="grid gap-2.5 text-sm">
            {(() => {
              const linkedClient = ctx.by("client").find((c) => c.id === num(p.data.client_id));
              return ([["Name", str(p.data.client_name)],
                ["Contact Person", str(linkedClient?.data.contact_person)],
                ["Mobile", str(p.data.client_phone)],
                ["Email", str(p.data.client_email)],
                ["Company", str(linkedClient?.data.company_name)],
                ["GSTIN", str(linkedClient?.data.gstin) || str(p.data.client_gstin)],
                ["Address", str(p.data.client_address)],
                ["Notes", str(linkedClient?.data.notes)],
              ] as [string, string][]).filter(([, v]) => v);
            })().map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-[#eef1f5] pb-1.5">
                <span className="text-[var(--dim)]">{k}</span><span className="font-medium text-right">{v || "â€”"}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 mt-4">
            {ctx.perm.edit && <button className="btn btn-primary btn-sm"
              onClick={() => {
                const linkedClient = ctx.by("client").find((c) => c.id === num(p.data.client_id));
                if (linkedClient) ctx.openForm(ALL_DEFS.client!, linkedClient);
                else ctx.openForm(ALL_DEFS.project!, p);
              }}>Edit</button>}
            {str(p.data.client_phone) && (
              <a className="btn btn-ghost btn-sm" href={`tel:${str(p.data.client_phone).replace(/\s/g, "")}`}>Call</a>
            )}
          </div>
          <div className="font-display font-bold mt-6 mb-2">Payments</div>
          {linked("payment").length === 0
            ? <div className="text-sm text-[var(--dim)]">No payments.</div>
            : linked("payment").map((r) => (
              <button key={r.id} className="flex w-full justify-between py-1.5 border-b border-[#eef1f5] text-sm"
                onClick={() => ctx.openRecord(r)}>
                <span>{r.code} Â· {fmtDate(str(r.data.date))} Â· {r.status}</span>
                <b className="tnum">{inr(r.amount)}</b>
              </button>))}
        </div>
        </div>
      )}
      {tab === "Tasks" && list("task")}
      {tab === "Quotations" && list("quotation")}
      {tab === "Invoices" && list("invoice")}
      {tab === "Site Visits" && (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Visits" value={String(linked("site_visit").length)} icon={MapPin} />
            <Kpi label="Total" value={inr(visitTotal)} icon={IndianRupee} />
            <Kpi label="Charges" value={inr(linked("site_visit").filter((v) => v.status !== "Cancelled").reduce((sum, v) => sum + num(v.data.visit_charge), 0))} icon={Receipt} />
            <Kpi label="Other Expenses" value={inr(linked("site_visit").filter((v) => v.status !== "Cancelled").reduce((sum, v) => sum + num(v.data.other_expenses_total), 0))} icon={Wallet} />
          </div>
          {list("site_visit")}
          <div>
            <div className="font-display font-bold mb-2">Drawings</div>
            <ListView ctx={ctx} def={ALL_DEFS.drawing!} records={linked("drawing")}
              prefill={prefill} hideProjectFilter />
          </div>
        </div>
      )}
      {tab === "Payments" && (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Value" value={inr(num(p.data.project_value))} icon={TrendingUp} />
            <Kpi label="Invoiced" value={inr(num(p.data.total_invoiced))} icon={FileText} />
            <Kpi label="Received" value={inr(received)} icon={IndianRupee} color="var(--green)" />
            <Kpi label="Outstanding" value={inr(num(p.data.invoice_outstanding))} icon={Wallet} color="var(--red)" />
          </div>
          {list("payment")}
          <div>
            <div className="font-display font-bold mb-2">Schedule</div>
            <ScheduleTable ctx={ctx} rows={paymentScheduleRows(ctx)
              .filter((r) => r.rec.projectId === p.id)} />
          </div>
        </div>
      )}
      {tab === "Expenses" && list("expense")}
      {tab === "Contractors" && (
        <ListView ctx={ctx} def={ALL_DEFS.contractor!}
          records={ctx.by("contractor").filter((c) => c.projectId === p.id
            || str(c.data.assigned_projects).split(",").map((t) => t.trim().toLowerCase())
              .includes(p.title.toLowerCase()))}
          prefill={prefill} hideProjectFilter />
      )}
      {tab === "Drawings" && list("drawing")}
      {tab === "Documents" && (
        <ListView ctx={ctx} def={SECONDARY.document!} records={linked("document")}
          prefill={prefill} hideProjectFilter />
      )}
      {tab === "Progress" && list("daily_progress")}
      {tab === "Reports" && (
        <div className="card p-5 max-w-2xl">
          <div className="font-display font-bold mb-3">Report Â· {p.code}</div>
          <div className="grid gap-2 text-sm">
            {([
              ["Value", num(p.data.project_value)], ["Budget", num(p.data.budget)],
              ["Invoiced", num(p.data.total_invoiced)],
              ["Received", received],
              ["Balance", num(p.data.outstanding)],
              ["Outstanding", num(p.data.invoice_outstanding)],
              ["Expenses", expTotal],
              ["Visits", visitTotal],
              ["Contractor Paid", num(p.data.contractor_paid)],
              ["Cost", num(p.data.total_cost)],
              ["Profit", num(p.data.profit_estimate)],
              ["Cash Net", num(p.data.cash_net)],
              ["Area Amount", num(p.data.estimated_area_amount)],
            ] as [string, number][]).map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-[#eef1f5] pb-1.5">
                <span className="text-[var(--dim)]">{k}</span><b className="tnum">{inr(v)}</b>
              </div>
            ))}
          </div>
          {projectAreaText(p.data, bighaSqft(ctx.settings)) && (
            <div className="text-sm mt-3">
              Area: <b className="tnum">{projectAreaText(p.data, bighaSqft(ctx.settings))}</b>
              {num(p.data.plot_area) > 0 && <> Â· {areaEquivsText(num(p.data.plot_area), str(p.data.plot_area_unit), bighaSqft(ctx.settings))}</>}
            </div>
          )}
          <div className="flex flex-wrap gap-2 mt-4">
            <button className="btn btn-brass btn-sm" onClick={() => {
              downloadPdf(`${p.code}-report.pdf`, `PROJECT REPORT â€” ${p.title}`, [
                { text: `${str(ctx.settings.company_name)} Â· ${p.code} Â· Client: ${str(p.data.client_name)}` },
                ...(num(p.data.plot_area) > 0 ? [{ text: `Plot Area: ${fmtArea(num(p.data.plot_area))} ${str(p.data.plot_area_unit)} = ${areaEquivsText(num(p.data.plot_area), str(p.data.plot_area_unit), bighaSqft(ctx.settings))}` }] : []),
                ...(num(p.data.builtup_area) > 0 ? [{ text: `Built-up Area: ${fmtArea(num(p.data.builtup_area))} ${str(p.data.builtup_area_unit)} = ${areaEquivsText(num(p.data.builtup_area), str(p.data.builtup_area_unit), bighaSqft(ctx.settings))}` }] : []),
                { text: "---" },
                ...([["Value", num(p.data.project_value)], ["Received", received],
                  ["Balance", Math.max(0, num(p.data.project_value) - received)],
                  ["Expenses", expTotal], ["Visits", visitTotal],
                ] as [string, number][]).map(([k, v]) => ({ text: k, right: `Rs. ${v.toLocaleString("en-IN")}` })),
              ]);
              ctx.toast("PDF downloaded.");
            }}><FileDown size={15} /> PDF</button>
            <button className="btn btn-ghost btn-sm" onClick={() => {
              downloadCsv(`${p.code}-transactions.csv`,
                ["Type", "Code", "Title", "Date", "Status", "Amount"],
                [...linked("payment"), ...linked("expense")].map((r) =>
                  [r.entity, r.code, r.title, r.date, r.status, r.amount]));
              ctx.toast("CSV downloaded.");
            }}><Download size={15} /> CSV</button>
          </div>
        </div>
      )}
    </div>
  );
}


/* ---------------- Payments: summary + schedule + history ---------------- */
export function ScheduleTable({ ctx, rows }: { ctx: Ctx; rows: ScheduleRow[] }) {
  if (!rows.length)
    return <div className="card p-6 text-center text-sm text-[var(--dim)]">No schedule.</div>;
  return (
    <>
      <div className="card overflow-hidden hidden md:block">
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full" style={{ minWidth: 820 }}>
            <thead><tr>
              <th>Description</th><th>Client</th><th>Project</th>
              <th>Due</th><th>Due Date</th><th>Received</th>
              <th>Remaining</th><th>Status</th><th />
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="font-medium">{r.description}</td>
                  <td>{r.client || "â€”"}</td>
                  <td>{r.project || "â€”"}</td>
                  <td className="tnum font-semibold">{inr(r.dueAmount)}</td>
                  <td>{fmtDate(r.dueDate)}</td>
                  <td className="tnum" style={{ color: "var(--green)" }}>{inr(r.received)}</td>
                  <td className="tnum font-semibold">{inr(r.remaining)}</td>
                  <td><Chip s={r.status} /></td>
                  <td><button className="icon-btn" aria-label={`Open ${r.description}`}
                    onClick={() => ctx.openRecord(r.rec)}><Eye size={15} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="grid gap-2.5 md:hidden">
        {rows.map((r) => (
          <button key={r.key} className="card p-3.5 text-left" onClick={() => ctx.openRecord(r.rec)}>
            <div className="flex items-start justify-between gap-2">
              <span className="font-semibold">{r.description}</span><Chip s={r.status} />
            </div>
            <div className="text-[13px] text-[var(--dim)] mt-0.5">
              {r.client}{r.project ? ` Â· ${r.project}` : ""} Â· Due {fmtDate(r.dueDate)}
            </div>
            <div className="grid grid-cols-3 gap-2 text-[13px] mt-2">
              <span>Due<br /><b className="tnum">{inr(r.dueAmount)}</b></span>
              <span>Received<br /><b className="tnum" style={{ color: "var(--green)" }}>{inr(r.received)}</b></span>
              <span>Remaining<br /><b className="tnum">{inr(r.remaining)}</b></span>
            </div>
          </button>
        ))}
      </div>
    </>
  );
}

function PaymentsPage({ ctx }: { ctx: Ctx }) {
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const match = (r: Rec) =>
    (!clientId || num(r.data.client_id) === Number(clientId))
    && (!projectId || r.projectId === Number(projectId));
  const projects = ctx.by("project").filter((pr) =>
    (!clientId || num(pr.data.client_id) === Number(clientId))
    && (!projectId || pr.id === Number(projectId)));
  const invoices = ctx.by("invoice").filter((i) => isBillableInvoice(i) && match(i));
  const payments = ctx.by("payment").filter(match);
  const received = payments.filter((x) => x.status === "Received")
    .reduce((sum, x) => sum + x.amount, 0);
  const schedule = paymentScheduleRows(ctx).filter((r) => match(r.rec));
  const upcoming = schedule.filter((r) => r.remaining > 0 && r.status !== "Overdue" && r.countsInTotal !== false);
  const overdue = schedule.filter((r) => r.remaining > 0 && r.status === "Overdue" && r.countsInTotal !== false);
  const nextDue = upcoming.find((r) => r.dueDate && r.dueDate >= ctx.today);
  const prefill: Data = {
    ...(clientId ? { client_id: Number(clientId),
      client_name: ctx.by("client").find((c) => c.id === Number(clientId))?.title ?? "" } : {}),
    ...(projectId ? { project_id: Number(projectId),
      project_name: ctx.by("project").find((pr) => pr.id === Number(projectId))?.title ?? "" } : {}),
  };
  return (
    <div className="grid gap-4">
      <SheetHead no="Finance Â· Ledger" title="Payments" />
      <div className="toolbar-card flex flex-wrap items-center gap-2">
        <select aria-label="Filter payments by client" className="inp" style={{ width: "auto", maxWidth: 240 }}
          value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Client</option>
          {ctx.by("client").map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <select aria-label="Filter payments by project" className="inp" style={{ width: "auto", maxWidth: 240 }}
          value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Project</option>
          {ctx.by("project").map((pr) => <option key={pr.id} value={pr.id}>{pr.title}</option>)}
        </select>
        {(clientId || projectId) && (
          <button className="btn btn-ghost btn-sm" onClick={() => { setClientId(""); setProjectId(""); }}>
            Clear</button>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Value" icon={TrendingUp}
          value={inr(projects.reduce((sum, pr) => sum + num(pr.data.project_value), 0))} />
        <Kpi label="Invoiced" icon={FileText}
          value={inr(invoices.reduce((sum, i) => sum + num(i.data.grand_total), 0))} />
        <Kpi label="Received" icon={IndianRupee} color="var(--green)" value={inr(received)} />
        <Kpi label="Outstanding" icon={Wallet} color="var(--red)"
          value={inr(invoices.reduce((sum, i) => sum + num(i.data.outstanding_amount), 0))} />
        <Kpi label="Upcoming" icon={Clock} value={String(upcoming.length)}
          sub={inr(upcoming.reduce((sum, r) => sum + r.remaining, 0))} />
        <Kpi label="Overdue" icon={AlertTriangle}
          color={overdue.length ? "var(--red)" : "var(--green)"} value={String(overdue.length)}
          sub={inr(overdue.reduce((sum, r) => sum + r.remaining, 0))} />
        <Kpi label="Next Due" icon={CalendarDays}
          value={nextDue ? fmtDate(nextDue.dueDate) : "â€”"}
          sub={nextDue ? inr(nextDue.remaining) : undefined} />
        <Kpi label="Payments" icon={Receipt} value={String(payments.length)} />
      </div>
      <div>
        <div className="font-display font-bold mb-2">Schedule</div>
        <ScheduleTable ctx={ctx} rows={schedule} />
        <div className="mt-3">
          <ListView ctx={ctx} def={SECONDARY.payment_schedule!}
            records={ctx.by("payment_schedule").filter(match)} prefill={prefill} />
        </div>
      </div>
      <div>
        <div className="font-display font-bold mb-2">History</div>
        <ListView ctx={ctx} def={ALL_DEFS.payment!} records={payments} prefill={prefill} />
      </div>
    </div>
  );
}

/* ---------------- Site Visits: filters + site-wise history ---------------- */
function SiteVisitsPage({ ctx }: { ctx: Ctx }) {
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [month, setMonth] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const visits = ctx.by("site_visit").filter((v) =>
    (!clientId || num(v.data.client_id) === Number(clientId))
    && (!projectId || v.projectId === Number(projectId))
    && (!month || str(v.data.visit_date).startsWith(month))
    && (!from || str(v.data.visit_date) >= from)
    && (!to || str(v.data.visit_date) <= to));
  const groups = new Map<string, Rec[]>();
  for (const v of visits) {
    const key = `${str(v.data.project_name) || "No Project"} Â· ${str(v.data.site_name) || str(v.data.location) || "Site"}`;
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  return (
    <div className="grid gap-4">
      <SheetHead no="Site Â· Diary" title="Site Visits"
        right={ctx.perm.create ? (
          <button className="btn btn-primary" onClick={() => ctx.openForm(ALL_DEFS.site_visit!)}>
            <Plus size={17} /> Add Visit</button>
        ) : undefined} />
      <div className="toolbar-card grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
        <select aria-label="Filter visits by client" className="inp" value={clientId}
          onChange={(e) => setClientId(e.target.value)}>
          <option value="">Client</option>
          {ctx.by("client").map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <select aria-label="Filter visits by project" className="inp" value={projectId}
          onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Project</option>
          {ctx.by("project").map((pr) => <option key={pr.id} value={pr.id}>{pr.title}</option>)}
        </select>
        <input aria-label="Filter visits by month" type="month" className="inp" value={month}
          onChange={(e) => setMonth(e.target.value)} />
        <input aria-label="Filter visits from date" type="date" className="inp" value={from}
          onChange={(e) => setFrom(e.target.value)} />
        <input aria-label="Filter visits to date" type="date" className="inp" value={to}
          onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Visits" value={String(visits.length)} icon={MapPin} />
        <Kpi label="Total" icon={IndianRupee}
          value={inr(visits.filter((v) => v.status !== "Cancelled").reduce((sum, v) => sum + v.amount, 0))} />
        <Kpi label="Charges" icon={Receipt}
          value={inr(visits.filter((v) => v.status !== "Cancelled").reduce((sum, v) => sum + num(v.data.visit_charge), 0))} />
        <Kpi label="Other Expenses" icon={Wallet}
          value={inr(visits.filter((v) => v.status !== "Cancelled").reduce((sum, v) => sum + num(v.data.other_expenses_total), 0))} />
      </div>
      {[...groups.entries()].map(([site, rows]) => (
        <div key={site} className="card p-4">
          <div className="flex flex-wrap justify-between gap-2 mb-2">
            <div className="font-display font-bold">{site}</div>
            <div className="text-sm text-[var(--dim)]">
              {rows.length} Â· <b className="text-[var(--text)] tnum">
                {inr(rows.filter((v) => v.status !== "Cancelled").reduce((sum, v) => sum + v.amount, 0))}</b>
            </div>
          </div>
          <div className="diary grid gap-1">
            {[...rows].sort((a, b) => str(a.data.visit_date).localeCompare(str(b.data.visit_date)))
              .map((v) => (
                <div key={v.id} className="flex gap-3 py-2.5 border-b border-[#eef1f5] last:border-0 text-sm relative">
                  <div className="mono text-center flex-none w-[44px] sm:w-[52px]">
                    <span className="block font-semibold text-[15px] leading-none">
                      {str(v.data.visit_date).slice(8, 10) || "â€”"}</span>
                    <span className="block text-[10px] tracking-widest uppercase mt-1" style={{ color: "#4a6b8a" }}>
                      {str(v.data.visit_date) ? new Date(`${str(v.data.visit_date)}T00:00:00`)
                        .toLocaleString("en-IN", { month: "short" }) : ""}</span>
                  </div>
                  <button className="flex-1 min-w-0 text-left" onClick={() => ctx.openRecord(v)}>
                    <span className="font-semibold">{v.title}</span>
                    <span className="block text-[13px] text-[var(--dim)] mt-0.5">
                      {v.code} Â· {str(v.data.charge_method) || "Fixed Amount"}
                      {str(v.data.charge_method) === "Area Based"
                        ? ` Â· ${fmtArea(num(v.data.charge_area))} Sq. Ft. Ã— ${inr(num(v.data.rate_per_sqft))}` : ""}
                      {" "}Â· {inr(num(v.data.visit_charge))}
                      {" "}Â· Other {inr(num(v.data.other_expenses_total))}
                    </span>
                  </button>
                  <span className="flex items-center gap-2 flex-none">
                    <Chip s={v.status} /><b className="tnum">{inr(v.amount)}</b>
                    {ctx.perm.edit && <button className="icon-btn" aria-label={`Edit ${v.title}`}
                      onClick={() => ctx.openForm(ALL_DEFS.site_visit!, v)}><Pencil size={15} /></button>}
                    {ctx.perm.delete && <button className="icon-btn" aria-label={`Delete ${v.title}`}
                      onClick={() => ctx.askDelete(ALL_DEFS.site_visit!, v)}><Trash2 size={15} /></button>}
                  </span>
                </div>
              ))}
          </div>
        </div>
      ))}
      {visits.length === 0 && (
        <div className="empty-state p-10 text-center">
          <div className="font-display font-bold text-lg mb-4">No visits</div>
          {ctx.perm.create && (
            <button className="btn btn-primary" onClick={() => ctx.openForm(ALL_DEFS.site_visit!)}>
              <Plus size={17} /> Add Visit</button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- Drawings: project/site-wise ---------------- */
function DrawingsPage({ ctx }: { ctx: Ctx }) {
  const [projectId, setProjectId] = useState("");
  const [site, setSite] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const all = ctx.by("drawing");
  const drawings = all.filter((d) =>
    (!projectId || d.projectId === Number(projectId))
    && (!site || str(d.data.site_name) === site)
    && (!category || str(d.data.category) === category)
    && (!status || d.status === status)
    && (!q || `${d.code} ${d.title} ${JSON.stringify(d.data)}`.toLowerCase().includes(q.toLowerCase())));
  const sites = [...new Set(all.map((d) => str(d.data.site_name)).filter(Boolean))];
  const cats = ["Architectural", "Structural", "Electrical", "Plumbing", "Interior", "Other"];
  const visitSites = ctx.by("site_visit");
  const fileCount = (d: Rec) => ctx.files.filter((f) => f.recordId === d.id).length;
  const actions = (d: Rec) => (
    <div className="flex gap-1.5 justify-end">
      <button className="btn btn-ghost btn-sm" aria-label={`View ${d.title}`}
        onClick={() => ctx.openView(ALL_DEFS.drawing!, d)}><Eye size={15} /> View</button>
      {ctx.perm.edit && (
        <button className="btn btn-ghost btn-sm" aria-label={`Edit ${d.title}`}
          onClick={() => ctx.openForm(ALL_DEFS.drawing!, d)}><Pencil size={15} /> Edit</button>
      )}
      {ctx.perm.delete && (
        <button className="btn btn-ghost btn-sm" aria-label={`Delete ${d.title}`}
          style={{ color: "var(--red)" }}
          onClick={() => ctx.askDelete(ALL_DEFS.drawing!, d)}><Trash2 size={15} /> Delete</button>
      )}
    </div>
  );
  return (
    <div className="grid gap-4">
      <SheetHead no="DWG Â· Register" title="Drawings"
        right={ctx.perm.create ? (
          <button className="btn btn-primary" onClick={() => ctx.openForm(ALL_DEFS.drawing!)}>
            <Plus size={17} /> Add Drawing</button>
        ) : undefined} />
      <div className="flex flex-wrap gap-2">
        {cats.map((c) => {
          const n = all.filter((d) => str(d.data.category) === c).length;
          return (
            <button key={c} aria-label={`Filter ${c} drawings`}
              className={`tab-btn ${category === c ? "active" : ""}`}
              onClick={() => setCategory(category === c ? "" : c)}>
              {c} <span className="mono opacity-75">{n}</span>
            </button>
          );
        })}
      </div>
      <div className="toolbar-card flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[170px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="Search drawings" className="inp pl-9" placeholder="Search sheet"
            value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select aria-label="Filter drawings by project" className="inp" style={{ width: "auto", maxWidth: 220 }}
          value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Project</option>
          {ctx.by("project").map((pr) => <option key={pr.id} value={pr.id}>{pr.title}</option>)}
        </select>
        <select aria-label="Filter drawings by site" className="inp" style={{ width: "auto", maxWidth: 200 }}
          value={site} onChange={(e) => setSite(e.target.value)}>
          <option value="">Site</option>
          {sites.map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
        <select aria-label="Filter drawings by status" className="inp" style={{ width: "auto" }}
          value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Status</option>
          {ALL_DEFS.drawing!.statuses.map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
        {ctx.perm.create && visitSites.length > 0 && (
          <select aria-label="Upload drawing against site visit" className="inp" style={{ width: "auto", maxWidth: 280 }}
            value="" onChange={(e) => {
              const visit = visitSites.find((v) => v.id === Number(e.target.value));
              if (visit) ctx.openForm(ALL_DEFS.drawing!, null, {
                project_id: visit.projectId ?? "", project_name: str(visit.data.project_name),
                site_name: str(visit.data.site_name) || str(visit.data.location),
                site_visit_id: visit.id, site_visit_code: visit.code,
                client_id: num(visit.data.client_id) || "",
                client_name: str(visit.data.client_name),
              });
            }}>
            <option value="">From Visitâ€¦</option>
            {visitSites.map((v) => (
              <option key={v.id} value={v.id}>
                {str(v.data.project_name)} Â· {str(v.data.site_name) || str(v.data.location)} Â· {fmtDate(str(v.data.visit_date))}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="mono text-[12px]" style={{ color: "#4a6b8a" }}>
        {drawings.length} sheets Â· {all.filter((d) => ["Issued", "Approved"].includes(d.status)).length} issued
      </div>
      {drawings.length === 0 ? (
        <div className="empty-state p-10 text-center">
          <ElevationArt seed={0} className="w-[280px] max-w-full h-[104px] mx-auto" />
          <div className="font-display font-bold text-lg mt-3 mb-4">No drawings</div>
          {ctx.perm.create && (
            <button className="btn btn-primary" onClick={() => ctx.openForm(ALL_DEFS.drawing!)}>
              <Plus size={17} /> Add Drawing</button>
          )}
        </div>
      ) : (
        <>
          <div className="card overflow-hidden hidden md:block">
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full" style={{ minWidth: 860 }}>
                <thead><tr>
                  <th>Sheet</th><th>Drawing</th><th>Category</th><th>Project / Site</th>
                  <th>Rev</th><th>Date</th><th>Files</th><th>Status</th><th />
                </tr></thead>
                <tbody>
                  {drawings.map((d) => (
                    <tr key={d.id}>
                      <td className="mono font-semibold whitespace-nowrap">{str(d.data.drawing_number) || d.code}</td>
                      <td>
                        <button className="font-semibold text-left hover:underline"
                          onClick={() => ctx.openView(ALL_DEFS.drawing!, d)}>{d.title}</button>
                        <span className="block text-xs text-[var(--dim)]">{str(d.data.drawing_type)}</span>
                      </td>
                      <td>{str(d.data.category) || "Other"}</td>
                      <td>{str(d.data.project_name) || "â€”"}
                        <span className="block text-xs text-[var(--dim)]">{str(d.data.site_name)}</span></td>
                      <td className="mono font-semibold">{str(d.data.version) || "R0"}</td>
                      <td className="mono text-[13px]">{fmtDate(str(d.data.date))}</td>
                      <td className="mono">{fileCount(d)}</td>
                      <td><Chip s={d.status} /></td>
                      <td>{actions(d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="grid gap-2.5 md:hidden">
            {drawings.map((d) => (
              <div key={d.id} className="card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="sheet-no">{str(d.data.drawing_number) || d.code} Â· {str(d.data.version) || "R0"}</div>
                    <button className="font-semibold text-left mt-0.5" onClick={() => ctx.openView(ALL_DEFS.drawing!, d)}>{d.title}</button>
                    <div className="text-[13px] text-[var(--dim)]">
                      {str(d.data.category)} Â· {str(d.data.project_name)}{str(d.data.site_name) ? ` Â· ${str(d.data.site_name)}` : ""}
                    </div>
                  </div>
                  <Chip s={d.status} />
                </div>
                <div className="mt-3">{actions(d)}</div>
              </div>
            ))}
          </div>
        </>
      )}
      <div>
        <div className="sheet-no mb-2">Documents</div>
        <ListView ctx={ctx} def={SECONDARY.document!} records={ctx.by("document")} />
      </div>
    </div>
  );
}

/* ---------------- Module page shell with secondary tabs ---------------- */
function ModulePage({ ctx, def }: { ctx: Ctx; def: ModuleDef }) {
  const [sub, setSub] = useState("");
  const subs: { id: string; label: string; entity: string }[] =
    def.entity === "drawing" ? [{ id: "document", label: "Documents", entity: "document" }]
    : def.entity === "payment" ? [{ id: "payment_schedule", label: "Schedule", entity: "payment_schedule" }]
    : [];
  const activeSub = subs.find((s) => s.id === sub);

  const summaryStrip = () => {
    if (def.entity === "invoice" || def.entity === "quotation") {
      const rows = ctx.by(def.entity);
      const basic = rows.filter((r) => str(r.data.bill_type) !== "PAN");
      const pan = rows.filter((r) => str(r.data.bill_type) === "PAN");
      return (
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="chip" style={{ background: "#e3eef9", color: "#14263f" }}>
            Basic: {basic.length} Â· {inr(basic.filter(countsInTotals).reduce((sum, r) => sum + num(r.data.grand_total), 0))}</span>
          <span className="chip" style={{ background: "#cfe3f5", color: "#14263f" }}>
            PAN: {pan.length} Â· {inr(pan.filter(countsInTotals).reduce((sum, r) => sum + num(r.data.grand_total), 0))}</span>
          {def.entity === "invoice" && (
            <span className="chip" style={{ background: "var(--red-soft)", color: "var(--red)" }}>
              Outstanding {inr(rows.filter(isBillableInvoice)
                .reduce((sum, r) => sum + num(r.data.outstanding_amount), 0))}</span>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="grid gap-4">
      <SheetHead no={`${def.entity === "project" ? "PRJ" : def.entity === "daily_progress" ? "Site Â· Diary" : def.group || "Sheet"} Â· ${ctx.by(def.entity).length}`}
        title={ctx.lang === "hi" ? def.hi : def.label} />
      {summaryStrip()}
      {subs.length > 0 && (
        <div className="flex gap-2 overflow-x-auto scroll-thin pb-1">
          <button className={`tab-btn ${!sub ? "active" : ""}`} onClick={() => setSub("")}>{def.label}</button>
          {subs.map((s) => (
            <button key={s.id} className={`tab-btn ${sub === s.id ? "active" : ""}`}
              onClick={() => setSub(s.id)}>{s.label}</button>
          ))}
        </div>
      )}
      {activeSub
        ? <ListView ctx={ctx} def={ALL_DEFS[activeSub.entity]!} records={ctx.by(activeSub.entity)} />
        : def.entity === "project"
          ? <ProjectCards ctx={ctx} />
          : <ListView ctx={ctx} def={def} records={ctx.by(def.entity)} />}
    </div>
  );
}

function ProjectCards({ ctx }: { ctx: Ctx }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [stage, setStage] = useState("");
  const projects = ctx.by("project").filter((pr) =>
    (!status || pr.status === status)
    && (!stage || stageOf(pr.data, pr.status) === stage)
    && (!q || `${pr.code} ${pr.title} ${JSON.stringify(pr.data)}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="Search projects" className="inp pl-9" placeholder="Search"
            value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select aria-label="Filter projects by stage" className="inp" style={{ width: "auto" }}
          value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="">Stage</option>
          {STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
        <select aria-label="Filter projects by status" className="inp" style={{ width: "auto" }}
          value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Status</option>
          {ALL_DEFS.project!.statuses.map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
        {ctx.perm.create && (
          <button className="btn btn-primary" onClick={() => ctx.openForm(ALL_DEFS.project!)}>
            <Plus size={17} /> New Project</button>
        )}
      </div>
      {projects.length === 0 ? (
        <div className="empty-state p-10 text-center">
          <ElevationArt seed={2} className="w-[280px] max-w-full h-[104px] mx-auto" />
          <div className="font-display font-bold text-lg mt-3 mb-4">No projects</div>
          {ctx.perm.create && (
            <button className="btn btn-primary" onClick={() => ctx.openForm(ALL_DEFS.project!)}>
              <Plus size={17} /> New Project</button>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((pr) => <ProjectSheetCard key={pr.id} ctx={ctx} p={pr} />)}
        </div>
      )}
    </div>
  );
}

/* ---------------- Tasks: Kanban + List + Calendar ---------------- */
function TasksPage({ ctx, onMove }: { ctx: Ctx; onMove: (task: Rec, status: string) => void }) {
  const [view, setView] = useState<"kanban" | "list" | "calendar">("kanban");
  const [monthOffset, setMonthOffset] = useState(0);
  const def = ALL_DEFS.task!;
  const tasks = ctx.by("task");
  const base = new Date(`${ctx.today}T00:00:00`);
  const calDate = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1);
  const daysInMonth = new Date(calDate.getFullYear(), calDate.getMonth() + 1, 0).getDate();
  const firstDow = (calDate.getDay() + 6) % 7;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><div className="sheet-no">Studio Â· Design Tasks</div><h1 className="font-display font-bold text-[26px] leading-tight mt-1">Tasks</h1></div>
        <div className="flex gap-2">
          <div className="flex rounded-[9px] border border-[var(--border)] overflow-hidden">
            {([["kanban", KanbanSquare, "Kanban"], ["list", List, "List"], ["calendar", CalendarDays, "Calendar"]] as const).map(
              ([v, Icon, label]) => (
                <button key={v} aria-label={`${label} view`}
                  className="px-3 py-2 text-sm font-semibold flex items-center gap-1.5"
                  style={view === v ? { background: "var(--accent)", color: "#fff" } : { background: "#fff" }}
                  onClick={() => setView(v)}><Icon size={15} /> {label}</button>
              ))}
          </div>
          {ctx.perm.create && (
            <button className="btn btn-brass" onClick={() => ctx.openForm(def)}><Plus size={17} /> Add Task</button>
          )}
        </div>
      </div>

      {view === "list" && <ListView ctx={ctx} def={def} records={tasks} />}

      {view === "kanban" && (
        tasks.length === 0 ? (
          <div className="card p-8 text-center">
            <div className="font-display font-bold text-lg mb-4">No tasks</div>
            {ctx.perm.create && <button className="btn btn-brass" onClick={() => ctx.openForm(def)}>
              <Plus size={17} /> Add Task</button>}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5 items-start">
            {def.statuses.map((status) => {
              const col = tasks.filter((t) => t.status === status);
              const idx = def.statuses.indexOf(status);
              return (
                <div key={status} className="rounded-xl border border-[var(--border)] bg-[#fbfcfd] p-2.5 min-h-[120px]">
                  <div className="flex items-center justify-between px-1 pb-2">
                    <span className="font-display font-bold text-sm">{status}</span>
                    <span className="chip" style={{ background: "var(--surface-alt)", color: "var(--dim)" }}>{col.length}</span>
                  </div>
                  <div className="grid gap-2">
                    {col.map((t) => (
                      <div key={t.id} className="card p-3">
                        <button className="font-semibold text-sm text-left leading-snug hover:underline"
                          onClick={() => ctx.openView(def, t)}>{t.title}</button>
                        <div className="text-xs text-[var(--dim)] mt-1">
                          {str(t.data.project_name)}<br />
                          {str(t.data.assigned_to)} Â· Due {fmtDate(str(t.data.due_date))} Â· {num(t.data.progress_pct)}%
                        </div>
                        <div className="flex items-center gap-1.5 mt-2">
                          <Chip s={str(t.data.priority)} />
                          <span className="flex-1" />
                          {ctx.perm.edit && idx > 0 && (
                            <button className="icon-btn" style={{ width: 32, height: 32 }}
                              aria-label={`Move ${t.title} back`}
                              onClick={() => onMove(t, def.statuses[idx - 1]!)}><ChevronLeft size={15} /></button>
                          )}
                          {ctx.perm.edit && idx < def.statuses.length - 1 && (
                            <button className="icon-btn" style={{ width: 32, height: 32 }}
                              aria-label={`Move ${t.title} forward`}
                              onClick={() => onMove(t, def.statuses[idx + 1]!)}><ChevronRight size={15} /></button>
                          )}
                          <button className="icon-btn" style={{ width: 32, height: 32 }} aria-label={`View ${t.title}`}
                            onClick={() => ctx.openView(def, t)}><Eye size={15} /></button>
                          {ctx.perm.edit && <button className="icon-btn" style={{ width: 32, height: 32 }}
                            aria-label={`Edit ${t.title}`} onClick={() => ctx.openForm(def, t)}><Pencil size={15} /></button>}
                          {ctx.perm.delete && <button className="icon-btn" style={{ width: 32, height: 32 }}
                            aria-label={`Delete ${t.title}`} onClick={() => ctx.askDelete(def, t)}><Trash2 size={15} /></button>}
                        </div>
                      </div>
                    ))}
                    {ctx.perm.create && (
                      <button className="btn btn-ghost btn-sm w-full"
                        onClick={() => ctx.openForm(def, null, { status })}>
                        <Plus size={14} /> Add</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {view === "calendar" && (
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <button className="icon-btn" aria-label="Previous month" onClick={() => setMonthOffset(monthOffset - 1)}>
              <ChevronLeft size={17} /></button>
            <div className="font-display font-bold">
              {calDate.toLocaleString("en-IN", { month: "long", year: "numeric" })}</div>
            <button className="icon-btn" aria-label="Next month" onClick={() => setMonthOffset(monthOffset + 1)}>
              <ChevronRight size={17} /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-[var(--dim)] mb-1">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstDow }).map((_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1;
              const iso = `${calDate.getFullYear()}-${String(calDate.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const dayTasks = tasks.filter((t) => str(t.data.due_date) === iso);
              return (
                <div key={day} className="min-h-[76px] rounded-lg border p-1.5 text-left"
                  style={{
                    borderColor: iso === ctx.today ? "var(--brass)" : "var(--border)",
                    background: iso === ctx.today ? "var(--brass-soft)" : "#fff",
                  }}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">{day}</span>
                    {ctx.perm.create && (
                      <button aria-label={`Add task due ${fmtDate(iso)}`} className="text-[var(--dim)] hover:text-[var(--text)]"
                        onClick={() => ctx.openForm(def, null, { due_date: iso })}><Plus size={13} /></button>
                    )}
                  </div>
                  {dayTasks.map((t) => (
                    <button key={t.id} className="block w-full text-left text-[11px] font-medium truncate rounded px-1 py-0.5 mt-0.5"
                      style={statusStyle(t.status)} onClick={() => ctx.openView(def, t)}>{t.title}</button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Reports & Analytics ---------------- */
const REPORTS: { id: string; label: string; entity: string }[] = [
  { id: "project", label: "Projects", entity: "project" },
  { id: "financial", label: "Finance", entity: "payment" },
  { id: "profit", label: "Profit", entity: "project" },
  { id: "payment", label: "Payments", entity: "payment" },
  { id: "expense", label: "Expenses", entity: "expense" },
  { id: "invoice", label: "Invoices", entity: "invoice" },
  { id: "quotation", label: "Quotations", entity: "quotation" },
  { id: "contractor", label: "Contractors", entity: "contractor" },
  { id: "site_visit", label: "Site Visits", entity: "site_visit" },
  { id: "drawing", label: "Drawings", entity: "drawing" },
  { id: "payment_schedule", label: "Schedule", entity: "payment_schedule" },
  { id: "daily_progress", label: "Progress", entity: "daily_progress" },
];
function ReportsPage({ ctx }: { ctx: Ctx }) {
  const [reportId, setReportId] = useState("project");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [projectId, setProjectId] = useState("");
  const report = REPORTS.find((r) => r.id === reportId) ?? REPORTS[0]!;
  const inRange = (r: Rec) => (!from || (r.date && r.date >= from)) && (!to || (r.date && r.date <= to))
    && (!projectId || r.projectId === Number(projectId) || r.id === Number(projectId));

  const rows: { cells: (string | number)[]; rec?: Rec }[] = [];
  let headers: string[] = [];
  let total = 0;
  if (reportId === "project") {
    const bigha = bighaSqft(ctx.settings);
    headers = ["ID", "Project", "Client", "Location", "Plot", "Area Unit", "Area (SQFT)",
      "Area (SQMTR)", "Area (GAJ)", "Area (BIGHA)", "Built-up", "Built-up Unit",
      "Built-up (SQFT)", "Area Rate (â‚¹)", "Area Amount", "Status", "Value", "Expected"];
    for (const r of ctx.by("project").filter(inRange)) {
      total += num(r.data.project_value);
      const sqft = areaToSqft(num(r.data.plot_area), str(r.data.plot_area_unit), bigha);
      const e = sqft != null ? areaEquivs(sqft, bigha) : null;
      const bsqft = areaToSqft(num(r.data.builtup_area), str(r.data.builtup_area_unit), bigha);
      rows.push({ rec: r, cells: [
        r.code, r.title, str(r.data.client_name), str(r.data.location),
        num(r.data.plot_area) > 0 ? fmtArea(num(r.data.plot_area)) : "",
        str(r.data.plot_area_unit),
        sqft != null ? fmtArea(sqft) : "",
        e ? fmtArea(e.SQMTR) : "", e ? fmtArea(e.GAJ) : "", e ? fmtArea(e.BIGHA) : "",
        num(r.data.builtup_area) > 0 ? fmtArea(num(r.data.builtup_area)) : "",
        str(r.data.builtup_area_unit),
        bsqft != null ? fmtArea(bsqft) : "",
        num(r.data.area_rate) > 0 ? fmtArea(num(r.data.area_rate)) : "",
        num(r.data.estimated_area_amount) > 0 ? num(r.data.estimated_area_amount) : "",
        r.status, num(r.data.project_value), fmtDate(str(r.data.expected_completion)),
      ] });
    }
  } else if (reportId === "profit") {
    headers = ["Project", "Client", "Value", "Invoiced", "Received", "Project Balance",
      "Expenses", "Site Visit Charges", "Contractor Paid",
      "Total Cost", "Profit Estimate", "Cash Net"];
    for (const p of ctx.by("project").filter(inRange)) {
      total += num(p.data.profit_estimate);
      rows.push({ rec: p, cells: [`${p.code} Â· ${p.title}`, str(p.data.client_name),
        num(p.data.project_value), num(p.data.total_invoiced), num(p.data.total_received),
        num(p.data.outstanding), num(p.data.total_expenses), num(p.data.site_visit_total),
        num(p.data.contractor_paid),
        num(p.data.total_cost), num(p.data.profit_estimate), num(p.data.cash_net)] });
    }
  } else if (reportId === "contractor") {
    headers = ["Contractor", "Service", "Project", "Contract Value",
      "Paid (opening + ERP)", "Balance Payable", "Status"];
    for (const con of ctx.by("contractor").filter(inRange)) {
      total += num(con.data.balance_payable);
      rows.push({ rec: con, cells: [`${con.code} Â· ${con.title}`,
        str(con.data.service_category), str(con.data.project_name),
        num(con.data.contract_value), num(con.data.paid_total),
        num(con.data.balance_payable), con.status] });
    }
  } else if (reportId === "financial") {
    headers = ["Type", "Code", "Title / Client", "Project", "Date", "Status", "Amount"];
    for (const r of [...ctx.by("payment"), ...ctx.by("expense")].filter(inRange).sort((a, b) => a.date.localeCompare(b.date))) {
      total += r.entity === "payment" && r.status === "Received" ? r.amount
        : r.entity === "expense" && r.status !== "Rejected" ? -r.amount : 0;
      rows.push({ rec: r, cells: [r.entity === "payment" ? "Income" : "Expense", r.code, r.title, str(r.data.project_name), fmtDate(r.date), r.status, r.amount] });
    }
  } else {
    const def = ALL_DEFS[report.entity]!;
    headers = def.cols.map((c) => c.label);
    for (const r of ctx.by(report.entity).filter(inRange)) {
      if (!NO_MONEY_TOTAL.has(report.entity) && countsInTotals(r)) total += r.amount;
      rows.push({
        rec: r,
        cells: def.cols.map((c) => {
          if (c.fmt === "area") return projectAreaText(r.data, bighaSqft(ctx.settings));
          const v = cellVal(r, c.key);
          return c.fmt === "date" ? fmtDate(str(v)) : typeof v === "number" ? v : str(v);
        }),
      });
    }
  }

  const exportCsv = () => {
    if (!ctx.perm.export) { ctx.toast(`Role ${ctx.role} does not have Export permission.`, false); return; }
    downloadCsv(`${reportId}-report.csv`, headers, rows.map((r) => r.cells));
    ctx.toast(`${report.label} exported to Excel (CSV).`);
  };
  const exportPdf = () => {
    if (!ctx.perm.export) { ctx.toast(`Role ${ctx.role} does not have Export permission.`, false); return; }
    downloadPdf(`${reportId}-report.pdf`, report.label.toUpperCase(), [
      { text: `${str(ctx.settings.company_name)} Â· Generated ${fmtDate(ctx.today)}${from || to ? ` Â· ${fmtDate(from)} to ${fmtDate(to)}` : ""}` },
      { text: "---" },
      ...rows.map((r) => ({
        text: r.cells.slice(0, -1).join(" | "),
        right: typeof r.cells[r.cells.length - 1] === "number"
          ? `Rs. ${num(r.cells[r.cells.length - 1]).toLocaleString("en-IN")}` : str(r.cells[r.cells.length - 1]),
      })),
      { text: "---" },
      { text: `Total (${rows.length} records)`, bold: true, right: `Rs. ${total.toLocaleString("en-IN")}` },
    ]);
    ctx.toast(`${report.label} PDF downloaded.`);
  };

  const monthData = useMemo(() => {
    const map = new Map<string, { month: string; income: number; expense: number }>();
    for (const p of ctx.by("payment").filter((x) => x.status === "Received")) {
      const k = str(p.data.date).slice(0, 7); if (!k) continue;
      const e = map.get(k) ?? { month: k, income: 0, expense: 0 }; e.income += p.amount; map.set(k, e);
    }
    for (const x of ctx.by("expense").filter((e) => e.status !== "Rejected")) {
      const k = str(x.data.date).slice(0, 7); if (!k) continue;
      const e = map.get(k) ?? { month: k, income: 0, expense: 0 }; e.expense += x.amount; map.set(k, e);
    }
    return [...map.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.records]);

  return (
    <div className="grid gap-4">
      <h1 className="font-display font-bold text-[24px] leading-tight">Reports</h1>
      <div className="card p-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2">
            <label className="lbl" htmlFor="rep-type">Report</label>
            <select id="rep-type" className="inp" value={reportId} onChange={(e) => setReportId(e.target.value)}>
              {REPORTS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </div>
          <div>
            <label className="lbl" htmlFor="rep-from">From</label>
            <input id="rep-from" type="date" className="inp" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="lbl" htmlFor="rep-to">To</label>
            <input id="rep-to" type="date" className="inp" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div>
            <label className="lbl" htmlFor="rep-project">Project</label>
            <select id="rep-project" className="inp" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Project</option>
              {ctx.by("project").map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <button className="btn btn-ghost btn-sm" onClick={() => { setFrom(`${ctx.today.slice(0, 7)}-01`); setTo(ctx.today); }}>This Month</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { setFrom(`${ctx.today.slice(0, 4)}-01-01`); setTo(ctx.today); }}>This Year</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { setFrom(""); setTo(""); setProjectId(""); }}>Clear</button>
          <span className="flex-1" />
          <button className="btn btn-brass btn-sm" onClick={exportCsv}><Download size={15} /> CSV</button>
          <button className="btn btn-primary btn-sm" onClick={exportPdf}><FileDown size={15} /> PDF</button>
        </div>
      </div>

      {monthData.length > 0 && (
        <div className="card p-4">
          <div className="font-display font-bold mb-3">Income Â· Expenses</div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={monthData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eef1f5" />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} tickFormatter={(v: number) => `â‚¹${(v / 1000).toFixed(0)}k`} />
              <Tooltip formatter={(v: number) => inr(v)} /><Legend />
              <Bar dataKey="income" name="Income" fill="#178a6c" radius={[5, 5, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="expense" name="Expenses" fill="#b07f24" radius={[5, 5, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap justify-between gap-2">
          <span className="font-display font-bold">{report.label}</span>
          <span className="text-sm text-[var(--dim)]">{rows.length}
            {!NO_MONEY_TOTAL.has(report.entity) && <> Â· Total <b className="tnum text-[var(--text)]">{inr(total)}</b></>}</span>
        </div>
        {rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--dim)]">
            No records.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto scroll-thin hidden md:block">
              <table className="w-full" style={{ minWidth: 640 }}>
                <thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}<th /></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      {r.cells.map((c, j) => (
                        <td key={j} className={typeof c === "number" ? "tnum font-medium" : ""}>
                          {typeof c === "number" ? inr(c) : c || "â€”"}</td>
                      ))}
                      <td>{r.rec && (
                        <button className="icon-btn" aria-label={`Open ${r.rec.title}`}
                          onClick={() => ctx.openRecord(r.rec!)}><Eye size={15} /></button>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-2 p-3 md:hidden">
              {rows.map((r, i) => (
                <button key={i} className="text-left rounded-xl border border-[var(--border)] p-3 text-sm"
                  onClick={() => r.rec && ctx.openRecord(r.rec)}>
                  {r.cells.map((c, j) => (
                    <span key={j} className="flex justify-between gap-3 py-0.5">
                      <span className="text-[var(--dim)]">{headers[j]}</span>
                      <span className="font-medium text-right">{typeof c === "number" ? inr(c) : c || "â€”"}</span>
                    </span>
                  ))}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- Business Assistant (rule-based, real records) ---------------- */
function AssistantPage({ onAsk }: {
  ctx: Ctx;
  onAsk: (q: string) => Promise<{ answer: string; facts: { label: string; value: string }[] }>;
}) {
  const [msgs, setMsgs] = useState<{ from: "user" | "assistant"; text: string; facts?: { label: string; value: string }[] }[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const suggestions = [
    "Summary", "Outstanding", "Expenses & profit", "Overdue tasks",
    "Projects", "Drawings", "Visits", "Invoices",
  ];
  const ask = async (q: string) => {
    if (!q.trim() || busy) return;
    setMsgs((m) => [...m, { from: "user", text: q }]);
    setInput(""); setBusy(true);
    try {
      const res = await onAsk(q);
      setMsgs((m) => [...m, { from: "assistant", text: res.answer, facts: res.facts }]);
    } catch (e) {
      setMsgs((m) => [...m, { from: "assistant", text: e instanceof Error ? e.message : "Assistant could not answer right now." }]);
    } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="font-display font-bold text-[24px] leading-tight">Assistant</h1>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <button key={s} className="tab-btn" onClick={() => ask(s)}>{s}</button>
        ))}
      </div>
      <div className="grid gap-3">
        {msgs.length === 0 && (
          <div className="card p-6 text-center text-sm text-[var(--dim)]">
Ask anything.
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.from === "user" ? "justify-self-end max-w-[85%]" : "justify-self-start max-w-[92%] w-full"}>
            <div className="rounded-2xl px-4 py-3 text-sm leading-relaxed"
              style={m.from === "user"
                ? { background: "var(--accent)", color: "#fff" }
                : { background: "#fff", border: "1px solid var(--border)" }}>
              {m.text}
              {m.facts && m.facts.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                  {m.facts.map((f) => (
                    <div key={f.label} className="rounded-lg px-2.5 py-2" style={{ background: "var(--blue-soft)" }}>
                      <div className="text-[11px] font-bold text-[var(--dim)] uppercase">{f.label}</div>
                      <div className="font-display font-bold tnum">{f.value}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="text-sm text-[var(--dim)]">â€¦</div>}
      </div>
      <form className="flex gap-2 sticky bottom-3" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
        <input aria-label="Ask assistant" className="inp flex-1 shadow-sm"
          placeholder="Askâ€¦"
          value={input} onChange={(e) => setInput(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={busy}>Ask</button>
      </form>
    </div>
  );
}

/* ---------------- Notifications ---------------- */
function NotificationsPage({ ctx, onMarkAll }: { ctx: Ctx; onMarkAll: () => void }) {
  const alerts: { title: string; sub: string; rec: Rec; tone: string }[] = [];
  for (const t of ctx.by("task").filter((x) => x.status !== "Completed" && str(x.data.due_date) && str(x.data.due_date) < ctx.today))
    alerts.push({ title: `Overdue: ${t.title}`, sub: `Due ${fmtDate(str(t.data.due_date))} Â· ${str(t.data.assigned_to)}`, rec: t, tone: "var(--red)" });
  for (const i of ctx.by("invoice").filter((x) => x.status === "Overdue" || (["Sent", "Partially Paid"].includes(x.status) && str(x.data.due_date) && str(x.data.due_date) <= ctx.today)))
    alerts.push({ title: `Due: ${i.code} Â· ${i.title}`, sub: `Outstanding ${inr(num(i.data.outstanding_amount))} Â· Due ${fmtDate(str(i.data.due_date))}`, rec: i, tone: "var(--red)" });
  for (const v of ctx.by("site_visit").filter((x) => str(x.data.visit_date) >= ctx.today && x.status === "Scheduled").slice(0, 5))
    alerts.push({ title: `Visit: ${v.title}`, sub: `${fmtDate(str(v.data.visit_date))} ${str(v.data.visit_time)} Â· ${str(v.data.assigned_person)}`, rec: v, tone: "var(--accent)" });
  for (const v of ctx.by("site_visit").filter((x) => str(x.data.next_visit_date) >= ctx.today
    && !(x.status === "Scheduled" && str(x.data.visit_date) >= ctx.today)).slice(0, 5))
    alerts.push({ title: `Visit: ${str(v.data.project_name) || v.title}`, sub: `${fmtDate(str(v.data.next_visit_date))} Â· ${str(v.data.assigned_person)}`, rec: v, tone: "var(--accent)" });
  for (const q of ctx.by("quotation").filter((x) => x.status === "Sent" && str(x.data.validity_date) && str(x.data.validity_date) < ctx.today))
    alerts.push({ title: `Expired: ${q.code} Â· ${q.title}`, sub: `Valid till ${fmtDate(str(q.data.validity_date))} Â· ${inr(num(q.data.grand_total))}`, rec: q, tone: "var(--amber)" });
  for (const pay of ctx.by("payment").filter((x) => x.status === "Pending"))
    alerts.push({ title: `Pending: ${pay.code} Â· ${pay.title}`, sub: `${inr(pay.amount)} Â· ${fmtDate(str(pay.data.date))}`, rec: pay, tone: "var(--amber)" });
  const balance = ctx.by("project").reduce((s, p) => s + num(p.data.project_value), 0)
    - ctx.by("payment").filter((p) => p.status === "Received").reduce((s, p) => s + p.amount, 0);
  const stored = ctx.by("notification");

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-[24px] leading-tight">Notifications</h1>
          {balance > 0 && <div className="text-sm text-[var(--dim)] mt-0.5">Pending <b className="text-[var(--text)]">{inr(balance)}</b></div>}
        </div>
        <div className="flex gap-2">
          {ctx.perm.edit && <button className="btn btn-ghost" onClick={onMarkAll}>
            <CheckCircle2 size={16} /> Mark Read</button>}
          {ctx.perm.create && <button className="btn btn-brass"
            onClick={() => ctx.openForm(SECONDARY.notification!)}>
            <Plus size={17} /> Add</button>}
        </div>
      </div>
      <div className="card p-4">
        <div className="font-display font-bold mb-2">Alerts ({alerts.length})</div>
        {alerts.length === 0
          ? <div className="text-sm text-[var(--dim)] flex items-center gap-2">
              <CheckCircle2 size={16} style={{ color: "var(--green)" }} />
              No alerts.</div>
          : <div className="grid gap-2">
              {alerts.map((a, i) => (
                <button key={i} className="flex items-start gap-3 text-left rounded-xl border border-[var(--border)] px-3.5 py-3 hover:border-[var(--brass)]"
                  onClick={() => ctx.openRecord(a.rec)}>
                  <AlertTriangle size={18} style={{ color: a.tone }} className="flex-none mt-0.5" />
                  <span><span className="block font-medium text-sm">{a.title}</span>
                    <span className="block text-[13px] text-[var(--dim)]">{a.sub}</span></span>
                </button>
              ))}
            </div>}
      </div>
      <div>
        <div className="font-display font-bold mb-2">History</div>
        <ListView ctx={ctx} def={SECONDARY.notification!} records={stored} hideProjectFilter />
      </div>
    </div>
  );
}

/* ---------------- Settings ---------------- */
const PG_SCHEMA = `-- MARWAL Architecture & Construction ERP â€” PostgreSQL / Supabase schema
-- For a standalone deployment (Next.js + Supabase). The live Muse app runs
-- on its hosted database; this schema mirrors the same entities.
create table roles (id serial primary key, name text unique,
  can_view boolean, can_create boolean, can_edit boolean, can_delete boolean,
  can_approve boolean, can_export boolean, can_finance boolean, can_hr boolean);
create table users (id serial primary key, name text, email text unique,
  phone text, role_id int references roles(id), status text default 'Active');
create table clients (id serial primary key, code text unique, name text,
  contact_person text, phone text, email text, company_name text,
  gstin text, address text, notes text, status text);
create table projects (id serial primary key, code text unique, name text,
  client_id int references clients(id), category text, location text,
  address text, start_date date, expected_completion date,
  actual_completion date, budget numeric, project_value numeric,
  plot_area numeric, plot_area_unit text, plot_area_sqft numeric,
  builtup_area numeric, builtup_area_unit text, builtup_area_sqft numeric,
  area_rate numeric, estimated_area_amount numeric,
  architect text, project_manager text, status text, description text);
-- Area units: SQFT, SQMTR, GAJ, SQ YRD, BIGHA, ACRE.
-- 1 GAJ = 9 SQFT; 1 SQMTR = 10.7639 SQFT; 1 ACRE = 43,560 SQFT;
-- 1 BIGHA default 27,225 SQFT (Rajasthan pucca), editable in settings.
create table project_members (project_id int references projects(id),
  user_id int references users(id), primary key (project_id, user_id));
create table expenses (id serial primary key, code text unique, category text,
  project_id int references projects(id), description text, qty numeric,
  unit text, rate numeric, amount numeric, mode text, vendor text,
  date date, status text, remarks text);
create table invoices (id serial primary key, code text unique,
  bill_type text, -- Basic (INV-B) / PAN (INV-P), separate numbering
  client_id int references clients(id), client_name text,
  project_id int references projects(id), issue_date date,
  due_date date, status text, gst_pct numeric, discount_amount numeric,
  gst_applicable boolean, gst_type text, taxable_amount numeric,
  cgst_amount numeric, sgst_amount numeric, igst_amount numeric,
  other_charges numeric, subtotal numeric, gst_amount numeric,
  grand_total numeric, amount_in_words text,
  paid_amount numeric, outstanding_amount numeric, terms text);
create table invoice_items (id serial primary key,
  invoice_id int references invoices(id), description text, qty numeric,
  unit text, rate numeric, gst_pct numeric, amount numeric);
create table quotations (id serial primary key, code text unique,
  bill_type text, -- Basic (QT-B) / PAN (QT-P), separate numbering
  client_id int references clients(id), client_name text,
  project_id int references projects(id), project_name text,
  issue_date date, validity_date date,
  status text, gst_pct numeric, subtotal numeric, gst_amount numeric,
  grand_total numeric, terms text);
create table quotation_items (id serial primary key,
  quotation_id int references quotations(id), description text, qty numeric,
  unit text, rate numeric, gst_pct numeric, amount numeric);
create table tasks (id serial primary key, code text unique, title text,
  project_id int references projects(id), assigned_to text, priority text,
  status text, start_date date, due_date date, progress_pct int,
  description text);
create table task_comments (id serial primary key,
  task_id int references tasks(id), author text, comment text,
  created_at timestamptz default now());
create table site_visits (id serial primary key, code text unique,
  client_id int references clients(id), project_id int references projects(id),
  site_name text, location text, visit_date date, visit_time time,
  assigned_person text, purpose text, charge_method text, -- Fixed / Area Based
  fixed_charge numeric, charge_area numeric, rate_per_sqft numeric,
  visit_charge numeric, other_expenses_total numeric, total_amount numeric,
  observations text, next_visit_date date, action_required text,
  status text, remarks text);
create table site_visit_expenses (id serial primary key,
  site_visit_id int references site_visits(id), description text,
  amount numeric, date date, remarks text);
create table payment_schedules (id serial primary key, code text unique,
  description text, client_id int references clients(id),
  project_id int references projects(id), invoice_id int references invoices(id),
  quotation_id int references quotations(id), due_amount numeric, due_date date,
  received_amount numeric, remaining_amount numeric, status text, remarks text);
create table payments (id serial primary key, code text unique,
  client_id int references clients(id), project_id int references projects(id),
  invoice_id int references invoices(id),
  quotation_id int references quotations(id),
  schedule_id int references payment_schedules(id),
  client_name text, amount numeric, date date, mode text, type text,
  status text, reference text, description text, remarks text);
create table number_counters (series text primary key, last_number int);
-- invoice:INV-B, invoice:INV-P, quotation:QT-B, quotation:QT-P (atomic)
create table materials (id serial primary key, code text unique, name text,
  category text, unit text, available_qty numeric, min_stock numeric,
  purchase_rate numeric, supplier_name text,
  project_id int references projects(id));
create table inventory_transactions (id serial primary key,
  material_id int references materials(id), type text, qty numeric,
  unit text, rate numeric, amount numeric, date date,
  project_id int references projects(id), source text);
create table employees (id serial primary key, code text unique, name text,
  designation text, department text, phone text, email text,
  joining_date date, salary numeric, status text, assigned_projects text);
create table attendance (id serial primary key,
  employee_id int references employees(id), date date, status text,
  check_in time, check_out time);
create table leave_requests (id serial primary key,
  employee_id int references employees(id), leave_type text,
  from_date date, to_date date, status text, reason text);
create table salary_records (id serial primary key,
  employee_id int references employees(id), month text, basic numeric,
  allowances numeric, deductions numeric, gross numeric, net numeric,
  status text, paid_date date, mode text);
create table labour (id serial primary key, code text unique, name text,
  phone text, category text, daily_wage numeric,
  project_id int references projects(id), status text);
create table labour_attendance (id serial primary key,
  labour_id int references labour(id), project_id int references projects(id),
  date date, status text, days numeric, daily_wage numeric,
  overtime_hours numeric, overtime_rate numeric, wage_amount numeric);
create table labour_payments (id serial primary key,
  labour_id int references labour(id), project_id int references projects(id),
  amount numeric, date date, mode text, status text);
create table contractors (id serial primary key, code text unique,
  company_name text, contact_person text, phone text, email text,
  gst_number text, service_category text,
  project_id int references projects(id), contract_value numeric,
  paid_amount numeric, status text, address text);
create table suppliers (id serial primary key, code text unique,
  company_name text, contact_person text, phone text, email text,
  gst_number text, material_categories text, opening_balance numeric,
  status text, address text);
create table purchases (id serial primary key, code text unique,
  supplier_name text, project_id int references projects(id),
  purchase_date date, expected_delivery date, status text, gst_pct numeric,
  subtotal numeric, gst_amount numeric, grand_total numeric,
  paid_amount numeric, remarks text);
create table purchase_items (id serial primary key,
  purchase_id int references purchases(id), material_id int references materials(id),
  description text, qty numeric, unit text, rate numeric, gst_pct numeric,
  amount numeric, received_qty numeric);
create table daily_progress (id serial primary key, code text unique,
  project_id int references projects(id), report_date date,
  work_completed text, work_in_progress text, labour_present int,
  materials_used text, work_pct int, issues text, next_day_plan text,
  submitted_by text, status text, remarks text);
create table drawings (id serial primary key, code text unique, title text,
  project_id int references projects(id), site_name text,
  site_visit_id int references site_visits(id), drawing_number text,
  category text, drawing_type text, version text, date date, status text,
  prepared_by text, revision_notes text, remarks text);
create table drawing_revisions (id serial primary key,
  drawing_id int references drawings(id), version text, file_name text,
  date date, replaced_by text, notes text);
create table documents (id serial primary key, code text unique, title text,
  project_id int references projects(id), doc_type text, date date,
  status text, file_url text);
create table notifications (id serial primary key, title text, message text,
  type text, related_entity text, related_id int, status text, date date);
create table activity_logs (id serial primary key, entity text,
  record_id int, action text, title text, actor_role text,
  created_at timestamptz default now());
create table settings (key text primary key, value jsonb);
-- Enable RLS and add policies per role before exposing via Supabase.
`;

const SQLITE_SCHEMA = `-- MARWAL Architecture & Construction ERP â€” SQLite / Turso (libSQL) schema
-- This is the actual database structure the ERP runs on (live app + standalone
-- package). One centralized records table holds every module, linked by ID
-- columns; files, settings and the immutable activity log have their own tables.
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,            -- project, client, invoice, quotation, payment, ...
  code TEXT NOT NULL DEFAULT '',   -- PRJ-0001, INV-B-2026-0001, INV-P-2026-0001, QT-B/QT-P
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  project_id INTEGER, client_id INTEGER, invoice_id INTEGER,
  supplier_id INTEGER, contractor_id INTEGER, employee_id INTEGER,
  labour_id INTEGER, material_id INTEGER, task_id INTEGER,
  source_quotation_id INTEGER, quotation_id INTEGER,
  schedule_id INTEGER, site_visit_id INTEGER,
  amount REAL NOT NULL DEFAULT 0,  -- server-computed total for aggregation/search
  date TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '{}', -- full field set as JSON (items, GST, area, ...)
  deleted INTEGER NOT NULL DEFAULT 0, -- soft delete: excluded from all totals
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_records_entity ON records(entity, deleted);
CREATE INDEX IF NOT EXISTS idx_records_project ON records(project_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_entity_status ON records(entity, status, deleted);
CREATE INDEX IF NOT EXISTS idx_records_code ON records(code);
CREATE INDEX IF NOT EXISTS idx_records_date ON records(date);
CREATE INDEX IF NOT EXISTS idx_records_client ON records(client_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_invoice ON records(invoice_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_supplier ON records(supplier_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_contractor ON records(contractor_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_employee ON records(employee_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_labour ON records(labour_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_material ON records(material_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_task ON records(task_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_source_quotation ON records(source_quotation_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_quotation ON records(quotation_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_schedule ON records(schedule_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_site_visit ON records(site_visit_id, deleted);
CREATE INDEX IF NOT EXISTS idx_records_entity_code ON records(entity, code, deleted);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT, record_id INTEGER,
  entity TEXT NOT NULL DEFAULT '', name TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL DEFAULT 0, blob_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_record ON files(record_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL DEFAULT '',
  record_id INTEGER, action TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_record ON activity_logs(entity, record_id);
-- Standalone package only: uploaded file bytes live in the same database.
CREATE TABLE IF NOT EXISTS blobs (
  key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  data_base64 TEXT NOT NULL, created_at INTEGER NOT NULL
);
`;

function SettingsPage(props: {
  ctx: Ctx;
  onSave: (settings: Data, roles: Record<string, Perm> | null) => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;
}) {
  const { ctx } = props;
  const [tab, setTab] = useState("Company");
  const [form, setForm] = useState<Data>({
    ...ctx.settings,
    bigha_sqft: num(ctx.settings.bigha_sqft) > 0 ? num(ctx.settings.bigha_sqft) : 27225,
  });
  const [roles, setRoles] = useState<Record<string, Perm>>(
    () => JSON.parse(JSON.stringify(ctx.roles)) as Record<string, Perm>);
  const [saving, setSaving] = useState(false);
  const isAdmin = ctx.role === "Super Admin" || ctx.role === "Admin";
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  const save = async (withRoles = false) => {
    if (!isAdmin) { ctx.toast("Only Super Admin or Admin can change settings.", false); return; }
    if (!(num(form.bigha_sqft) > 0)) {
      ctx.toast("1 Bigha = ___ SQFT must be a positive number (default 27,225).", false); return;
    }
    setSaving(true);
    try {
      await props.onSave(
        { ...form, logo_file_id: ctx.settings.logo_file_id ?? form.logo_file_id },
        withRoles ? roles : null);
    }
    catch (e) { ctx.toast(e instanceof Error ? e.message : "Settings save failed.", false); }
    finally { setSaving(false); }
  };
  const field = (key: string, label: string, type = "text", wide = false) => (
    <div className={wide ? "sm:col-span-2" : ""}>
      <label className="lbl" htmlFor={`set-${key}`}>{label}</label>
      {type === "textarea"
        ? <textarea id={`set-${key}`} className="inp" rows={3} value={str(form[key])}
            disabled={!isAdmin} onChange={(e) => set(key, e.target.value)} />
        : <input id={`set-${key}`} className="inp" type={type}
            disabled={!isAdmin}
            value={str(form[key])} onChange={(e) => set(key, e.target.value)} />}
    </div>
  );
  const tabs = ["Company", "Users", "Roles", "Tax",
    "Notifications", "Database", "Backup", "System", "Activity"];

  return (
    <div className="grid gap-4">
      <h1 className="font-display font-bold text-[24px] leading-tight">Settings</h1>
      <div className="flex gap-2 overflow-x-auto scroll-thin pb-1">
        {tabs.map((tb) => (
          <button key={tb} className={`tab-btn ${tab === tb ? "active" : ""}`} onClick={() => setTab(tb)}>{tb}</button>
        ))}
      </div>

      {tab === "Company" && (
        <div className="card side-panel p-5">
          <div className="grid sm:grid-cols-2 gap-3.5">
            {field("company_name", "Company")}
            {field("tagline", "Business")}
            {field("proprietor", "Proprietor")}
            {field("owner", "Owner")}
            {field("phone", "Mobile")}
            {field("email", "Email")}
            {field("website", "Website")}
            {field("gstin", "GSTIN")}
            {field("pan", "PAN")}
            {field("address", "Address", "textarea", true)}
            {field("bank_name", "Bank Name")}
            {field("bank_account", "Account")}
            {field("bank_ifsc", "IFSC")}
            {field("bank_details", "Bank Details", "textarea", true)}
            {field("bill_footer", "Bill Footer", "textarea", true)}
            <div>
              <label className="lbl" htmlFor="set-currency">Currency</label>
              <select id="set-currency" className="inp" disabled={!isAdmin} value={str(form.currency)}
                onChange={(e) => set("currency", e.target.value)}>
                <option>INR â‚¹</option>
              </select>
            </div>
            <div>
              <label className="lbl" htmlFor="set-tz">Timezone</label>
              <input id="set-tz" className="inp" value={`${str(form.timezone)} Â· ${str(form.date_format)}`} readOnly />
            </div>
            <div className="sm:col-span-2">
              <label className="lbl" htmlFor="set-bigha_sqft">1 BIGHA = SQFT</label>
              <input id="set-bigha_sqft" className="inp" type="number" step="any" min="1" disabled={!isAdmin}
                value={str(form.bigha_sqft)} onChange={(e) => set("bigha_sqft", e.target.value)} />
              {num(form.bigha_sqft) > 0 && (
                <div className="text-[13px] text-[var(--dim)] mt-1.5 tnum">
                  = {fmtArea(num(form.bigha_sqft) / 9)} GAJ Â· {fmtArea(num(form.bigha_sqft) * 0.092903)} SQMTR
                </div>
              )}
            </div>
          </div>
          <div className="mt-4">
            <label className="lbl" htmlFor="set-logo">Logo</label>
            <div className="flex flex-wrap items-center gap-2">
              <label className={`btn btn-ghost ${isAdmin ? "cursor-pointer" : "opacity-50 pointer-events-none"}`}>
                <Upload size={16} /> Upload
                <input id="set-logo" type="file" className="hidden" aria-label="Upload company logo"
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) await ctx.uploadLogo(f);
                    e.target.value = "";
                  }} />
              </label>
              <span className="text-[13px] text-[var(--dim)]">
                {num(ctx.settings.logo_file_id) > 0
                  ? ctx.files.find((f) => f.id === num(ctx.settings.logo_file_id))?.name ?? "Uploaded"
                  : "None"}
              </span>
            </div>
          </div>

          <button className="btn btn-primary mt-4" disabled={saving || !isAdmin} onClick={() => save()}>
            {saving ? "Savingâ€¦" : "Save"}</button>
        </div>
      )}

      {tab === "Users" && (
        <div className="grid gap-3">
          {ctx.perm.hr
            ? <ListView ctx={ctx} def={SECONDARY.user!} records={ctx.by("user")} hideProjectFilter />
            : <div className="card p-6 text-center text-sm text-[var(--dim)]">
                Admin only.</div>}
        </div>
      )}

      {tab === "Roles" && (
        <div className="card side-panel p-5">
          <div className="flex items-start gap-2 mb-4 rounded-xl px-3.5 py-3 text-sm"
            style={{ background: "var(--amber-soft)", color: "#7a5a16" }}>
            <ShieldCheck size={18} className="flex-none mt-0.5" />
            <span>Role preview, not login. Server enforces permissions.</span>
          </div>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full" style={{ minWidth: 760 }}>
              <thead><tr>
                <th>Role</th><th>View</th><th>Create</th><th>Edit</th><th>Delete</th>
                <th>Approve</th><th>Export</th><th>Finance</th><th>HR</th>
              </tr></thead>
              <tbody>
                {ROLES.map((role) => (
                  <tr key={role}>
                    <td className="font-semibold">{role}</td>
                    {(["view", "create", "edit", "delete", "approve", "export", "finance", "hr"] as const).map((k) => (
                      <td key={k}>
                        <input type="checkbox" className="w-5 h-5" aria-label={`${role} ${k} permission`}
                          checked={!!roles[role]?.[k]} disabled={!isAdmin || role === "Super Admin"}
                          onChange={(e) => setRoles((r) => ({
                            ...r, [role]: { ...r[role]!, [k]: e.target.checked },
                          }))} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn btn-primary mt-4" disabled={saving || !isAdmin} onClick={() => save(true)}>
            {saving ? "Savingâ€¦" : "Save"}</button>
        </div>
      )}

      {tab === "Tax" && (
        <div className="card side-panel p-5">
          <div className="grid sm:grid-cols-2 gap-3.5">
            {field("default_gst_pct", "GST %", "number")}
            {field("invoice_basic_prefix", "Invoice Basic")}
            {field("invoice_pan_prefix", "Invoice PAN")}
            {field("quotation_basic_prefix", "Quotation Basic")}
            {field("quotation_pan_prefix", "Quotation PAN")}
            <div>
              <label className="lbl">Numbering</label>
              <input className="inp" readOnly
                value="INV-B-YYYY-0001 Â· INV-P-YYYY-0001 Â· QT-B-YYYY-0001 Â· QT-P-YYYY-0001" />
            </div>
            {field("invoice_terms", "Invoice Terms", "textarea", true)}
            {field("quotation_terms", "Quotation Terms", "textarea", true)}
          </div>
          <button className="btn btn-primary mt-4" disabled={saving || !isAdmin} onClick={() => save()}>
            {saving ? "Savingâ€¦" : "Save"}</button>
        </div>
      )}

      {tab === "Notifications" && (
        <div className="card side-panel p-5">
          <div className="grid gap-3">
            {([["notify_overdue", "Overdue"],
              ["notify_visits", "Visits"],
              ["notify_payments", "Payments"],
            ] as [string, string][]).map(([k, label]) => (
              <label key={k} className="flex items-center gap-3 text-sm font-medium">
                <input type="checkbox" className="w-5 h-5" disabled={!isAdmin} checked={form[k] !== false}
                  onChange={(e) => set(k, e.target.checked)} /> {label}
              </label>
            ))}
          </div>
          <button className="btn btn-primary mt-4" disabled={saving || !isAdmin} onClick={() => save()}>
            {saving ? "Savingâ€¦" : "Save"}</button>
        </div>
      )}

      {tab === "Database" && (
        <div className="grid gap-4">
          <div className="card p-5 grid gap-4">
            <div>
              <div className="font-display font-bold flex items-center gap-2">
                <Database size={18} /> Backend &amp; Database
              </div>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {([
                ["Backend", "Connected âœ“", ""],
                ["Database", "Connected âœ“", "SQLite / Turso"],
                ["Tables", "4", ""],
                ["Records", String(ctx.stats?.totalRecords ?? ctx.records.length),
                  `${ctx.stats?.deletedRecords ?? 0} soft-deleted Â· ${ctx.stats?.orphanLinks ?? 0} orphan links`],
                ["Files", String(ctx.stats?.totalFiles ?? ctx.files.length), ""],
                ["Activity", String(ctx.stats?.activityTotal ?? ctx.activity.length), ""],
                ["Types", String(Object.keys(ALL_DEFS).length), ""],
                ["Settings", String(ctx.stats?.settingsRows ?? "â€”"), ""],
              ] as [string, string, string][]).map(([label, value, sub]) => (
                <div key={label} className="rounded-xl border border-[var(--border)] p-3.5"
                  style={{ background: "var(--surface-alt)" }}>
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--dim)]">{label}</div>
                  <div className="font-display font-extrabold text-[19px] mt-0.5">{value}</div>
                  <div className="text-[12px] text-[var(--dim)]">{sub}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-brass" onClick={() => {
                downloadText("marwal-erp-sqlite-schema.sql", SQLITE_SCHEMA, "text/plain");
                ctx.toast("Schema downloaded.");
              }}><Download size={16} /> SQLite Schema</button>
              <button className="btn btn-ghost" onClick={() => {
                downloadText("marwal-erp-postgres-schema.sql", PG_SCHEMA, "text/plain");
                ctx.toast("Schema downloaded.");
              }}><Download size={16} /> Postgres Schema</button>
              <button className="btn btn-ghost" onClick={props.onExportBackup}>
                <Download size={16} /> Backup</button>
            </div>
            <div className="rounded-xl px-3.5 py-3 text-sm flex items-start gap-2"
              style={{ background: "var(--amber-soft)", color: "#7a5a16" }}>
              <ShieldCheck size={18} className="flex-none mt-0.5" />
              <span>Role preview, not login. SQLite/Turso, not MongoDB. Assistant rule-based.</span>
            </div>
          </div>

          <div className="card side-panel p-5">
            <div className="font-display font-bold mb-3">Tables</div>
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full" style={{ minWidth: 560 }}>
                <thead><tr><th>Table</th><th></th><th>Rows</th></tr></thead>
                <tbody>
                  <tr><td className="font-semibold">records</td>
                    <td>Records</td>
                    <td className="tnum font-bold">{ctx.stats?.totalRecords ?? ctx.records.length}</td></tr>
                  <tr><td className="font-semibold">files</td>
                    <td>Files</td>
                    <td className="tnum font-bold">{ctx.stats?.totalFiles ?? ctx.files.length}</td></tr>
                  <tr><td className="font-semibold">settings</td>
                    <td>Settings</td>
                    <td className="tnum font-bold">{ctx.stats?.settingsRows ?? "â€”"} rows</td></tr>
                  <tr><td className="font-semibold">activity_logs</td>
                    <td>Activity</td>
                    <td className="tnum font-bold">{ctx.stats?.activityTotal ?? ctx.activity.length}</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="card side-panel p-5">
            <div className="font-display font-bold mb-3">Records</div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {Object.values(ALL_DEFS).map((def) => (
                <div key={def.entity}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2.5">
                  <span className="text-[13px] font-medium">{def.label}</span>
                  <span className="chip tnum" style={{ background: "var(--blue-soft)", color: "var(--accent)" }}>
                    {ctx.stats?.byEntity[def.entity] ?? ctx.by(def.entity).length}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-5 text-sm leading-relaxed">
            <div className="font-display font-bold mb-1">Actions</div>
            <p className="text-[var(--dim)]">
              bootstrap Â· saveRecord Â· deleteRecord Â· convertQuotation Â·
              uploadFile Â· getFileUrl Â· deleteFile Â· saveSettings Â· search Â·
              assistant Â· exportData Â· importData Â· markAllRead
            </p>
          </div>
        </div>
      )}

      {tab === "Backup" && (
        <div className="card p-5 grid gap-4">
          <div>
            <div className="font-display font-bold flex items-center gap-2"><Database size={18} /> Backup</div>
            <p className="text-sm text-[var(--dim)] mt-1">
              {ctx.stats?.totalRecords ?? ctx.records.length} records Â· JSON
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-brass" disabled={!ctx.perm.export} onClick={props.onExportBackup}>
              <Download size={16} /> Backup</button>
            <label className={`btn btn-ghost ${ctx.role === "Super Admin" ? "cursor-pointer" : "opacity-50 pointer-events-none"}`}>
              <Upload size={16} /> Import
              <input type="file" accept=".json,application/json" className="hidden" aria-label="Import backup file"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) await props.onImportBackup(f);
                  e.target.value = "";
                }} />
            </label>
          </div>
          <div className="text-sm text-[var(--dim)]">
            {Object.entries(
              ctx.records.reduce<Record<string, number>>((acc, r) => {
                acc[r.entity] = (acc[r.entity] ?? 0) + 1; return acc;
              }, {})).map(([k, v]) => `${k} ${v}`).join(" Â· ") || "Empty"}
          </div>
        </div>
      )}

      {tab === "System" && (
        <div className="card p-5 grid gap-4 text-sm leading-relaxed">
          <div>
            <div className="font-display font-bold">Live</div>
            <p className="text-[var(--dim)] mt-1">
              React Â· server actions Â· SQLite/Turso. Role preview, not login.
              Assistant rule-based.
            </p>
          </div>
          <div>
            <div className="font-display font-bold">Standalone</div>
            <p className="text-[var(--dim)] mt-1">
              Vercel + Turso. Enable Vercel Authentication, test incognito
              before sharing.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-brass" onClick={() => {
              downloadText("marwal-erp-postgres-schema.sql", PG_SCHEMA, "text/plain");
              ctx.toast("Schema downloaded.");
            }}><Download size={16} /> Postgres Schema</button>
            <button className="btn btn-ghost" onClick={() => {
              downloadText("marwal-erp-deployment-guide.md",
                `# MARWAL ERP â€” Deployment & Admin Setup\n\n## Environment variables\n- NEXT_PUBLIC_SUPABASE_URL\n- NEXT_PUBLIC_SUPABASE_ANON_KEY\n- SUPABASE_SERVICE_ROLE_KEY (server only, never expose)\n- AI_API_KEY (optional, Business Assistant)\n\n## Database setup\n1. Create Supabase project.\n2. Run marwal-erp-postgres-schema.sql in the SQL editor.\n3. Enable RLS on all tables; add per-role policies.\n4. Create a Storage bucket "erp-files" for drawings/documents.\n\n## Admin account setup\n1. Supabase Auth â†’ Add user (owner email + strong password).\n2. Insert into users with role Super Admin.\n3. Sign in, complete Company Profile (GSTIN/PAN), configure Roles.\n4. Verify incognito: no data without login.\n`,
                "text/markdown");
              ctx.toast("Guide downloaded.");
            }}><FileDown size={16} /> Guide</button>
          </div>
        </div>
      )}

      {tab === "Activity" && (
        <div className="card side-panel p-5">
          <div className="font-display font-bold mb-3">Activity</div>
          {ctx.activity.length === 0
            ? <div className="text-sm text-[var(--dim)]">No activity.</div>
            : <div className="grid">
                {ctx.activity.map((a) => (
                  <div key={a.id} className="flex flex-wrap justify-between gap-2 py-2 border-b border-[#eef1f5] text-sm">
                    <span><b className="capitalize">{a.action.replace(/_/g, " ")}</b> Â· {a.title}
                      <span className="text-[var(--dim)]"> ({a.entity})</span></span>
                    <span className="text-[var(--dim)] text-[13px]">
                      {a.actorRole} Â· {new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span>
                  </div>
                ))}
              </div>}
        </div>
      )}
    </div>
  );
}

/* ---------------- Global search (Ctrl+K) ---------------- */
function SearchModal(props: {
  ctx: Ctx; onClose: () => void;
  onSearch: (q: string) => Promise<{ results: Rec[]; intent: string }>;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Rec[]>([]);
  const [intent, setIntent] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const run = (value: string) => {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    const mySeq = ++seq.current;
    timer.current = setTimeout(async () => {
      if (!value.trim()) { setResults([]); setIntent(""); return; }
      setBusy(true);
      try {
        const res = await props.onSearch(value);
        if (seq.current !== mySeq) return;
        setResults(res.results); setIntent(res.intent);
      } finally { if (seq.current === mySeq) setBusy(false); }
    }, 220);
  };
  return (
    <Modal title="Search"
      onClose={props.onClose} wide>
      <div className="relative">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
        <input aria-label="Search" autoFocus className="inp pl-10 text-base"
          placeholder="Searchâ€¦" value={q} onChange={(e) => run(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        {["Pending Payments", "Overdue", "Today's Tasks", "Upcoming Site Visits", "Pending Tasks", "200 GAJ"].map((s) => (
          <button key={s} className="tab-btn" onClick={() => run(s)}>{s}</button>
        ))}
      </div>
      {intent && <div className="text-sm font-semibold mt-3">{intent}</div>}
      <div className="grid gap-1.5 mt-3 max-h-[52dvh] overflow-y-auto scroll-thin">
        {busy && <div className="text-sm text-[var(--dim)] py-4 text-center">Searchingâ€¦</div>}
        {!busy && q && results.length === 0 && (
          <div className="text-sm text-[var(--dim)] py-4 text-center">No results.</div>
        )}
        {results.map((r) => (
          <button key={`${r.entity}-${r.id}`}
            className="flex items-center gap-3 text-left rounded-xl border border-[var(--border)] px-3.5 py-2.5 hover:border-[var(--brass)]"
            onClick={() => { props.onClose(); props.ctx.openRecord(r); }}>
            <span className="chip flex-none" style={{ background: "var(--blue-soft)", color: "var(--accent)" }}>
              {r.entity === "client" ? "Project" : ALL_DEFS[r.entity]?.singular ?? r.entity}</span>
            <span className="flex-1 min-w-0">
              <span className="block font-medium text-sm truncate">{r.code} Â· {r.title}</span>
              <span className="block text-xs text-[var(--dim)] truncate">
                {r.entity === "client"
                  ? (props.ctx.by("project").find((pr) => num(pr.data.client_id) === r.id)?.title ?? "")
                  : str(r.data.project_name) || str(r.data.client_name) || ""}
                {r.entity === "project" && projectAreaText(r.data, bighaSqft(props.ctx.settings))
                  ? ` Â· Area ${projectAreaText(r.data, bighaSqft(props.ctx.settings))}` : ""}
                {r.date ? ` Â· ${fmtDate(r.date)}` : ""}</span>
            </span>
            {r.amount !== 0 && <span className="tnum font-semibold text-sm">{inr(r.amount)}</span>}
            <Chip s={r.status} />
          </button>
        ))}
      </div>
    </Modal>
  );
}

/* ---------------- App shell ---------------- */
const PAGE_ENTITY: Record<string, string> = {};
for (const m of MODULES) PAGE_ENTITY[m.id] = m.entity;
const ENTITY_PAGE: Record<string, string> = {};
for (const m of MODULES) ENTITY_PAGE[m.entity] = m.id;
ENTITY_PAGE.client = "projects"; ENTITY_PAGE.payment_schedule = "payments";
ENTITY_PAGE.document = "drawings";
ENTITY_PAGE.user = "settings"; ENTITY_PAGE.notification = "notifications";
ENTITY_PAGE.task_comment = "tasks";

export function App() {
  const queryClient = useQueryClient();
  const [role, setRole] = useState(() => {
    const saved = localStorage.getItem("marwal-role") || "Super Admin";
    return (ROLES as string[]).includes(saved) ? saved : "Super Admin";
  });
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("marwal-lang") as Lang) || "en");
  const [page, setPage] = useState("dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [formState, setFormState] = useState<{ def: ModuleDef; record: Rec | null; prefill?: Data } | null>(null);
  const [viewState, setViewState] = useState<{ def: ModuleDef; record: Rec } | null>(null);
  const [deleteState, setDeleteState] = useState<{ def: ModuleDef; record: Rec } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [addMenu, setAddMenu] = useState(false);
  const [addSheet, setAddSheet] = useState(false);
  const [profileMenu, setProfileMenu] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ msg: string; ok: boolean } | null>(null);
  const [filePreview, setFilePreview] = useState<{ file: FileMeta; url: string } | null>(null);
  const [printState, setPrintState] = useState<{ def: ModuleDef; record: Rec } | null>(null);

  const boot = useQuery({ queryKey: ["erp", role], queryFn: () => api.bootstrap({}) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["erp"] });
  const toast = (msg: string, ok = true) => {
    setToastMsg({ msg, ok });
    setTimeout(() => setToastMsg(null), 4200);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault(); setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { localStorage.setItem("marwal-role", role); }, [role]);
  useEffect(() => { localStorage.setItem("marwal-lang", lang); }, [lang]);

  const data = boot.data;
  useEffect(() => {
    const eff = (data as { effectiveRole?: string } | undefined)?.effectiveRole;
    if (eff && eff !== role) setRole(eff);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.effectiveRole]);
  const records = useMemo(() => (data?.records ?? []) as Rec[], [data]);
  const perm: Perm = (data?.roles?.[role] as Perm | undefined) ?? {
    view: true, create: false, edit: false, delete: false,
    approve: false, export: false, finance: false, hr: false,
  };
  const unread = records.filter((r) => r.entity === "notification" && r.status === "Unread").length
    + records.filter((r) => r.entity === "task" && r.status !== "Completed"
      && str(r.data.due_date) && str(r.data.due_date) < (data?.today ?? "")).length
    + records.filter((r) => r.entity === "invoice" && isBillableInvoice(r)
      && num(r.data.outstanding_amount) > 0 && str(r.data.due_date)
      && str(r.data.due_date) < (data?.today ?? "")).length
    + records.filter((r) => r.entity === "payment" && r.status === "Pending").length;

  const ctx: Ctx = {
    records,
    files: (data?.files ?? []) as FileMeta[],
    settings: (data?.settings ?? {}) as Data,
    roles: (data?.roles ?? {}) as Record<string, Perm>,
    activity: data?.activity ?? [],
    stats: data?.stats as DbStats | undefined,
    perm, role, lang, today: data?.today ?? new Date().toISOString().slice(0, 10),
    by: (entity) => records.filter((r) => r.entity === entity),
    openForm: (def, record = null, prefill) => { setViewState(null); setFormState({ def, record, prefill }); },
    createRecord: async (def, data, file) => {
      const res = await api.saveRecord({
        entity: def.entity as never, id: null, data,
      });
      if (file) {
        try {
          const enc = await fileToBase64(file);
          await api.uploadFile({
            entity: def.entity, recordId: res.record.id,
            name: file.name, mime: file.type || "application/octet-stream",
            dataBase64: enc.dataBase64,
          });
        } catch (e) {
          toast(`${def.singular} saved, but file upload failed: `
            + (e instanceof Error ? e.message : "unknown error"), false);
        }
      }
      refresh();
      return res.record as Rec;
    },
    openView: (def, record) => setViewState({ def, record }),
    openPrint: (def, record) => setPrintState({ def, record }),
    uploadLogo: async (file) => {
      try {
        const enc = await fileToBase64(file);
        const res = await api.uploadFile({
          entity: "company_logo", recordId: null,
          name: file.name, mime: file.type || "image/png", dataBase64: enc.dataBase64,
        });
        await api.saveSettings({
          settings: { ...(data?.settings ?? {}), logo_file_id: res.file.id },
          roles: null,
        });
        refresh(); toast("Logo uploaded.");
      } catch (e) { toast(e instanceof Error ? e.message : "Logo upload failed.", false); }
    },
    askDelete: (def, record) => setDeleteState({ def, record }),
    duplicateRecord: async (def, rec) => {
      try {
        const copy: Data = { ...rec.data };
        for (const key of ["converted_to", "converted_code",
          "converted_invoice_id", "converted_invoice_code",
          "converted_project_id", "paid_amount", "outstanding_amount",
          "source_quotation_id", "source_quotation_code", "progress_pct",
          "total_received", "invoice_outstanding", "total_invoiced",
          "total_project_value", "quotation_value", "site_visit_total",
          "site_visit_count", "drawings_count", "project_count", "client_code",
          "invoice_code", "quotation_code", "site_visit_code", "schedule_code",
          "received_amount", "remaining_amount", "schedule_status",
          "total_expenses", "total_cost", "cash_net", "profit_estimate",
          "outstanding", "estimated_area_amount", "contractor_paid",
          "labour_paid", "labour_wages", "purchase_received_cost"])
          delete copy[key];
        copy.status = "Draft";
        const res = await api.saveRecord({
          entity: def.entity as never, id: null, data: copy,
        });
        refresh();
        toast(`${def.singular} duplicated as ${res.record.code}.`);
        setViewState(null);
        setFormState({ def, record: res.record as Rec, prefill: {} });
      } catch (e) {
        toast(e instanceof Error ? e.message : "Duplicate failed.", false);
      }
    },
    updateRecord: async (def, rec, data) => {
      try {
        await api.saveRecord({ entity: def.entity as never, id: rec.id, data });
        refresh();
        toast(`${def.singular} updated.`);
        return true;
      } catch (e) {
        toast(e instanceof Error ? e.message : "Update failed.", false);
        return false;
      }
    },
    openRecord: (rec) => {
      if (rec.entity === "project") { setProjectId(rec.id); setPage("projects"); return; }
      if (rec.entity === "client") {
        // No Clients tab: a client name opens its linked project.
        const linked = records.find((r) => r.entity === "project"
          && (num(r.data.client_id) === rec.id
            || (!num(r.data.client_id) && str(r.data.client_name) === rec.title)));
        if (linked) { setProjectId(linked.id); setPage("projects"); }
        else { setProjectId(null); setPage("projects"); }
        return;
      }
      const def = ALL_DEFS[rec.entity];
      if (def) { setPage(ENTITY_PAGE[rec.entity] ?? "dashboard"); setProjectId(null); setViewState({ def, record: rec }); }
    },
    openProject: (id) => { setProjectId(id); setPage("projects"); },
    navigate: (p) => { setPage(p === "clients" ? "projects" : p); setProjectId(null); setMobileNav(false); },
    toast, refresh,
  };

  const saveMutation = useMutation({
    mutationFn: async (args: { def: ModuleDef; record: Rec | null; form: Data; file: File | null }) => {
      const res = await api.saveRecord({
        entity: args.def.entity as never,
        id: args.record?.id ?? null, data: args.form,
      });
      let uploadError = "";
      if (args.file) {
        try {
          const enc = await fileToBase64(args.file);
          await api.uploadFile({
            entity: args.def.entity, recordId: res.record.id,
            name: args.file.name, mime: args.file.type || "application/octet-stream",
            dataBase64: enc.dataBase64,
          });
        } catch (e) {
          uploadError = e instanceof Error ? e.message : "unknown error";
        }
      }
      return { record: res.record as Rec, uploadError };
    },
    onSuccess: (res, args) => {
      refresh(); setFormState(null);
      if (res.uploadError)
        toast(`${args.def.singular} saved, but file upload failed: ${res.uploadError}`, false);
      else
        toast(`${args.def.singular} ${args.record ? "updated" : "added"}.`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (args: { def: ModuleDef; record: Rec }) =>
      api.deleteRecord({ entity: args.def.entity as never, id: args.record.id }),
    onSuccess: (_res, args) => {
      refresh(); setDeleteState(null); setViewState(null);
      if (args.def.entity === "project" && projectId === args.record.id) setProjectId(null);
      toast(`${args.def.singular} deleted.`);
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Delete failed.", false),
  });

  const connectedCount = (rec: Rec) => records.filter((r) => r.id !== rec.id && (
    (rec.entity === "project" && r.projectId === rec.id)
    || (rec.entity === "invoice" && num(r.data.invoice_id) === rec.id)
    || (rec.entity === "client" && num(r.data.client_id) === rec.id)
    || (rec.entity === "quotation" && num(r.data.quotation_id) === rec.id)
    || (rec.entity === "payment_schedule" && num(r.data.schedule_id) === rec.id)
    || (rec.entity === "site_visit" && num(r.data.site_visit_id) === rec.id)
    || (rec.entity === "contractor" && num(r.data.contractor_id) === rec.id)
    || (rec.entity === "task" && num(r.data.task_id) === rec.id)
  )).length;

  const uploadFor = async (def: ModuleDef, rec: Rec, file: File) => {
    try {
      const enc = await fileToBase64(file);
      await api.uploadFile({
        entity: def.entity, recordId: rec.id, name: file.name,
        mime: file.type || "application/octet-stream", dataBase64: enc.dataBase64,
      });
      refresh(); toast(`Uploaded ${file.name}.`);
    } catch (e) { toast(e instanceof Error ? e.message : "Upload failed.", false); }
  };

  const previewFile = async (f: FileMeta) => {
    try {
      const res = await api.getFileUrl({ id: f.id });
      if (f.mime.startsWith("image/") || f.mime === "application/pdf") setFilePreview({ file: f, url: res.url });
      else {
        const a = document.createElement("a");
        a.href = res.url; a.download = f.name; a.target = "_blank";
        document.body.appendChild(a); a.click(); a.remove();
        toast(`Downloading ${f.name}${/\.(dwg|dxf)$/i.test(f.name) ? " (DWG/DXF preview is not supported in browser)" : ""}.`);
      }
    } catch (e) { toast(e instanceof Error ? e.message : "Could not open file.", false); }
  };

  const addableDefs = [...MODULES, SECONDARY.payment_schedule!, SECONDARY.document!, SECONDARY.user!]
    .filter((def) => {
      if (def.entity === "user") return perm.hr;
      if (["payment", "expense", "invoice", "quotation", "payment_schedule"].includes(def.entity))
        return perm.finance;
      return true;
    });
  const navCount = (pageId: string): number => {
    const entity = PAGE_ENTITY[pageId];
    if (!entity) return 0;
    if (pageId === "notifications") return unread;
    if (pageId === "tasks") return records.filter((r) => r.entity === "task" && r.status !== "Completed").length;
    return records.filter((r) => r.entity === entity).length;
  };
  const sidebar = (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-4 border-b border-[var(--border)]">
        <div className="flex items-center gap-3">
          <img className="logo-mark" src="/assets/branding/mmb-logo.png" alt="Marwal Modern Builders" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-display font-extrabold text-[20px] tracking-wide leading-none">
                MARWAL<span style={{ color: "#1d6fb8" }}>.</span>
              </div>
              <div className="sheet-no mt-1 whitespace-nowrap" style={{ fontSize: 8, letterSpacing: ".08em" }}>Architecture Â· Construction</div>
            </div>
          )}
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto scroll-thin px-2.5 pb-3" aria-label="ERP modules">
        {NAV.map((group) => (
          <div key={group.group} className="mb-2">
            {!collapsed && <div className="sheet-no px-2.5 pt-3 pb-1" style={{ fontSize: 9.5 }}>
              {lang === "hi" ? group.hi : group.group}</div>}
            {group.items.map((item) => {
              const Icon = ICONS[item.id] ?? LayoutDashboard;
              const active = page === item.id;
              return (
                <button key={item.id} className={`nav-item ${active ? "active" : ""}`}
                  aria-label={item.label} aria-current={active ? "page" : undefined} title={item.label}
                  onClick={() => ctx.navigate(item.id)}>
                  <Icon size={18} className="flex-none" />
                  {!collapsed && <span className="flex-1 truncate">{lang === "hi" ? item.hi : item.label}</span>}
                  {!collapsed && item.id === "notifications" && unread > 0 && (
                    <span className="chip" style={{ background: "var(--red)", color: "#fff" }}>{unread}</span>
                  )}
                  {!collapsed && item.id !== "notifications" && navCount(item.id) > 0 && (
                    <span className="text-[11px] font-semibold tnum text-[var(--dim)]">
                      {navCount(item.id)}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      {!collapsed && (
        <div className="px-3 py-3 border-t border-[var(--border)]">
          <button className="flex items-center gap-2.5 w-full rounded-xl px-2.5 py-2 text-left hover:bg-[var(--surface-alt)]"
            aria-label="Current role and settings" onClick={() => ctx.navigate("settings")}>
            <span className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-extrabold flex-none"
              style={{ background: "var(--accent)" }}>
              {role.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
            <span className="min-w-0 leading-tight">
              <span className="block text-[13px] font-bold truncate">{role}</span>
              
            </span>
            <SettingsIcon size={16} className="ml-auto text-[var(--dim)] flex-none" />
          </button>
        </div>
      )}
    </div>
  );

  const project = projectId ? records.find((r) => r.id === projectId && r.entity === "project") : undefined;
  const moduleDef = PAGE_ENTITY[page] ? ALL_DEFS[PAGE_ENTITY[page]!] : undefined;

  return (
    <div className="app-shell min-h-dvh flex" style={{ background: "var(--bg)" }}>
      <aside className="hidden lg:block flex-none bg-white border-r border-[var(--border)] sticky top-0 h-dvh transition-all"
        style={{ width: collapsed ? 68 : 232 }}>
        {sidebar}
      </aside>
      {mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileNav(false)} />
          <aside className="absolute left-0 top-0 h-full w-[272px] bg-white shadow-xl">
            <button className="icon-btn absolute right-3 top-3" aria-label="Close menu"
              onClick={() => setMobileNav(false)}><X size={18} /></button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[var(--border)] no-print">
          <div className="flex items-center gap-2 px-3 sm:px-5 py-2.5">
            <button className="icon-btn hide-desktop" aria-label="Open menu" onClick={() => setMobileNav(true)}>
              <Menu size={19} /></button>
            <button className="icon-btn only-desktop" aria-label="Collapse sidebar"
              onClick={() => setCollapsed(!collapsed)}><Menu size={18} /></button>
            <button className="flex-1 min-w-0 flex items-center gap-2.5 rounded-[9px] border border-[var(--border)] bg-[var(--bg)] px-3.5 h-10 text-left text-sm text-[var(--dim)]"
              onClick={() => setSearchOpen(true)} aria-label="Search">
              <Search size={16} className="flex-none" />
              <span className="truncate hidden min-[560px]:inline">{t(lang, "Search")}</span>
              <span className="sr-only min-[560px]:hidden">{t(lang, "Search")}</span>
              <kbd className="hidden sm:inline ml-auto text-[11px] font-bold border border-[var(--border)] rounded px-1.5 py-0.5 bg-white">Ctrl+K</kbd>
            </button>
            <div className="relative">
              <button className="btn btn-brass" aria-label="Add new record"
                onClick={() => setAddMenu(!addMenu)}>
                <Plus size={17} /> <span className="hidden sm:inline">{t(lang, "Add")}</span>
                <ChevronDown size={15} />
              </button>
              {addMenu && (
                <div className="absolute right-0 top-12 max-h-[70dvh] overflow-y-auto scroll-thin card shadow-xl p-1.5 z-50" style={{ width: 240, maxWidth: "90vw" }}>
                  {addableDefs.map((def) => (
                    <button key={def.entity} className="nav-item" disabled={!perm.create}
                      onClick={() => { setAddMenu(false); ctx.openForm(def); }}>
                      <Plus size={15} /> Add {def.singular}
                    </button>
                  ))}
                  {!perm.create && (
                    <div className="text-xs text-[var(--dim)] px-2.5 py-2">
                      View only.</div>
                  )}
                </div>
              )}
            </div>
            <button className="icon-btn relative" aria-label="Notifications"
              onClick={() => ctx.navigate("notifications")}>
              <Bell size={18} />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center"
                  style={{ background: "var(--red)" }}>{unread}</span>
              )}
            </button>
            <button className="btn btn-ghost btn-sm" aria-label="Switch language English Hindi"
              onClick={() => setLang(lang === "en" ? "hi" : "en")} title="English / à¤¹à¤¿à¤¨à¥à¤¦à¥€">
              <Globe size={16} /> <span className="hidden sm:inline">{lang === "en" ? "à¤¹à¤¿à¤¨à¥à¤¦à¥€" : "English"}</span></button>
            <div className="relative">
              <button className="flex items-center gap-2 rounded-[9px] border border-[var(--border)] px-2.5 h-10 bg-white"
                aria-label="User profile and role menu" onClick={() => setProfileMenu(!profileMenu)}>
                <span className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold flex-none"
                  style={{ background: "var(--accent)" }}>
                  {role.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
                <span className="hidden md:block text-left leading-tight">
                  <span className="block text-[13px] font-bold">{role}</span>
                  
                </span>
                <ChevronDown size={15} className="text-[var(--dim)]" />
              </button>
              {profileMenu && (
                <div className="absolute right-0 top-12 card shadow-xl p-2 z-50" style={{ width: 256, maxWidth: "90vw" }}>
                  <div className="px-2.5 py-1.5 text-xs font-bold text-[var(--dim)] uppercase tracking-wide">
                    {role}</div>
                  <button className="nav-item" onClick={() => { setProfileMenu(false); ctx.navigate("settings"); }}>
                    <SettingsIcon size={15} /> Settings</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-7 py-5 sm:py-7 pb-28 lg:pb-safe max-w-[1320px] w-full mx-auto">
          {boot.isPending ? (
            <div className="grid gap-5" role="status" aria-label="Loading">
              <div><div className="skeleton h-3 w-36 mb-3" /><div className="skeleton h-9 w-64 max-w-full" /></div>
              <div className="card grid grid-cols-2 lg:grid-cols-4 overflow-hidden">
                {[0,1,2,3].map((i) => <div key={i} className="p-5"><div className="skeleton h-3 w-16 mb-3" /><div className="skeleton h-7 w-20" /></div>)}
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {[0,1].map((i) => <div key={i} className="card p-5"><div className="skeleton h-24 w-full mb-4" /><div className="skeleton h-5 w-2/3 mb-2" /><div className="skeleton h-4 w-1/2" /></div>)}
              </div>
            </div>
          ) : boot.error ? (
            <div className="card p-8 text-center">
              <AlertTriangle size={26} className="mx-auto" style={{ color: "var(--red)" }} />
              <div className="font-display font-bold mt-2">Load failed</div>
              <p className="text-sm text-[var(--dim)] mt-1">{boot.error instanceof Error ? boot.error.message : "Unknown error"}</p>
              <button className="btn btn-primary mt-4" onClick={() => boot.refetch()}>
                <RefreshCw size={16} /> Retry</button>
            </div>
          ) : page === "dashboard" ? (
            <Dashboard ctx={ctx} />
          ) : page === "payments" ? (
            <PaymentsPage ctx={ctx} />
          ) : page === "site-visits" ? (
            <SiteVisitsPage ctx={ctx} />
          ) : page === "drawings" ? (
            <DrawingsPage ctx={ctx} />
          ) : page === "projects" && project ? (
            <ProjectDetail ctx={ctx} project={project} onBack={() => setProjectId(null)} />
          ) : page === "tasks" ? (
            <TasksPage ctx={ctx} onMove={async (task, status) => {
              try {
                await api.saveRecord({
                  entity: "task", id: task.id,
                  data: { ...task.data, status, progress_pct: status === "Completed" ? 100 : num(task.data.progress_pct) },
                });
                refresh(); toast(status);
              } catch (e) { toast(e instanceof Error ? e.message : "Move failed.", false); }
            }} />
          ) : page === "reports" ? (
            <ReportsPage ctx={ctx} />
          ) : page === "assistant" ? (
            <AssistantPage ctx={ctx} onAsk={(q) => api.assistant({ question: q })} />
          ) : page === "notifications" ? (
            <NotificationsPage ctx={ctx} onMarkAll={async () => {
              try { await api.markAllRead({}); refresh(); toast("Marked read."); }
              catch (e) { toast(e instanceof Error ? e.message : "Failed.", false); }
            }} />
          ) : page === "settings" ? (
            <SettingsPage ctx={ctx}
              onSave={async (settings, roles) => {
                await api.saveSettings({ settings, roles });
                refresh(); toast("Saved.");
              }}
              onExportBackup={async () => {
                try {
                  const res = await api.exportData({});
                  downloadText(`marwal-erp-backup-${ctx.today}.json`, res.json, "application/json");
                  toast(`Backup Â· ${res.count}`);
                } catch (e) { toast(e instanceof Error ? e.message : "Export failed.", false); }
              }}
              onImportBackup={async (file) => {
                try {
                  const text = await file.text();
                  const res = await api.importData({ json: text });
                  refresh(); toast(`Imported ${res.imported}.`);
                } catch (e) { toast(e instanceof Error ? e.message : "Import failed.", false); }
              }} />
          ) : moduleDef ? (
            <ModulePage ctx={ctx} def={moduleDef} />
          ) : (
            <Dashboard ctx={ctx} />
          )}
        </main>
      </div>

      {formState && (
        <FormModal ctx={ctx} def={formState.def} record={formState.record} prefill={formState.prefill}
          onClose={() => setFormState(null)}
          onSave={async (form, file) => {
            await saveMutation.mutateAsync({ def: formState.def, record: formState.record, form, file });
          }} />
      )}
      {viewState && (
        <ViewModal ctx={ctx} def={viewState.def}
          record={records.find((r) => r.id === viewState.record.id) ?? viewState.record}
          onClose={() => setViewState(null)}
          onConvert={async (rec, to, billType) => {
            try {
              const res = await api.convertQuotation({
                id: rec.id, to,
                billType: billType === "PAN" ? "PAN" : "Basic",
              });
              refresh(); setViewState(null);
              toast(`${res.record.code} created.`);
              if (to === "project") ctx.openProject(res.record.id);
              else ctx.navigate("invoices");
            } catch (e) { toast(e instanceof Error ? e.message : "Conversion failed.", false); }
          }}
          onUpload={uploadFor}
          onDeleteFile={async (f) => {
            try { await api.deleteFile({ id: f.id }); refresh(); toast(`Deleted ${f.name}.`); }
            catch (e) { toast(e instanceof Error ? e.message : "File delete failed.", false); }
          }}
          onPreviewFile={previewFile}
          onSaveChild={async (entity, childData) => {
            try {
              await api.saveRecord({ entity: entity as never, id: null, data: childData });
              refresh(); toast("Comment added.");
            } catch (e) { toast(e instanceof Error ? e.message : "Could not add comment.", false); }
          }} />
      )}
      {deleteState && (
        <Modal title={`Delete ${deleteState.def.singular}?`} onClose={() => setDeleteState(null)}>
          <p className="text-sm leading-relaxed">
            Delete <b>{deleteState.record.code} Â· {deleteState.record.title}</b>?
            {connectedCount(deleteState.record) > 0 && (
              <span className="block mt-2 rounded-xl px-3.5 py-2.5 font-medium"
                style={{ background: "var(--amber-soft)", color: "#7a5a16" }}>
                {connectedCount(deleteState.record)} linked record(s).
              </span>
            )}
          </p>
          <div className="flex gap-2 mt-5">
            <button className="btn btn-ghost flex-1" onClick={() => setDeleteState(null)}>Cancel</button>
            <button className="btn btn-danger flex-1" disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate(deleteState)}>
              {deleteMutation.isPending ? "Deletingâ€¦" : "Delete"}
            </button>
          </div>
        </Modal>
      )}
      {searchOpen && (
        <SearchModal ctx={ctx} onClose={() => setSearchOpen(false)}
          onSearch={(q) => api.search({ q })} />
      )}
      {filePreview && (
        <Modal title={filePreview.file.name} wide onClose={() => setFilePreview(null)}>
          {filePreview.file.mime.startsWith("image/") ? (
            <img src={filePreview.url} alt={filePreview.file.name}
              className="w-full max-h-[70dvh] object-contain rounded-xl" />
          ) : (
            <PdfViewer src={filePreview.url} ariaLabel={filePreview.file.name}
              style={{ height: "68dvh", width: "100%" }} />
          )}
          <a className="btn btn-primary mt-4" href={filePreview.url}
            download={filePreview.file.name} target="_blank" rel="noreferrer">
            <Download size={16} /> Download</a>
        </Modal>
      )}
      {printState && (
        <PrintPreview settings={ctx.settings} records={records} role={role}
          record={records.find((r) => r.id === printState.record.id) ?? printState.record}
          onClose={() => setPrintState(null)}
          onDownloadPdf={() => downloadDocPdf(ctx, printState.def,
            records.find((r) => r.id === printState.record.id) ?? printState.record)}
          onPrintPdf={() => downloadDocPdf(ctx, printState.def,
            records.find((r) => r.id === printState.record.id) ?? printState.record,
            `PDF downloaded â€” open to print.`)} />
      )}
      <nav className="bottom-nav bottom-safe-offset-2 no-print" aria-label="Quick navigation">
        {([
          ["dashboard", "Studio", LayoutDashboard],
          ["projects", "Projects", FolderKanban],
          ["drawings", "Drawings", DraftingCompass],
          ["tasks", "Tasks", CheckSquare],
        ] as [string, string, typeof LayoutDashboard][]).map(([id, label, Icon]) => (
          <button key={id} className={page === id ? "active" : ""} aria-label={label}
            onClick={() => ctx.navigate(id)}>
            <Icon size={19} />{label}
          </button>
        ))}
        <button className="add-btn" aria-label="Add new record quick"
          onClick={() => setAddSheet(true)}>
          <Plus size={20} />Add
        </button>
        <button aria-label="Open all modules menu" onClick={() => setMobileNav(true)}>
          <Menu size={19} />Menu
        </button>
      </nav>
      {addSheet && (
        <Modal title="Add" onClose={() => setAddSheet(false)}>
          <div className="grid gap-1">
            {addableDefs.map((def) => (
              <button key={def.entity} className="nav-item" disabled={!perm.create}
                onClick={() => { setAddSheet(false); ctx.openForm(def); }}>
                <Plus size={16} /> Add {def.singular}
              </button>
            ))}
            {!perm.create && (
              <div className="text-sm text-[var(--dim)] px-2.5 py-2">
                View only.</div>
            )}
          </div>
        </Modal>
      )}
      {toastMsg && (
        <div className="toast-in fixed left-1/2 -translate-x-1/2 bottom-safe-offset-24 z-[120] px-4 py-3 text-sm font-semibold flex items-center gap-2 max-w-[92vw]"
          style={{
            background: toastMsg.ok ? "var(--accent)" : "var(--red)", color: "#fff",
          }} role="status">
          {toastMsg.ok ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
          {toastMsg.msg}
        </div>
      )}
    </div>
  );
}

