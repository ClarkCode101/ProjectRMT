import { supabase } from './supabase'

/**
 * Phone notifications (Web Push): the admin's "New access request" (migration 0040), and for every member a
 * What's new the admin chose to send (migration 0050).
 *
 * Each device is turned on separately: it gives us an address (a "subscription"), we save it, and the Edge
 * Function notify-admin sends to it. The service worker (public/push-sw.js) shows the notification, even when
 * the app is closed.
 */

/**
 * The app's public push key. Public by design (every browser that subscribes gets it). Its private half is
 * only in the Edge Function's secrets. Made with: npx web-push generate-vapid-keys
 */
export const VAPID_PUBLIC_KEY = 'BJavw2GSfpxWLBgUtLxK-9dyMd9GUfQZQCCmGFqBH7pOgJeAnuAIYr1T2MtKKQr56LEZqIQ7Ltmu3esXLpVpo0c'

/**
 * What this device can do:
 * - ready:         can turn notifications on
 * - needs-install: iPhone / iPad in Safari: notifications only work from the Home Screen icon
 * - unsupported:   this browser has no Web Push
 */
export type PushSupport = 'ready' | 'needs-install' | 'unsupported'

export function pickPushSupport(device: { hasPush: boolean; ios: boolean; standalone: boolean }): PushSupport {
  // On iPhone the push parts only exist inside the installed app, so check this first.
  if (device.ios && !device.standalone) return 'needs-install'
  return device.hasPush ? 'ready' : 'unsupported'
}

/** The key as bytes. It's written in "base64url" (- and _ instead of + and /, no = at the end). */
export function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = (text + '='.repeat((4 - (text.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

function hasPushApi(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

/** The phone's subscription, or null. Waits for the service worker, so only call it when hasPushApi(). */
async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.ready
  return registration.pushManager.getSubscription()
}

/**
 * - on:      this phone gets notifications
 * - off:     not turned on (or the server forgot this phone)
 * - blocked: she said "Don't Allow"; only the phone's Settings can change that
 */
export type PushState = 'on' | 'off' | 'blocked'

export async function loadPushState(): Promise<PushState> {
  if (!hasPushApi()) return 'off'
  if (Notification.permission === 'denied') return 'blocked'
  const subscription = await currentSubscription()
  if (!subscription || Notification.permission !== 'granted') return 'off'
  const { data, error } = await supabase.rpc('has_push_subscription', { p_endpoint: subscription.endpoint })
  if (error) throw error
  return data ? 'on' : 'off'
}

/** Asks the phone for permission (must run right after a tap), then saves this phone. */
export async function turnOnPush(): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission === 'denied') return 'blocked'
  if (permission !== 'granted') return 'off'

  const registration = await navigator.serviceWorker.ready
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY) }))

  const keys = subscription.toJSON().keys ?? {}
  if (!keys.p256dh || !keys.auth) throw new Error('The phone gave no keys')
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: subscription.endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
  })
  if (error) throw error
  return 'on'
}

/** Stops notifications on this phone (here and on the server). */
export async function turnOffPush() {
  const subscription = await currentSubscription()
  if (!subscription) return
  const { error } = await supabase.rpc('delete_push_subscription', { p_endpoint: subscription.endpoint })
  if (error) throw error
  await subscription.unsubscribe()
}

/** Sends a test notification to this phone. It arrives in a few seconds. */
export async function sendTestPush() {
  const subscription = await currentSubscription()
  if (!subscription) throw new Error('Not turned on')
  const { error } = await supabase.rpc('send_test_push', { p_endpoint: subscription.endpoint })
  if (error) throw error
}

export function canUsePush(): boolean {
  return hasPushApi()
}

/** True until she answers the phone's own question (Allow / Don't Allow) on this device. */
export function pushNotAskedYet(): boolean {
  return hasPushApi() && Notification.permission === 'default'
}

// ---------- The admin sends a What's new (migration 0050) ----------

export type NewsPushStatus = { devices: number; sent: Map<string, { at: string; devices: number }> }

/** How many devices have notifications on, and which What's new entries were already sent. Admin only. */
export async function loadNewsPushStatus(): Promise<NewsPushStatus> {
  const { data, error } = await supabase.rpc('news_push_status')
  if (error) throw error
  const raw = data as { devices: number; sent: { id: string; at: string; devices: number }[] }
  return { devices: raw.devices, sent: new Map(raw.sent.map((s) => [s.id, { at: s.at, devices: s.devices }])) }
}

/** Sends one What's new to every member's device (once per entry). Returns how many devices it goes to. */
export async function sendNewsPush(news: { id: string; title: string; body: string; url: string }): Promise<number> {
  const { data, error } = await supabase.rpc('queue_news_push', { p_news_id: news.id, p_title: news.title, p_body: news.body, p_url: news.url })
  if (error) throw error
  return data as number
}

/** Sends the same notification to the admin's own devices only (migration 0051). Can be repeated; members get nothing. */
export async function sendNewsPreview(news: { title: string; body: string; url: string }) {
  const { error } = await supabase.rpc('send_news_preview', { p_title: news.title, p_body: news.body, p_url: news.url })
  if (error) throw error
}
