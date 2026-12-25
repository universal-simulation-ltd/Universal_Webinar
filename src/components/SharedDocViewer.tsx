import { FileText } from 'lucide-react'
import { trustedSharedDocUrl } from '@/lib/sharedDoc'
import { useT } from '@/i18n'

/**
 * Renders whatever the host put on the stage.
 *
 * PDFs go in an `<iframe>` and lean on the browser's own viewer rather than
 * bundling pdf.js. That is a deliberate trade: it costs nothing to ship, gives
 * every viewer the paging, zoom, search and text selection they already know,
 * and stays accessible. What it gives up is control — we can't drive the page
 * number, which is why host-led page sync isn't offered (see migration 0098).
 *
 * The fallback link matters more than it looks: iOS Safari and several
 * in-app browsers refuse to render a PDF in an iframe at all, and without it
 * those viewers would just see an empty box.
 */
export function SharedDocViewer({
  url,
  name,
  className = 'h-[420px]',
}: {
  url: string
  name: string
  className?: string
}) {
  const t = useT()
  // Checked here as well as by the callers: this component is the one that
  // puts the URL in an <iframe>, so it doesn't trust anyone else to have done it.
  const safeUrl = trustedSharedDocUrl(url)
  if (!safeUrl) {
    return (
      <div className={`grid place-items-center bg-slate-50 dark:bg-slate-950 px-6 text-center text-sm text-slate-500 dark:text-slate-400 ${className}`}>
        {t('room.doc_blocked')}
      </div>
    )
  }
  return <TrustedDocViewer url={safeUrl} name={name} className={className} />
}

function TrustedDocViewer({
  url,
  name,
  className,
}: {
  url: string
  name: string
  className: string
}) {
  const t = useT()
  const isPdf = /\.pdf(\?|$)/i.test(new URL(url).pathname)

  if (!isPdf) {
    return (
      <div className={`grid place-items-center overflow-auto bg-slate-50 dark:bg-slate-950 ${className}`}>
        <img src={url} alt={name} className="max-h-full max-w-full object-contain" />
      </div>
    )
  }

  return (
    <div className={`relative bg-slate-50 dark:bg-slate-950 ${className}`}>
      <iframe src={url} title={name} className="h-full w-full" />
      <noscript>
        <a href={url}>{name}</a>
      </noscript>
      <p className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gradient-to-t from-slate-50 dark:from-slate-950 to-transparent py-1 text-[11px] text-slate-500 dark:text-slate-400">
        <FileText className="h-3 w-3" />
        {t.rich('room.cant_see', { link: <a href={url} target="_blank" rel="noreferrer" className="pointer-events-auto underline underline-offset-2">{t('room.open_tab')}</a> })}
      </p>
    </div>
  )
}
