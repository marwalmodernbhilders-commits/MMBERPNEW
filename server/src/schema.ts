import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Centralized ERP record store. Every business entity (users, clients,
// projects, tasks+comments, payments, expenses, invoices+items,
// quotations+items, site visits, materials, stock transactions, employees,
// attendance, leave, salary, labour, labour attendance/payments,
// contractors, suppliers, purchases+items, daily progress, drawings,
// documents, notifications) is a row keyed by `entity`, with its full field
// set in `data` (JSON). Relational link columns (project_id, client_id,
// invoice_id, supplier_id, contractor_id, employee_id, labour_id,
// material_id, task_id, source_quotation_id) are extracted from the JSON on
// every write and indexed, so records link by ID — never by copied names —
// and linked queries stay fast. amount/status/date/title are denormalized
// for dashboard aggregation and universal search. Soft-delete via `deleted`
// (excluded from every total, report and search). Files, settings and the
// immutable activity log have their own tables below.
export const records = sqliteTable("records", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entity: text("entity").notNull(),
  code: text("code").notNull().default(""),
  title: text("title").notNull().default(""),
  status: text("status").notNull().default(""),
  projectId: integer("project_id"),
  clientId: integer("client_id"),
  invoiceId: integer("invoice_id"),
  supplierId: integer("supplier_id"),
  contractorId: integer("contractor_id"),
  employeeId: integer("employee_id"),
  labourId: integer("labour_id"),
  materialId: integer("material_id"),
  taskId: integer("task_id"),
  sourceQuotationId: integer("source_quotation_id"),
  quotationId: integer("quotation_id"),
  scheduleId: integer("schedule_id"),
  siteVisitId: integer("site_visit_id"),
  amount: real("amount").notNull().default(0),
  date: text("date").notNull().default(""),
  data: text("data").notNull().default("{}"),
  deleted: integer("deleted").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const files = sqliteTable("files", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  recordId: integer("record_id"),
  entity: text("entity").notNull().default(""),
  name: text("name").notNull(),
  mime: text("mime").notNull().default("application/octet-stream"),
  size: integer("size").notNull().default(0),
  blobKey: text("blob_key").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const activityLogs = sqliteTable("activity_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entity: text("entity").notNull().default(""),
  recordId: integer("record_id"),
  action: text("action").notNull(),
  title: text("title").notNull().default(""),
  actorRole: text("actor_role").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});
