import { X } from 'lucide-react'
import { useT } from '@/i18n'

/**
 * Something the person just did failed. It sits over the foot of the page, so
 * it is seen from wherever they were, and the page underneath stays as it is:
 * swapping the whole page for an error would end a broadcast over one failed
 * save.
 */
export function ActionError({
  message,
  onDismiss,
}: {
  message: string | null
  onDismiss: () => void
}) {
  const t = useT()
  if (!message) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 md:bottom-4 flex justify-center px-4">
      <div
        role="alert"
        className="pointer-events-auto flex max-w-md items-start gap-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950 px-4 py-3 text-sm text-red-800 dark:text-red-200 shadow-lg"
      >
        <span className="min-w-0 break-words">{message}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('common.dismiss')}
          className="-mr-1 shrink-0 rounded p-0.5 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
