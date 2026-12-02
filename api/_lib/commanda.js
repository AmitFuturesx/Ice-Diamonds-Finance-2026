/*
 * Commanda External API, only what the courier system needs. Files under api/_lib are not routes.
 * Key: COMMANDA_COURIER_API_KEY (its own key "מערך שליחים", never the Make key), server only.
 * Docs: https://crm.commanda.io/docs/api.md . 3,000 calls per key per 15 minutes; 429 carries Retry-After.
 */
const BASE = 'https://api.commanda.io/sharon-diamonds/v1/external'
/**
 * One Commanda object per message type: one record = one WhatsApp message, and each object has its own
 * "record created" automation that sends its template. (Commanda automations cannot filter on an object's
 * fields, so one shared object with a "type" field would fire every automation for every message.)
 */
export const MESSAGE_OBJECTS = {
  offer: 'hvdavt_shlychym', // הודעות שליחים (the first, shared-object test)
  price: 'shlychym_mchyr', // שליחים: מחיר
  approval: 'shlychym_ayshvr_mchyr', // שליחים: אישור מחיר
  assigned: 'shlychym_shybvtz', // שליחים: שיבוץ
  picked: 'shlychym_nasf', // שליחים: נאסף
  cash: 'shlychym_mzvmn', // שליחים: מזומן
  on_way: 'shlychym_llkvch', // שליחים: ללקוח
  // Or (Dec 2026): he collects himself or sends another courier
  runner_ask: 'shlychym_tlpvn_shlych', // שליחים: טלפון שליח (to Or: the other courier's phone?)
  runner_job: 'shlychym_shlych_chytzvny', // שליחים: שליח חיצוני (to that courier, with אספתי)
  owner_alert: 'shlychym_htrah_lalyab' // שליחים: התראה לאליאב
}

export class CommandaError extends Error {
  constructor(message, status, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function call(method, path, body) {
  const key = process.env.COMMANDA_COURIER_API_KEY
  if (!key) throw new CommandaError('עוד לא הוכנס COMMANDA_COURIER_API_KEY ב-Vercel', 0, 'NO_KEY')
  let r
  try {
    r = await fetch(`${BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000)
    })
  } catch {
    throw new CommandaError('אין חיבור לקומנדה', 0, 'NETWORK')
  }
  const data = await r.json().catch(() => null)
  if (!r.ok || data?.success === false) {
    const code = data?.code || String(r.status)
    // never log bodies: they hold customer details
    console.error('commanda', method, path.split('?')[0].replace(/[0-9a-f-]{36}/g, ':id'), r.status, code)
    const wait = r.headers.get('retry-after')
    throw new CommandaError(r.status === 429 ? `קומנדה ביקשה להמתין${wait ? ` ${wait} שניות` : ''}` : `קומנדה החזירה שגיאה (${code})`, r.status, code)
  }
  return data?.data ?? data
}

export const commanda = {
  me: () => call('GET', '/me'),
  dealSchema: () => call('GET', '/deals/schema'),
  getDeal: (id) => call('GET', `/deals/${encodeURIComponent(id)}`),
  getCustomer: (id) => call('GET', `/customers/${encodeURIComponent(id)}`),
  /** partial update: only the custom fields sent change */
  updateDeal: (id, customFields) => call('PUT', `/deals/${encodeURIComponent(id)}`, { custom_fields: customFields }),
  /** sending a message = creating a record in that type's object; its automation sends the template */
  createMessage: (type, title, fields) => {
    const object = MESSAGE_OBJECTS[type]
    if (!object) throw new CommandaError(`סוג הודעה לא מוכר (${type})`, 0, 'UNKNOWN_TYPE')
    return call('POST', `/objects/${object}/records`, { title, fields })
  }
}
