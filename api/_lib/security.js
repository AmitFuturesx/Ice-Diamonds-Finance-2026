/* Suspicious access log: every refused request is written to the Vercel function log as one JSON line
   ("security_denied"), so a burst of attempts is easy to find (Vercel > Logs, search "security_denied").
   Never logs tokens, passwords, bodies or full IPs. Files under api/_lib are not routes. */

const maskIp = (ip) => {
  const first = String(ip || '').split(',')[0].trim()
  if (!first) return ''
  if (first.includes(':')) return first.split(':').slice(0, 3).join(':') + ':*' // IPv6: keep the network part
  return first.replace(/\.\d+$/, '.*') // IPv4: drop the last number
}

export function logDenied(request, reason) {
  try {
    const url = new URL(request.url)
    console.warn(
      JSON.stringify({
        event: 'security_denied',
        reason,
        method: request.method,
        path: url.pathname,
        action: url.searchParams.get('a') || undefined,
        ip: maskIp(request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip')),
        country: request.headers.get('x-vercel-ip-country') || undefined,
        ua: (request.headers.get('user-agent') || '').slice(0, 80),
        at: new Date().toISOString()
      })
    )
  } catch {
    // logging must never break the response
  }
}
