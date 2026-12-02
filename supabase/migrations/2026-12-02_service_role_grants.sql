-- The nightly staff-app sync runs with the server key (service_role), which skips RLS
-- but still needs table privileges. Only the tables the sync touches, only what it does.
-- Safe to run more than once. Changes no data.
GRANT SELECT ON public.months TO service_role;
GRANT SELECT, UPDATE ON public.employees TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.employee_months TO service_role;
GRANT SELECT, INSERT ON public.sync_log TO service_role;
NOTIFY pgrst, 'reload schema';
