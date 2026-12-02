/**
 * POST /api/staff-link — saves the approved matching table, then pulls this month's pay.
 * Body: { pairs: { [staff_id]: emp_id | null } }   (null = add as a new employee)
 * Names, departments and active flags are taken from the staff app itself, not from the browser.
 * Finance employees left without a partner are hidden, never deleted (inside apply_staff_links).
 * Runs with the caller's own session: members only.
 */
import { requireMember } from './_lib/auth.js'
import { fail, json } from './_lib/morning.js'
import { db, deptFor, fetchStaffMonth, monthsToSync, runSync } from './_lib/staff.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request) {
  const denied = await requireMember(request)
  if (denied) return denied
  const token = (request.headers.get('authorization') || '').slice(7)
  try {
    const body = await request.json().catch(() => null)
    const pairs = body && typeof body.pairs === 'object' && !Array.isArray(body.pairs) ? body.pairs : null
    if (!pairs) return fail(400, 'חסרה טבלת ההתאמה')

    const app = await fetchStaffMonth('')
    const missing = app.employees.filter((s) => !(s.staff_id in pairs))
    if (missing.length) return fail(409, 'רשימת העובדים באפליקציה השתנתה. צריך לפתוח את ההתאמה מחדש')
    const empIds = app.employees.map((s) => pairs[s.staff_id]).filter(Boolean)
    if (empIds.some((id) => typeof id !== 'string' || !UUID.test(id))) return fail(400, 'מזהה עובד לא תקין')
    if (new Set(empIds).size !== empIds.length) return fail(400, 'אותו עובד נבחר פעמיים')

    const links = app.employees.map((s) => ({
      staff_id: s.staff_id,
      emp_id: pairs[s.staff_id] || null,
      name: s.name,
      department: deptFor(s),
      active: s.active
    }))
    const d = db({ as: 'user', token })
    const saved = await d.rpc('apply_staff_links', { links })
    const sync = await runSync(d, monthsToSync(), 'approve')
    return json(200, { ok: true, saved, sync })
  } catch (err) {
    console.error('staff-link error', err?.message)
    return fail(502, err?.message && /[֐-׿]/.test(err.message) ? err.message : 'השמירה נכשלה, לא השתנה כלום')
  }
}
