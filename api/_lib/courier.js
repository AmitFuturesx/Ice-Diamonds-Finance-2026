/*
 * The courier system's brain (Or, Dec 2026). Files under api/_lib are not routes.
 *
 * Every delivery is one row in courier_jobs and moves through stages:
 *   offer     the offer went to the courier ("לוקח" / "לא מתאים")
 *   price     he took it; we asked his price
 *   approval  his price went to Eliav ("מאשר" / "דוחה")
 *   assigned  approved; the courier has the full details and the "אספתי" button
 *   picked    on the way; the customer got the courier's name and phone
 *   cash      delivered, we asked how much cash he collected (only when there was cash to collect)
 *   delivered done: a row was added to deliveries (vat 0) and the deal was updated
 *
 * Rules:
 * - a stage changes once only: every move is "UPDATE ... WHERE stage = <expected>", so a double tap
 *   or a late reply never sends a message twice
 * - test deals: when the deal's recipient phone is COURIER_TEST_PHONE (Amit's), every message of that job
 *   goes to that phone only and only that phone may answer; real deals keep going to Or meanwhile
 * - writes to the Commanda deal happen only when COURIER_WRITE_DEALS=1 (switched on with Amit's approval)
 * - couriers never get the product name (theft risk); only Eliav sees it, in the price approval
 * - logs never hold customer details
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const PICKUP_CITY = 'רמת גן'
export const NO_NOTE = 'אין הערות'
export const NO_CASH = 'אין גבייה.'

/* ---------- small pure helpers ---------- */

export const same = (a, b) => {
  const x = Buffer.from(String(a ?? ''))
  const y = Buffer.from(String(b ?? ''))
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y)
}
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const fmtMoney = (n) => `₪${Math.round(Number(n) || 0).toLocaleString('en-US')}`

/** Any Israeli mobile, in any shape (+972, 972, dashes, spaces, a vCard or contact JSON) -> 05XXXXXXXX, or null */
export function normPhone(input) {
  const text = typeof input === 'string' ? input : JSON.stringify(input ?? '')
  const candidates = text.match(/(?:\+?972|0)[\s-]*5[\d\s-]{8,12}/g) || []
  for (const c of candidates) {
    let d = c.replace(/\D/g, '')
    if (d.startsWith('972')) d = '0' + d.slice(3)
    if (/^05\d{8}$/.test(d.slice(0, 10))) return d.slice(0, 10)
  }
  return null
}

/** The first amount in a free reply: "250", "₪250", "250 ש״ח", "1,200", "80.5" -> number, else null */
export function parseAmount(input) {
  const m = clean(input).replace(/(\d),(\d{3})\b/g, '$1$2').match(/\d+(?:\.\d+)?/)
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) && n >= 0 && n < 100000 ? n : null
}

/** Which button was tapped: the button title if Commanda sent one, else the reply text. Values arrive with a trailing space. */
export const answerOf = ({ button, reply }) => clean(button) || clean(reply)

export const cashLine = (due) => (Number(due) > 0 ? `צריך לגבות מהלקוח ${fmtMoney(due)} במזומן.` : NO_CASH)

/** The courier's personal link token: HMAC of his id and his link nonce. Nothing secret is stored. */
export function linkToken(secret, courier) {
  if (!secret || !courier?.id || !courier?.token_hash) return null
  return createHmac('sha256', secret).update(`${courier.id}:${courier.token_hash}`).digest('base64url').slice(0, 32)
}
export const newLinkNonce = () => randomBytes(18).toString('base64url')

/** Today in Israel: 'YYYY-MM-DD' */
export const israelDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
export const israelHour = (d = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false }).format(d))

/** The name in a shared contact card (vCard FN or JSON name), or "השליח". */
export function contactName(text) {
  const t = String(text ?? '')
  const fn = t.match(/(?:^|\n)FN[^:\n]*:([^\n]+)/i)?.[1] || t.match(/"name"\s*:\s*"([^"]+)"/)?.[1] || ''
  return clean(fn).slice(0, 40) || 'השליח'
}

/* ---------- reading a deal ---------- */

const CF = {
  shipping: 'shipping_method',
  stage: 'production_status', // "מצב הזמנה" in Commanda: the ready-for-pickup trigger and the picked / delivered marks
  orderStage: 'order_stage', // "שלב ההזמנה" (Dana's board): set to delivered at "מסרתי" (Amit, 2026-12-03)
  paysBy: 'pays_by',
  payStatus: 'payment_status',
  paidDate: 'paid_date',
  balance: 'balance_amount',
  balancePaidBy: 'balance_paid_by',
  recipientName: 'recipient_name',
  recipientPhone: 'recipient_phone',
  city: 'shipping_city',
  street: 'shipping_street',
  building: 'shipping_building',
  apartment: 'shipping_apartment',
  floor: 'shipping_floor',
  note: 'field_1'
}
export const PRIVATE_COURIER = 'שליח פרטי'
/** What the courier's taps write into "מצב הזמנה" (existing options, approved by Amit). */
export const PICKED_STATUS = 'הזמנה נשלחה לשליח הפרטי'
export const DELIVERED_STATUS = 'ההזמנה נמסרה'
export const readyStage = () => process.env.COURIER_READY_STAGE || 'הזמנה מוכנה לאיסוף'

/**
 * What "מסרתי" writes about the payment (Amit, 2026-12-03). The invoice is never made here: the existing
 * Make scenarios make it from these fields (10176120 for cash, 10224105 for the balance of a split payment).
 *   cash, not paid yet           -> payment_status "שולם" + paid_date today
 *   split, balance > 0, not set  -> balance_paid_by "מזומן" only (Make invoices the balance and marks it paid)
 *   anything else                -> the payment is not touched
 * Read from the deal as it is at that moment, not from when the job opened.
 */
export function paymentOnDelivered(deal, today) {
  const cf = deal?.custom_fields || {}
  const paysBy = clean(cf[CF.paysBy])
  const paid = clean(cf[CF.payStatus] ?? deal?.payment_status) === 'שולם'
  const balance = Number(cf[CF.balance]) || 0
  if (paysBy === 'מזומן' && !paid) return { fields: { [CF.payStatus]: 'שולם', [CF.paidDate]: today }, expected: Number(deal?.amount ?? cf.amount) || 0, kind: 'cash' }
  if (paysBy === 'תשלום משולב' && balance > 0 && !clean(cf[CF.balancePaidBy])) return { fields: { [CF.balancePaidBy]: 'מזומן' }, expected: balance, kind: 'balance' }
  return { fields: {}, expected: 0, kind: 'none' }
}
/** "צפוי ₪1,499, דווח ₪1,450" when the cash the courier reported is not what was expected, else null. */
export function cashMismatch(expected, reported) {
  const e = Math.round((Number(expected) || 0) * 100)
  const r = Math.round((Number(reported) || 0) * 100)
  if (!e || e === r) return null
  const ils = (n) => `₪${(n / 100).toLocaleString('he-IL', { maximumFractionDigits: 2 })}`
  return `מזומן לא תואם: צפוי ${ils(e)}, השליח דיווח ${ils(r)}`
}

/** What the courier system needs from a Commanda deal. */
export function dealToJob(deal) {
  const cf = deal?.custom_fields || {}
  const v = (k) => clean(cf[CF[k]] ?? (k === 'payStatus' ? deal?.payment_status : ''))
  const amount = Number(deal?.amount ?? cf.amount) || 0
  const paysBy = v('paysBy')
  const paid = v('payStatus') === 'שולם'
  let cashDue = 0
  if (!paid && paysBy === 'מזומן') cashDue = amount
  else if (!paid && paysBy === 'תשלום משולב') cashDue = Number(cf[CF.balance]) || 0
  const parts = [v('street') && `${v('street')}${v('building') ? ` ${v('building')}` : ''}`, v('apartment') && `דירה ${v('apartment')}`, v('floor') && `קומה ${v('floor')}`, v('city')].filter(Boolean)
  const items = Array.isArray(deal?.items) ? deal.items.map((i) => clean(i?.name)).filter(Boolean) : []
  return {
    deal_id: String(deal?.deal_id ?? deal?.id ?? ''),
    shipping: v('shipping'),
    order_stage: v('stage'),
    city: v('city'),
    address: parts.join(', '),
    customer_name: v('recipientName') || clean(deal?.customer_full_name),
    customer_phone: normPhone(cf[CF.recipientPhone]) || '',
    note: v('note'),
    product: items.join(', ') || clean(deal?.product_service_name),
    cash_due: Math.round(cashDue * 100) / 100
  }
}
export const isReadyForCourier = (j) => j.shipping === PRIVATE_COURIER && j.order_stage === readyStage()

/* ---------- messages (one record in Commanda = one template sent) ---------- */

/**
 * Fields of the "הודעות שליחים" record for each message type. Every template variable must be non-empty.
 *   offer    courier_offer_v3           to courier   {{1}} to_name {{2}} job_id {{3}} city {{4}} cash_line
 *   price    courier_price_v1           to courier   {{1}} job_id {{2}} city
 *   approval courier_price_approval_v1  to Eliav     {{1}} courier_name {{2}} price {{3}} job_id {{4}} city {{5}} customer_name {{6}} product
 *   assigned courier_assigned_v1        to courier   {{1}} job_id {{2}} customer_name {{3}} customer_phone {{4}} address {{5}} delivery_note {{6}} cash_line {{7}} personal_link
 *   picked   courier_picked_v1          to courier   {{1}} job_id {{2}} city
 *   cash     courier_cash_v1            to courier   {{1}} job_id
 *   on_way   customer_on_way_v1         to customer  {{1}} to_name {{2}} courier_name {{3}} courier_phone
 *   runner_ask      to Or        job_id city                     "what is the courier's phone?"
 *   runner_job      to runner    job_id city address customer_name customer_phone delivery_note cash_line   (אספתי)
 *   owner_alert     to Eliav     job_id city reason customer_name
 * Or (Dec 2026) is courier and dispatcher: he collects himself, or names another courier who gets the
 * runner messages; picked and cash then go to that courier's phone.
 * Amit (Wolt style): the customer is never part of the process. He only gets "on_way" when the parcel is
 * picked up (with the courier's name and phone); the courier himself marks it delivered.
 */
const isRunner = (job) => job.collector === 'runner'
/** Who carries the parcel: Or himself, or the courier he sent. */
const carrier = (job, courier) => (isRunner(job) && job.runner_phone ? { name: job.runner_name || 'השליח', phone: job.runner_phone } : { name: courier.name, phone: courier.phone })
export function messageFields(type, { job, courier, link, ownerPhone }) {
  // each type has its own Commanda object (MESSAGE_OBJECTS) holding exactly these fields; send no others
  const base = { job_id: String(job.id) }
  const forCourier = { ...base, to_phone: courier.phone }
  switch (type) {
    case 'offer':
      return { ...forCourier, to_name: courier.name, city: job.city || 'לא צוין', cash_line: cashLine(job.cash_due) }
    case 'price':
    case 'runner_ask':
      return { ...forCourier, city: job.city || 'לא צוין' }
    case 'picked':
      return { ...base, to_phone: carrier(job, courier).phone, city: job.city || 'לא צוין' }
    case 'cash':
      return { ...base, to_phone: carrier(job, courier).phone }
    case 'runner_job':
      return {
        ...base,
        to_phone: job.runner_phone,
        city: job.city || 'לא צוין',
        address: job.address || job.city || 'לא צוין',
        customer_name: job.customer_name || 'לא צוין',
        customer_phone: job.customer_phone || 'לא צוין',
        delivery_note: job.note || NO_NOTE,
        cash_line: cashLine(job.cash_due)
      }
    case 'owner_alert':
      return { ...base, to_phone: ownerPhone, city: job.city || 'לא צוין', reason: clean(job.stuck_reason) || 'צריך לבדוק', customer_name: job.customer_name || 'לא צוין' }
    case 'approval':
      return {
        ...base,
        to_phone: ownerPhone,
        courier_name: courier.name,
        price: String(Number(job.price) || 0),
        city: job.city || 'לא צוין',
        customer_name: job.customer_name || 'לא צוין',
        product: job.product || 'לא צוין'
      }
    case 'assigned':
      return {
        ...forCourier,
        customer_name: job.customer_name || 'לא צוין',
        customer_phone: job.customer_phone || 'לא צוין',
        address: job.address || job.city || 'לא צוין',
        delivery_note: job.note || NO_NOTE,
        cash_line: cashLine(job.cash_due),
        personal_link: link || 'הקישור יישלח בנפרד'
      }
    case 'on_way':
      return { ...base, to_phone: job.customer_phone, to_name: clean(job.customer_name).split(' ')[0] || 'לקוח יקר', courier_name: carrier(job, courier).name, courier_phone: carrier(job, courier).phone }
    default:
      throw new Error(`unknown message type ${type}`)
  }
}

/* ---------- the state machine (pure: what to do, not doing it) ---------- */

/**
 * One answer from the courier (WhatsApp or his page) or from Eliav, for the message type it answers.
 * Returns { to, patch, send: [types], finish, event } or { ignore: reason }.
 * `to` is the next stage; the caller moves only if the job is still in `job.stage`.
 */
export function decide(job, msgType, answer) {
  const a = clean(answer)
  const amount = parseAmount(a)
  const is = (word) => a === word
  if (job.stage === 'delivered' || job.stage === 'cancelled') return { ignore: 'closed' }
  switch (job.stage) {
    case 'offer':
      if (msgType !== 'offer') break
      // Or never declines: he either collects himself or sends another courier
      if (is('אני אוסף') || is('לוקח')) return { to: 'price', patch: { collector: 'self' }, send: ['price'], event: 'took' }
      if (is('שליח אחר אוסף')) return { to: 'price', patch: { collector: 'runner' }, send: ['price'], event: 'took_runner' }
      if (is('לא מתאים')) return { to: 'offer', patch: { stuck_reason: 'השליח לא לקח את המשלוח, צריך לטפל' }, send: [], event: 'declined' }
      // he answered the offer with a price straight away
      if (amount != null && amount > 0) return { to: 'approval', patch: { price: amount }, send: ['approval'], event: 'price' }
      return { ignore: 'unclear' }
    case 'price':
      if (msgType !== 'price' && msgType !== 'offer') break
      if (amount != null && amount > 0) return { to: 'approval', patch: { price: amount }, send: ['approval'], event: 'price' }
      // a second tap on "לוקח" (an answer to the offer, not to the price question) changes nothing
      if (msgType === 'offer') break
      return { to: 'price', send: ['price'], event: 'price_unclear' }
    case 'approval':
      if (msgType !== 'approval') break
      if (is('מאשר')) return { to: 'assigned', patch: { approved_at: true }, send: [isRunner(job) ? 'runner_ask' : 'assigned'], event: 'approved', deal: 'assigned' }
      if (is('דוחה')) return { to: 'approval', patch: { stuck_reason: 'אליאב לא אישר את המחיר, צריך לטפל ידנית' }, send: [], event: 'rejected' }
      return { ignore: 'unclear' }
    case 'assigned':
      if (msgType === 'runner_ask' && isRunner(job)) {
        // Or sends the courier's phone (a number or a contact card); a different number later replaces him
        const phone = normPhone(answer)
        if (!phone) return { to: 'assigned', send: ['runner_ask'], event: 'runner_unclear' }
        if (phone === job.runner_phone) return { ignore: 'same_runner' }
        return { to: 'assigned', patch: { runner_phone: phone, runner_name: contactName(answer) }, send: ['runner_job'], event: job.runner_phone ? 'runner_replaced' : 'runner_set' }
      }
      if (msgType !== (isRunner(job) ? 'runner_job' : 'assigned')) break
      if (is('אספתי')) return { to: 'picked', patch: { picked_at: true }, send: ['picked', 'on_way'], event: 'picked', deal: 'picked' }
      return { ignore: 'unclear' }
    case 'picked':
      if (msgType !== 'picked') break
      if (is('מסרתי')) {
        // Amit: every "מסרתי" updates Commanda at once, cash or no cash; the amount is asked after
        if (Number(job.cash_due) > 0) return { to: 'cash', patch: { delivered_at: true }, send: ['cash'], event: 'delivered', deal: 'delivered' }
        return { to: 'delivered', patch: { delivered_at: true }, send: [], event: 'delivered', finish: true }
      }
      return { ignore: 'unclear' }
    case 'cash':
      if (msgType !== 'cash') break
      if (amount != null) return { to: 'delivered', patch: { cash_collected: amount }, send: [], event: 'cash', finish: true }
      return { to: 'cash', send: ['cash'], event: 'cash_unclear' }
  }
  return { ignore: 'late' }
}

/** What his personal page may ask, mapped onto the same answers as the WhatsApp buttons. */
export function pageAction(job, action, cash) {
  if (action === 'picked' && job.stage === 'assigned') return { msgType: 'assigned', answer: 'אספתי' }
  if (action === 'delivered' && job.stage === 'picked') {
    if (Number(job.cash_due) > 0) return { msgType: 'picked', answer: 'מסרתי', then: { msgType: 'cash', answer: String(cash ?? '') } }
    return { msgType: 'picked', answer: 'מסרתי' }
  }
  return null
}

/* ---------- doing it ---------- */

/** The test phone when this job is a test deal (its recipient is the test phone), else ''. */
export const testPhoneFor = (e, job) => (e.testPhone && normPhone(job?.customer_phone) === e.testPhone ? e.testPhone : '')

const env = () => ({
  testPhone: normPhone(process.env.COURIER_TEST_PHONE || ''),
  ownerPhone: normPhone(process.env.COURIER_OWNER_PHONE || ''),
  writeDeals: process.env.COURIER_WRITE_DEALS === '1',
  secret: (process.env.COURIER_SECRET || '').trim(),
  site: (process.env.COURIER_SITE_URL || 'https://ice-diamonds-finance-2026.vercel.app').replace(/\/$/, '')
})
export const personalLink = (courier, e = env()) => {
  const t = linkToken(e.secret, courier)
  return t ? `${e.site}/c/${t}` : null
}

/** Sends one message type for a job. In test mode the phone is always the test phone. */
async function send(deps, type, job, courier) {
  const e = deps.env || env()
  const fields = messageFields(type, { job, courier, link: personalLink(courier, e), ownerPhone: e.ownerPhone })
  const test = testPhoneFor(e, job)
  if (test) fields.to_phone = test
  if (!normPhone(fields.to_phone)) {
    await deps.store.addEvent(job.id, 'send_skipped', { type, reason: 'no_phone' })
    return
  }
  try {
    await deps.commanda.createMessage(type, `${type} #${job.id}`, fields)
  } catch (err) {
    // a message type whose Commanda object is not set up yet must not break the step itself
    if (err?.code !== 'UNKNOWN_TYPE') throw err
    await deps.store.addEvent(job.id, 'send_skipped', { type, reason: 'no_commanda_object' })
    return
  }
  await deps.store.addEvent(job.id, 'sent', { type, test: Boolean(test) })
}

/** Writes the step to the Commanda deal, only when switched on. */
async function writeDeal(deps, step, job, courier) {
  const e = deps.env || env()
  if (!e.writeDeals || !job.deal_id) return
  let fields =
    step === 'picked'
      ? { [CF.stage]: PICKED_STATUS }
      : step === 'delivered'
        ? { [CF.stage]: DELIVERED_STATUS, [CF.orderStage]: DELIVERED_STATUS }
        : null
  if (!fields) return
  let pay = null
  if (step === 'delivered') {
    try {
      pay = paymentOnDelivered(await deps.commanda.getDeal(job.deal_id), israelDate())
      fields = { ...fields, ...pay.fields }
    } catch (err) {
      // the stage is still written; the payment is left for the office, and Eliav is told
      await deps.store.addEvent(job.id, 'payment_unknown', { error: err?.message || 'error' })
      await send(deps, 'owner_alert', { ...job, stuck_reason: 'נמסר, אבל לא הצלחתי לבדוק את התשלום בקומנדה. לבדוק ידנית' }, courier)
    }
  }
  try {
    await deps.commanda.updateDeal(job.deal_id, fields)
    await deps.store.addEvent(job.id, 'deal_updated', { step, payment: pay?.kind || null })
    // the cash he reports is compared with what the deal says now (it may have changed since the offer)
    if (pay && pay.kind !== 'none' && Math.round(pay.expected * 100) !== Math.round((Number(job.cash_due) || 0) * 100)) {
      await deps.store.patch(job.id, { cash_due: pay.expected })
    }
  } catch (err) {
    // the delivery itself is fine; the deal update is retried by hand from the log
    await deps.store.addEvent(job.id, 'deal_update_failed', { step, error: err?.message || 'error' })
  }
}

/** The month row for a date, the delivery row (vat 0), and the link back to the job. */
async function finish(deps, job, courier) {
  const date = israelDate(job.delivered_at ? new Date(job.delivered_at) : new Date())
  const monthId = await deps.store.monthIdFor(date)
  if (!monthId) {
    await deps.store.patch(job.id, { stuck_reason: 'החודש לא פתוח במערכת הכספים, המשלוח לא נכנס לשליחויות' })
    await deps.store.addEvent(job.id, 'no_month', { date })
    return
  }
  const row = await deps.store.insertDelivery({
    month_id: monthId,
    date,
    route_from: PICKUP_CITY,
    route_to: job.city || 'לא צוין',
    price: Number(job.price) || 0,
    vat_rate: 0,
    notes: `${courier.name}${isRunner(job) ? ` (שליח: ${job.runner_name || job.runner_phone || 'חיצוני'})` : ''}, משלוח מס׳ ${job.id}${job.customer_name ? `, ${job.customer_name}` : ''}`
  })
  if (row?.id) await deps.store.patch(job.id, { delivery_id: row.id })
  await deps.store.addEvent(job.id, 'recorded', { delivery_id: row?.id || null })
}

/**
 * Applies one answer. deps = { store, commanda, env? }.
 * Returns { ok, stage, ignored? }.
 */
export async function applyAnswer(deps, jobId, msgType, answer, source = 'whatsapp', from = null) {
  const job = await deps.store.getJob(jobId)
  if (!job) return { ok: false, error: 'not_found' }
  await deps.store.addEvent(job.id, 'answer', { msgType, answer: clean(answer).slice(0, 80), source })
  if (source === 'whatsapp') {
    // only the person the message went to can answer it (the courier cannot approve his own price)
    const e = deps.env || env()
    const courier = await deps.store.getCourier(job.courier_id)
    const fromCarrier = isRunner(job) && (msgType === 'runner_job' || msgType === 'picked' || msgType === 'cash')
    const expected = testPhoneFor(e, job) || (msgType === 'approval' ? e.ownerPhone : fromCarrier ? job.runner_phone : courier?.phone)
    if (!expected || normPhone(from) !== expected) {
      await deps.store.addEvent(job.id, 'wrong_sender', { msgType })
      return { ok: true, stage: job.stage, ignored: 'wrong_sender' }
    }
  }
  const d = decide(job, msgType, answer)
  if (d.ignore) return { ok: true, stage: job.stage, ignored: d.ignore }

  const now = new Date().toISOString()
  const patch = { ...(d.patch || {}) }
  for (const k of ['approved_at', 'picked_at', 'delivered_at']) if (patch[k] === true) patch[k] = now
  if (d.to !== job.stage) Object.assign(patch, { stage: d.to, stage_at: now })
  if (d.to !== job.stage && !('stuck_reason' in patch)) patch.stuck_reason = null

  // the lock: only one answer can move a job out of a stage
  const moved = await deps.store.moveIf(job.id, job.stage, patch)
  if (!moved) return { ok: true, stage: job.stage, ignored: 'already_moved' }
  await deps.store.addEvent(job.id, d.event, { from: job.stage, to: d.to })

  const courier = await deps.store.getCourier(moved.courier_id)
  for (const type of d.send) await send(deps, type, moved, courier)
  if (d.deal) await writeDeal(deps, d.deal, moved, courier)
  if (d.finish) {
    await finish(deps, moved, courier)
    // after the cash answer the deal already says delivered (it was written at "מסרתי")
    if (job.stage !== 'cash') await writeDeal(deps, 'delivered', moved, courier)
    // Amit: a cash amount that is not the expected one changes nothing in the rules, Eliav is just told
    if (job.stage === 'cash') {
      const off = cashMismatch(moved.cash_due, moved.cash_collected)
      if (off) {
        await deps.store.addEvent(job.id, 'cash_mismatch', { expected: Number(moved.cash_due) || 0, reported: Number(moved.cash_collected) || 0 })
        await send(deps, 'owner_alert', { ...moved, stuck_reason: off }, courier)
      }
    }
  }
  return { ok: true, stage: d.to }
}

/** A deal became "ready for pickup" with a private courier: open one job and send the offer. */
export async function startFromDeal(deps, dealId) {
  const deal = await deps.commanda.getDeal(dealId)
  const info = dealToJob(deal)
  if (!info.deal_id) return { ok: false, error: 'no_deal' }
  if (!isReadyForCourier(info)) return { ok: true, skipped: 'not_ready' }
  const courier = await deps.store.firstCourier()
  if (!courier) return { ok: false, error: 'no_courier' }
  const { shipping, order_stage, ...fields } = info
  const job = await deps.store.createJob({ ...fields, courier_id: courier.id, stage: 'offer', offered_at: new Date().toISOString() })
  if (!job) return { ok: true, skipped: 'already_open' } // the unique index refused a second open job
  await deps.store.addEvent(job.id, 'opened', { courier: courier.name })
  await send(deps, 'offer', job, courier)
  return { ok: true, job_id: job.id }
}

/* ---------- timers (every 15 minutes) ---------- */

const minutesSince = (iso, now) => (now - new Date(iso).getTime()) / 60000
/** Amit: a reminder every half hour while we wait for an answer. Nobody is marked "stuck" for being slow. */
export const REMIND_EVERY = 30
/** The courier has about an hour to answer the offer; then the office is told (and Eliav gets a WhatsApp). */
export const OFFER_LIMIT = 60
/** Stages that wait for an answer, and which message is sent again as the reminder. */
const WAITING = { offer: 'offer', price: 'price', approval: 'approval', picked: 'picked', cash: 'cash' }
const waitingFor = (job) => (job.stage === 'assigned' ? (isRunner(job) && !job.runner_phone ? 'runner_ask' : null) : WAITING[job.stage])

/** What the clock says about one open job. Pure. Returns null or { remind?, attention? }. */
export function timerFor(job, events, now = Date.now()) {
  if (job.stuck_reason) return null // already waiting for the office
  const type = waitingFor(job)
  if (!type) return null
  const age = minutesSince(job.stage_at, now)
  if (job.stage === 'offer' && age >= OFFER_LIMIT) return { attention: 'השליח לא ענה על ההצעה שעה', alert: true }
  const since = new Date(job.stage_at).getTime()
  const sent = events.filter((e) => e.kind === 'reminder' && e.detail?.stage === job.stage && new Date(e.at).getTime() >= since).length
  return age >= REMIND_EVERY * (sent + 1) ? { remind: type } : null
}

export async function runTimers(deps, now = Date.now()) {
  const jobs = await deps.store.openJobs()
  let reminders = 0
  let attention = 0
  for (const job of jobs) {
    const t = timerFor(job, await deps.store.events(job.id), now)
    if (!t) continue
    if (t.attention) {
      await deps.store.patch(job.id, { stuck_reason: t.attention })
      await deps.store.addEvent(job.id, 'attention', { reason: t.attention })
      if (t.alert) await send(deps, 'owner_alert', { ...job, stuck_reason: t.attention }, await deps.store.getCourier(job.courier_id))
      attention++
    } else if (t.remind) {
      await send(deps, t.remind, job, await deps.store.getCourier(job.courier_id))
      await deps.store.addEvent(job.id, 'reminder', { stage: job.stage })
      reminders++
    }
  }
  return { ok: true, open: jobs.length, reminders, attention }
}
