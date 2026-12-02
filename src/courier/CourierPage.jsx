/* A courier's personal page (opens from his link /c/<token>, no login, phone first).
   - Or (courier): his own view-only dashboard (CourierDesk), installable on his phone like an app.
   - A dispatcher (kind 'dispatcher', not used today): the simple page below.
   Tabs: היום (what is open now), מזומן (cash still with him, "I handed it to Eliav"), החודש שלי (what he finished).
   One accent card per tab carries the number that matters; everything else stays quiet.
   Right now this is a preview on sample data only; the live link is wired with the courier service. */
import { useEffect, useMemo, useState } from 'react'
import Icon from '../orbit/Icon'
import { Pill, Segmented } from '../orbit/kit'
import { ils } from '../orbit/lib'
import { getCourierPage, getCourierPageMonth } from './api'
import CourierDesk from './CourierDesk'

const n0 = (v) => Number(v) || 0
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : '')
const dayName = (date) => {
  const d = new Date(`${date}T12:00:00`)
  return isNaN(d) ? date : d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' })
}
const shortDate = (date) => {
  const p = String(date || '').split('-')
  return p.length === 3 ? `${Number(p[2])}/${Number(p[1])}` : ''
}
const waze = (address) => `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`
const tel = (phone) => `tel:${String(phone).replace(/[^0-9+]/g, '')}`
const phoneOk = (p) => /^05\d{8}$/.test(String(p).replace(/\D/g, ''))
const today = () => new Date().toLocaleDateString('sv-SE')

/** Tags that let the page install on the home screen like an app (Android: manifest; iPhone: apple tags). */
function useInstallable(token, name) {
  useEffect(() => {
    if (!name) return undefined
    document.title = `המשלוחים של ${name}`
    const added = []
    const tag = (el, attrs) => {
      const n = document.createElement(el)
      Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v))
      document.head.appendChild(n)
      added.push(n)
    }
    tag('link', { rel: 'manifest', href: `/api/courier?a=manifest&t=${encodeURIComponent(token)}` })
    tag('link', { rel: 'apple-touch-icon', href: '/courier/apple-touch-icon.png' })
    tag('meta', { name: 'theme-color', content: '#0b1023' })
    tag('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' })
    tag('meta', { name: 'mobile-web-app-capable', content: 'yes' })
    tag('meta', { name: 'apple-mobile-web-app-title', content: 'משלוחים' })
    tag('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'default' })
    return () => added.forEach((n) => n.remove())
  }, [token, name])
}

export default function CourierPage({ token }) {
  const [data, setData] = useState(undefined)
  const [tab, setTab] = useState('today')
  const [active, setActive] = useState([])
  const [done, setDone] = useState([]) // finished on this page today
  const [month, setMonth] = useState([])
  useInstallable(token, data?.demo ? null : data?.courier?.name)
  useEffect(() => {
    getCourierPage(token).then((d) => {
      setData(d)
      if (d) {
        setActive(d.active)
        setMonth(d.month)
      }
    })
  }, [token])

  if (data === undefined) return <main className="cp-page"><p className="cp-msg" role="status">טוען…</p></main>
  if (data === null)
    return (
      <main className="cp-page">
        <div className="cp-card cp-msg">
          <Icon name="lock" />
          <b>הקישור הזה לא פעיל</b>
          <span>אם זה הקישור שלך, דבר עם אייס דיימונדס.</span>
        </div>
      </main>
    )

  const dispatcher = data.courier.kind === 'dispatcher'
  // a regular courier (Or) gets his own dashboard; a dispatcher keeps the simple page below
  if (!dispatcher) return <CourierDesk token={token} data={data} />
  const cashJobs = [...done, ...month].filter((j) => n0(j.cash_collected) > 0 && !j.cash_arrived_at)
  const cashTotal = cashJobs.reduce((a, j) => a + n0(j.cash_collected), 0)

  const update = (id, patch) => setActive((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)))
  const finish = (j, cash) => {
    setActive((js) => js.filter((x) => x.id !== j.id))
    setDone((d) => [{ ...j, stage: 'delivered', delivered_at: new Date().toISOString(), date: today(), cash_collected: cash || null }, ...d])
  }
  const handOver = () => {
    const at = new Date().toISOString()
    const mark = (list) => list.map((j) => (n0(j.cash_collected) > 0 && !j.cash_arrived_at && !j.cash_handed_at ? { ...j, cash_handed_at: at } : j))
    setDone(mark)
    setMonth(mark)
  }

  return (
    <main className="cp-page">
      <header className="cp-head">
        <span className="cp-brand">Ice Diamonds</span>
        <h1>היי {data.courier.name}</h1>
        <p>{dispatcher ? 'המשלוחים שאייס דיימונדס העבירה אליך' : 'המשלוחים שלך במקום אחד'}</p>
        {data.demo && <span className="cp-demo">תצוגה לדוגמה, הנתונים לא אמיתיים</span>}
      </header>
      <Segmented
        label="המשלוחים שלי"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'today', label: 'היום', icon: 'truck', count: active.length },
          { id: 'cash', label: 'מזומן', icon: 'coins' },
          { id: 'month', label: 'החודש שלי', icon: 'calendar' }
        ]}
      />
      {tab === 'today' && <Today jobs={active} done={done} dispatcher={dispatcher} update={update} finish={finish} />}
      {tab === 'cash' && <Cash jobs={cashJobs} total={cashTotal} onHandOver={handOver} />}
      {tab === 'month' && <Month jobs={month} label={data.monthLabel} dispatcher={dispatcher} />}
    </main>
  )
}

/* ---------- היום ---------- */
export function Today({ jobs, done, dispatcher, update, finish, readOnly = false }) {
  const due = jobs.reduce((a, j) => a + n0(j.cash_due), 0)
  const needRunner = dispatcher ? jobs.filter((j) => !j.runner_phone).length : 0
  return (
    <>
      <section className="cp-hero" aria-label="סיכום היום">
        <span>היום</span>
        <b>{jobs.length === 1 ? 'משלוח אחד פתוח' : jobs.length ? `${jobs.length} משלוחים פתוחים` : 'הכל נמסר'}</b>
        <small>
          {needRunner === 1 ? 'משלוח אחד מחכה שתשלח שליח. ' : needRunner ? `${needRunner} משלוחים מחכים שתשלח שליח. ` : ''}
          {due ? `לגבות מלקוחות ${ils(due)} במזומן.` : 'אין גבייה במזומן.'}
        </small>
      </section>
      {done.length > 0 && (
        <p className="cp-ok" role="status">
          <Icon name="check" /> {done.length === 1 ? `משלוח מס׳ ${done[0].id} נרשם כנמסר. תודה!` : `${done.length} משלוחים נרשמו כנמסרו היום. תודה!`}
        </p>
      )}
      {!jobs.length && (
        <div className="cp-card cp-msg">
          <Icon name="check" />
          <b>אין לך משלוחים פתוחים</b>
          <span>כשמשלוח חדש מאושר לך, הוא יופיע כאן וגם בוואטסאפ.</span>
        </div>
      )}
      {jobs.map((j) => (
        <JobCard key={j.id} j={j} dispatcher={dispatcher} readOnly={readOnly} onChange={(p) => update(j.id, p)} onFinish={(cash) => finish(j, cash)} />
      ))}
    </>
  )
}

function stageOf(j, dispatcher) {
  if (dispatcher && !j.runner_phone) return { tone: 'orange', text: 'צריך לשלוח שליח' }
  if (j.stage === 'picked') return { tone: 'purple', text: 'בדרך ללקוח' }
  return { tone: 'teal', text: dispatcher ? 'מחכה לאיסוף בבורסה' : 'מחכה לך בבורסה' }
}

function JobCard({ j, dispatcher, readOnly, onChange, onFinish }) {
  const [closing, setClosing] = useState(false)
  const [cash, setCash] = useState(n0(j.cash_due) ? String(n0(j.cash_due)) : '')
  const [note, setNote] = useState('')
  const [runner, setRunner] = useState({ name: '', phone: '' })
  const [err, setErr] = useState('')
  const [changing, setChanging] = useState(false)
  const st = stageOf(j, dispatcher)
  const picked = j.stage === 'picked'
  const needRunner = dispatcher && (!j.runner_phone || changing)
  const sendRunner = () => {
    if (!phoneOk(runner.phone)) return setErr('צריך מספר נייד מלא, 10 ספרות')
    setErr('')
    setChanging(false)
    onChange({ runner_name: runner.name.trim() || 'השליח', runner_phone: runner.phone.replace(/\D/g, '') })
  }
  const close = () => {
    if (n0(j.cash_due) > 0 && !(Number(cash) >= 0 && cash !== '')) return setErr('כמה מזומן נגבה? אם לא נגבה כלום, לכתוב 0')
    onFinish(n0(cash))
  }
  const cid = `job-${j.id}`
  return (
    <article className="cp-card cp-job" aria-labelledby={`${cid}-city`}>
      <div className="cp-job-top">
        <span className="cp-job-no">משלוח מס׳ {j.id}</span>
        <Pill tone={st.tone}>{st.text}</Pill>
      </div>
      <h2 className="cp-city" id={`${cid}-city`}>
        {j.city}
      </h2>
      <div className="cp-line">
        <span>
          <small>כתובת</small>
          {j.address}
        </span>
        <a className="cp-round" href={waze(j.address)} target="_blank" rel="noreferrer" aria-label={`ניווט ב-Waze אל ${j.address}`}>
          <Icon name="mapPin" /> Waze
        </a>
      </div>
      <div className="cp-line">
        <span>
          <small>לקוח</small>
          {j.customer_name}
        </span>
        <a className="cp-round" href={tel(j.customer_phone)} aria-label={`להתקשר אל ${j.customer_name}`}>
          <Icon name="phone" /> להתקשר
        </a>
      </div>
      {j.note && (
        <div className="cp-note">
          <small>הערה</small>
          {j.note}
        </div>
      )}
      <div className={`cp-cash ${n0(j.cash_due) ? 'is-due' : ''}`}>{n0(j.cash_due) ? `לגבות מהלקוח ${ils(n0(j.cash_due))} במזומן` : 'אין גבייה, הלקוח כבר שילם'}</div>

      {dispatcher && j.runner_phone && !changing && (
        <div className="cp-line">
          <span>
            <small>השליח שלך</small>
            {j.runner_name}, {j.runner_phone}
          </span>
          <button type="button" className="cp-round" onClick={() => setChanging(true)}>
            <Icon name="edit" /> להחליף
          </button>
        </div>
      )}

      {readOnly ? (
        <p className="cp-wa">
          <Icon name="send" />{' '}
          {j.collector === 'runner'
            ? j.runner_phone
              ? `השליח: ${j.runner_name || 'השליח'}, ${j.runner_phone}. הוא מסמן אצלו בוואטסאפ.`
              : 'שליח אחר אוסף. שלח לנו בוואטסאפ את הטלפון שלו.'
            : picked
              ? 'כשמסרת, לוחצים "מסרתי" בהודעה בוואטסאפ'
              : 'כשאספת, לוחצים "אספתי" בהודעה בוואטסאפ'}
        </p>
      ) : needRunner ? (
        <div className="cp-form">
          <b>{changing ? 'שליח אחר' : 'מי השליח?'}</b>
          <label htmlFor={`${cid}-rp`}>הטלפון של השליח</label>
          <input id={`${cid}-rp`} inputMode="tel" autoComplete="off" placeholder="05X-XXXXXXX" value={runner.phone} onChange={(e) => setRunner({ ...runner, phone: e.target.value })} aria-invalid={Boolean(err)} />
          <label htmlFor={`${cid}-rn`}>השם שלו (לא חובה)</label>
          <input id={`${cid}-rn`} value={runner.name} onChange={(e) => setRunner({ ...runner, name: e.target.value })} />
          {err && (
            <p className="cp-err" role="alert">
              {err}
            </p>
          )}
          <p className="cp-hint">השליח יקבל בוואטסאפ את הכתובת, הטלפון של הלקוח וכמה לגבות. הוא לא רואה מה יש בחבילה.</p>
          <button type="button" className="cp-big" onClick={sendRunner}>
            <Icon name="send" /> שליחה לשליח
          </button>
          {changing && (
            <button type="button" className="cp-link" onClick={() => setChanging(false)}>
              ביטול
            </button>
          )}
        </div>
      ) : !closing ? (
        <button type="button" className="cp-big" onClick={() => (picked ? setClosing(true) : onChange({ stage: 'picked', picked_at: new Date().toISOString() }))}>
          <Icon name={picked ? 'check' : 'truck'} /> {picked ? (dispatcher ? 'נמסר ללקוח' : 'מסרתי') : dispatcher ? 'השליח אסף' : 'אספתי'}
        </button>
      ) : (
        <div className="cp-form">
          {n0(j.cash_due) > 0 && (
            <>
              <label htmlFor={`${cid}-cash`}>כמה מזומן נגבה מהלקוח?</label>
              <input id={`${cid}-cash`} inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} aria-invalid={Boolean(err)} />
            </>
          )}
          <label htmlFor={`${cid}-photo`}>תמונה של המסירה (לא חובה)</label>
          <input id={`${cid}-photo`} type="file" accept="image/*" capture="environment" />
          <label htmlFor={`${cid}-note`}>הערה (לא חובה)</label>
          <textarea id={`${cid}-note`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          {err && (
            <p className="cp-err" role="alert">
              {err}
            </p>
          )}
          <button type="button" className="cp-big" onClick={close}>
            <Icon name="check" /> שליחה
          </button>
          <button type="button" className="cp-link" onClick={() => setClosing(false)}>
            חזרה
          </button>
        </div>
      )}
    </article>
  )
}

/* ---------- מזומן ---------- */
export function Cash({ jobs, total, onHandOver = null }) {
  const [asked, setAsked] = useState(false)
  const notHanded = jobs.filter((j) => !j.cash_handed_at)
  const handedTotal = jobs.filter((j) => j.cash_handed_at).reduce((a, j) => a + n0(j.cash_collected), 0)
  const toHand = total - handedTotal
  return (
    <>
      <section className="cp-hero" aria-label="מזומן שאצלך">
        <span>מזומן של אייס דיימונדס שאצלך</span>
        <b>{ils(total)}</b>
        <small>{handedTotal > 0 ? `מתוכו ${ils(handedTotal)} דיווחת שהעברת, ואליאב עוד לא אישר שקיבל.` : !total ? 'אין אצלך כסף שצריך להעביר.' : onHandOver ? 'כשאתה מעביר את הכסף לאליאב, לוחצים כאן למטה.' : 'כשהכסף מגיע לאליאב, הוא מסמן את זה אצלו והסכום יורד מכאן.'}</small>
        {onHandOver && notHanded.length > 0 &&
          (!asked ? (
            <button type="button" className="cp-hero-btn" onClick={() => setAsked(true)}>
              העברתי לאליאב {ils(toHand)}
            </button>
          ) : (
            <div className="cp-confirm" role="group" aria-label="אישור העברת כסף">
              <span>להעביר את כל {ils(toHand)} כ״הועבר לאליאב״?</span>
              <button
                type="button"
                className="cp-hero-btn"
                onClick={() => {
                  onHandOver()
                  setAsked(false)
                }}
              >
                כן, העברתי
              </button>
              <button type="button" className="cp-link cp-link--on" onClick={() => setAsked(false)}>
                עוד לא
              </button>
            </div>
          ))}
      </section>
      {jobs.map((j) => (
        <div key={j.id} className="cp-row">
          <span>
            <b>{j.city}</b>
            <small>
              מס׳ {j.id}, {shortDate(j.date)}, {j.customer_name}
            </small>
          </span>
          <span className="cp-row-end">
            <b>{ils(n0(j.cash_collected))}</b>
            <small className={j.cash_handed_at ? 'is-wait' : 'is-due'}>{j.cash_handed_at ? 'מחכה לאישור של אליאב' : 'אצלך'}</small>
          </span>
        </div>
      ))}
    </>
  )
}

/* ---------- החודש שלי ---------- */
function Month({ jobs, label, dispatcher }) {
  const total = jobs.reduce((a, j) => a + n0(j.price), 0)
  const days = useMemo(() => {
    const by = {}
    for (const j of jobs) (by[j.date] ||= []).push(j)
    return Object.entries(by).sort((a, b) => b[0].localeCompare(a[0]))
  }, [jobs])
  return (
    <>
      <section className="cp-hero" aria-label={`סיכום ${label}`}>
        <span>{label}</span>
        <b>{ils(total)}</b>
        <small>{jobs.length} משלוחים שנמסרו. זה הסכום לקבלה של סוף החודש, בלי מע״מ.</small>
      </section>
      {days.map(([date, list]) => (
        <section key={date} className="cp-day" aria-label={dayName(date)}>
          <h3>{dayName(date)}</h3>
          {list.map((j) => (
            <div key={j.id} className="cp-row">
              <span>
                <b>{j.city}</b>
                <small>
                  מס׳ {j.id}, {j.customer_name}, נמסר ב-{hhmm(j.delivered_at)}
                  {dispatcher && j.runner_name ? `, השליח: ${j.runner_name}` : ''}
                  {n0(j.cash_collected) ? `, נגבה ${ils(n0(j.cash_collected))}` : ''}
                </small>
              </span>
              <b>{ils(n0(j.price))}</b>
            </div>
          ))}
        </section>
      ))}
    </>
  )
}
