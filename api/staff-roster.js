/**
 * GET /api/staff-roster?m=2026-12 — the employee list from the Ice staff app, for the matching screen.
 * READ ONLY. The staff app password (FINANCE_SYNC_SECRET) stays on the server; the browser only
 * proves it is a signed-in member.
 */
import { requireMember } from './_lib/auth.js'
import { fail, json } from './_lib/morning.js'
import { fetchStaffMonth } from './_lib/staff.js'

export async function GET(request) {
  const denied = await requireMember(request)
  if (denied) return denied
  try {
    const m = new URL(request.url).searchParams.get('m') || ''
    const data = await fetchStaffMonth(m)
    // the matching screen needs names, settings and the month's total only
    const employees = data.employees.map((e) => ({
      staff_id: e.staff_id,
      name: e.name,
      closer_name: e.closer_name,
      active: e.active,
      pay_type: e.pay_type,
      employment_type: e.employment_type,
      hourly_rate: e.hourly_rate,
      monthly_salary: e.monthly_salary,
      commission_pct: e.commission_pct,
      total: e.total,
      commission_waiting: e.commission_waiting
    }))
    return json(200, { ok: true, month: data.month, generated_at: data.generated_at, employees })
  } catch (err) {
    console.error('staff-roster error', err?.message)
    return fail(502, err?.message && /[֐-׿]/.test(err.message) ? err.message : 'שגיאה בקריאה מאפליקציית העובדים')
  }
}
