/* שליחויות > פעילים: private-courier deliveries (Oren, Robi) that are not finished yet.
   Read only for now; the manual actions (נאסף, נמסר, שיבוץ, ביטול) come with the courier service. */
import Icon from '../Icon'
import { Empty, Pill } from '../kit'
import { ils } from '../lib'

const who = (j) => j.courier_name || 'השליח'
export const STAGES = {
  offer: { label: 'ממתין לשליח', tone: 'grey', line: (j) => `נשלחה הצעה ל${who(j)}` },
  price: { label: 'ממתין לשליח', tone: 'grey', line: (j) => `${who(j)} לקח, מחכים למחיר` },
  approval: { label: 'ממתין לאישור מחיר', tone: 'orange', line: (j) => `${who(j)} ביקש ${ils(Number(j.price) || 0)}, מחכה לאליאב` },
  assigned: { label: 'שובץ', tone: 'teal', line: (j) => (j.collector === 'runner' || j.courier_kind === 'dispatcher' ? (j.runner_phone ? `${j.runner_name || 'השליח'} (של ${who(j)}) בדרך לחנות` : `מחכים ש${who(j)} ישלח טלפון של שליח`) : `${who(j)} בדרך לחנות`) },
  picked: { label: 'נאסף', tone: 'purple', line: (j) => `${j.runner_name || who(j)} בדרך ללקוח` },
  cash: { label: 'נמסר', tone: 'green', line: (j) => `מחכים ש${j.collector === 'runner' && j.runner_phone ? j.runner_name || 'השליח' : who(j)} יכתוב כמה מזומן גבה` }
}

/** "לפני 12 דקות", "לפני שעתיים" */
export function since(iso, now = Date.now()) {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'עכשיו'
  if (min < 60) return min === 1 ? 'לפני דקה' : `לפני ${min} דקות`
  const h = Math.floor(min / 60)
  if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`
  const d = Math.floor(h / 24)
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`
}

function StageCell({ j }) {
  const st = STAGES[j.stage] || { label: j.stage, tone: 'grey', line: () => '' }
  return (
    <span className="cj-stage">
      {j.stuck_reason ? <Pill tone="orange">לטיפול שלנו</Pill> : <Pill tone={st.tone}>{st.label}</Pill>}
      <small className={j.stuck_reason ? 'is-stuck' : ''}>
        {j.stuck_reason || `${st.line(j)}, ${since(j.stage_at)}`}
      </small>
    </span>
  )
}

const cash = (j) => (Number(j.cash_due) > 0 ? ils(Number(j.cash_due)) : <span className="tbl-muted">אין</span>)

export default function CourierActive({ jobs = [] }) {
  if (!jobs.length)
    return (
      <Empty icon="truck" title="אין משלוחים פעילים" text="כשדנה מסמנת הזמנה של שליח פרטי כ״מוכנה לאיסוף״, היא מופיעה כאן עד שהלקוח מקבל אותה." />
    )
  return (
    <>
      <div className="tbl-wrap rv" style={{ '--i': 1 }}>
        <div className="tbl" style={{ '--cols': '4.5rem minmax(11rem, 1.3fr) 6rem 6.5rem 7rem minmax(15rem, 2fr)', '--min': '52rem' }}>
          <div className="tbl-row tbl-head">
            <span>מס׳</span>
            <span>לקוח</span>
            <span>שליח</span>
            <span>מחיר</span>
            <span>גבייה במזומן</span>
            <span>שלב</span>
          </div>
          <div className="tbl-body">
            {jobs.map((j, i) => (
              <div key={j.id} className={`tbl-row rv ${j.stuck_reason ? 'cj-row-stuck' : ''}`} style={{ '--i': i + 2 }}>
                <span className="tbl-num tbl-muted">{j.id}</span>
                <span className="cj-who">
                  <b>{j.customer_name || 'לקוח'}</b>
                  <small>{j.city}</small>
                </span>
                <span className="cj-who">
                  {j.courier_name || <span className="tbl-muted">עוד לא</span>}
                  {j.runner_name ? <small>שלח את {j.runner_name}</small> : null}
                </span>
                <span className="tbl-num">{j.price != null ? ils(Number(j.price)) : <span className="tbl-muted">עוד אין</span>}</span>
                <span className="tbl-num">{cash(j)}</span>
                <StageCell j={j} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <ul className="mlist">
        {jobs.map((j) => (
          <li key={j.id} className={j.stuck_reason ? 'cj-row-stuck' : ''}>
            <div className="mlist-top">
              <span className="avatar avatar--initials ice-av-truck">
                <Icon name="truck" />
              </span>
              <div className="mlist-main">
                <b>
                  {j.customer_name || 'לקוח'}, {j.city}
                </b>
                <span>
                  מס׳ {j.id}, {j.courier_name || 'עוד אין שליח'}
                  {Number(j.cash_due) > 0 ? `, לגבות ${ils(Number(j.cash_due))}` : ''}
                </span>
              </div>
              <b className="mlist-amt">{j.price != null ? ils(Number(j.price)) : ''}</b>
            </div>
            <StageCell j={j} />
          </li>
        ))}
      </ul>
    </>
  )
}
