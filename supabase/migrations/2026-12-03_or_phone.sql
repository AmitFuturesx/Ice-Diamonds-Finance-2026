-- Or's correct mobile (Amit, 2026-12-03): the first WhatsApp (the offer) went to an old number.
-- Changes one field of one row. His personal link does not change (it does not depend on the phone).
-- Then shows, without changing anything, what is left of Oren in the system.
BEGIN;
UPDATE public.couriers SET phone = '0537232057' WHERE name = 'אור' AND active;
COMMIT;

-- 1) check: Or now has the new number
SELECT name, phone, active FROM public.couriers ORDER BY priority, name;

-- 2) what is left of Oren (nothing is deleted here)
SELECT 'couriers' AS place, count(*) AS rows FROM public.couriers WHERE name LIKE '%אורן%'
UNION ALL
SELECT 'courier_jobs', count(*) FROM public.courier_jobs j WHERE NOT EXISTS (SELECT 1 FROM public.couriers c WHERE c.id = j.courier_id)
UNION ALL
SELECT 'deliveries', count(*) FROM public.deliveries WHERE notes LIKE 'אורן%';
