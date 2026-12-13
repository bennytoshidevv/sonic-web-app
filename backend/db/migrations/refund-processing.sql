-- Refunds page (decision Dec 14, 2026): staff pay back a refund through PayMongo's refund API or by hand.
-- Adds to refunds: refund_method, provider_refund_id, provider_status, transfer_link, reference_number.
-- Only adds columns; existing refunds stay pending. Safe to run more than once.
-- Run once on a database that already has data: npm run db:migrate:refunds (back up Supabase first).

ALTER TABLE refunds ADD COLUMN IF NOT EXISTS refund_method varchar(10);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS provider_refund_id varchar(100);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS provider_status varchar(20);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS transfer_link text;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS reference_number varchar(100);

ALTER TABLE refunds DROP CONSTRAINT IF EXISTS refunds_refund_method_check;
ALTER TABLE refunds ADD CONSTRAINT refunds_refund_method_check CHECK (refund_method IN ('paymongo', 'manual'));
ALTER TABLE refunds DROP CONSTRAINT IF EXISTS refunds_provider_refund_id_key;
ALTER TABLE refunds ADD CONSTRAINT refunds_provider_refund_id_key UNIQUE (provider_refund_id);
ALTER TABLE refunds DROP CONSTRAINT IF EXISTS refunds_completed_check;
ALTER TABLE refunds ADD CONSTRAINT refunds_completed_check CHECK (refund_status <> 'completed' OR refund_method IS NOT NULL);

COMMENT ON TABLE refunds IS 'Refund tracking. Staff pay it back on the Refunds page: through PayMongo (refund_method paymongo) or by hand (manual + reference_number).';
