import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { deleteStudyCard, studyCardsOptions } from './api'

/** Asking, deleting, and the error, for one card. `onDeleted` runs after it's gone and the list is fresh. */
export function useDeleteCard(onDeleted?: () => void) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return {
    asking,
    busy,
    error,
    ask: () => {
      setError(null)
      setAsking(true)
    },
    cancel: () => setAsking(false),
    remove: async (id: string) => {
      setBusy(true)
      setError(null)
      try {
        await deleteStudyCard(id)
        await queryClient.invalidateQueries({ queryKey: studyCardsOptions.queryKey })
        setBusy(false)
        setAsking(false)
        onDeleted?.()
      } catch {
        setError('Couldn’t delete it. Check your internet connection, then try again.')
        setBusy(false)
      }
    },
  }
}
