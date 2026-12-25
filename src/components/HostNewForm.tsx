import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  ChevronDown,
  ImagePlus,
  Loader2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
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
  useUniversal,
  useAppFreeToken,
  useFileDrop,
  useSubscription,
  useUser,
  useCurrentUserIdentity,
  useLanguage,
  useOrg,
  useRevealOnOpen,
  withReturnUrl,
} from '@unisim/sdk'
import { supabase } from '@/lib/supabase'
import { noCompanyCopy, SET_UP_COMPANY_URL } from '@/lib/noCompanyCopy'
import { cn } from '@/lib/utils'
import { CreateWebinarError, createWebinar } from '@/lib/db'
import {
  getWebinarByManageToken,
  recallManageToken,
  rememberManageToken,
  sendHostOtp,
  updateWebinarByToken,
  uploadLogo,
  verifyHostOtp,
} from '@/lib/host'
import { hostAgainSettings } from '@/lib/hostAgain'
import { randomPin } from '@/lib/pin'
import { getErrorMessage } from '@/lib/errors'
import { slugifyTitle } from '@/lib/slug'
import CustomQuestionsEditor from '@/components/CustomQuestionsEditor'
import { type CustomQuestion, parseQuestions } from '@/lib/customQuestions'
import type { WebinarRow } from '@/lib/database.types'
import { useT } from '@/i18n'
import { getT } from '@/i18n/runtime.ts'

// The host hears about the free limit only once they reach it. Nothing is for
// sale for the everyday apps (2026-10-03): the at-limit note says how to make
// room, and one quiet link asks hosts who need more to tell us — that is the
// signal for when a paid tier is worth building.
const NEED_MORE_URL = 'https://www.unisim.co.uk/support'

// Turn the backend RPC's coded errors into host-friendly copy. Tokens are
// per-app now (a free Webinar token per org, migration 0045) — token_in_use
// only ever names this app's own live webinar, never another app. The copy
// never says "token" or states a number: the free limits are about to rise.
function friendlyTokenError(msg: string): string {
  const t = getT()
  if (msg.includes('token_in_use:')) {
    const what = msg.split('token_in_use:')[1]?.trim()
    return what
      ? t('form.limit_held', { what })
      : t('form.limit')
  }
  if (msg.includes('no_credits')) {
    return t('form.limit')
  }
  return msg
}

// create_webinar's other refusals (platform 0263).
function createErrorCopy(code: string): string {
  const t = getT()
  switch (code) {
    case 'not_authenticated':
      return t('form.err_signin')
    case 'multi_org_ambiguous':
    case 'not_a_member':
      return t('form.err_company')
    case 'slug_taken':
      return t('form.err_slug')
    case 'bad_title':
      return t('form.err_title')
    default:
      return t('form.err_other')
  }
}

export function HostNewForm() {
  const t = useT()
  const navigate = useNavigate()
  // Button-driven picker, SDK mechanics. Before this, a logo rejected for being
  // over 1 MB could not be re-picked after shrinking it — same filename, same
  // input value, no `change` event.
  const logoPicker = useFileDrop({
    onFiles: (files) => pickLogo(files[0] ?? null),
    accept: 'image/*',
    multiple: false,
    clickToBrowse: false,
  })

  // Universal ID session (separate from the webinar's email-OTP host flow).
  // Hosting now requires a (free) Universal ID account — that's where the
  // complimentary webinar token lives. A signed-in free-tier account spends its
  // token to host (non-refundable, since live hosting costs us money).
  const { supabase: suiteClient } = useUniversal()
  const { user: suiteUser, loading: suiteLoading } = useUser()
  const identity = useCurrentUserIdentity()
  const { subscription } = useSubscription()
  const freeTier = !!suiteUser && subscription?.tier === 'free'
  const tokenCount = subscription?.credits ?? 0
  // Read-only: decides whether to show the "used your free webinar hosting"
  // note before they try. acquire_token_hold (below) is still the real gate.
  const { status: webinarFreeToken } = useAppFreeToken('webinar')
  const atFreeLimit =
    freeTier && !!subscription && webinarFreeToken !== null && webinarFreeToken !== 'available' && tokenCount <= 0
  const needsAccount = !suiteLoading && !suiteUser

  // A Universal ID with no company may host ONE webinar in total (platform
  // 0221). Only a SUCCESSFUL empty org read counts as "no company" — an error
  // is "unknown" (SDK rule). claim_no_company_webinar (below) is the real gate;
  // this read only decides what to say before they try.
  const { language } = useLanguage()
  const noCompanyText = noCompanyCopy(language)
  const { orgs, loading: orgsLoading, error: orgsError } = useOrg()
  const noCompany = !!suiteUser && !orgsLoading && !orgsError && orgs.length === 0
  // 'room' = the one webinar is still to come, 'used' = it has been hosted,
  // null = not known (or not company-less), so nothing is said.
  const [noCompanyState, setNoCompanyState] = useState<'room' | 'used' | null>(null)
  const noCompanyUsed = noCompanyState === 'used'
  useEffect(() => {
    if (!noCompany) return
    let cancelled = false
    void suiteClient.rpc('webinar_no_company_status').then(({ data, error: statusErr }) => {
      if (cancelled || statusErr) return
      const s = data as { ok?: boolean; no_company?: boolean; has_room?: boolean } | null
      if (s?.ok && s.no_company) setNoCompanyState(s.has_room === false ? 'used' : 'room')
    })
    return () => {
      cancelled = true
    }
  }, [noCompany, suiteClient])
  // Signed in with a Universal ID → we already hold their (verified) email and
  // name, so we don't ask for them again. A signed-in ID always has a confirmed
  // email (the OTP/verification step is what mints the account), so there's no
  // "signed in but unverified" state to pre-fill an editable field for.
  const signedInEmail = identity.email ?? suiteUser?.email ?? ''
  const signedInName = identity.displayName ?? ''

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [hostName, setHostName] = useState('')
  const [hostEmail, setHostEmail] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [showGuestCount, setShowGuestCount] = useState(true)
  const [allowSpeakRequests, setAllowSpeakRequests] = useState(false)
  const [sendConfirmation, setSendConfirmation] = useState(true)
  const [sendReminders, setSendReminders] = useState(true)
  const [capacity, setCapacity] = useState('')
  const [sendFollowup, setSendFollowup] = useState(true)
  const [customQuestions, setCustomQuestions] = useState<CustomQuestion[]>([])
  const [optionalOpen, setOptionalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // When not signed in, clicking Go live sends a verification code (which creates
  // the account); the host types it here, then the webinar is created.
  const [otpStep, setOtpStep] = useState(false)
  // The code box takes the Go live button's place, so it scrolls itself on screen.
  const otpRef = useRevealOnOpen()
  const [otpCode, setOtpCode] = useState('')
  const [verifying, setVerifying] = useState(false)

  // Hosting a past webinar again (/host/new?from=<slug>): its settings fill the
  // form in, read through the manage link this browser already holds.
  const [params] = useSearchParams()
  const from = params.get('from')
  const [copiedFrom, setCopiedFrom] = useState<WebinarRow | null>(null)
  useEffect(() => {
    const token = from ? recallManageToken(from) : null
    if (!from || !token) return
    let active = true
    getWebinarByManageToken(from, token)
      .then((w) => {
        if (!active || !w) return
        const s = hostAgainSettings(w)
        setCopiedFrom(w)
        setTitle(s.title)
        setDescription(s.description ?? '')
        setCapacity(s.capacity == null ? '' : String(s.capacity))
        setCustomQuestions(parseQuestions(s.custom_questions))
        setCompanyName(s.company_name ?? '')
        setLogoPreview(s.logo_url ?? null)
        setShowGuestCount(s.show_guest_count ?? true)
        setAllowSpeakRequests(s.allow_speak_requests ?? false)
        setSendConfirmation(s.send_confirmation ?? true)
        setSendReminders(s.send_reminders ?? true)
        setSendFollowup(s.send_followup ?? true)
        setHostName((name) => name || (w.host_name ?? ''))
        // The date is the one thing still to set, and it lives in there.
        setOptionalOpen(true)
      })
      .catch(() => {
        // The form still works, just empty.
      })
    return () => {
      active = false
    }
  }, [from])

  // "Go live" now, or "Schedule webinar" when a future date/time is set.
  const isScheduled = !!scheduledAt && new Date(scheduledAt).getTime() > Date.now()
  const goLabel = isScheduled ? t('form.schedule_webinar') : t('common.go_live')

  function pickLogo(file: File | null) {
    if (!file) {
      setLogoFile(null)
      setLogoPreview(null)
      return
    }
    if (!file.type.startsWith('image/')) {
      setError(t('form.logo_type'))
      return
    }
    if (file.size > 1024 * 1024) {
      setError(t('form.logo_big'))
      return
    }
    setError(null)
    setLogoFile(file)
    const reader = new FileReader()
    reader.onload = () => setLogoPreview(reader.result as string)
    reader.readAsDataURL(file)
  }

  // Create the webinar, spend the free token where applicable, and jump in.
  // Runs directly when already signed in, or right after OTP verification (below)
  // creates the account and signs the host in.
  const createAndGo = useCallback(async () => {
    setError(null)
    setSubmitting(true)
    try {
      // A copied webinar's logo is already stored; its preview is its address.
      let logoUrl: string | null =
        copiedFrom?.logo_url && logoPreview === copiedFrom.logo_url ? logoPreview : null
      if (logoFile) {
        logoUrl = await uploadLogo(logoFile)
      }
      // When signed in the "About you" fields are hidden, so take the host's
      // details straight from their Universal ID rather than the empty inputs.
      const effHostName = needsAccount ? hostName : signedInName
      const effHostEmail = needsAccount ? hostEmail : signedInEmail
      const slug = slugifyTitle(title)
      // One call does it all (platform 0263): the server creates the webinar
      // and, in the same transaction, takes the free token hold or counts the
      // company-less ID's one webinar — or refuses and creates nothing. Ask
      // with whichever client holds the ID's session: the suite one when they
      // arrived signed in, or this app's own when the verification code above
      // has just created the account.
      let created
      try {
        created = await createWebinar(
          {
            slug,
            title: title.trim(),
            description: description.trim(),
            scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
            show_guest_count: showGuestCount,
            allow_speak_requests: allowSpeakRequests,
            send_confirmation: sendConfirmation,
            send_reminders: sendReminders,
            capacity: capacity.trim() === '' ? null : Number(capacity),
            send_followup: sendFollowup,
            host_name: effHostName.trim() || null,
            host_email: effHostEmail.trim().toLowerCase() || null,
            company_name: companyName.trim() || null,
            logo_url: logoUrl,
            custom_questions: parseQuestions(customQuestions),
            // Set on the host page, not in this form, so they are copied as is.
            ...(copiedFrom && {
              require_approval: copiedFrom.require_approval,
              open_join: copiedFrom.open_join,
            }),
          },
          needsAccount ? supabase : suiteClient,
        )
      } catch (err) {
        if (err instanceof CreateWebinarError) {
          if (err.code === 'no_company_webinar_used') {
            setNoCompanyState('used')
            return
          }
          if (err.code.startsWith('token_in_use:') || err.code === 'no_credits') {
            setError(friendlyTokenError(err.code))
            return
          }
          setError(createErrorCopy(err.code))
          return
        }
        throw err
      }

      rememberManageToken(created.slug, created.manage_token)
      // A locked room stays locked, with a PIN of its own: last time's is known
      // to everyone who came.
      let notice: string | undefined
      if (copiedFrom?.pin_required) {
        try {
          await updateWebinarByToken(created.slug, created.manage_token, { entry_pin: randomPin() })
        } catch {
          notice = getT()('form.no_pin_yet')
        }
      }
      navigate(`/host/w/${created.slug}?token=${created.manage_token}`, {
        replace: true,
        state: { notice },
      })
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }, [copiedFrom, logoFile, logoPreview, title, description, scheduledAt, showGuestCount, allowSpeakRequests, sendConfirmation, sendReminders, capacity, sendFollowup, customQuestions, needsAccount, hostName, hostEmail, signedInName, signedInEmail, companyName, suiteClient, navigate])

  const setUpCompanyButton = (
    <a
      href={withReturnUrl(SET_UP_COMPANY_URL)}
      className="mt-2 inline-flex rounded-lg bg-orange-700 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-800"
    >
      {noCompanyText.button}
    </a>
  )

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    // Already signed in with a Universal ID → straight to creating the webinar.
    if (!needsAccount) {
      await createAndGo()
      return
    }
    // Otherwise, sign them up on the spot: send a verification code to their email
    // (creating their Universal ID account), which they enter below.
    if (!hostEmail.trim()) {
      setError(t('form.need_email'))
      return
    }
    setSubmitting(true)
    try {
      await sendHostOtp(hostEmail.trim().toLowerCase())
      setOtpStep(true)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleVerify() {
    if (!otpCode.trim()) return
    setError(null)
    setVerifying(true)
    try {
      await verifyHostOtp(hostEmail.trim().toLowerCase(), otpCode.trim())
      // Signed in now (the account was created) — go create the webinar.
      setOtpStep(false)
      setOtpCode('')
      await createAndGo()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setVerifying(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('form.about')}</CardTitle>
        {/* The date lives in Optional details, folded away — so a host
            planning ahead has to be told that "Go live" isn't the only way. */}
        <CardDescription>
          {copiedFrom
            ? t('form.copied_from', { title: copiedFrom.title })
            : t('form.about_hint')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor="title">{t('form.title')}</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('form.title_placeholder')}
              required
            />
          </div>

          {needsAccount ? (
            // Not signed in → collect an email so we can send a verification
            // code (which creates their Universal ID) when they go live.
            <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
              <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {t('form.about_you')}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="hostName">{t('common.your_name')}</Label>
                  <Input
                    id="hostName"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder={t('common.name_placeholder')}
                    autoComplete="name"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="hostEmail">{t('form.your_email')}</Label>
                  <Input
                    id="hostEmail"
                    type="email"
                    value={hostEmail}
                    onChange={(e) => setHostEmail(e.target.value)}
                    placeholder="jane@example.com"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {t.rich('form.create_id', { go: <strong>{t('common.go_live')}</strong> })}
              </p>
            </div>
          ) : (
            // Signed in → we already have their verified details; don't ask again.
            !suiteLoading && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.rich('form.hosting_as', {
                    name: (
                      <>
                        <strong className="text-slate-700 dark:text-slate-300">
                          {signedInName || signedInEmail}
                        </strong>
                        {signedInName && signedInEmail && (
                          <span className="text-slate-400"> · {signedInEmail}</span>
                        )}
                      </>
                    ),
                  })}
                </p>
              </div>
            )
          )}

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={() => setOptionalOpen((v) => !v)}
              aria-expanded={optionalOpen ? 'true' : 'false'}
              aria-controls="optional-details"
              className="flex w-full items-center justify-between rounded-md py-1 text-left transition-colors hover:text-slate-900 dark:hover:text-slate-100"
            >
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {t('form.optional')}
              </span>
              <ChevronDown
                className={cn(
                  'h-4 w-4 text-slate-400 transition-transform',
                  optionalOpen && 'rotate-180',
                )}
              />
            </button>
            {optionalOpen && (
              <div id="optional-details" className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="description">{t('form.description')}</Label>
                  <Input
                    id="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('form.description_placeholder')}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="scheduledAt">{t('form.scheduled')}</Label>
                  <Input
                    id="scheduledAt"
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="capacity">{t('form.seat_limit')}</Label>
                  <Input
                    id="capacity"
                    type="number"
                    min={1}
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    placeholder={t('form.unlimited')}
                  />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('form.seat_hint')}
                  </p>
                </div>

                <div className="pt-2">
                  <CustomQuestionsEditor
                    value={customQuestions}
                    onChange={setCustomQuestions}
                    disabled={submitting}
                  />
                </div>

                <div className="pt-2">
                  <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {t('form.branding')}
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="companyName"
                        className="flex items-center gap-1.5"
                      >
                        <Building2 className="h-3.5 w-3.5" />
                        {t('form.company')}
                      </Label>
                      <Input
                        id="companyName"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="UNI SIM"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t('form.logo')}</Label>
                      {logoPreview ? (
                        <div className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-2">
                          <img
                            src={logoPreview}
                            alt={t('form.logo_preview')}
                            className="h-10 w-10 rounded object-contain"
                          />
                          <span className="flex-1 truncate text-xs text-slate-500 dark:text-slate-400">
                            {logoFile?.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => pickLogo(null)}
                            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-300"
                            aria-label={t('form.logo_remove')}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full justify-start"
                          onClick={logoPicker.open}
                          icon={<ImagePlus />}
                        >
                          {t('form.logo_upload')}
                        </Button>
                      )}
                      <input {...logoPicker.inputProps} hidden />
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('form.logo_hint')}
                      </p>
                    </div>
                  </div>
                </div>

                <fieldset className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <legend className="px-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('form.room_defaults')}
                  </legend>
                  <label className="flex items-start gap-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={showGuestCount}
                      onChange={(e) => setShowGuestCount(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
                    />
                    <span className="text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {t('form.show_count')}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={allowSpeakRequests}
                      onChange={(e) =>
                        setAllowSpeakRequests(e.target.checked)
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
                    />
                    <span className="text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {t('form.allow_speak')}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={sendConfirmation}
                      onChange={(e) => setSendConfirmation(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
                    />
                    <span className="text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {t('form.send_confirm')}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {t('form.send_confirm_hint')}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={sendReminders}
                      onChange={(e) => setSendReminders(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
                    />
                    <span className="text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {t('form.send_remind')}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {t('form.send_remind_hint')}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={sendFollowup}
                      onChange={(e) => setSendFollowup(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
                    />
                    <span className="text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {t('form.send_follow')}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {t('form.send_follow_hint')}
                      </span>
                    </span>
                  </label>
                </fieldset>
              </div>
            )}
          </div>

          {/* No token talk while the host is within the free allowance —
              only a note once they've reached it, and a quiet count if they
              have bought tokens. */}
          {atFreeLimit && (
            <div className="rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2.5 text-sm text-amber-800 dark:text-amber-200">
              <p>{t('form.limit')}</p>
              <a href={NEED_MORE_URL} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs underline underline-offset-2 hover:text-amber-950 dark:hover:text-amber-50">
                {t('form.need_more')}
              </a>
            </div>
          )}
          {noCompanyUsed ? (
            <div className="rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2.5 text-sm text-amber-800 dark:text-amber-200">
              <p>{noCompanyText.used}</p>
              {setUpCompanyButton}
            </div>
          ) : (
            noCompany && noCompanyState === 'room' && (
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-3 py-2.5 text-sm text-slate-700 dark:text-slate-300">
                <p>{noCompanyText.oneAllowed}</p>
                {setUpCompanyButton}
              </div>
            )
          )}
          {freeTier && tokenCount > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.plural('form.tokens', tokenCount)}
            </p>
          )}

          {error && (
            <p className="rounded-md bg-red-50 dark:bg-red-950/40 px-3 py-2 text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
          )}

          {otpStep ? (
            <div ref={otpRef} className="space-y-2 rounded-lg border border-brand-200 dark:border-brand-900 bg-brand-50 dark:bg-brand-950/40 p-4">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('form.check_email')}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t.rich(isScheduled ? 'form.code_sent_schedule' : 'form.code_sent_start', { email: <strong>{hostEmail.trim().toLowerCase()}</strong> })}
              </p>
              <div className="flex gap-2 pt-1">
                <Input
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  aria-label={t('form.code_label')}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleVerify() } }}
                />
                <Button type="button" variant="outline" onClick={() => void handleVerify()} disabled={verifying || otpCode.trim().length < 6}>
                  {verifying ? <><Loader2 className="h-4 w-4 animate-spin" /> {t('common.verifying')}</> : <>{isScheduled ? t('form.verify_schedule') : t('form.verify_live')}</>}
                </Button>
              </div>
              <button type="button" onClick={() => { setOtpStep(false); setError(null) }} className="text-xs text-slate-500 dark:text-slate-400 underline-offset-2 hover:underline">
                {t('form.other_email')}
              </button>
            </div>
          ) : (
            <Button type="submit" size="lg" className="w-full" disabled={submitting || noCompanyUsed}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {needsAccount ? t('form.sending_code') : t('form.creating')}
                </>
              ) : (
                <>
                  {goLabel}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  )
}
