/* Strict access check for routes that expose payroll data. Files under api/_lib are not routes. */
import { fail, sessionEmail } from './morning.js'
import { logDenied } from './security.js'

/**
 * Signed in AND listed in public.members. Returns a failure Response, or null when allowed.
 * Unlike the morning guard this fails closed: if the members lock SQL has not run yet,
 * nobody gets salary data (sign-ups may still be open, so "signed in" alone proves nothing).
 */
export async function requireMember(request) {
  const url = process.env.VITE_SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !anon) return fail(503, 'החיבור למסד הנתונים לא הוגדר בשרת')
  const email = await sessionEmail(request)
  if (!email) {
    logDenied(request, 'no_session')
    return fail(401, 'צריך להתחבר מחדש למערכת')
  }
  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/is_member`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: request.headers.get('authorization'), 'Content-Type': 'application/json' },
    body: '{}'
  })
  if (r.status === 404) return fail(403, 'צריך להריץ קודם את קובץ ההרשאות (members_lock) ב-Supabase')
  if (!r.ok || (await r.json().catch(() => false)) !== true) {
    logDenied(request, 'not_member')
    return fail(403, 'למשתמש הזה אין הרשאה')
  }
  return null
}
