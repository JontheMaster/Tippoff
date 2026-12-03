// „Als App installieren“: Android/Chrome/Edge melden sich mit `beforeinstallprompt`,
// auf dem iPhone geht es nur von Hand über Teilen → „Zum Home-Bildschirm“.
import { useSyncExternalStore } from 'react'
import { isIos, isStandalone } from './push'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

// Schon beim Laden des Moduls lauschen, das Ereignis kommt oft vor dem ersten Rendern.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // eigener Hinweis statt der Chrome-Leiste
    deferred = e as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    emit()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** true, sobald der Browser einen eigenen Installieren-Dialog anbietet (Android, Chrome, Edge). */
export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(subscribe, () => deferred !== null)
}

/** Zeigt den Installieren-Dialog des Browsers. Gibt true zurück, wenn installiert wurde. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const event = deferred
  deferred = null
  emit()
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome === 'accepted'
}

export type InstallPlatform = 'ios' | 'android' | 'desktop'

export function installPlatform(): InstallPlatform {
  if (isIos()) return 'ios'
  if (/Android/i.test(navigator.userAgent)) return 'android'
  return 'desktop'
}

/** Läuft die App schon als installierte App (bzw. wurde gerade installiert)? */
export function runsInstalled(): boolean {
  return installed || isStandalone()
}

// Hinweis-Banner: einmal weggeklickt, bleibt es auf diesem Gerät weg.
const DISMISS_KEY = 'tippoff.install-hint-dismissed'

export function installHintDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissInstallHint() {
  try {
    localStorage.setItem(DISMISS_KEY, '1')
  } catch {
    // privater Modus o. Ä.: dann eben nur für diese Sitzung
  }
}
