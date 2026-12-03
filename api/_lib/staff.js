/*
 * Staff app sync: shared by /api/staff-roster, /api/staff-link and /api/staff-sync.
 * Files under api/_lib are not routes.
 *
 * Rules (from Amit, 2026-12-02):
 * - the staff app is the only source of truth for pay; its numbers are stored as they are, never recomputed
 * - one row per employee and month; the paid status ("שולם / לא שולם") and notes are never touched
 * - a month that is not open in the finance system is never created, only reported
 * - on any failure nothing is deleted or reset; the failure is logged in sync_log
 */
export const STAFF_APP = 'https://ice-staff-app.vercel.app'

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const str = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

/** Today in Israel: { month: 'YYYY-MM', day: 1..31 } */
export function israelToday(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]))
  return { month: `${p.year}-${p.month}`, day: Number(p.day) }
}
export const prevMonth = (m) => {
  const [y, mo] = m.split('-').map(Number)
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`
}
/** The current month, plus the previous one until payday (the 10th): last month's work is paid then,
    so late approvals and late payments still reach it. After payday the paid month is left alone. */
export const PAYDAY = 10
export const monthsToSync = (now = new Date()) => {
  const t = israelToday(now)
  return t.day <= PAYDAY ? [prevMonth(t.month), t.month] : [t.month]
}

/** Reads one month from the staff app. Throws an Error with a Hebrew message. */
export async function fetchStaffMonth(m) {
  const secret = process.env.FINANCE_SYNC_SECRET
  if (!secret) throw new Error('עוד לא הוכנס FINANCE_SYNC_SECRET ב-Vercel')
  if (m && !MONTH_RE.test(m)) throw new Error('חודש לא תקין')
  let r
  try {
    r = await fetch(`${STAFF_APP}/api/finance/month${m ? `?m=${m}` : ''}`, {
      headers: { Authorization: `Bearer ${secret}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000)
    })
  } catch {
    throw new Error('אין חיבור לאפליקציית העובדים')
  }
  if (r.status === 401) throw new Error('אפליקציית העובדים דחתה את הסיסמה (401). צריך ש-FINANCE_SYNC_SECRET יהיה זהה בשני הפרויקטים')
  const body = await r.json().catch(() => null)
  if (!r.ok || !body || !Array.isArray(body.employees)) throw new Error(`אפליקציית העובדים לא החזירה תשובה תקינה (${r.status})`)
  return {
    month: str(body.month, 7) || m,
    generated_at: str(body.generated_at, 40),
    employees: body.employees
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
        hours_approved: num(e.hours?.approved),
        hours_waiting: num(e.hours?.waiting_approval),
        deals_paid_count: num(e.deals?.paid_count),
        deals_paid_amount: num(e.deals?.paid_amount),
        deals_waiting_count: num(e.deals?.waiting_count),
        deals_waiting_amount: num(e.deals?.waiting_amount),
        hours_pay: num(e.pay?.hours_pay),
        fixed_salary: num(e.pay?.fixed_salary),
        commission_paid: num(e.pay?.commission_paid),
        total: num(e.pay?.total),
        commission_waiting: num(e.pay?.commission_waiting)
      }))
  }
}

/** Department for a person added from the staff app: commission earners sit with sales. */
export const deptFor = (s) => (s.commission_pct > 0 ? 'sales' : 'staff')

/**
 * Minimal PostgREST client.
 * as: 'user' (the caller's session, RLS: members only) or 'service' (nightly job, server key).
 */
export function db({ as, token }) {
  const base = (process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const anon = process.env.VITE_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!base || !anon) throw new Error('החיבור למסד הנתונים לא הוגדר בשרת')
  if (as === 'service' && !service) throw new Error('עוד לא הוכנס SUPABASE_SERVICE_ROLE_KEY ב-Vercel')
  // new-style secret keys (sb_secret_...) go only in apikey; the legacy service_role JWT also as Bearer
  const headers =
    as === 'service'
      ? service.startsWith('sb_secret_')
        ? { apikey: service }
        : { apikey: service, Authorization: `Bearer ${service}` }
      : { apikey: anon, Authorization: `Bearer ${token}` }
  const call = async (method, path, body, prefer) => {
    const r = await fetch(`${base}/rest/v1/${path}`, {
      method,
      headers: { ...headers, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000)
    })
    const text = await r.text()
    if (!r.ok) {
      console.error('db', method, path.split('?')[0], r.status, text.slice(0, 200))
      throw new Error(`שגיאה במסד הנתונים (${r.status})`)
    }
    return text ? JSON.parse(text) : null
  }
  return {
    get: (path) => call('GET', path),
    insert: (table, rows) => call('POST', table, rows, 'return=minimal'),
    upsert: (table, rows, onConflict) => call('POST', `${table}?on_conflict=${onConflict}`, rows, 'resolution=merge-duplicates,return=minimal'),
    patch: (path, body) => call('PATCH', path, body, 'return=minimal'),
    /** PATCH that returns the changed rows (an empty list = the filter matched nothing) */
    update: (path, body) => call('PATCH', path, body, 'return=representation'),
    /** INSERT that returns the new rows */
    create: (table, rows) => call('POST', table, rows, 'return=representation'),
    rpc: (fn, args) => call('POST', `rpc/${fn}`, args)
  }
}

const inList = (ids) => `(${ids.map((x) => `"${String(x).replace(/"/g, '')}"`).join(',')})`

/** Copies one staff-app month into employee_months. Returns a short result for the log. */
export async function syncMonth(d, m) {
  const app = await fetchStaffMonth(m)
  const [y, mo] = m.split('-').map(Number)
  const monthRows = await d.get(`months?select=id&year=eq.${y}&month_number=eq.${mo}&limit=1`)
  if (!monthRows?.length) return { month: m, status: 'no_month', updated: 0, unlinked: 0 }
  const monthId = monthRows[0].id

  const linked = await d.get('employees?select=id,staff_id&staff_id=not.is.null')
  const empOf = Object.fromEntries((linked || []).map((e) => [e.staff_id, e.id]))
  const people = app.employees.filter((s) => empOf[s.staff_id])
  const unlinked = app.employees.filter((s) => !empOf[s.staff_id] && s.active).length
  if (!people.length) return { month: m, status: 'ok', updated: 0, unlinked }

  const ids = people.map((s) => empOf[s.staff_id])
  const existing = await d.get(`employee_months?select=employee_id&month_id=eq.${monthId}&employee_id=in.${inList(ids)}`)
  const has = new Set((existing || []).map((r) => r.employee_id))
  const now = new Date().toISOString()
  const numbers = (s) => ({
    employee_id: empOf[s.staff_id],
    month_id: monthId,
    hours: s.hours_approved,
    hours_waiting: s.hours_waiting,
    deals_count: s.deals_paid_count,
    deals_amount: s.deals_paid_count ? Math.round((s.deals_paid_amount / s.deals_paid_count) * 100) / 100 : 0,
    deals_paid_amount: s.deals_paid_amount,
    deals_waiting_count: s.deals_waiting_count,
    deals_waiting_amount: s.deals_waiting_amount,
    hours_pay: s.hours_pay,
    fixed_salary: s.fixed_salary,
    commission_paid: s.commission_paid,
    commission_waiting: s.commission_waiting,
    synced_total: s.total,
    synced_at: now
  })
  const fresh = people.filter((s) => !has.has(empOf[s.staff_id]))
  const known = people.filter((s) => has.has(empOf[s.staff_id]))
  // new rows start unpaid; existing rows keep their status and notes (they are not in the payload)
  if (fresh.length) await d.insert('employee_months', fresh.map((s) => ({ ...numbers(s), status: 'לא שולם', notes: '' })))
  if (known.length) await d.upsert('employee_months', known.map(numbers), 'employee_id,month_id')

  // settings shown next to the name follow the app too
  for (const s of people) {
    await d.patch(`employees?id=eq.${empOf[s.staff_id]}`, { name: s.name, hourly_rate: s.hourly_rate, monthly_fee: s.monthly_salary, commission_pct: s.commission_pct, active: s.active })
  }
  return { month: m, status: 'ok', updated: people.length, unlinked }
}

/** Runs the sync for the given months and writes one sync_log row. Never throws. */
export async function runSync(d, months, source) {
  const results = []
  let error = null
  for (const m of months) {
    try {
      results.push(await syncMonth(d, m))
    } catch (err) {
      error = err?.message && /[֐-׿]/.test(err.message) ? err.message : 'שגיאה לא צפויה'
      results.push({ month: m, status: 'error', error })
      break
    }
  }
  const message = error || summary(results)
  try {
    await d.insert('sync_log', [{ source, ok: !error, message, details: { results } }])
  } catch (err) {
    console.error('sync_log write failed', err?.message)
  }
  return { ok: !error, message, results }
}

const monthHe = (m) => {
  const [y, mo] = m.split('-').map(Number)
  return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}
function summary(results) {
  return results
    .map((r) =>
      r.status === 'no_month'
        ? `${monthHe(r.month)} עוד לא נפתח במערכת`
        : `${monthHe(r.month)}: עודכנו ${r.updated} עובדים${r.unlinked ? `, ${r.unlinked} חדשים באפליקציה מחכים להתאמה` : ''}`
    )
    .join('. ')
}
