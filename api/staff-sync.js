/**
 * Pulls pay from the staff app into employee_months.
 *   GET  — the nightly Vercel Cron (vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
 *          Writes with the server key, because nobody is signed in at night.
 *   POST — the "רענן מאפליקציית העובדים" button. Members only, writes with the caller's session.
 * Both pull the current month, plus the previous month on days 1-3.
 */
import { timingSafeEqual } from 'node:crypto'
import { requireMember } from './_lib/auth.js'
import { logDenied } from './_lib/security.js'
import { fail, json } from './_lib/morning.js'
import { db, monthsToSync, runSync } from './_lib/staff.js'

const same = (a, b) => {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

export async function GET(request) {
  const secret = process.env.CRON_SECRET
  if (!secret || !same(request.headers.get('authorization') || '', `Bearer ${secret}`)) {
    logDenied(request, 'bad_cron_secret')
    return fail(401, 'unauthorized')
  }
  try {
    const result = await runSync(db({ as: 'service' }), monthsToSync(), 'cron')
    return json(result.ok ? 200 : 502, result)
  } catch (err) {
    // db() itself failed (missing key): nothing can be logged in the database
    console.error('staff-sync cron error', err?.message)
    return fail(500, err?.message || 'error')
  }
}

export async function POST(request) {
  const denied = await requireMember(request)
  if (denied) return denied
  const token = (request.headers.get('authorization') || '').slice(7)
  try {
    const result = await runSync(db({ as: 'user', token }), monthsToSync(), 'button')
    return json(200, result)
  } catch (err) {
    console.error('staff-sync button error', err?.message)
    return fail(500, err?.message && /[֐-׿]/.test(err.message) ? err.message : 'העדכון נכשל')
  }
}
