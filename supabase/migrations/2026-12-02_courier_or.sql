-- Or (Dec 2026): one courier who either collects himself or sends another courier.
-- collector = 'self' (Or collects) or 'runner' (the courier whose phone Or sent; runner_name / runner_phone).
-- Safe to run twice. No data changes, no secrets.

ALTER TABLE public.courier_jobs ADD COLUMN IF NOT EXISTS collector TEXT NOT NULL DEFAULT 'self';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'courier_jobs_collector_check') THEN
    ALTER TABLE public.courier_jobs ADD CONSTRAINT courier_jobs_collector_check CHECK (collector IN ('self', 'runner'));
  END IF;
END $$;
