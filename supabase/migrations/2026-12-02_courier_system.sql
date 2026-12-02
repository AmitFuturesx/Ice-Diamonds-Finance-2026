-- Private couriers (Oren, Robi): the tables the courier system keeps its state in.
-- Adds only. No existing row is changed or deleted, except that every existing delivery
-- gets vat_rate = 0.18, which is exactly what the app already charges on it today.
-- Safe to run more than once. Everything is one transaction: if anything fails, nothing changes.
BEGIN;

-- 1. VAT per delivery. Manual deliveries keep 18%; Oren and Robi's prices are final (0).
ALTER TABLE public.deliveries ADD COLUMN IF NOT EXISTS vat_rate NUMERIC(5, 4) NOT NULL DEFAULT 0.18;
ALTER TABLE public.deliveries DROP CONSTRAINT IF EXISTS deliveries_vat_rate_check;
ALTER TABLE public.deliveries ADD CONSTRAINT deliveries_vat_rate_check CHECK (vat_rate >= 0 AND vat_rate < 1);

-- 2. The couriers list. kind: courier = picks up and delivers himself (Oren),
--    dispatcher = approves and sends someone else (Robi). Nobody is ever deleted, only paused.
--    token_hash: SHA-256 of the personal page link; the link itself is never stored.
CREATE TABLE IF NOT EXISTS public.couriers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    phone TEXT NOT NULL CHECK (phone ~ '^05[0-9]{8}$'),
    kind TEXT NOT NULL DEFAULT 'courier' CHECK (kind IN ('courier', 'dispatcher')),
    priority INTEGER NOT NULL DEFAULT 1,
    active BOOLEAN NOT NULL DEFAULT true,
    token_hash TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. One row per private-courier delivery. id is the delivery number in the messages ("משלוח מס' 12").
--    stage: offer (offer sent) -> price (took it, price asked) -> approval (waiting for Eliav)
--           -> assigned -> picked -> cash (delivered, cash amount asked) -> delivered; or cancelled.
--    stage_at is when the current stage started: the timers count from it.
CREATE TABLE IF NOT EXISTS public.courier_jobs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    deal_id TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'offer' CHECK (stage IN ('offer', 'price', 'approval', 'assigned', 'picked', 'cash', 'delivered', 'cancelled')),
    stage_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    stuck_reason TEXT,
    courier_id UUID REFERENCES public.couriers(id),
    price NUMERIC(12, 2),
    city TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL DEFAULT '',
    customer_phone TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    product TEXT NOT NULL DEFAULT '',
    cash_due NUMERIC(12, 2) NOT NULL DEFAULT 0,
    cash_collected NUMERIC(12, 2),
    cash_handed_at TIMESTAMPTZ,      -- the courier says he handed the cash to Eliav
    cash_arrived_at TIMESTAMPTZ,     -- Eliav confirms the cash arrived (then the deal is marked paid)
    runner_name TEXT NOT NULL DEFAULT '',   -- the courier Robi sent (not on the couriers list)
    runner_phone TEXT NOT NULL DEFAULT '',
    photo_path TEXT,
    offered_at TIMESTAMPTZ,
    approved_at TIMESTAMPTZ,
    picked_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    delivery_id UUID UNIQUE REFERENCES public.deliveries(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.courier_jobs ADD COLUMN IF NOT EXISTS cash_handed_at TIMESTAMPTZ;
ALTER TABLE public.courier_jobs ADD COLUMN IF NOT EXISTS runner_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.courier_jobs ADD COLUMN IF NOT EXISTS runner_phone TEXT NOT NULL DEFAULT '';

-- never two open deliveries for the same deal
CREATE UNIQUE INDEX IF NOT EXISTS courier_jobs_open_deal ON public.courier_jobs (deal_id) WHERE stage NOT IN ('delivered', 'cancelled');
CREATE INDEX IF NOT EXISTS courier_jobs_courier_stage ON public.courier_jobs (courier_id, stage);

-- 4. The diary: every message sent, every answer received, every change.
CREATE TABLE IF NOT EXISTS public.courier_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id BIGINT NOT NULL REFERENCES public.courier_jobs(id) ON DELETE CASCADE,
    at TIMESTAMPTZ NOT NULL DEFAULT now(),
    kind TEXT NOT NULL,
    detail JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS courier_events_job ON public.courier_events (job_id, at);

-- 5. Access: members only, like every other table. Nothing is deleted from the screen.
DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['couriers', 'courier_jobs', 'courier_events'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
        EXECUTE format('DROP POLICY IF EXISTS members_only ON public.%I', t);
        EXECUTE format('CREATE POLICY members_only ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_member())) WITH CHECK ((SELECT public.is_member()))', t);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO authenticated', t);
    END LOOP;
END $$;

-- the server (answers from Commanda, timers, Oren's page) works with the server key
GRANT SELECT, INSERT, UPDATE ON public.couriers, public.courier_jobs, public.courier_events TO service_role;
GRANT SELECT, INSERT ON public.deliveries TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
