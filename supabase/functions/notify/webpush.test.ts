// Tests für die Web-Push-Verschlüsselung. Ausführen in web/: npm test
import {
  b64urlDecode,
  b64urlEncode,
  buildPushRequest,
  decryptPayload,
  encryptPayload,
  generateVapidKeys,
  vapidJwt,
} from './webpush.ts'

const enc = new TextEncoder()
const dec = new TextDecoder()

async function browserSubscription() {
  // So sieht ein Abo aus Sicht des Browsers aus: eigenes ECDH-Schlüsselpaar + 16 Byte auth
  const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  return { ua, auth, keys: { endpoint: 'https://push.example.net/send/abc', p256dh: b64urlEncode(raw), auth: b64urlEncode(auth) } }
}

describe('base64url', () => {
  it('kodiert ohne Füllzeichen und wieder zurück', () => {
    const bytes = new Uint8Array([251, 255, 0, 1, 2, 3, 4])
    const text = b64urlEncode(bytes)
    expect(text).not.toMatch(/[+/=]/)
    expect([...b64urlDecode(text)]).toEqual([...bytes])
  })
})

describe('encryptPayload (RFC 8291)', () => {
  it('lässt sich mit dem Schlüssel des Browsers wieder entschlüsseln', async () => {
    const { ua, auth, keys } = await browserSubscription()
    const message = JSON.stringify({ title: 'Tippoff', body: 'Noch 2 von 3 Spielen offen – jetzt tippen! 🏀' })
    const body = await encryptPayload(enc.encode(message), keys)
    expect(body[20]).toBe(65) // Länge des Server-Schlüssels im Header
    expect(new DataView(body.buffer).getUint32(16)).toBe(4096) // Datensatzgröße
    const plain = await decryptPayload(body, ua, auth)
    expect(dec.decode(plain)).toBe(message)
  })

  it('trifft den offiziellen Testvektor aus RFC 8291, Anhang A, byte-genau', async () => {
    const asPublic = b64urlDecode('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8')
    const jwk = {
      kty: 'EC',
      crv: 'P-256',
      x: b64urlEncode(asPublic.slice(1, 33)),
      y: b64urlEncode(asPublic.slice(33, 65)),
      d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
      ext: true,
    }
    const privateKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
    const publicKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, true, [])
    const body = await encryptPayload(
      enc.encode('When I grow up, I want to be a watermelon'),
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      { salt: b64urlDecode('DGv6ra1nlYgDCS1FRnbzlw'), serverKeys: { privateKey, publicKey } },
    )
    expect(b64urlEncode(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    )
  })

  it('erzeugt bei jedem Aufruf einen anderen Geheimtext', async () => {
    const { keys } = await browserSubscription()
    const a = await encryptPayload(enc.encode('x'), keys)
    const b = await encryptPayload(enc.encode('x'), keys)
    expect(b64urlEncode(a)).not.toBe(b64urlEncode(b))
  })
})

describe('VAPID (RFC 8292)', () => {
  it('signiert ein gültiges ES256-JWT für den Push-Dienst', async () => {
    const vapid = await generateVapidKeys()
    expect(b64urlDecode(vapid.publicKey)).toHaveLength(65)
    const now = Date.parse('2026-12-03T17:00:00Z')
    const jwt = await vapidJwt('https://web.push.apple.com/QGuQyavXut', vapid.privateJwk, 'mailto:test@example.invalid', now)
    const [h, c, s] = jwt.split('.')
    expect(JSON.parse(dec.decode(b64urlDecode(h)))).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(JSON.parse(dec.decode(b64urlDecode(c)))).toEqual({
      aud: 'https://web.push.apple.com',
      exp: Math.floor(now / 1000) + 12 * 3600,
      sub: 'mailto:test@example.invalid',
    })
    const pub = await crypto.subtle.importKey('raw', b64urlDecode(vapid.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64urlDecode(s), enc.encode(`${h}.${c}`))
    expect(ok).toBe(true)
  })

  it('baut die komplette Anfrage an den Push-Dienst', async () => {
    const vapid = await generateVapidKeys()
    const { keys } = await browserSubscription()
    const req = await buildPushRequest(keys, { title: 'T', body: 'B', url: '/' }, vapid, 'mailto:x@example.invalid')
    expect(req.url).toBe(keys.endpoint)
    expect(req.init.headers['Content-Encoding']).toBe('aes128gcm')
    expect(req.init.headers.Authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/)
  })
})
