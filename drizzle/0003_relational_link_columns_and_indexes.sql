ALTER TABLE records ADD COLUMN client_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN invoice_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN supplier_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN contractor_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN employee_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN labour_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN material_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN task_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN source_quotation_id INTEGER;
--> statement-breakpoint
UPDATE records SET
  client_id = CAST(NULLIF(json_extract(data, '$.client_id'), '') AS INTEGER),
  invoice_id = CAST(NULLIF(json_extract(data, '$.invoice_id'), '') AS INTEGER),
  supplier_id = CAST(NULLIF(COALESCE(json_extract(data, '$.supplier_id'), json_extract(data, '$.vendor_id')), '') AS INTEGER),
  contractor_id = CAST(NULLIF(json_extract(data, '$.contractor_id'), '') AS INTEGER),
  employee_id = CAST(NULLIF(COALESCE(json_extract(data, '$.employee_id'), json_extract(data, '$.assigned_employee_id')), '') AS INTEGER),
  labour_id = CAST(NULLIF(json_extract(data, '$.labour_id'), '') AS INTEGER),
  material_id = CAST(NULLIF(json_extract(data, '$.material_id'), '') AS INTEGER),
  task_id = CAST(NULLIF(json_extract(data, '$.task_id'), '') AS INTEGER),
  source_quotation_id = CAST(NULLIF(json_extract(data, '$.source_quotation_id'), '') AS INTEGER);
--> statement-breakpoint
CREATE INDEX idx_records_entity_status ON records(entity, status, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_code ON records(code);
--> statement-breakpoint
CREATE INDEX idx_records_date ON records(date);
--> statement-breakpoint
CREATE INDEX idx_records_client ON records(client_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_invoice ON records(invoice_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_supplier ON records(supplier_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_contractor ON records(contractor_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_employee ON records(employee_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_labour ON records(labour_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_material ON records(material_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_task ON records(task_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_records_source_quotation ON records(source_quotation_id, deleted);
--> statement-breakpoint
CREATE INDEX idx_files_record ON files(record_id);
--> statement-breakpoint
CREATE INDEX idx_activity_record ON activity_logs(entity, record_id);
