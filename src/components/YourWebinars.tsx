import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Chip, ValueChip } from '@unisim/sdk'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getWebinarByManageToken, rememberedManageTokens } from '@/lib/host'
import { hostAgainPath } from '@/lib/hostAgain'
import { formatWithZone, localTimezone } from '@/lib/time'
import type { WebinarRow } from '@/lib/database.types'
import { useT } from '@/i18n'

/**
 * The webinars this browser holds a manage link for. Without this the only way
 * back to one, or to hosting it again, was a bookmark. Nothing shows for
 * someone who has never hosted here, and one that has since been deleted (or
 * can't be read just now) is left out.
 */
export function YourWebinars() {
  const t = useT()
  const [webinars, setWebinars] = useState<WebinarRow[]>([])

  useEffect(() => {
    let active = true
    const held = rememberedManageTokens()
    if (held.length === 0) return
    void Promise.allSettled(
      held.map(({ slug, token }) => getWebinarByManageToken(slug, token)),
    ).then((results) => {
      if (!active) return
      setWebinars(
        results
          .flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      )
    })
    return () => {
      active = false
    }
  }, [])

  if (webinars.length === 0) return null

  return (
    <Card className="mt-6 text-left" data-testid="your-webinars">
      <CardHeader>
        <CardTitle>{t('home.your_webinars')}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="max-h-96 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
          {webinars.map((w) => {
            const over = w.status === 'ended' || !!w.archived_at
            const when = w.ended_at ?? w.started_at ?? w.scheduled_at
            return (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 flex-1 basis-40">
                  <Link
                    to={over ? `/host/w/${w.slug}/wrap` : `/host/w/${w.slug}`}
                    className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100 underline-offset-2 hover:underline"
                  >
                    {w.title}
                  </Link>
                  {when && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatWithZone(new Date(when), localTimezone())}
                    </p>
                  )}
                </div>
                {over ? (
                  <Button asChild size="sm" variant="outline">
                    <Link to={hostAgainPath(w.slug)}>{t('wrap.host_again')}</Link>
                  </Button>
                ) : w.status === 'live' ? (
                  <ValueChip size="sm" tone="crit">{t('home.live_now')}</ValueChip>
                ) : (
                  <Chip size="sm">{t('home.not_started')}</Chip>
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
