// node --test tests/   (no network: an in-memory store and a fake Commanda)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyAnswer, cashMismatch, dealToJob, decide, israelDate, linkToken, messageFields, normPhone, parseAmount, paymentOnDelivered, runTimers, startFromDeal, timerFor } from '../api/_lib/courier.js'
import { MESSAGE_OBJECTS } from '../api/_lib/commanda.js'

const TEST = '0500000001'
const OWNER = '0500000002'
const OR = { id: 'c-or', name: 'אור', phone: '0500000003', kind: 'courier', priority: 1, active: true, token_hash: 'nonce1' }

function world({ months = true, env = {} } = {}) {
  const jobs = new Map()
  const events = []
  const sent = []
  const deliveries = []
  const dealWrites = []
  let nextId = 1
  const store = {
    getJob: async (id) => (jobs.has(Number(id)) ? { ...jobs.get(Number(id)) } : null),
    getCourier: async (id) => (id === OR.id ? OR : null),
    firstCourier: async () => OR,
    createJob: async (row) => {
      if ([...jobs.values()].some((j) => j.deal_id === row.deal_id && !['delivered', 'cancelled'].includes(j.stage))) return null
      const j = { id: nextId++, stage_at: new Date().toISOString(), stuck_reason: null, cash_collected: null, ...row }
      jobs.set(j.id, j)
      return { ...j }
    },
    moveIf: async (id, stage, patch) => {
      const j = jobs.get(Number(id))
      if (!j || j.stage !== stage) return null
      Object.assign(j, patch)
      return { ...j }
    },
    patch: async (id, patch) => Object.assign(jobs.get(Number(id)), patch),
    addEvent: async (job_id, kind, detail) => events.push({ job_id, kind, detail, at: new Date().toISOString() }),
    events: async (id) => events.filter((e) => e.job_id === id),
    openJobs: async () => [...jobs.values()].filter((j) => !['delivered', 'cancelled'].includes(j.stage)).map((j) => ({ ...j })),
    monthIdFor: async () => (months ? 'month-1' : null),
    insertDelivery: async (row) => {
      const r = { id: `del-${deliveries.length + 1}`, ...row }
      deliveries.push(r)
      return r
    }
  }
  const deal = {
    deal_id: 'deal-1',
    amount: 1499,
    items: [{ name: 'צמיד טניס 16.5 צהוב' }],
    custom_fields: {
      shipping_method: 'שליח פרטי',
      production_status: 'הזמנה מוכנה לאיסוף',
      pays_by: 'מזומן',
      payment_status: 'ממתין לתשלום',
      recipient_name: 'ישראל ישראלי',
      recipient_phone: '+972 50-000-0001', // the test phone: a test deal
      shipping_city: 'חולון',
      shipping_street: 'הרצל',
      shipping_building: '10',
      shipping_apartment: '4',
      shipping_floor: '2',
      field_1: 'להתקשר לפני'
    }
  }
  const commanda = {
    getDeal: async () => deal,
    createMessage: async (type, title, fields) => sent.push({ msg_type: type, title, ...fields }),
    updateDeal: async (id, fields) => dealWrites.push({ id, fields })
  }
  const deps = { store, commanda, env: { testPhone: TEST, ownerPhone: OWNER, writeDeals: false, secret: 's3cret', site: 'https://x.test', ...env } }
  return { deps, jobs, events, sent, deliveries, dealWrites, deal }
}

test('phones and amounts from free text', () => {
  assert.equal(normPhone('052-953-5329 '), '0529535329')
  assert.equal(normPhone('+972 52 953 5329'), '0529535329')
  assert.equal(normPhone('{"name":"שלומי","phones":[{"phone":"972529535329"}]}'), '0529535329')
  assert.equal(normPhone('BEGIN:VCARD\nTEL;type=CELL:+972-52-953-5329\nEND:VCARD'), '0529535329')
  assert.equal(normPhone('03-1234567'), null)
  assert.equal(parseAmount('250 '), 250)
  assert.equal(parseAmount('₪80'), 80)
  assert.equal(parseAmount('1,499 ש״ח'), 1499)
  assert.equal(parseAmount('לא יודע'), null)
})

test('a deal becomes a job: cash only when paying cash and not paid; no product in courier messages', () => {
  const { deal } = world()
  const j = dealToJob(deal)
  assert.equal(j.cash_due, 1499)
  assert.equal(j.address, 'הרצל 10, דירה 4, קומה 2, חולון')
  assert.equal(j.customer_phone, '0500000001')
  const paid = dealToJob({ ...deal, custom_fields: { ...deal.custom_fields, payment_status: 'שולם' } })
  assert.equal(paid.cash_due, 0)
  const mixed = dealToJob({ ...deal, custom_fields: { ...deal.custom_fields, pays_by: 'תשלום משולב', balance_amount: '300' } })
  assert.equal(mixed.cash_due, 300)
  for (const type of ['offer', 'price', 'assigned', 'picked', 'cash']) {
    const f = messageFields(type, { job: { id: 7, ...j, price: 80 }, courier: OR, link: 'https://x.test/c/abc', ownerPhone: OWNER })
    assert.ok(!JSON.stringify(f).includes('צמיד'), `${type} must not carry the product`)
    for (const [k, v] of Object.entries(f)) assert.notEqual(String(v).trim(), '', `${type}.${k} empty`)
  }
  const approval = messageFields('approval', { job: { id: 7, ...j, price: 80 }, courier: OR, ownerPhone: OWNER })
  assert.equal(approval.to_phone, OWNER)
  assert.ok(approval.product.includes('צמיד'), 'Eliav sees the product')
})

test('Or end to end, every message to the test phone only, delivery recorded with no VAT', async () => {
  const w = world()
  const r = await startFromDeal(w.deps, 'deal-1')
  assert.equal(r.job_id, 1)
  const say = (type, answer, from = TEST) => applyAnswer(w.deps, 1, type, answer, 'whatsapp', from)
  assert.equal((await say('offer', 'לוקח ')).stage, 'price')
  assert.equal((await say('price', 'מאה')).stage, 'price', 'not a number: asks again')
  assert.equal((await say('price', '250')).stage, 'approval')
  assert.equal((await say('approval', 'מאשר')).stage, 'assigned')
  assert.equal((await say('assigned', 'אספתי')).stage, 'picked')
  assert.equal((await say('picked', 'מסרתי')).stage, 'cash')
  assert.equal((await say('cash', '1499')).stage, 'delivered')
  assert.deepEqual(w.sent.map((m) => m.msg_type), ['offer', 'price', 'price', 'approval', 'assigned', 'picked', 'on_way', 'cash'])
  assert.ok(w.sent.every((m) => m.to_phone === TEST), 'test mode: only the test phone')
  const assigned = w.sent.find((m) => m.msg_type === 'assigned')
  assert.equal(assigned.personal_link, `https://x.test/c/${linkToken('s3cret', OR)}`)
  assert.equal(w.deliveries.length, 1)
  assert.equal(w.deliveries[0].vat_rate, 0)
  assert.equal(w.deliveries[0].price, 250)
  assert.equal(w.deliveries[0].route_to, 'חולון')
  assert.equal(w.deliveries[0].date, israelDate())
  assert.equal(w.jobs.get(1).cash_collected, 1499)
  assert.equal(w.jobs.get(1).delivery_id, 'del-1')
  assert.equal(w.dealWrites.length, 0, 'deal writes are off until switched on')
})

test('a second tap, a late reply and a stranger change nothing', async () => {
  const w = world()
  await startFromDeal(w.deps, 'deal-1')
  await applyAnswer(w.deps, 1, 'offer', 'לוקח', 'whatsapp', TEST)
  const before = w.sent.length
  assert.equal((await applyAnswer(w.deps, 1, 'offer', 'לוקח', 'whatsapp', TEST)).ignored, 'late')
  assert.equal((await applyAnswer(w.deps, 1, 'price', '90', 'whatsapp', '0509999999')).ignored, 'wrong_sender')
  assert.equal(w.sent.length, before)
  assert.equal(w.jobs.get(1).stage, 'price')
  // a second deal update for the same deal does not open a second job
  assert.equal((await startFromDeal(w.deps, 'deal-1')).skipped, 'already_open')
})

test('outside test mode Or cannot approve his own price', async () => {
  const w = world({ env: { testPhone: null } })
  await startFromDeal(w.deps, 'deal-1')
  await applyAnswer(w.deps, 1, 'offer', 'לוקח', 'whatsapp', OR.phone)
  await applyAnswer(w.deps, 1, 'price', '80', 'whatsapp', OR.phone)
  assert.equal((await applyAnswer(w.deps, 1, 'approval', 'מאשר', 'whatsapp', OR.phone)).ignored, 'wrong_sender')
  assert.equal((await applyAnswer(w.deps, 1, 'approval', 'מאשר', 'whatsapp', OWNER)).stage, 'assigned')
  assert.equal(w.sent.find((m) => m.msg_type === 'approval').to_phone, OWNER)
  assert.equal(w.sent.find((m) => m.msg_type === 'offer').to_phone, OR.phone)
})

test('no open month: the delivery is marked, not lost', async () => {
  const w = world({ months: false })
  w.deal.custom_fields.pays_by = 'אשראי'
  await startFromDeal(w.deps, 'deal-1')
  for (const [t, a] of [['offer', 'לוקח'], ['price', '70'], ['approval', 'מאשר'], ['assigned', 'אספתי'], ['picked', 'מסרתי']]) await applyAnswer(w.deps, 1, t, a, 'whatsapp', TEST)
  assert.equal(w.jobs.get(1).stage, 'delivered')
  assert.equal(w.deliveries.length, 0)
  assert.match(w.jobs.get(1).stuck_reason, /החודש לא פתוח/)
})

test('Eliav rejects: marked for manual handling, nothing sent to Or', () => {
  const d = decide({ stage: 'approval' }, 'approval', 'דוחה')
  assert.equal(d.to, 'approval')
  assert.match(d.patch.stuck_reason, /אליאב לא אישר/)
  assert.deepEqual(d.send, [])
})

const ago = (now, min) => new Date(now - min * 60000).toISOString()
const reminder = (now, min, stage) => ({ kind: 'reminder', at: ago(now, min), detail: { stage } })

test('timers: a reminder every half hour, nobody is "stuck" for being slow', async () => {
  const now = Date.now()
  const job = { id: 1, stage: 'price', stage_at: ago(now, 20), stuck_reason: null }
  assert.equal(timerFor(job, [], now), null, 'not before half an hour')
  assert.deepEqual(timerFor({ ...job, stage_at: ago(now, 31) }, [], now), { remind: 'price' })
  assert.equal(timerFor({ ...job, stage_at: ago(now, 45) }, [reminder(now, 14, 'price')], now), null, 'one per half hour')
  assert.deepEqual(timerFor({ ...job, stage_at: ago(now, 61) }, [reminder(now, 30, 'price')], now), { remind: 'price' }, 'and again')
  // hours of silence in any later stage still only remind
  for (const stage of ['approval', 'picked', 'cash']) {
    const evs = [1, 2, 3].map((i) => reminder(now, 300 - i * 30, stage))
    const t = timerFor({ ...job, stage, stage_at: ago(now, 300) }, evs, now)
    assert.deepEqual(t, { remind: stage }, stage)
  }
  assert.equal(timerFor({ ...job, stage: 'assigned', stage_at: ago(now, 300) }, [], now), null, 'no reminders before pickup')
  assert.equal(timerFor({ ...job, stuck_reason: 'x', stage_at: ago(now, 300) }, [], now), null, 'the office already has it')

  // the offer: one reminder at half an hour, at an hour it goes to Robi
  const offer = { ...job, stage: 'offer' }
  assert.deepEqual(timerFor({ ...offer, stage_at: ago(now, 31) }, [], now), { remind: 'offer' })
  assert.match(timerFor({ ...offer, stage_at: ago(now, 61) }, [reminder(now, 30, 'offer')], now).attention, /לא ענה על ההצעה שעה/)

  const w = world()
  await startFromDeal(w.deps, 'deal-1')
  w.jobs.get(1).stage_at = ago(now, 31)
  const r1 = await runTimers(w.deps, now)
  const r2 = await runTimers(w.deps, now)
  assert.equal(r1.reminders, 1)
  assert.equal(r2.reminders, 0, 'the next tick does not repeat it')
  assert.deepEqual(w.sent.map((m) => m.msg_type), ['offer', 'offer'], 'the reminder is the same offer again')
  const r3 = await runTimers(w.deps, now + 30 * 60000)
  assert.equal(r3.attention, 1)
  assert.match(w.jobs.get(1).stuck_reason, /לא ענה על ההצעה שעה/)
  assert.deepEqual(w.sent.map((m) => m.msg_type), ['offer', 'offer', 'owner_alert'], 'after the hour: one alert to Eliav, nothing more to the courier')
  assert.equal(w.sent[2].to_phone, TEST, 'test mode: the alert too goes to the test phone')
  assert.match(w.sent[2].reason, /שעה/)
})

test('Commanda deal, cash not paid: "מסרתי" writes the stage, "שולם" and today, once, and no alert when the cash matches', async () => {
  const w = world({ env: { writeDeals: true } })
  await startFromDeal(w.deps, 'deal-1')
  for (const [t, a] of [['offer', 'לוקח'], ['price', '70'], ['approval', 'מאשר'], ['assigned', 'אספתי']]) await applyAnswer(w.deps, 1, t, a, 'whatsapp', TEST)
  assert.deepEqual(w.dealWrites, [{ id: 'deal-1', fields: { production_status: 'הזמנה נשלחה לשליח הפרטי' } }])
  await applyAnswer(w.deps, 1, 'picked', 'מסרתי', 'whatsapp', TEST)
  assert.deepEqual(
    w.dealWrites[1],
    { id: 'deal-1', fields: { production_status: 'ההזמנה נמסרה', order_stage: 'ההזמנה נמסרה', payment_status: 'שולם', paid_date: israelDate() } },
    'written at "מסרתי", before the cash amount; the invoice itself is left to Make'
  )
  await applyAnswer(w.deps, 1, 'cash', '1499', 'whatsapp', TEST)
  assert.equal(w.dealWrites.length, 2, 'the cash answer does not write it again')
  assert.ok(!w.sent.some((m) => m.msg_type === 'owner_alert'), 'the expected amount: no alert')
})

test('cash reported differs from the deal: the rules still apply, Eliav gets expected and reported', async () => {
  const w = world({ env: { writeDeals: true } })
  await startFromDeal(w.deps, 'deal-1')
  for (const [t, a] of [['offer', 'לוקח'], ['price', '70'], ['approval', 'מאשר'], ['assigned', 'אספתי'], ['picked', 'מסרתי']]) await applyAnswer(w.deps, 1, t, a, 'whatsapp', TEST)
  assert.equal((await applyAnswer(w.deps, 1, 'cash', '1400', 'whatsapp', TEST)).stage, 'delivered')
  assert.equal(w.dealWrites[1].fields.payment_status, 'שולם', 'still marked paid')
  const alert = w.sent.find((m) => m.msg_type === 'owner_alert')
  assert.ok(alert, 'Eliav is told')
  assert.match(alert.reason, /1,499/)
  assert.match(alert.reason, /1,400/)
  assert.ok(w.events.some((e) => e.kind === 'cash_mismatch'))
})

test('split payment: "מסרתי" sets only balance_paid_by, never payment_status; the balance is the expected cash', async () => {
  const w = world({ env: { writeDeals: true } })
  Object.assign(w.deal.custom_fields, { pays_by: 'תשלום משולב', balance_amount: '500' })
  await startFromDeal(w.deps, 'deal-1')
  for (const [t, a] of [['offer', 'לוקח'], ['price', '70'], ['approval', 'מאשר'], ['assigned', 'אספתי'], ['picked', 'מסרתי'], ['cash', '500']]) await applyAnswer(w.deps, 1, t, a, 'whatsapp', TEST)
  assert.deepEqual(w.dealWrites[1].fields, { production_status: 'ההזמנה נמסרה', order_stage: 'ההזמנה נמסרה', balance_paid_by: 'מזומן' })
  assert.ok(!w.sent.some((m) => m.msg_type === 'owner_alert'))
})

test('payment rules on "מסרתי", read from the deal as it is then', () => {
  const d = (cf, amount = 1) => ({ amount, custom_fields: cf })
  const today = '2026-12-03'
  assert.deepEqual(paymentOnDelivered(d({ pays_by: 'מזומן', payment_status: 'ממתין לתשלום' }), today).fields, { payment_status: 'שולם', paid_date: today })
  assert.deepEqual(paymentOnDelivered(d({ pays_by: 'מזומן', payment_status: 'שולם' }), today).fields, {}, 'already paid: untouched')
  assert.deepEqual(paymentOnDelivered(d({ pays_by: 'תשלום משולב', balance_amount: 1 }), today).fields, { balance_paid_by: 'מזומן' })
  assert.deepEqual(paymentOnDelivered(d({ pays_by: 'תשלום משולב', balance_amount: 1, balance_paid_by: 'ביט' }), today).fields, {}, 'balance already marked: untouched')
  assert.deepEqual(paymentOnDelivered(d({ pays_by: 'תשלום משולב', balance_amount: 0 }), today).fields, {}, 'no balance: untouched')
  for (const p of ['אשראי', 'ההעברה בנקאית', 'ביט מאובטח']) assert.deepEqual(paymentOnDelivered(d({ pays_by: p, payment_status: 'ממתין לתשלום' }), today).fields, {}, `${p} not paid: untouched`)
  assert.equal(cashMismatch(1, 1), null)
  assert.equal(cashMismatch(0, 50), null, 'nothing was expected: no alert')
  assert.match(cashMismatch(1499, 1450), /צפוי ₪1,499, השליח דיווח ₪1,450/)
})

test('Commanda deal: paid by card (no cash), "מסרתי" closes it and writes delivered once', async () => {
  const w = world({ env: { writeDeals: true } })
  w.deal.custom_fields.payment_status = 'שולם'
  await startFromDeal(w.deps, 'deal-1')
  for (const [t, a] of [['offer', 'אני אוסף'], ['price', '70'], ['approval', 'מאשר'], ['assigned', 'אספתי']]) await applyAnswer(w.deps, 1, t, a, 'whatsapp', TEST)
  assert.equal((await applyAnswer(w.deps, 1, 'picked', 'מסרתי', 'whatsapp', TEST)).stage, 'delivered')
  assert.deepEqual(w.dealWrites.map((x) => x.fields), [{ production_status: 'הזמנה נשלחה לשליח הפרטי' }, { production_status: 'ההזמנה נמסרה', order_stage: 'ההזמנה נמסרה' }], 'already paid: only the stage')
  assert.ok(!w.sent.some((m) => m.msg_type === 'cash'), 'no cash question when nothing to collect')
})

test('test mode touches only test deals: a real deal goes to the courier even while the test phone is set', async () => {
  const w = world()
  w.deal.custom_fields.recipient_phone = '050-000-0009' // a real customer
  await startFromDeal(w.deps, 'deal-1')
  assert.equal(w.sent[0].to_phone, OR.phone, 'the offer reaches Or, not the test phone')
  assert.equal((await applyAnswer(w.deps, 1, 'offer', 'לוקח', 'whatsapp', TEST)).ignored, 'wrong_sender', 'the test phone cannot answer a real deal')
  assert.equal((await applyAnswer(w.deps, 1, 'offer', 'לוקח', 'whatsapp', OR.phone)).stage, 'price')
})

test('each message sends exactly the fields its Commanda object has', () => {
  const OBJECT_FIELDS = {
    offer: ['to_phone', 'to_name', 'job_id', 'city', 'cash_line'],
    price: ['to_phone', 'job_id', 'city'],
    approval: ['to_phone', 'job_id', 'courier_name', 'price', 'city', 'customer_name', 'product'],
    assigned: ['to_phone', 'job_id', 'customer_name', 'customer_phone', 'address', 'delivery_note', 'cash_line', 'personal_link'],
    picked: ['to_phone', 'job_id', 'city'],
    cash: ['to_phone', 'job_id'],
    on_way: ['to_phone', 'job_id', 'to_name', 'courier_name', 'courier_phone'],
    // the three objects created Dec 2 for Or: שליחים: טלפון שליח / שליח חיצוני / התראה לאליאב
    runner_ask: ['to_phone', 'job_id', 'city'],
    runner_job: ['to_phone', 'job_id', 'city', 'address', 'customer_name', 'customer_phone', 'delivery_note', 'cash_line'],
    owner_alert: ['to_phone', 'job_id', 'city', 'reason', 'customer_name']
  }
  const job = { id: 9, city: 'חולון', price: 80, customer_name: 'ישראל ישראלי', customer_phone: '0500000009', address: 'הרצל 1', note: '', cash_due: 0, product: 'צמיד', collector: 'runner', runner_phone: '0520000011', stuck_reason: 'בדיקה' }
  assert.deepEqual(Object.keys(MESSAGE_OBJECTS).sort(), Object.keys(OBJECT_FIELDS).sort(), 'every message type has a Commanda object')
  for (const [type, fields] of Object.entries(OBJECT_FIELDS)) {
    const f = messageFields(type, { job, courier: OR, link: 'https://x.test/c/a', ownerPhone: OWNER })
    assert.deepEqual(Object.keys(f).sort(), [...fields].sort(), type)
  }
})

test('Or sends another courier: phone from a contact card, the courier gets the job, picked and cash go to him', async () => {
  const w = world({ env: { testPhone: '' } })
  await startFromDeal(w.deps, 'deal-1')
  const or = (t, a) => applyAnswer(w.deps, 1, t, a, 'whatsapp', OR.phone)
  assert.equal((await or('offer', 'שליח אחר אוסף')).stage, 'price')
  assert.equal(w.jobs.get(1).collector, 'runner')
  await or('price', '70')
  assert.equal((await applyAnswer(w.deps, 1, 'approval', 'מאשר', 'whatsapp', OWNER)).stage, 'assigned')
  assert.equal(w.sent.at(-1).msg_type, 'runner_ask', 'Or is asked for the courier phone, not sent the pickup details')
  assert.equal(w.sent.at(-1).to_phone, OR.phone)

  // not a phone: asked again
  await or('runner_ask', 'עוד רגע')
  assert.equal(w.sent.at(-1).msg_type, 'runner_ask')
  // a shared contact card
  await or('runner_ask', 'BEGIN:VCARD\nVERSION:3.0\nFN:שלומי שליחויות\nTEL;TYPE=CELL:+972 52-000-0011\nEND:VCARD')
  const job = w.jobs.get(1)
  assert.equal(job.runner_phone, '0520000011')
  assert.equal(job.runner_name, 'שלומי שליחויות')
  const runnerJob = w.sent.at(-1)
  assert.equal(runnerJob.msg_type, 'runner_job')
  assert.equal(runnerJob.to_phone, '0520000011')
  assert.ok(!Object.values(runnerJob).some((v) => String(v).includes('צמיד')), 'the courier never sees the product')

  // Or cannot press the courier's buttons, the courier can
  assert.equal((await applyAnswer(w.deps, 1, 'runner_job', 'אספתי', 'whatsapp', OR.phone)).ignored, 'wrong_sender')
  assert.equal((await applyAnswer(w.deps, 1, 'runner_job', 'אספתי', 'whatsapp', '0520000011')).stage, 'picked')
  const onWay = w.sent.find((m) => m.msg_type === 'on_way')
  assert.equal(onWay.courier_phone, '0520000011', 'the customer gets the phone of whoever carries it')
  assert.equal(w.sent.find((m) => m.msg_type === 'picked').to_phone, '0520000011')
  assert.equal((await applyAnswer(w.deps, 1, 'picked', 'מסרתי', 'whatsapp', '0520000011')).stage, 'cash')
  assert.equal(w.sent.at(-1).to_phone, '0520000011', 'the cash question goes to the courier')
  assert.equal((await applyAnswer(w.deps, 1, 'cash', '1499', 'whatsapp', '0520000011')).stage, 'delivered')
  assert.match(w.deliveries[0].notes, /שלומי שליחויות/)
})

test('Or replaces the courier: the new phone gets the job; the customer is never asked anything', async () => {
  const now = Date.now()
  const w = world({ env: { testPhone: '' } })
  await startFromDeal(w.deps, 'deal-1')
  const or = (t, a) => applyAnswer(w.deps, 1, t, a, 'whatsapp', OR.phone)
  await or('offer', 'שליח אחר אוסף')
  await or('price', '70')
  await applyAnswer(w.deps, 1, 'approval', 'מאשר', 'whatsapp', OWNER)
  await or('runner_ask', '052-000-0011')
  assert.equal((await or('runner_ask', '052-000-0011')).ignored, 'same_runner')
  await or('runner_ask', '052-000-0022')
  assert.equal(w.jobs.get(1).runner_phone, '0520000022')
  assert.equal(w.sent.filter((m) => m.msg_type === 'runner_job').at(-1).to_phone, '0520000022')
  assert.equal((await applyAnswer(w.deps, 1, 'runner_job', 'אספתי', 'whatsapp', '0520000011')).ignored, 'wrong_sender', 'the old courier is out')
  await applyAnswer(w.deps, 1, 'runner_job', 'אספתי', 'whatsapp', '0520000022')

  // Wolt style: hours later the customer still gets nothing but the one "on the way" message; the courier is reminded
  w.jobs.get(1).stage_at = ago(now, 125)
  await runTimers(w.deps, now)
  const toCustomer = w.sent.filter((m) => m.to_phone === '0500000001')
  assert.deepEqual(toCustomer.map((m) => m.msg_type), ['on_way'])
  assert.equal(toCustomer[0].courier_phone, '0520000022', 'with the phone of the courier who carries it')
  assert.equal(w.sent.at(-1).msg_type, 'picked')
  assert.equal(w.sent.at(-1).to_phone, '0520000022', 'the reminder goes to the courier')
  assert.equal((await applyAnswer(w.deps, 1, 'picked', 'מסרתי', 'whatsapp', '0520000022')).stage, 'cash')
})
