import { sendNotification, setVapidDetails } from 'web-push'
import { pool } from './db.js'

const MAX_ENDPOINT_LENGTH = 2048
const allowedPushHost = (hostname) =>
  hostname === 'fcm.googleapis.com'
  || hostname === 'web.push.apple.com'
  || hostname === 'push.services.mozilla.com'
  || hostname.endsWith('.push.services.mozilla.com')
  || hostname.endsWith('.push.apple.com')
  || /^wns\d+(-[a-z0-9]+)*\.notify\.windows\.com$/.test(hostname)

let configuredKeys = ''

function ensureVapidDetails() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim()
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim()
  if (!publicKey || !privateKey) return null
  const keyPair = publicKey + ':' + privateKey
  if (configuredKeys !== keyPair) {
    setVapidDetails(
      process.env.VAPID_SUBJECT || 'https://manakirana.vercel.app/contact/',
      publicKey,
      privateKey,
    )
    configuredKeys = keyPair
  }
  return publicKey
}

function validEndpoint(value) {
  if (typeof value !== 'string' || value.length > MAX_ENDPOINT_LENGTH) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:'
      && !url.username
      && !url.password
      && !url.port
      && allowedPushHost(url.hostname.toLowerCase())
  } catch {
    return false
  }
}

export function getPushPublicKey() {
  try {
    const publicKey = ensureVapidDetails()
    return publicKey ? { enabled: true, publicKey } : { enabled: false, publicKey: '' }
  } catch (error) {
    console.warn('Web Push signing keys are invalid.', { code: String(error?.code || 'invalid_configuration') })
    return { enabled: false, publicKey: '' }
  }
}

export function isValidPushSubscription(subscription) {
  if (!subscription || typeof subscription !== 'object' || Array.isArray(subscription)) return false
  if (!validEndpoint(subscription.endpoint)) return false
  const keys = subscription.keys
  return Boolean(
    keys
    && typeof keys.p256dh === 'string'
    && typeof keys.auth === 'string'
    && /^[A-Za-z0-9_+\/=.-]{8,256}$/.test(keys.p256dh)
    && /^[A-Za-z0-9_+\/=.-]{8,256}$/.test(keys.auth)
    && JSON.stringify(subscription).length <= 8192,
  )
}

export async function savePushSubscription(profileId, subscription) {
  await pool.query(
    `INSERT INTO push_subscriptions(profile_id,endpoint,subscription)
     VALUES($1,$2,$3::jsonb)
     ON CONFLICT(profile_id,endpoint) DO UPDATE SET
       subscription=EXCLUDED.subscription,
       updated_at=now()`,
    [profileId, subscription.endpoint, JSON.stringify(subscription)],
  )
}

export async function removePushSubscription(profileId, endpoint) {
  if (!validEndpoint(endpoint)) return
  await pool.query(
    'DELETE FROM push_subscriptions WHERE profile_id=$1 AND endpoint=$2',
    [profileId, endpoint],
  )
}

export async function sendPushNotification(profileIds, notification) {
  try {
    if (!ensureVapidDetails()) return
  } catch (error) {
    console.warn('Web Push signing keys are invalid.', { code: String(error?.code || 'invalid_configuration') })
    return
  }
  const uniqueProfileIds = [...new Set((profileIds || []).filter((id) => typeof id === 'string'))]
  if (!uniqueProfileIds.length) return

  try {
    const { rows } = await pool.query(
      'SELECT id,subscription FROM push_subscriptions WHERE profile_id=ANY($1::uuid[])',
      [uniqueProfileIds],
    )
    const payload = JSON.stringify({
      title: String(notification.title || 'Mana Kirana order update').slice(0, 80),
      body: String(notification.body || 'Open Mana Kirana to view your order update.').slice(0, 200),
      url: ['/shopkeeper', '/orders'].includes(notification.url) ? notification.url : '/',
      tag: String(notification.tag || 'mana-kirana-order-update').slice(0, 120),
    })
    await Promise.allSettled(rows.map(async (row) => {
      try {
        await sendNotification(row.subscription, payload, { TTL: 86400, urgency: 'high', timeout: 8000 })
      } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          await pool.query('DELETE FROM push_subscriptions WHERE id=$1', [row.id]).catch(() => {})
        } else {
          console.warn('Web Push delivery failed.', { statusCode: Number(error?.statusCode) || 0 })
        }
      }
    }))
  } catch (error) {
    // A push failure must never cancel a committed order or status update.
    console.warn('Web Push could not read subscriptions.', { code: String(error?.code || 'unknown') })
  }
}

export async function sendPushToShopkeepers(notification) {
  try {
    if (!ensureVapidDetails()) return
    const { rows } = await pool.query("SELECT id FROM profiles WHERE role='shopkeeper'")
    await sendPushNotification(rows.map((profile) => profile.id), notification)
  } catch (error) {
    console.warn('Web Push could not find shopkeeper accounts.', { code: String(error?.code || 'unknown') })
  }
}
