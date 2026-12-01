// Who has the app open right now (Supabase Realtime Presence). Nothing is saved in the database:
// each open app joins one shared channel and says "I'm here"; when the app closes (or the phone/iPad drops the
// connection, e.g. the tab is in the background for a while) Supabase removes her from the list by itself.
// Used by the Board Review invite list, so it only shows classmates who can answer the invite now.
import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '@/lib/supabase'

const CHANNEL = 'online-members'

// ---------- A tiny store: the set of user ids online, and who wants to hear when it changes ----------

let onlineIds: ReadonlySet<string> = new Set()
// Who is reading in the Study Room right now ("3 studying now"). A subset of onlineIds.
let studyingIds: ReadonlySet<string> = new Set()
// false until the first list arrives (and again if the connection drops), so nobody is shown "Offline" by mistake
let known = false
const listeners = new Set<() => void>()

function setOnline(next: ReadonlySet<string>, isKnown: boolean, studying: ReadonlySet<string> = studyingIds) {
  onlineIds = next
  studyingIds = studying
  known = isKnown
  listeners.forEach((listener) => listener())
}

// What this device says about her: online, and whether she is reading in the Study Room.
let announceStudying = false
let liveChannel: ReturnType<typeof supabase.channel> | null = null

function track() {
  void liveChannel?.track({ online_at: new Date().toISOString(), studying: announceStudying })
}

/** Says "I'm studying" (true) while the Study Room reader is open, so classmates see "N studying now". */
export function setStudying(on: boolean) {
  if (announceStudying === on) return
  announceStudying = on
  track()
}

/** The user ids of everyone reading in the Study Room right now (including her own). */
export function useStudyingIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => studyingIds)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The user ids of everyone with the app open right now (including her own). */
export function useOnlineIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => onlineIds)
}

/** True once we have the list of who's online (her own connection works). Until then, show nobody as offline. */
export function usePresenceKnown(): boolean {
  return useSyncExternalStore(subscribe, () => known)
}

/**
 * Join the "online" channel while she's signed in. Call once, in the app layout (always on screen).
 * Quiet if it fails: the invite list then just shows nobody online, and the code still works.
 */
export function useAnnouncePresence(userId: string | null) {
  useEffect(() => {
    if (!userId) return
    const channel = supabase.channel(CHANNEL, { config: { presence: { key: userId } } })
    channel
      .on('presence', { event: 'sync' }, () => {
        // presenceState() is keyed by the presence key we set above (her user id); one key per person,
        // even if she has the app open on two devices
        const state = channel.presenceState<{ studying?: boolean }>()
        const studying = new Set(Object.keys(state).filter((id) => state[id].some((meta) => meta.studying === true)))
        setOnline(new Set(Object.keys(state)), true, studying)
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          liveChannel = channel
          track()
        }
        // her own connection dropped: we no longer know who's online (don't call everyone offline)
        else setOnline(onlineIds, false)
      })
    return () => {
      if (liveChannel === channel) liveChannel = null
      void supabase.removeChannel(channel)
      setOnline(new Set(), false, new Set())
    }
  }, [userId])
}
