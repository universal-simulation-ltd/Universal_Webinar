import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useRevealOnOpen } from '@unisim/sdk'
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CloudUpload,
  Download,
  Loader2,
  Repeat,
  TrendingUp,
  Video,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ActionError } from '@/components/ActionError'
import { ReplayPanel } from '@/components/ReplayPanel'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  archiveWebinarByToken,
  getChatByToken,
  getWebinarAttendanceByToken,
  getWebinarStatsByToken,
  listRegistrationsByToken,
  type WebinarStats,
} from '@/lib/db'
import {
  getWebinarByManageToken,
  recallManageToken,
  updateWebinarByToken,
} from '@/lib/host'
import {
  buildChatCsv,
  buildRegistrationsCsv,
  chatCsvFilename,
  downloadCsv,
  registrationsCsvFilename,
} from '@/lib/csv'
import { getErrorMessage } from '@/lib/errors'
import { formatWithZone, localTimezone } from '@/lib/time'
import { parseQuestions } from '@/lib/customQuestions'
import { hostAgainPath } from '@/lib/hostAgain'
import type {
  AttendanceRow,
  ChatLine,
  RegistrationRow,
  WebinarRow,
} from '@/lib/database.types'

/**
 * Where a host lands after ending a webinar.
 *
 * Everything here is a post-session concern that was previously mixed into the
 * live control column: the recording link, the numbers, taking the data out,
 * and deciding what happens to the webinar now. Splitting it out means the
 * during-the-session page isn't carrying cards nobody can use yet, and the
 * after-the-session decisions get room to be explained properly — they are the
 * ones that destroy data or tie up a token.
 */
export function HostWrapUp() {
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  // Storage first, but honour ?token= as well: a host who opens this on a
  // second device, or straight from the link in their confirmation email, has
  // nothing in localStorage and would otherwise hit a dead end here.
  const token = useMemo(
    () => recallManageToken(slug) ?? params.get('token'),
    [slug, params],
  )

  const [webinar, setWebinar] = useState<WebinarRow | null>(null)
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([])
  const [attendance, setAttendance] = useState<AttendanceRow[]>([])
  const [stats, setStats] = useState<WebinarStats | null>(null)
  const [chat, setChat] = useState<ChatLine[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [exported, setExported] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  // The confirm box takes the Close button's place, so it scrolls itself on screen.
  const confirmCloseRef = useRevealOnOpen()

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        if (!token) {
          setLoadError(
            'We need your manage link to show this. Open the webinar from the link you were given, then come back.',
          )
          return
        }
        const w = await getWebinarByManageToken(slug, token)
        if (!active) return
        if (!w) {
          setLoadError(`No webinar found for "${slug}".`)
          return
        }
        setWebinar(w)
        const regs = await listRegistrationsByToken(slug, token)
        if (active) setRegistrations(regs)
        // Both are extras — the page is still worth showing without them.
        try {
          const s = await getWebinarStatsByToken(slug, token)
          if (active) setStats(s)
        } catch { /* no summary */ }
        try {
          const a = await getWebinarAttendanceByToken(slug, token)
          if (active) setAttendance(a)
        } catch { /* no attendance detail */ }
        try {
          const c = await getChatByToken(slug, token)
          if (active && c) setChat(c)
        } catch { /* no chat to download */ }
      } catch (err) {
        if (active) setLoadError(getErrorMessage(err, 'Could not load the wrap-up.'))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [slug, token])

  async function patch(update: Parameters<typeof updateWebinarByToken>[2], label: string) {
    if (!webinar || !token) return
    setSaving(label)
    try {
      setWebinar(await updateWebinarByToken(webinar.slug, token, update))
    } catch (err) {
      setError(getErrorMessage(err, 'That did not save.'))
    } finally {
      setSaving(null)
    }
  }

  function exportCsv() {
    if (!webinar) return
    setExported(true)
    downloadCsv(
      buildRegistrationsCsv(
        registrations,
        parseQuestions(webinar.custom_questions),
        attendance,
      ),
      registrationsCsvFilename(webinar),
    )
  }

  async function closeAndFree() {
    if (!webinar || !token) return
    setSaving('close')
    try {
      setWebinar(await archiveWebinarByToken(webinar.slug, token))
      setConfirmClose(false)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not close the webinar.'))
    } finally {
      setSaving(null)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-24 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    )
  }

  if (loadError || !webinar) {
    return (
      <div className="container py-12">
        <Card>
          <CardContent className="p-6">
            <p className="text-sm text-red-700 dark:text-red-400">{loadError}</p>
            <Button asChild className="mt-4" variant="outline">
              <Link to={`/host/w/${slug}`}>Back to the webinar</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const kept = !!webinar.kept_at
  const closed = !!webinar.archived_at

  return (
    <div className="container max-w-2xl py-8">
      <ActionError message={error} onDismiss={() => setError(null)} />
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {webinar.company_name ?? 'Wrap-up'}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {webinar.title}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {webinar.ended_at
            ? `Ended ${formatWithZone(new Date(webinar.ended_at), localTimezone())}.`
            : 'That’s a wrap.'}{' '}
          <Link
            to={`/host/w/${webinar.slug}`}
            className="underline underline-offset-2"
          >
            Back to the webinar
          </Link>
        </p>
      </div>

      <div className="space-y-4">
        {/* How it went ------------------------------------------------------ */}
        {stats && (
          // The session's figures: a record carrying values, so the suite's
          // Key box (BRANDING.md → Boxes, C), its tab naming what they count.
          <Card className="u-box u-box--key rounded-[10px] p-0">
            <span className="u-box__key">Attendance</span>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                How it went
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-3 gap-3 text-center">
                {[
                  { k: 'Registered', v: stats.registered },
                  { k: 'Turned up', v: stats.attended },
                  { k: 'No-shows', v: stats.no_show },
                ].map(({ k, v }) => (
                  <div key={k} className="rounded-lg bg-slate-50 dark:bg-slate-950 py-3">
                    <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {k}
                    </dt>
                    <dd className="text-xl font-semibold text-slate-900 dark:text-slate-100">{v}</dd>
                  </div>
                ))}
              </dl>
              {stats.registered > 0 && (
                <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
                  {Math.round((stats.attended / stats.registered) * 100)}% of
                  registrants attended
                  {stats.waitlisted > 0 &&
                    ` · ${stats.waitlisted} never got a seat`}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Recording -------------------------------------------------------- */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Video className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              Recording
            </CardTitle>
            <CardDescription>
              Paste the link and it goes out in the follow-up email to everyone
              who registered — including the people who missed it, which is
              usually who wants it most.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {token && (
              <ReplayPanel webinar={webinar} token={token} onChange={setWebinar} />
            )}
            <div className="flex items-center gap-2">
              <Input
                key={webinar.recording_url ?? ''}
                type="url"
                placeholder="https://…"
                defaultValue={webinar.recording_url ?? ''}
                disabled={saving === 'recording_url'}
                aria-label="Recording link"
                onBlur={(e) => {
                  const next = e.target.value.trim() || null
                  if (next === (webinar.recording_url ?? null)) return
                  void patch({ recording_url: next }, 'recording_url')
                }}
              />
              {saving === 'recording_url' && (
                <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
              )}
            </div>
            {!webinar.send_followup && (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                Follow-up emails are switched off, so this link won't reach
                anyone. Turn them back on under Communication.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Take your data --------------------------------------------------- */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Download className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              Take your list
            </CardTitle>
            <CardDescription>
              Names, emails, answers, who turned up and anyone who walked in
              without registering.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              className="w-full"
              disabled={registrations.length === 0 && attendance.length === 0}
              onClick={exportCsv}
            >
              {exported ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {exported ? 'Exported' : 'Export CSV'}
            </Button>
            {chat.length > 0 && (
              <Button
                variant="outline"
                className="mt-2 w-full"
                onClick={() => downloadCsv(buildChatCsv(chat), chatCsvFilename(webinar))}
              >
                <Download className="h-4 w-4" />
                Download the chat
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Again ------------------------------------------------------------ */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Repeat className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              Running it again?
            </CardTitle>
            <CardDescription>
              Start a new webinar with the same details, questions and settings.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="w-full">
              <Link to={hostAgainPath(webinar.slug)}>Host again</Link>
            </Button>
          </CardContent>
        </Card>

        {/* What happens to it now ------------------------------------------- */}
        <Card className={closed ? 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950' : undefined}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Archive className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              Finished with this webinar?
            </CardTitle>
            <CardDescription>
              {closed ? (
                webinar.purge_after ? (
                  <>
                    Closed, which makes room for your next webinar. This webinar and its
                    registrations are deleted on{' '}
                    <strong>
                      {formatWithZone(
                        new Date(webinar.purge_after),
                        localTimezone(),
                      )}
                    </strong>
                    . Upgrade before then to keep the history.
                  </>
                ) : (
                  <>Closed, which makes room for your next webinar. Your history is kept.</>
                )
              ) : (
                <>
                  Two ways to go. Keep it and everything stays saved; close it
                  to make room for your next webinar.
                </>
              )}
            </CardDescription>
          </CardHeader>

          {!closed && (
            <CardContent className="space-y-3">
              {kept ? (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3">
                  <CloudUpload className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="text-xs text-emerald-900 dark:text-emerald-200">
                    <p className="font-medium">
                      Saved to the cloud
                      {webinar.kept_at &&
                        ` on ${formatWithZone(new Date(webinar.kept_at), localTimezone())}`}
                      .
                    </p>
                    <p className="mt-0.5">
                      This webinar and everyone in it are kept for as long as you
                      want them. Close it below whenever you want to make room
                      for your next webinar.
                    </p>
                  </div>
                </div>
              ) : (
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={saving === 'kept_at'}
                  onClick={() =>
                    void patch({ kept_at: new Date().toISOString() }, 'kept_at')
                  }
                >
                  {saving === 'kept_at' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CloudUpload className="h-4 w-4" />
                  )}
                  Save to cloud — keep it all
                </Button>
              )}

              {!kept && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nothing is deleted while it's saved. You can close it later to
                  make room for your next webinar.
                </p>
              )}

              {registrations.length > 0 && !exported && !kept && (
                <div className="flex items-start gap-2 rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    You haven't exported your {registrations.length}{' '}
                    {registrations.length === 1 ? 'registrant' : 'registrants'}{' '}
                    yet. Closing starts the 30-day clock on the free plan — take
                    the CSV above first.
                  </span>
                </div>
              )}

              {confirmClose ? (
                <div ref={confirmCloseRef} className="space-y-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3">
                  <p className="text-sm font-medium text-red-900 dark:text-red-200">
                    Close “{webinar.title}”?
                  </p>
                  <p className="text-xs text-red-800 dark:text-red-200">
                    This makes room for your next webinar straight away. On the free plan this
                    webinar and everyone in it are deleted 30 days later. This
                    can't be undone.
                  </p>
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={saving === 'close'}
                      onClick={() => void closeAndFree()}
                    >
                      {saving === 'close' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" /> Closing…
                        </>
                      ) : (
                        'Yes, close it'
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={saving === 'close'}
                      onClick={() => setConfirmClose(false)}
                    >
                      Keep it open
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant={kept ? 'outline' : 'ghost'}
                  size="sm"
                  className="w-full"
                  onClick={() => setConfirmClose(true)}
                >
                  <Archive className="h-4 w-4" />
                  Close webinar
                </Button>
              )}
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  )
}
