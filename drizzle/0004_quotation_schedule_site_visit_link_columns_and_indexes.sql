ALTER TABLE records ADD COLUMN quotation_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN schedule_id INTEGER;
--> statement-breakpoint
ALTER TABLE records ADD COLUMN site_visit_id INTEGER;
--> statement-breakpoint
UPDATE records SET
  quotation_id = CAST(NULLIF(json_extract(data, '$.quotation_id'), '') AS INTEGER),
  schedule_id = CAST(NULLIF(json_extract(data, '$.schedule_id'), '') AS INTEGER),
  site_visit_id = CAST(NULLIF(json_extract(data, '$.site_visit_id'), '') AS INTEGER);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_records_quotation ON records(quotation_id, deleted);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_records_schedule ON records(schedule_id, deleted);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_records_site_visit ON records(site_visit_id, deleted);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_records_entity_code ON records(entity, code, deleted);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_files_entity_record ON files(entity, record_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at);
