/*
 * The courier system's one door (one Vercel function, ?a=<what>):
 *
 *   POST ?a=start    Commanda: a deal is "ready for pickup" with a private courier. Body { deal_id }.
 *   POST ?a=reply    Commanda: someone answered a message. Body { job_id, msg_type, reply, button, from }.
 *   POST ?a=tick     Every 15 minutes (Supabase pg_cron): reminders every half hour, and the one-hour offer limit.
 *        These three need the header  X-Courier-Secret: <COURIER_SECRET>.
 *
 *   GET  ?a=page&t=<token>[&m=YYYY-MM]   The courier's own page (no login; the token is his personal link).
 *   POST ?a=page&t=<token>               { action: 'picked' | 'delivered' | 'handover', job_id, cash }
 *
 *   GET  ?a=couriers                      Office (members only): the couriers and their personal links.
 *   POST ?a=couriers                      { op: 'add', name, phone, kind } | { op: 'link', id } | { op: 'active', id, active }
 *   POST ?a=manual                        { job_id, action: 'picked' | 'delivered' | 'cancel', cash } | { action: 'cash_arrived', courier_id }
 */
import { requireMember } from './_lib/auth.js'
import { logDenied } from './_lib/security.js'
import { fail, json } from './_lib/morning.js'
import { db } from './_lib/staff.js'
import { commanda, CommandaError } from './_lib/commanda.js'
import { applyAnswer, israelDate, linkToken, newLinkNonce, normPhone, pageAction, personalLink, runTimers, same, startFromDeal } from './_lib/courier.js'

const JOB_COLS = 'id,deal_id,stage,stage_at,stuck_reason,courier_id,collector,runner_name,runner_phone,price,city,address,customer_name,customer_phone,note,product,cash_due,cash_collected,cash_handed_at,cash_arrived_at,offered_at,approved_at,picked_at,delivered_at,delivery_id,created_at'
const PAGE_COLS = 'id,stage,collector,runner_name,runner_phone,price,city,address,customer_name,customer_phone,note,cash_due,cash_collected,cash_handed_at,cash_arrived_at,picked_at,delivered_at'
const OPEN = '(offer,price,approval,assigned,picked,cash)'
const ID_RE = /^\d{1,12}$/

/** The courier system's tables through PostgREST (d = db({as:'service'}) or the member's session). */
export function makeStore(d) {
  return {
    getJob: async (id) => (ID_RE.test(String(id)) ? (await d.get(`courier_jobs?select=${JOB_COLS}&id=eq.${id}`))?.[0] || null : null),
    getCourier: async (id) => (id ? (await d.get(`couriers?select=id,name,phone,kind,priority,active,token_hash&id=eq.${encodeURIComponent(id)}`))?.[0] || null : null),
    firstCourier: async () => (await d.get('couriers?select=id,name,phone,kind,priority,active,token_hash&active=eq.true&kind=eq.courier&order=priority.asc&limit=1'))?.[0] || null,
    createJob: async (row) => {
      try {
        return (await d.create('courier_jobs', [row]))?.[0] || null
      } catch (err) {
        if (/\(409\)/.test(err?.message || '')) return null // a job for this deal is already open
        throw err
      }
    },
    moveIf: async (id, stage, patch) => (await d.update(`courier_jobs?id=eq.${id}&stage=eq.${stage}`, { ...patch, updated_at: new Date().toISOString() }))?.[0] || null,
    patch: (id, patch) => d.patch(`courier_jobs?id=eq.${id}`, { ...patch, updated_at: new Date().toISOString() }),
    addEvent: (job_id, kind, detail = {}) => d.insert('courier_events', [{ job_id, kind, detail }]),
    events: (id) => d.get(`courier_events?select=kind,at,detail&job_id=eq.${id}&order=at.asc`),
    openJobs: () => d.get(`courier_jobs?select=${JOB_COLS}&stage=in.${OPEN}`),
    monthIdFor: async (date) => {
      const [y, m] = date.split('-').map(Number)
      return (await d.get(`months?select=id&year=eq.${y}&month_number=eq.${m}&limit=1`))?.[0]?.id || null
    },
    insertDelivery: async (row) => (await d.create('deliveries', [{ ...row, status: 'לא שולם', payment_day: '' }]))?.[0] || null
  }
}

const hookAllowed = (request) => {
  const secret = (process.env.COURIER_SECRET || '').trim() // a pasted space or line break must not lock everyone out
  return Boolean(secret) && same((request.headers.get('x-courier-secret') || '').trim(), secret)
}
const errorText = (err) => (err instanceof CommandaError || /[֐-׿]/.test(err?.message || '') ? err.message : 'שגיאה לא צפויה')
const body = async (request) => {
  const text = await request.text()
  if (text.length > 20_000) return null
  try {
    return JSON.parse(text || '{}')
  } catch {
    return null
  }
}

/* ---------- the courier's page ---------- */

async function courierByToken(d, token) {
  const secret = (process.env.COURIER_SECRET || '').trim() // a pasted space or line break must not lock everyone out
  if (!secret || !/^[A-Za-z0-9_-]{20,64}$/.test(token || '')) return null
  const couriers = await d.get('couriers?select=id,name,phone,kind,active,token_hash&active=eq.true&token_hash=not.is.null')
  return (couriers || []).find((c) => same(linkToken(secret, c), token)) || null
}

const monthRange = (y, m) => {
  const end = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  return [`${y}-${String(m).padStart(2, '0')}-01`, end]
}
async function deliveredBetween(d, courierId, from, to) {
  const rows = await d.get(`courier_jobs?select=${PAGE_COLS},deliveries!inner(date)&courier_id=eq.${courierId}&stage=eq.delivered&deliveries.date=gte.${from}&deliveries.date=lt.${to}&order=delivered_at.asc`)
  return (rows || []).map(({ deliveries, ...j }) => ({ ...j, date: deliveries?.date || '' }))
}
const heMonth = (y, m) => new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' })

async function pageGet(d, courier, url) {
  const [ty, tm] = israelDate().split('-').map(Number)
  const want = /^\d{4}-(0[1-9]|1[0-2])$/.test(url.searchParams.get('m') || '') ? url.searchParams.get('m').split('-').map(Number) : [ty, tm]
  const [from, to] = monthRange(want[0], want[1])
  const month = await deliveredBetween(d, courier.id, from, to)
  if (url.searchParams.get('m')) return json(200, { month })

  const active = await d.get(`courier_jobs?select=${PAGE_COLS}&courier_id=eq.${courier.id}&stage=in.(assigned,picked,cash)&order=id.asc`)
  const startD = new Date(Date.UTC(ty, tm - 6, 1))
  const [hFrom] = monthRange(startD.getUTCFullYear(), startD.getUTCMonth() + 1)
  const [, hTo] = monthRange(ty, tm)
  const six = await deliveredBetween(d, courier.id, hFrom, hTo)
  const history = []
  for (let k = 5; k >= 0; k--) {
    const x = new Date(Date.UTC(ty, tm - 1 - k, 15))
    const y = x.getUTCFullYear()
    const m = x.getUTCMonth() + 1
    const key = `${y}-${String(m).padStart(2, '0')}`
    const jobs = six.filter((j) => String(j.date).startsWith(key))
    history.push({ year: y, month_number: m, label: heMonth(y, m), count: jobs.length, total: jobs.reduce((a, j) => a + (Number(j.price) || 0), 0) })
  }
  // cash he still holds, from any month
  const cash = await d.get(`courier_jobs?select=${PAGE_COLS},deliveries(date)&courier_id=eq.${courier.id}&stage=eq.delivered&cash_collected=gt.0&cash_arrived_at=is.null`)
  return json(200, {
    demo: false,
    courier: { name: courier.name, kind: courier.kind },
    active: (active || []).map((j) => ({ ...j, courier_name: courier.name })),
    month,
    cash: (cash || []).map(({ deliveries, ...j }) => ({ ...j, date: deliveries?.date || '' })),
    monthLabel: heMonth(want[0], want[1]),
    shownMonth: { year: want[0], month_number: want[1] },
    history
  })
}

async function pagePost(d, courier, request) {
  // Amit: a regular courier answers only in WhatsApp; his page is for looking, never for marking
  if (courier.kind !== 'dispatcher') return fail(403, 'מסמנים רק בוואטסאפ. הדף הזה לצפייה בלבד.')
  const b = await body(request)
  if (!b) return fail(400, 'בקשה לא תקינה')
  if (b.action === 'handover') {
    const rows = await d.update(`courier_jobs?courier_id=eq.${courier.id}&stage=eq.delivered&cash_collected=gt.0&cash_arrived_at=is.null&cash_handed_at=is.null`, { cash_handed_at: new Date().toISOString() })
    for (const j of rows || []) await d.insert('courier_events', [{ job_id: j.id, kind: 'cash_handed', detail: { source: 'page' } }])
    return json(200, { ok: true, count: (rows || []).length })
  }
  const store = makeStore(d)
  const job = await store.getJob(b.job_id)
  if (!job || job.courier_id !== courier.id) return fail(404, 'המשלוח לא נמצא')
  const step = pageAction(job, b.action, b.cash)
  if (!step) return json(200, { ok: true, stage: job.stage, ignored: 'not_now' })
  const deps = { store, commanda }
  let res = await applyAnswer(deps, job.id, step.msgType, step.answer, 'page')
  if (step.then && res.stage === 'cash') res = await applyAnswer(deps, job.id, step.then.msgType, step.then.answer, 'page')
  return json(200, res)
}

/* ---------- the office ---------- */

async function couriersGet(d) {
  const rows = await d.get('couriers?select=id,name,phone,kind,priority,active,token_hash,created_at&order=priority.asc')
  return json(200, { couriers: (rows || []).map(({ token_hash, ...c }) => ({ ...c, link: c.kind === 'courier' && c.active && token_hash ? personalLink({ ...c, token_hash }) : null })) })
}

async function couriersPost(d, request) {
  const b = await body(request)
  if (!b) return fail(400, 'בקשה לא תקינה')
  if (b.op === 'add') {
    const name = String(b.name || '').trim().slice(0, 40)
    const phone = normPhone(b.phone || '')
    if (!name) return fail(400, 'צריך שם')
    if (!phone) return fail(400, 'צריך מספר נייד מלא, 10 ספרות')
    const kind = b.kind === 'dispatcher' ? 'dispatcher' : 'courier'
    await d.insert('couriers', [{ name, phone, kind, priority: Number(b.priority) || (kind === 'courier' ? 1 : 2), token_hash: newLinkNonce() }])
    return couriersGet(d)
  }
  if (!/^[0-9a-f-]{36}$/.test(String(b.id || ''))) return fail(400, 'שליח לא תקין')
  if (b.op === 'link') await d.patch(`couriers?id=eq.${b.id}`, { token_hash: newLinkNonce() }) // the old link stops working at once
  else if (b.op === 'active') await d.patch(`couriers?id=eq.${b.id}`, { active: Boolean(b.active) })
  else return fail(400, 'פעולה לא מוכרת')
  return couriersGet(d)
}

async function manualPost(d, request) {
  const b = await body(request)
  if (!b) return fail(400, 'בקשה לא תקינה')
  const now = new Date().toISOString()
  if (b.action === 'cash_arrived') {
    if (!/^[0-9a-f-]{36}$/.test(String(b.courier_id || ''))) return fail(400, 'שליח לא תקין')
    // all of his cash that is still out; the courier no longer reports handing it over, the office just confirms it arrived
    const rows = await d.update(`courier_jobs?courier_id=eq.${b.courier_id}&stage=eq.delivered&cash_collected=gt.0&cash_arrived_at=is.null`, { cash_arrived_at: now })
    for (const j of rows || []) await d.insert('courier_events', [{ job_id: j.id, kind: 'cash_arrived', detail: { source: 'office' } }])
    return json(200, { ok: true, count: (rows || []).length })
  }
  const store = makeStore(d)
  const job = await store.getJob(b.job_id)
  if (!job) return fail(404, 'המשלוח לא נמצא')
  if (b.action === 'cancel') {
    const moved = await store.moveIf(job.id, job.stage, { stage: 'cancelled', stage_at: now, stuck_reason: null })
    if (moved) await store.addEvent(job.id, 'cancelled', { source: 'office' })
    return json(200, { ok: true, stage: moved ? 'cancelled' : job.stage })
  }
  const step = pageAction(job, b.action, b.cash)
  if (!step) return json(200, { ok: true, stage: job.stage, ignored: 'not_now' })
  const deps = { store, commanda }
  let res = await applyAnswer(deps, job.id, step.msgType, step.answer, 'office')
  if (step.then && res.stage === 'cash') res = await applyAnswer(deps, job.id, step.then.msgType, step.then.answer, 'office')
  return json(200, res)
}

/* ---------- routing ---------- */

export async function GET(request) {
  const url = new URL(request.url)
  const a = url.searchParams.get('a')
  try {
    if (a === 'page') {
      const d = db({ as: 'service' })
      const courier = await courierByToken(d, url.searchParams.get('t'))
      if (!courier) {
        logDenied(request, 'bad_courier_link')
        return fail(404, 'הקישור לא פעיל')
      }
      return pageGet(d, courier, url)
    }
    if (a === 'manifest') {
      // "add to home screen": the courier's page installs like an app and always opens on his own link
      const token = url.searchParams.get('t') || ''
      const courier = await courierByToken(db({ as: 'service' }), token)
      if (!courier) {
        logDenied(request, 'bad_courier_link')
        return fail(404, 'הקישור לא פעיל')
      }
      const start = `/c/${token}`
      return new Response(
        JSON.stringify({
          name: `המשלוחים של ${courier.name}`,
          short_name: 'משלוחים',
          lang: 'he',
          dir: 'rtl',
          id: start,
          start_url: start,
          scope: start,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#f6f7fb',
          theme_color: '#0b1023',
          icons: [
            { src: '/courier/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
            { src: '/courier/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'private, max-age=3600' } }
      )
    }
    if (a === 'couriers') {
      const denied = await requireMember(request)
      if (denied) return denied
      return couriersGet(db({ as: 'user', token: (request.headers.get('authorization') || '').slice(7) }))
    }
    return fail(404, 'not found')
  } catch (err) {
    console.error('courier GET', a, err?.message)
    return fail(500, errorText(err))
  }
}

export async function POST(request) {
  const url = new URL(request.url)
  const a = url.searchParams.get('a')
  try {
    if (a === 'start' || a === 'reply' || a === 'tick') {
      if (!hookAllowed(request)) {
        logDenied(request, 'bad_courier_secret')
        return fail(401, 'unauthorized')
      }
      const deps = { store: makeStore(db({ as: 'service' })), commanda }
      if (a === 'tick') return json(200, await runTimers(deps))
      const b = await body(request)
      if (!b) return fail(400, 'bad json')
      if (a === 'start') return json(200, await startFromDeal(deps, String(b.deal_id || '').trim()))
      // values from Commanda arrive with a trailing space
      return json(200, await applyAnswer(deps, String(b.job_id || '').trim(), String(b.msg_type || '').trim(), String(b.button || '').trim() || String(b.reply || '').trim(), 'whatsapp', b.from))
    }
    if (a === 'page') {
      const d = db({ as: 'service' })
      const courier = await courierByToken(d, url.searchParams.get('t'))
      if (!courier) {
        logDenied(request, 'bad_courier_link')
        return fail(404, 'הקישור לא פעיל')
      }
      return pagePost(d, courier, request)
    }
    if (a === 'couriers' || a === 'manual') {
      const denied = await requireMember(request)
      if (denied) return denied
      const d = db({ as: 'user', token: (request.headers.get('authorization') || '').slice(7) })
      return a === 'couriers' ? couriersPost(d, request) : manualPost(d, request)
    }
    return fail(404, 'not found')
  } catch (err) {
    console.error('courier POST', a, err?.message)
    return fail(500, errorText(err))
  }
}
