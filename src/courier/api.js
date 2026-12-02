/* The courier's page talks only to /api/courier. It must load fast on a phone, so it does not pull in
   the finance system's data layer (Supabase client and all); only the local demo (no Supabase keys)
   loads that, lazily. */
const env = import.meta.env || {}
const live = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY && env.VITE_SUPABASE_URL !== 'YOUR_SUPABASE_URL')
const demo = () => import('../lib/supabase').then((m) => m.dbService)

export async function getCourierPage(token) {
  if (!live) return (await demo()).getCourierPage(token)
  try {
    const r = await fetch(`/api/courier?a=page&t=${encodeURIComponent(token)}`, { cache: 'no-store' })
    return r.ok ? await r.json() : null
  } catch {
    return null
  }
}

export async function getCourierPageMonth(token, year, month) {
  if (!live) return (await demo()).getCourierPageMonth(token, year, month)
  try {
    const r = await fetch(`/api/courier?a=page&t=${encodeURIComponent(token)}&m=${year}-${String(month).padStart(2, '0')}`, { cache: 'no-store' })
    return r.ok ? (await r.json()).month || [] : []
  } catch {
    return []
  }
}
