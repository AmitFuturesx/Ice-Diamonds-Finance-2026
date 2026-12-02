/* שליחויות > "השליחים": the office list of private couriers. Add one, copy a courier's personal link,
   issue a new link (the old one stops working at once), pause or resume. Nobody is deleted. */
import { useEffect, useState } from 'react'
import Icon from '../Icon'
import { Chips, Field, FormModal, Pill } from '../kit'
import { dbService } from '../../lib/supabase'

const showPhone = (p) => (/^05\d{8}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p)

export default function CourierAdmin({ close, notify }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [v, setV] = useState({ name: '', phone: '', kind: 'courier' })
  const [confirmLink, setConfirmLink] = useState(null)
  useEffect(() => {
    dbService.getCouriers().then((r) => (r.ok ? setList(r.couriers) : setErr(r.error)))
  }, [])
  const save = async (body, done) => {
    setErr('')
    const r = await dbService.saveCourier(body)
    if (!r.ok) return setErr(r.error || 'השמירה נכשלה')
    setList(r.couriers)
    if (done) notify?.(done, { tone: 'success' })
  }
  const add = () => {
    if (!v.name.trim()) return setErr('צריך שם')
    if (!/^05\d{8}$/.test(v.phone.replace(/\D/g, ''))) return setErr('צריך מספר נייד מלא, 10 ספרות')
    save({ op: 'add', name: v.name.trim(), phone: v.phone, kind: v.kind }, `${v.name.trim()} נוסף`).then(() => setV({ name: '', phone: '', kind: 'courier' }))
  }
  const copy = async (c) => {
    try {
      await navigator.clipboard.writeText(c.link)
      notify?.(`הקישור של ${c.name} הועתק`, { tone: 'success' })
    } catch {
      setErr('לא הצלחתי להעתיק, אפשר לסמן את הקישור ולהעתיק ידנית')
    }
  }

  return (
    <FormModal title="השליחים" sub="מי מקבל הצעות, ומה הקישור האישי של כל אחד" icon="users" close={close} onSubmit={add} submitLabel="הוספת שליח">
      <div className="ca-list" style={{ gridColumn: '1 / -1' }}>
        {list === null && !err && <p className="tbl-muted">טוען…</p>}
        {list?.length === 0 && <p className="tbl-muted">עוד אין שליחים. מוסיפים את אורן למטה.</p>}
        {list?.map((c) => (
          <div key={c.id} className={`ca-row ${c.active ? '' : 'is-off'}`}>
            <div className="ca-who">
              <b>{c.name}</b>
              <small>
                {c.kind === 'dispatcher' ? 'סדרן, שולח שליחים' : 'שליח קבוע'}, {showPhone(c.phone)}
              </small>
            </div>
            <Pill tone={c.active ? 'green' : 'grey'}>{c.active ? 'פעיל' : 'מושהה'}</Pill>
            <div className="ca-actions">
              {c.active && c.link && (
                <button type="button" className="btn btn--white btn--sm" onClick={() => copy(c)}>
                  <Icon name="copy" /> העתקת הקישור
                </button>
              )}
              {c.active && c.kind === 'courier' && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmLink(c)}>
                  <Icon name="refresh" /> קישור חדש
                </button>
              )}
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => save({ op: 'active', id: c.id, active: !c.active }, c.active ? `${c.name} הושהה, הקישור שלו נסגר` : `${c.name} פעיל שוב`)}>
                {c.active ? 'השהיה' : 'החזרה'}
              </button>
            </div>
            {confirmLink?.id === c.id && (
              <div className="ca-confirm" role="group" aria-label="אישור קישור חדש">
                <span>הקישור הנוכחי של {c.name} יפסיק לעבוד מיד, וצריך לשלוח לו את החדש. להמשיך?</span>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => {
                    setConfirmLink(null)
                    save({ op: 'link', id: c.id }, `נוצר קישור חדש ל${c.name}`)
                  }}
                >
                  כן, קישור חדש
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmLink(null)}>
                  ביטול
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <Field label="שם">
        <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="לדוגמה: אורן" />
      </Field>
      <Field label="נייד">
        <input inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} placeholder="05X-XXXXXXX" />
      </Field>
      <Field label="סוג" full>
        <Chips
          value={v.kind}
          onChange={(kind) => setV({ ...v, kind })}
          options={[
            { id: 'courier', label: 'שליח (אוסף ומוסר בעצמו)' },
            { id: 'dispatcher', label: 'סדרן (שולח שליחים)' }
          ]}
        />
      </Field>
      {err && (
        <p className="ca-err" role="alert" style={{ gridColumn: '1 / -1' }}>
          {err}
        </p>
      )}
    </FormModal>
  )
}
