-- Staff app payroll sync (ice-staff-app is the only source of truth for pay).
-- Adds columns, a sync log and one function. No row is changed or deleted by this file.
-- Safe to run more than once. Everything is one transaction: if anything fails, nothing changes.
BEGIN;

-- the permanent link to the person in the staff app, and "hidden" for people who are not there
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS staff_id TEXT;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS employees_staff_id_key ON public.employees (staff_id) WHERE staff_id IS NOT NULL;

-- the month's numbers exactly as the staff app computed them
ALTER TABLE public.employee_months ALTER COLUMN hours TYPE NUMERIC(12, 2);
ALTER TABLE public.employee_months
    ADD COLUMN IF NOT EXISTS hours_waiting NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS deals_paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS deals_waiting_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS deals_waiting_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS hours_pay NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS fixed_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS commission_paid NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS commission_waiting NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS synced_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ;

-- one row per sync run, so the screen can say when the last update was and whether it failed
CREATE TABLE IF NOT EXISTS public.sync_log (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ran_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    source TEXT NOT NULL,
    ok BOOLEAN NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    details JSONB
);
ALTER TABLE public.sync_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sync_log FROM anon;
GRANT SELECT, INSERT ON public.sync_log TO authenticated;
DROP POLICY IF EXISTS members_only ON public.sync_log;
CREATE POLICY members_only ON public.sync_log FOR ALL TO authenticated
    USING ((SELECT public.is_member())) WITH CHECK ((SELECT public.is_member()));

-- Saves the approved matching table in one step: links, new people, hidden people.
-- links = [{ "staff_id", "emp_id" (null = new), "name", "department", "active" }]
-- Runs with the caller's own permissions (members only). Nobody is deleted.
CREATE OR REPLACE FUNCTION public.apply_staff_links(links JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    l JSONB;
    linked INT := 0;
    added INT := 0;
    hid INT := 0;
BEGIN
    IF NOT public.is_member() THEN
        RAISE EXCEPTION 'not allowed';
    END IF;
    UPDATE public.employees SET staff_id = NULL WHERE staff_id IS NOT NULL;
    FOR l IN SELECT * FROM jsonb_array_elements(links) LOOP
        IF NULLIF(l->>'emp_id', '') IS NOT NULL THEN
            UPDATE public.employees
               SET staff_id = l->>'staff_id', hidden = false, name = l->>'name', active = COALESCE((l->>'active')::BOOLEAN, true),
                   manager_id = NULL, override_pct = 0, vat_mode = 'none'
             WHERE id::TEXT = l->>'emp_id';
            IF NOT FOUND THEN
                RAISE EXCEPTION 'employee % not found', l->>'emp_id';
            END IF;
            linked := linked + 1;
        ELSE
            INSERT INTO public.employees (name, department, role, hourly_rate, monthly_fee, commission_pct, manager_id, override_pct, vat_mode, active, staff_id, hidden)
            VALUES (l->>'name', l->>'department', '', 0, 0, 0, NULL, 0, 'none', COALESCE((l->>'active')::BOOLEAN, true), l->>'staff_id', false);
            added := added + 1;
        END IF;
    END LOOP;
    UPDATE public.employees SET hidden = (staff_id IS NULL) WHERE hidden IS DISTINCT FROM (staff_id IS NULL);
    SELECT count(*) INTO hid FROM public.employees WHERE hidden;
    RETURN jsonb_build_object('linked', linked, 'added', added, 'hidden', hid);
END $$;
REVOKE ALL ON FUNCTION public.apply_staff_links(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_staff_links(JSONB) TO authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';

-- check: the new columns exist
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name IN ('employees', 'employee_months') AND column_name IN ('staff_id', 'hidden', 'synced_total', 'synced_at')
ORDER BY 1;
