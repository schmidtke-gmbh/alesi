import { getStore } from '@netlify/blobs'

const thanks = '/schlaftagebuch-danke'
const pdf = '/schlaf/downloads/Dr-Andre-Alesi-schlaftagebuch.pdf'
// Netlify liefert statische Dateien unabhängig von der Großschreibung aus.
// Die Edge-Routen müssen dieselben Schreibweisen abdecken.
const route = path => '^' + path.toLowerCase().replaceAll('.', '[.]')
  .replace(/[a-z]/g, c => '[' + c + c.toUpperCase() + ']') + '/*$'
export const config = { pattern: [thanks, thanks + '.html', pdf].map(route) }

const cookie = '__Host-alesi-tagebuch'
const lifetime = 3600
const headers = {
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer'
}
const sources = ['direkt','manychat','instagram','facebook','youtube','newsletter','podcast','website']
const encoder = new TextEncoder()
const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('')

// Ein gemeinsamer Zufallsschlüssel, keine personenbezogenen Daten oder Anmeldungen in Blobs.
async function loadKey(store) {
  const name = 'hmac-v1'
  let secret = await store.get(name)
  if (secret == null) {
    const candidate = hex(crypto.getRandomValues(new Uint8Array(32)))
    const { modified } = await store.set(name, candidate, { onlyIfNew: true })
    secret = modified ? candidate : await store.get(name)
  }
  if (!/^[0-9a-f]{64}$/.test(secret)) throw new Error('Zugriffsschlüssel fehlt')
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign','verify'])
}

function failure(status, message) {
  return new Response(`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Schlaftagebuch</title><body style="font:18px/1.6 system-ui;background:#081a2e;color:white;max-width:28em;margin:15vh auto;padding:24px"><p>${message}</p><a style="color:#f2c6a2" href="/schlaftagebuch#anfrage">Zurück zum Formular</a></body></html>`, {
    status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' }
  })
}

function valid(data) {
  const first = data.get('vorname') || ''
  const email = data.get('email') || ''
  const allowed = ['form-name','vorname','email','newsletter_wunsch','einwilligung_version','quelle','bot-field']
  return [...data.keys()].every(k => allowed.includes(k) && data.getAll(k).length === 1)
    && data.get('form-name') === 'alesi-schlaftagebuch' && !data.get('bot-field')
    && first.trim().length > 0 && first.length <= 70 && !/[\r\n]/.test(first)
    && email.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)
    && data.get('newsletter_wunsch') === 'ja'
    && data.get('einwilligung_version') === 'schlaftagebuch-2026-12-16-v1'
    && sources.includes(data.get('quelle'))
}

export function createGate(openStore) {
  let key
  const getKey = async () => (key ??= await loadKey(openStore()))
  return async function gate(request, context) {
    const url = new URL(request.url)
    const now = Math.floor(Date.now() / 1000)
    const message = expiry => encoder.encode(`schlaftagebuch|${url.origin}|${expiry}`)
    const redirect = (location, more) => new Response(null, {
      status: 303, headers: { ...headers, Location: location, ...more }
    })
    try {
      if (request.method === 'POST' && url.pathname === thanks) {
        const origin = request.headers.get('origin')
        if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site')
          return failure(403, 'Bitte öffne das Anmeldeformular auf unserer Website.')
        const type = request.headers.get('content-type')?.split(';')[0]
        if (type !== 'application/x-www-form-urlencoded' || Number(request.headers.get('content-length')) > 4096)
          return failure(400, 'Bitte nutze das Anmeldeformular.')
        const body = await request.text()
        if (body.length > 4096 || !valid(new URLSearchParams(body)))
          return failure(400, 'Bitte gib deinen Vornamen und eine gültige E-Mail-Adresse ein und bestätige die Newsletter-Anmeldung.')

        const expiry = now + lifetime
        const signature = hex(await crypto.subtle.sign('HMAC', await getKey(), message(expiry)))
        // Netlify Forms erhält den unveränderten Formularinhalt genau einmal.
        const result = await context.next(new Request(request, { body }))
        const location = result.headers.get('location')
        const dest = location && new URL(location, url)
        const okRedirect = [302,303].includes(result.status) && dest && dest.origin === url.origin
          && [thanks, thanks + '/', thanks + '.html'].includes(dest.pathname)
        if (!result.ok && !okRedirect) return result
        return redirect(thanks, {
          'Set-Cookie': `${cookie}=${expiry}.${signature}; Path=/; Max-Age=${lifetime}; HttpOnly; Secure; SameSite=Lax`
        })
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, {status:405, headers})
      const token = context.cookies.get(cookie) || ''
      const match = /^(\d{10})\.([0-9a-f]{64})$/.exec(token)
      if (!match || +match[1] <= now || +match[1] > now + lifetime) return redirect('/schlaftagebuch')
      const signature = Uint8Array.from(match[2].match(/../g), pair => parseInt(pair,16))
      if (!await crypto.subtle.verify('HMAC', await getKey(), signature, message(match[1])))
        return redirect('/schlaftagebuch')
      const response = await context.next()
      const h = new Headers(response.headers)
      for (const [k,v] of Object.entries(headers)) h.set(k,v)
      return new Response(response.body, {status:response.status, headers:h})
    } catch {
      return failure(503, 'Das Schlaftagebuch ist gerade nicht verfügbar. Bitte versuche es in ein paar Minuten erneut.')
    }
  }
}

export default createGate(() => getStore({ name: 'alesi-schlaftagebuch', consistency: 'strong' }))
