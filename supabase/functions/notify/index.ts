// Edge Function „notify“: plant Erinnerungen ein und leert den Postausgang (public.notifications).
// Zustellung per Web Push; wer kein Push-Abo hat, bekommt (falls eingerichtet) eine E-Mail über Resend.
// Aufruf per pg_cron alle 15 Minuten (Header x-sync-secret, geprüft über public.sync_secret_ok).
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { buildPushRequest, generateVapidKeys, type PushSubscriptionKeys, type VapidKeys } from './webpush.ts'

const APP_URL = 'https://tippoff.jonathansommerer.me'
const VAPID_SUBJECT = APP_URL // RFC 8292: mailto: oder https-URL des Betreibers
const PARALLEL = 6

interface Secrets {
  vapid_public: string | null
  vapid_private_jwk: string | null
  resend_api_key: string | null
  mail_from: string | null
}

interface Pending {
  id: number
  user_id: string
  title: string
  body: string
  url: string
  kind: string
  email: string | null
  email_fallback: boolean
  subscriptions: PushSubscriptionKeys[]
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0
  const worker = async () => {
    while (next < items.length) await fn(items[next++])
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const { data: allowed } = await db.rpc('sync_secret_ok', { secret: req.headers.get('x-sync-secret') ?? '' })
  if (allowed !== true) return json({ error: 'unauthorized' }, 401)

  try {
    // 1) Schlüssel laden, beim allerersten Lauf erzeugen (privater Teil landet nur im Vault)
    let { data: secrets, error: sErr } = await db.rpc('notify_secrets')
    if (sErr) throw sErr
    if (!(secrets as Secrets).vapid_private_jwk) {
      const keys = await generateVapidKeys()
      const stored = await db.rpc('store_vapid_keys', { p_public: keys.publicKey, p_private_jwk: JSON.stringify(keys.privateJwk) })
      if (stored.error) throw stored.error
      ;({ data: secrets, error: sErr } = await db.rpc('notify_secrets'))
      if (sErr) throw sErr
    }
    const sec = secrets as Secrets
    const vapid: VapidKeys = { publicKey: sec.vapid_public!, privateJwk: JSON.parse(sec.vapid_private_jwk!) }
    const canMail = Boolean(sec.resend_api_key && sec.mail_from)

    // 2) Erinnerungen einplanen (Donnerstag zur eingestellten Stunde, „Wettschluss in einer Stunde“)
    const thursday = await db.rpc('queue_thursday_reminders', { p_force: false })
    if (thursday.error) throw thursday.error
    const deadline = await db.rpc('queue_deadline_reminders')
    if (deadline.error) throw deadline.error

    // 3) Postausgang leeren
    const { data: batch, error: bErr } = await db.rpc('notification_batch', { p_limit: 100 })
    if (bErr) throw bErr
    const stats = { push: 0, email: 0, none: 0, retry: 0 }

    await pool((batch ?? []) as Pending[], PARALLEL, async (n) => {
      const message = { title: n.title, body: n.body, url: n.url, tag: n.kind }
      const errors: string[] = []
      let delivered = false

      for (const sub of n.subscriptions) {
        try {
          const { url, init } = await buildPushRequest(sub, message, vapid, VAPID_SUBJECT)
          const res = await fetch(url, init)
          if (res.ok) {
            delivered = true
            await db.rpc('push_subscription_used', { p_endpoint: sub.endpoint })
          } else if (res.status === 404 || res.status === 410) {
            await db.rpc('push_subscription_gone', { p_endpoint: sub.endpoint }) // Abo abgelaufen oder abbestellt
          } else {
            errors.push(`push ${res.status}: ${(await res.text()).slice(0, 120)}`)
          }
        } catch (e) {
          errors.push(`push: ${e instanceof Error ? e.message : String(e)}`)
        }
      }

      if (delivered) {
        await db.rpc('notification_done', { p_id: n.id, p_channel: 'push', p_error: errors.join(' | ') || null })
        stats.push++
        return
      }

      if (n.email_fallback && n.email && canMail) {
        const link = `${APP_URL}${n.url}`
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${sec.resend_api_key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: sec.mail_from,
            to: [n.email],
            subject: n.title,
            text: `${n.body}\n\n${link}\n\nDu bekommst diese Mail, weil du bei Tippoff mitmachst. Abschalten kannst du sie im Profil.`,
            html: `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#16120f">
              <p style="font-size:18px;font-weight:600;margin:0 0 8px">${escapeHtml(n.title)}</p>
              <p style="margin:0 0 20px">${escapeHtml(n.body)}</p>
              <p><a href="${link}" style="background:#16120f;color:#fff8f2;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">Tippoff öffnen</a></p>
              <p style="color:#988d85;font-size:12px;margin-top:28px">Du bekommst diese Mail, weil du bei Tippoff mitmachst. Abschalten kannst du sie im Profil.</p>
            </div>`,
          }),
        })
        if (res.ok) {
          await db.rpc('notification_done', { p_id: n.id, p_channel: 'email', p_error: errors.join(' | ') || null })
          stats.email++
          return
        }
        errors.push(`email ${res.status}: ${(await res.text()).slice(0, 120)}`)
      }

      if (errors.length) {
        await db.rpc('notification_done', { p_id: n.id, p_channel: 'retry', p_error: errors.join(' | ') })
        stats.retry++
      } else {
        // Kein Push-Abo und keine E-Mail möglich: als nicht zustellbar abhaken
        await db.rpc('notification_done', { p_id: n.id, p_channel: 'none', p_error: 'kein Push-Abo und kein E-Mail-Versand' })
        stats.none++
      }
    })

    return json({ ok: true, queued: { thursday: thursday.data, deadline: deadline.data }, sent: stats, mail: canMail })
  } catch (e) {
    const message = e instanceof Error ? e.message : ((e as { message?: string })?.message ?? JSON.stringify(e))
    console.error('notify fehlgeschlagen:', message)
    return json({ ok: false, error: message }, 500)
  }
})
