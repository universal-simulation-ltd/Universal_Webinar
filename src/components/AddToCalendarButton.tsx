import { useState } from 'react'
import { CalendarPlus, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  buildGoogleCalendarUrl,
  buildIcsString,
  downloadIcs,
} from '@/lib/calendar'
import type { WebinarRow } from '@/lib/database.types'
import { cn } from '@/lib/utils'
import { useT } from '@/i18n'

interface Props {
  webinar: WebinarRow
  joinUrl: string
  className?: string
}

export function AddToCalendarButton({ webinar, joinUrl, className }: Props) {
  const t = useT()
  const [open, setOpen] = useState(false)

  function handleIcs() {
    setOpen(false)
    const ics = buildIcsString({ webinar, joinUrl })
    const filename = `${webinar.slug || 'webinar'}.ics`
    downloadIcs(ics, filename)
  }

  function handleGoogle() {
    setOpen(false)
    window.open(buildGoogleCalendarUrl({ webinar, joinUrl }), '_blank')
  }

  if (!webinar.scheduled_at) return null

  return (
    <div className={cn('relative inline-block', className)}>
      <Button
        type="button"
        variant="outline"
        className="w-full justify-start"
        onClick={() => setOpen((v) => !v)}
        icon={<CalendarPlus />}
      >
        {t('register.add_calendar')}
        <ChevronDown
          className={cn(
            'ml-auto h-3.5 w-3.5 transition-transform',
            open && 'rotate-180',
          )}
        />
      </Button>
      {open && (
        <>
          <button
            type="button"
            aria-label={t('common.close')}
            className="fixed inset-0 z-30 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div className="absolute left-0 right-0 z-40 mt-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shadow-md">
            <button
              type="button"
              onClick={handleGoogle}
              className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t('register.google_calendar')}
            </button>
            <button
              type="button"
              onClick={handleIcs}
              className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t('register.other_calendar')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
