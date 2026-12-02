/**
 * GET /api/staff-roster?m=2026-12 — the employee list from the Ice staff app (ice-staff-app),
 * for the "match employees" screen. READ ONLY: this route writes nothing anywhere.
 * The staff app password (FINANCE_SYNC_SECRET) stays on the server; the browser only proves
 * it is a signed-in member.
 */
import { requireMember } from './_lib/auth.js'
import { fail, json } from './_lib/morning.js'

const STAFF_APP = 'https://ice-staff-app.vercel.app'

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const str = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function GET(request) {
  try {
    const denied = await requireMember(request)
    if (denied) return denied
    const secret = process.env.FINANCE_SYNC_SECRET
    if (!secret) return fail(503, 'עוד לא הוכנס FINANCE_SYNC_SECRET ב-Vercel')

    const m = new URL(request.url).searchParams.get('m') || ''
    if (m && !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return fail(400, 'חודש לא תקין')

    let r
    try {
      r = await fetch(`${STAFF_APP}/api/finance/month${m ? `?m=${m}` : ''}`, {
        headers: { Authorization: `Bearer ${secret}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000)
      })
    } catch {
      return fail(502, 'אין חיבור לאפליקציית העובדים')
    }
    if (r.status === 401) return fail(502, 'אפליקציית העובדים דחתה את הסיסמה. צריך ש-FINANCE_SYNC_SECRET יהיה זהה בשני הפרויקטים')
    const body = await r.json().catch(() => null)
    if (!r.ok || !body || !Array.isArray(body.employees)) {
      console.error('staff app answered', r.status)
      return fail(502, `אפליקציית העובדים לא החזירה תשובה תקינה (${r.status})`)
    }

    // Pass on only what the matching screen needs
    const employees = body.employees
      .filter((e) => e && typeof e.staff_id === 'string' && e.staff_id)
      .map((e) => ({
        staff_id: str(e.staff_id, 64),
        name: str(e.name),
        closer_name: str(e.closer_name),
        active: e.active !== false,
        pay_type: str(e.pay_type, 30),
        employment_type: str(e.employment_type, 30),
        hourly_rate: num(e.hourly_rate),
        monthly_salary: num(e.monthly_salary),
        commission_pct: num(e.commission_pct),
        total: num(e.pay?.total),
        commission_waiting: num(e.pay?.commission_waiting)
      }))
    return json(200, { ok: true, month: str(body.month, 7), generated_at: str(body.generated_at, 40), employees })
  } catch (err) {
    console.error('staff-roster error', err?.message)
    return fail(500, 'שגיאה בקריאה מאפליקציית העובדים')
  }
}
