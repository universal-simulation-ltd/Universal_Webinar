import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { GrowingTextarea, useRevealOnOpen } from '@unisim/sdk'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { detailsPatch, type DetailsProblem } from '@/lib/detailsPatch'
import { localTimezone, toLocalInput, tzAbbrev } from '@/lib/time'
import type { WebinarRow, WebinarUpdate } from '@/lib/database.types'
import { useT } from '@/i18n'
import type { MessageKey } from '@/i18n/runtime.ts'

const PROBLEM: Record<DetailsProblem, MessageKey> = {
  title: 'manage.need_title',
  past: 'manage.need_future',
}

/**
 * The webinar's title, description and time, changed after it was created.
 * Saved in one go, not as you type: a new time is something registrants have
 * to hear about, so it shouldn't change half way through picking a date.
 */
export function DetailsEditor({
  webinar,
  saving,
  onSave,
  onClose,
}: {
  webinar: WebinarRow
  saving: boolean
  onSave: (update: WebinarUpdate) => Promise<void>
  onClose: () => void
}) {
  const t = useT()
  const ref = useRevealOnOpen()
  const [title, setTitle] = useState(webinar.title)
  const [description, setDescription] = useState(webinar.description ?? '')
  const [when, setWhen] = useState(() => toLocalInput(webinar.scheduled_at))
  const [problem, setProblem] = useState<DetailsProblem | null>(null)
  // Once it has gone live the start time is a fact, not a plan.
  const canReschedule = webinar.status === 'scheduled'

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const result = detailsPatch(
      webinar,
      { title, description, when: canReschedule ? when : toLocalInput(webinar.scheduled_at) },
      Date.now(),
    )
    setProblem(result.problem)
    if (result.problem) return
    if (Object.keys(result.patch).length === 0) {
      onClose()
      return
    }
    await onSave(result.patch)
  }

  return (
    <div ref={ref} className="mb-6">
      <Card>
        <CardContent className="p-5">
          <form className="space-y-4" onSubmit={submit} data-testid="details-editor">
            <div className="space-y-1.5">
              <Label htmlFor="details-title">{t('form.title')}</Label>
              <Input
                id="details-title"
                value={title}
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
                disabled={saving}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="details-description">{t('form.description')}</Label>
              <GrowingTextarea
                id="details-description"
                value={description}
                rows={2}
                maxLength={5000}
                onChange={(e) => setDescription(e.target.value)}
                disabled={saving}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-base text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:opacity-50"
              />
            </div>
            {canReschedule && (
              <div className="space-y-1.5">
                <Label htmlFor="details-when">
                  {t('form.scheduled_zone', { zone: tzAbbrev(localTimezone(), when ? new Date(when) : undefined) })}
                </Label>
                <Input
                  id="details-when"
                  type="datetime-local"
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                  disabled={saving}
                  className="sm:w-64"
                />
              </div>
            )}
            {problem && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                {t(PROBLEM[problem])}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('common.save')}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onClose}>
                {t('common.cancel')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
