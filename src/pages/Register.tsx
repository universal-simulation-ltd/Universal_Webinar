import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  BellRing,
  Calendar,
  CheckCircle2,
  Loader2,
  Mail,
  Radio,
  ShieldCheck,
} from 'lucide-react'
import { Chip, GrowingTextarea } from '@unisim/sdk'
import { Button } from '@/components/ui/button'
import { RecordingNotice } from '@/components/RecordingNotice'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  type CustomAnswers,
  parseQuestions,
  validateAnswers,
  cleanAnswers,
} from '@/lib/customQuestions'
import { AddToCalendarButton } from '@/components/AddToCalendarButton'
import TimezonePicker from '@/components/TimezonePicker'
import { formatLocalWithUtc, localTimezone } from '@/lib/time'
import { HostedBy } from '@/components/HostedBy'
import { useAuth } from '@/lib/auth'
import {
  getMyAttendee,
  getRegistrationByJoinToken,
  getWebinarBySlug,
  getWebinarFreeSeats,
  joinAsAttendee,
  registerForWebinar,
  sendRegistrationConfirmation,
} from '@/lib/db'
import { getErrorMessage } from '@/lib/errors'
import { liveRoomLink } from '@/lib/links'
import { supabase } from '@/lib/supabase'
import { readLocal, removeLocal, writeLocal } from '@/lib/localPrefs'
import type { RegistrationStatus, WebinarRow } from '@/lib/database.types'
import { useT } from '@/i18n'
import { getT } from '@/i18n/runtime.ts'

const NAME_KEY = 'uw:lastName'
const EMAIL_KEY = 'uw:lastEmail'

export function Register() {
  const t = useT()
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { user, loading: authLoading, configured, signInAnonymously } = useAuth()

  // `?t=` is the per-registrant join token from a confirmation email — holding
  // it proves you're the person who registered, on whatever device you open the
  // email with.
  const joinToken = params.get('t')

  const [webinar, setWebinar] = useState<WebinarRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState(() => readLocal(NAME_KEY) ?? '')
  const [email, setEmail] = useState(() => readLocal(EMAIL_KEY) ?? '')
  const [answers, setAnswers] = useState<CustomAnswers>({})
  const [answerErrors, setAnswerErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [registered, setRegistered] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Whether the backend actually accepted this registration's confirmation
  // email, so the success card can say so honestly rather than promising a
  // message that may never arrive.
  const [confirmationSent, setConfirmationSent] = useState(false)
  // Phase 6. On a gated webinar a registrant is held at 'pending' until the
  // host acts, so "registered" and "allowed in" are no longer the same thing.
  const [regStatus, setRegStatus] = useState<RegistrationStatus>('approved')
  // Whether the room is out of seats. Anon can't count registrations, so this
  // comes from the webinar_free_seats() RPC rather than a client-side tally.
  const [roomFull, setRoomFull] = useState(false)
  // Which zone the times on this page are shown in. Defaults to the viewer's
  // own, but they can switch it — useful when deciding whether a session is
  // reachable from somewhere else, or when a device's locale is untrustworthy.
  const [displayTz, setDisplayTz] = useState(() => localTimezone())

  // The host's custom registration questions (cleaned of anything malformed).
  const questions = useMemo(() => parseQuestions(webinar?.custom_questions), [webinar])

  // "Gated" = the server will decide this registrant's status rather than
  // auto-approving them: either the host vets sign-ups, or seats are capped.
  const gated = !!webinar && (webinar.require_approval || webinar.capacity != null)

  useEffect(() => {
    let active = true
    setLoading(true)
    ;(async () => {
      try {
        const w = await getWebinarBySlug(slug)
        if (!active) return
        setWebinar(w)
      } catch (err) {
        if (active) setError(getErrorMessage(err, getT()('common.load_failed')))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [slug])

  useEffect(() => {
    if (!webinar || webinar.capacity == null) return
    let active = true
    ;(async () => {
      try {
        const free = await getWebinarFreeSeats(webinar.id)
        if (active) setRoomFull(free !== null && free <= 0)
      } catch {
        // Non-fatal — worst case we don't warn, and the trigger waitlists them.
      }
    })()
    return () => {
      active = false
    }
  }, [webinar])

  // Arrived from a confirmation email. Exchange the token for this registrant's
  // own details and show them the "you're in" state straight away — they've
  // already registered, so never ask them to fill the form again (and never make
  // them find the device they registered on).
  useEffect(() => {
    if (!webinar || !joinToken) return
    let active = true
    ;(async () => {
      try {
        const found = await getRegistrationByJoinToken(joinToken)
        if (!active || !found || found.webinar_id !== webinar.id) return
        setName(found.name)
        setEmail(found.email)
        setRegStatus(found.status)
        if (found.status !== 'approved') {
          setRegistered(true)
          return
        }
        if (webinar.status === 'live') {
          navigate(`/w/${webinar.slug}/live`, { replace: true })
        } else {
          setRegistered(true)
        }
      } catch {
        // A bad or stale token just falls through to the normal form.
      }
    })()
    return () => {
      active = false
    }
  }, [webinar, joinToken, navigate])

  // If the user already has an attendee row in this webinar (returning visit),
  // treat the page as the success-state view rather than asking for details
  // again. Live webinars send them straight to the room.
  useEffect(() => {
    if (!webinar || authLoading || !user) return
    let active = true
    ;(async () => {
      try {
        const existing = await getMyAttendee(webinar.id)
        if (!active || !existing) return
        if (webinar.status === 'live') {
          navigate(`/w/${webinar.slug}/live`, { replace: true })
        } else {
          setRegistered(true)
        }
      } catch {
        // Non-fatal.
      }
    })()
    return () => {
      active = false
    }
  }, [webinar, authLoading, user, navigate])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!webinar) return
    setError(null)
    // Validate the host's required custom questions before doing anything else.
    const aErrors = validateAnswers(questions, answers)
    setAnswerErrors(aErrors)
    if (Object.keys(aErrors).length > 0) {
      setError(t('register.answer_required'))
      return
    }
    setSubmitting(true)
    try {
      // 1. Make sure we have a Supabase session (anonymous is fine).
      if (!user) {
        const result = await signInAnonymously()
        if (result.error) {
          setError(result.error)
          return
        }
      }
      const { data: userResult } = await supabase.auth.getUser()
      const userId = userResult.user?.id
      if (!userId) {
        setError(t('common.session_failed'))
        return
      }
      const trimmedName = name.trim()
      const trimmedEmail = email.trim().toLowerCase()

      // 2. Capture in registrations (idempotent on email), with any answers.
      await registerForWebinar(webinar.id, trimmedName, trimmedEmail, cleanAnswers(questions, answers))

      // 3. Create the attendee row tied to this anon user (idempotent).
      //    Skipped when the room is gated in ANY way — by approval or by a seat
      //    limit. The database trigger rejects it regardless, and a guest who
      //    is pending or waitlisted has no seat yet.
      if (!gated) {
        const existing = await getMyAttendee(webinar.id)
        if (!existing) {
          await joinAsAttendee({
            webinar_id: webinar.id,
            name: trimmedName,
            email: trimmedEmail,
            auth_user_id: userId,
          })
        }
      }

      writeLocal(NAME_KEY, trimmedName)
      writeLocal(EMAIL_KEY, trimmedEmail)

      // 4. Email them their confirmation + personal join link. Fired without
      // awaiting so a slow provider never holds up the "you're in" state — the
      // seat is already saved, and the call can't throw.
      void sendRegistrationConfirmation(webinar.id, trimmedEmail).then(
        setConfirmationSent,
      )

      // 5. Send live attendees straight into the room — no second prompt.
      //    A gated registrant stays here instead; they aren't in yet.
      if (gated) {
        // The insert can't tell us its own status back (anon has no SELECT on
        // registrations), so mirror the server's rule: approval first, then the
        // seat limit. Re-read the seat count rather than trusting the value
        // fetched on page load — someone else may have taken the last seat
        // while this form was open.
        let full = roomFull
        if (!webinar.require_approval && webinar.capacity != null) {
          try {
            const free = await getWebinarFreeSeats(webinar.id)
            full = free !== null && free <= 0
          } catch {
            // Keep the on-load value.
          }
        }
        setRegStatus(
          webinar.require_approval ? 'pending' : full ? 'waitlisted' : 'approved',
        )
        setRegistered(true)
        return
      }
      if (webinar.status === 'live') {
        navigate(`/w/${webinar.slug}/live`, { replace: true })
        return
      }
      setRegistered(true)
    } catch (err) {
      setError(getErrorMessage(err, t('register.failed')))
    } finally {
      setSubmitting(false)
    }
  }

  const joinUrl = useMemo(() => {
    if (!webinar) return ''
    return liveRoomLink(webinar.slug)
  }, [webinar])

  const scheduleInfo = useMemo(() => {
    if (!webinar?.scheduled_at) return null
    const date = new Date(webinar.scheduled_at)
    return {
      date,
      isFuture: date.getTime() > Date.now(),
      // Always zone-labelled, with the UTC anchor alongside — an unlabelled
      // local time is untrustworthy when a viewer's devices disagree about
      // their locale, and it has to reconcile against the UTC we quote in the
      // confirmation email.
      label: formatLocalWithUtc(date, displayTz),
    }
  }, [webinar, displayTz])

  if (loading) {
    return (
      <div className="flex justify-center py-24 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    )
  }

  if (!webinar) {
    return (
      <div className="container py-16">
        <div className="mx-auto max-w-md text-center">
          <h1 className="text-2xl font-semibold">{t('common.not_found_title')}</h1>
          <p className="mt-2 text-slate-500 dark:text-slate-400">
            {t('register.not_found_body')}
          </p>
          <Button asChild className="mt-6">
            <Link to="/">{t('common.go_home')}</Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="container py-12 sm:py-16">
      <div className="mx-auto max-w-md">
        <HostedBy webinar={webinar} />
        <div className="mb-6 text-center">
          {/* Orbit, not Value: before sign-up it's a promise ("Save your
              seat"), not a status. Once registered the arc takes the status's
              tone, and the words still say it. */}
          <Chip
            icon={<ShieldCheck />}
            tone={
              !registered
                ? undefined
                : regStatus === 'approved'
                  ? 'good'
                  : regStatus === 'declined'
                    ? 'crit'
                    : 'warn'
            }
          >
            {!registered
              ? t('register.save_seat')
              : regStatus === 'approved'
                ? t('register.in_chip')
                : regStatus === 'declined'
                  ? t('register.not_approved')
                  : regStatus === 'waitlisted'
                    ? t('register.on_waitlist')
                    : t('register.awaiting')}
          </Chip>
        </div>

        {registered && regStatus !== 'approved' ? (
          // Phase 6 — registered, but the host gates this room. Deliberately no
          // "Enter the room" button and no calendar invite: nothing is confirmed
          // until they're approved, and offering either would imply a seat they
          // don't have.
          //
          // The registration is a record, so the suite's Key box (BRANDING.md
          // → Boxes, C): the tab names it and stays neutral; the amber stays
          // on the title, which says the status in words.
          <Card className="u-box u-box--key rounded-[10px] p-0">
            <span className="u-box__key">{t('register.registration')}</span>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <ShieldCheck className="h-5 w-5" />
                {regStatus === 'declined'
                  ? t('register.not_approved_title')
                  : regStatus === 'waitlisted'
                    ? t('register.waitlist_title')
                    : t('register.waiting_host')}
              </CardTitle>
              <CardDescription className="space-y-1.5">
                {regStatus === 'declined' ? (
                  <p>
                    {t.rich('register.declined_body', { title: <strong>{webinar.title}</strong> })}
                  </p>
                ) : regStatus === 'waitlisted' ? (
                  <p>
                    {t.rich('register.waitlist_body', { title: <strong>{webinar.title}</strong>, email: <strong>{email}</strong> })}
                  </p>
                ) : (
                  <p>
                    {t.rich('register.pending_body', { title: <strong>{webinar.title}</strong>, email: <strong>{email}</strong> })}
                  </p>
                )}
                {scheduleInfo?.isFuture && regStatus !== 'declined' && (
                  <p className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Calendar className="h-3.5 w-3.5" />
                    {scheduleInfo.label}
                  </p>
                )}
              </CardDescription>
            </CardHeader>
          </Card>
        ) : registered ? (
          // The confirmed registration: a Key box, as above.
          <Card className="u-box u-box--key rounded-[10px] p-0">
            <span className="u-box__key">{t('register.registration')}</span>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
                {t('register.in_title')}
              </CardTitle>
              <CardDescription className="space-y-1.5">
                <p>
                  {t.rich('register.saved_body', { title: <strong>{webinar.title}</strong> })}
                </p>
                {scheduleInfo?.isFuture && (
                  <p className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Calendar className="h-3.5 w-3.5" />
                    {scheduleInfo.label}
                  </p>
                )}
                {webinar.status === 'live' && (
                  <p className="flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
                    <Radio className="h-3.5 w-3.5" />
                    {t('register.happening')}
                  </p>
                )}
                {confirmationSent && (
                  <p className="flex items-start gap-1.5 text-slate-500 dark:text-slate-400">
                    <Mail className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                    <span>
                      {t.rich(scheduleInfo?.isFuture ? 'register.emailed_invite' : 'register.emailed', { email: <strong>{email}</strong> })}
                    </span>
                  </p>
                )}
                {webinar.send_reminders && scheduleInfo?.isFuture && (
                  <p className="flex items-start gap-1.5 text-slate-500 dark:text-slate-400">
                    <BellRing className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                    <span>
                      {t('register.nudge')}
                    </span>
                  </p>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {scheduleInfo?.isFuture && (
                <AddToCalendarButton
                  webinar={webinar}
                  joinUrl={joinUrl}
                />
              )}
              <Button asChild className="w-full" size="lg">
                <Link to={`/w/${webinar.slug}/live`}>
                  {webinar.status === 'live'
                    ? t('register.enter_room')
                    : scheduleInfo?.isFuture
                      ? t('register.waiting_room')
                      : t('register.enter_room')}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={async () => {
                  await supabase.auth.signOut()
                  setRegistered(false)
                  setConfirmationSent(false)
                  setRegStatus('approved')
                  setName('')
                  setEmail('')
                  removeLocal(NAME_KEY)
                  removeLocal(EMAIL_KEY)
                }}
              >
                {t('register.someone_else')}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{webinar.title}</CardTitle>
              <CardDescription className="space-y-1.5">
                {webinar.description && <p>{webinar.description}</p>}
                {scheduleInfo && (
                  <p className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Calendar className="h-3.5 w-3.5" />
                    {scheduleInfo.label}
                  </p>
                )}
                {webinar.status === 'live' && (
                  <p className="flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
                    <Radio className="h-3.5 w-3.5" />
                    {t('register.happening_register')}
                  </p>
                )}
                {/* Said before they fill the form in, not after: the button
                    asks rather than books, and an email follows. */}
                {webinar.require_approval && (
                  <p className="text-slate-500 dark:text-slate-400">
                    {t('register.host_approves')}
                  </p>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {roomFull && (
                <div className="mb-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-700 dark:text-slate-300">
                  {<><strong>{t('register.full_title')}</strong> {t('register.full_body')}</>}
                </div>
              )}
              {!configured && (
                <div className="mb-4 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm text-amber-900 dark:text-amber-200">
                  {t('common.no_supabase')}
                </div>
              )}
              <form className="space-y-4" onSubmit={handleSubmit}>
                <div className="space-y-1.5">
                  <Label htmlFor="name">{t('common.your_name')}</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('common.name_placeholder')}
                    autoComplete="name"
                    required
                    maxLength={80}
                    disabled={submitting || !configured}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email">{t('common.email')}</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jane@example.com"
                    autoComplete="email"
                    required
                    maxLength={200}
                    disabled={submitting || !configured}
                  />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {<>{webinar.send_confirmation ? t('register.email_link_here') : t('join.share_host')} {t('common.no_account')}</>}
                  </p>
                </div>

                {questions.map((q) => {
                  const val = answers[q.id] ?? ''
                  const setVal = (v: string) => {
                    setAnswers((prev) => ({ ...prev, [q.id]: v }))
                    if (answerErrors[q.id]) setAnswerErrors((prev) => ({ ...prev, [q.id]: '' }))
                  }
                  const qErr = answerErrors[q.id]
                  return (
                    <div key={q.id} className="space-y-1.5">
                      <Label htmlFor={`q-${q.id}`}>
                        {q.label}
                        {q.required && <span className="ml-0.5 text-red-500">*</span>}
                      </Label>
                      {q.type === 'textarea' ? (
                        <GrowingTextarea
                          id={`q-${q.id}`}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          rows={3}
                          maxLength={500}
                          disabled={submitting || !configured}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:opacity-50"
                        />
                      ) : q.type === 'select' ? (
                        <select
                          id={`q-${q.id}`}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          disabled={submitting || !configured}
                          className="flex h-11 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-base text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:opacity-50"
                        >
                          <option value="">{t('register.choose')}</option>
                          {(q.options ?? []).map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          id={`q-${q.id}`}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          maxLength={500}
                          disabled={submitting || !configured}
                        />
                      )}
                      {qErr && <p className="text-xs text-red-600 dark:text-red-400">{qErr}</p>}
                    </div>
                  )
                })}

                {error && (
                  <p className="rounded-md bg-red-50 dark:bg-red-950/40 px-3 py-2 text-sm text-red-700 dark:text-red-400">
                    {error}
                  </p>
                )}
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={submitting || !configured}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('common.saving')}
                    </>
                  ) : webinar.require_approval ? (
                    t('register.ask_place')
                  ) : webinar.status === 'live' ? (
                    t('join.join_now')
                  ) : (
                    t('register.save_my_seat')
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {scheduleInfo && (
          <div className="mt-4 flex justify-center">
            <TimezonePicker
              value={displayTz}
              onChange={setDisplayTz}
              at={scheduleInfo.date}
              label={t('register.times_in')}
            />
          </div>
        )}

        <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">
          {!registered
            ? t('register.agree')
            : regStatus === 'approved'
              ? t('register.see_you')
              : regStatus === 'declined'
                ? ''
                : t('register.nothing_else')}
        </p>
        <RecordingNotice />
      </div>
    </div>
  )
}
