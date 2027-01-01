import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getChatByToken } from '@/lib/db'
import { buildChatCsv, chatCsvFilename, downloadCsv } from '@/lib/csv'
import { useT } from '@/i18n'

type Note = 'empty' | 'unavailable' | 'failed'

/**
 * The host's "Download the chat". It reads the chat when pressed, so during a
 * webinar the file holds what has been said up to that moment. An empty chat,
 * a database that doesn't offer the read yet, and a failed read each say so
 * under the button; nothing is downloaded in those cases.
 */
export function ChatDownload({
  slug,
  token,
  size,
  className,
}: {
  slug: string
  token: string
  size?: 'sm'
  className?: string
}) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<Note | null>(null)

  async function download() {
    setBusy(true)
    setNote(null)
    try {
      const chat = await getChatByToken(slug, token)
      if (chat === null) setNote('unavailable')
      else if (chat.length === 0) setNote('empty')
      else downloadCsv(buildChatCsv(chat), chatCsvFilename({ slug }))
    } catch {
      setNote('failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={className}>
      <Button variant="outline" size={size} className="w-full" disabled={busy} onClick={download}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {t('wrap.chat')}
      </Button>
      {note && (
        <p
          role={note === 'empty' ? 'status' : 'alert'}
          className={
            note === 'empty'
              ? 'mt-1.5 text-xs text-slate-500 dark:text-slate-400'
              : 'mt-1.5 text-xs text-red-700 dark:text-red-400'
          }
        >
          {note === 'empty'
            ? t('chat.download_empty')
            : note === 'unavailable'
              ? t('chat.download_unavailable')
              : t('chat.download_failed')}
        </p>
      )}
    </div>
  )
}
