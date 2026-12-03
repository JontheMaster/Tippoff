import { useEffect, useState } from 'react'

/** Kurze Rückmeldung unten am Bildschirm, verschwindet nach ein paar Sekunden von selbst. */
export function useToast(ms = 3200) {
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), ms)
    return () => clearTimeout(t)
  }, [toast, ms])
  return [toast, setToast] as const
}
