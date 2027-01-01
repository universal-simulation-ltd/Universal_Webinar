import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Archive,
  Ban,
  BellRing,
  CalendarClock,
  Camera,
  Check,
  Copy,
  DoorClosed,
  DoorOpen,
  Download,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Hand,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  Mic,
  MicOff,
  Power,
  RefreshCw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react'
import { Chip, useFileDrop, ValueChip } from '@unisim/sdk'
import { Button } from '@/components/ui/button'
import { ChatDownload } from '@/components/ChatDownload'
import { Input } from '@/components/ui/input'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { OtpVerifyDialog } from '@/components/OtpVerifyDialog'
import { HostBroadcast } from '@/components/HostBroadcast'
import { useFinishedRecording } from '@/lib/recordingStore'
import { useRecordingCopy } from '@/lib/recordingCopy'
import { DetailsEditor } from '@/components/DetailsEditor'
import { ActionError } from '@/components/ActionError'
import { PanelCard } from '@/components/PanelCard'
import { SharedDocViewer } from '@/components/SharedDocViewer'
import { cn } from '@/lib/utils'
import {
  removeSharedDoc,
  SHARED_DOC_TYPES,
  trustedSharedDocUrl,
  uploadSharedDoc,
} from '@/lib/sharedDoc'
import { usePanelLayout } from '@/lib/usePanelLayout'
import { HOST_PANELS_KEY } from '@/lib/resetPrefs'
import {
  approveSpeakRequestByToken,
  denySpeakRequestByToken,
  getWebinarAttendanceByToken,
  getWebinarBySlug,
  listRegistrationsByToken,
  listSpeakersByToken,
  listSpeakQueueByToken,
  revokeSpeakerByToken,
  sendRegistrationConfirmation,
  setRegistrationStatusByToken,
  setSpeakBlockByToken,
} from '@/lib/db'
import {
  getWebinarByManageToken,
  rememberManageToken,
  recallManageToken,
  updateWebinarByToken,
} from '@/lib/host'
import {
  buildRegistrationsCsv,
  downloadCsv,
  registrationsCsvFilename,
} from '@/lib/csv'
import { getErrorMessage } from '@/lib/errors'
import { emailsToTell } from '@/lib/detailsPatch'
import { randomPin } from '@/lib/pin'
import { openJoinLink, registerLink } from '@/lib/links'
import { getLiveKitToken, isLiveKitConfigured, LiveKitLimitError, type FreeWebinarLimits } from '@/lib/livekit'
import { formatWithZone, localTimezone } from '@/lib/time'
import CustomQuestionsEditor from '@/components/CustomQuestionsEditor'
import {
  type CustomQuestion,
  parseQuestions,
} from '@/lib/customQuestions'
import type {
  AttendanceRow,
  AttendeeRow,
  RegistrationRow,
  RegistrationStatus,
  SpeakQueueRow,
  WebinarRow,
  WebinarUpdate,
} from '@/lib/database.types'
import { useT } from '@/i18n'
import { getT } from '@/i18n/runtime.ts'

// ──────────────────────────────────────────────────────────────────────────────
// Right-column layout
//
// The host column had grown long, and which cards matter depends entirely on
// where the webinar is in its life — questions and seats before, the speaker
// queue during, stats and the export after. Rather than guess an order for
// everyone, each card collapses and the column can be dragged into whatever
// order this host works in, remembered per browser.
//
// ⚠️ Adding, removing or renaming an id here invalidates every stored layout
// (usePanelLayout only honours a saved order holding exactly this set), so
// existing hosts silently revert to this default. That is the intended trade:
// far better than a stale layout hiding a new card.
// ──────────────────────────────────────────────────────────────────────────────
type PanelId =
  | 'room'
  | 'communication'
  | 'openJoin'
  | 'questions'
  | 'registrations'

const PANEL_DEFAULTS: PanelId[] = [
  'room',
  'communication',
  'openJoin',
  'questions',
  'registrations',
]

const PANEL_STORAGE_KEY = HOST_PANELS_KEY

/** How often the speaker queue re-reads itself while a session is live. */
const SPEAK_QUEUE_POLL_MS = 10_000

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export function HostManage() {
  const t = useT()
  /** A row's hover text: when something happened, in the reader's format. */
  const stamp = (iso: string) => new Date(iso).toLocaleString(t.locale)
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()

  const initialToken = useMemo(
    () => params.get('token') ?? recallManageToken(slug),
    [params, slug],
  )

  const [token, setToken] = useState<string | null>(initialToken)
  const [webinar, setWebinar] = useState<WebinarRow | null>(null)
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([])
  const [refreshingRegs, setRefreshingRegs] = useState(false)
  const [loading, setLoading] = useState(true)
  // The page couldn't load at all, as against something on it that failed.
  const [loadError, setLoadError] = useState<string | null>(null)
  // A webinar hosted again arrives with a note when its new PIN didn't take.
  const [error, setError] = useState<string | null>(
    () => (location.state as { notice?: string } | null)?.notice ?? null,
  )
  const [tokenInvalid, setTokenInvalid] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [openCopied, setOpenCopied] = useState(false)
  const [verifyOpen, setVerifyOpen] = useState(false)
  const [editingDetails, setEditingDetails] = useState(false)
  // Set when a new time is saved while people already hold the old one.
  const [rescheduled, setRescheduled] = useState(false)
  const [emailsCopied, setEmailsCopied] = useState(false)
  // Draft of the custom registration questions — edited locally, saved on demand
  // (unlike the room toggles, which save on each change).
  const [questionsDraft, setQuestionsDraft] = useState<CustomQuestion[]>([])
  // Which registration is mid-approve, so its buttons can disable individually
  // rather than freezing the whole panel.
  const [statusSaving, setStatusSaving] = useState<string | null>(null)
  const [attendance, setAttendance] = useState<AttendanceRow[]>([])
  const [speakQueue, setSpeakQueue] = useState<SpeakQueueRow[]>([])
  // Who is on air. Read separately from the queue because the queue RPC returns
  // pending requests only — once approved, a speaker leaves it entirely, and
  // without this list the host loses their "take them off air" button on the
  // next page reload.
  const [speakers, setSpeakers] = useState<AttendeeRow[]>([])
  // Keyed by request id for a queue row, attendee id for a speaker row. They
  // are different id spaces, so one piece of state is safe for both.
  const [speakBusy, setSpeakBusy] = useState<string | null>(null)
  const [docBusy, setDocBusy] = useState(false)
  const [docError, setDocError] = useState<string | null>(null)
  // "Shrunk from 8.2 MB to 640 KB" — worth saying, since the host picked a file
  // that would otherwise have been refused.
  const [docNote, setDocNote] = useState<string | null>(null)
  // Held apart from `webinar` because it isn't on WebinarRow: `entry_pin` can't
  // be selected from the table at all (0102), and only reaches us on the
  // token-gated responses. Keeping it off the shared type is what stops it
  // being rendered somewhere a guest can see.
  const [entryPin, setEntryPin] = useState<string | null>(null)
  // Null until the host presses "Go on air" — see HostBroadcast for why this
  // isn't fetched eagerly: connecting is what asks for the camera.
  const [broadcast, setBroadcast] = useState<{ url: string; token: string } | null>(null)
  // A recording finished by leaving the stage was saved as the stage closed;
  // the stage can't say so any more, so this page does.
  const finishedRecording = useFinishedRecording(slug)
  const recordingCopy = useRecordingCopy()
  // Free webinars (0202): their caps, and a note when one stops the host.
  const [freeLimits, setFreeLimits] = useState<FreeWebinarLimits | null>(null)
  const [stageNote, setStageNote] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [goingOnAir, setGoingOnAir] = useState(false)

  const {
    order: panelOrder,
    isCollapsed,
    toggleCollapsed,
    reorder: reorderPanels,
    resetLayout,
  } = usePanelLayout<PanelId>(PANEL_STORAGE_KEY, PANEL_DEFAULTS)
  const [dragging, setDragging] = useState<PanelId | null>(null)
  const [dropTarget, setDropTarget] = useState<PanelId | null>(null)
  // Only a press on the grip arms a drag. Without this every card is draggable
  // from anywhere, and dragging a slider or a text field becomes a card move.
  const armedGrip = useRef<PanelId | null>(null)

  // Sync the draft whenever the loaded webinar changes.
  const savedQuestions = useMemo(() => parseQuestions(webinar?.custom_questions), [webinar])
  useEffect(() => {
    setQuestionsDraft(savedQuestions)
  }, [savedQuestions])
  const approvedCount = useMemo(
    () => registrations.filter((r) => r.status === 'approved').length,
    [registrations],
  )
  const waitlistedCount = useMemo(
    () => registrations.filter((r) => r.status === 'waitlisted').length,
    [registrations],
  )
  // null capacity = unlimited, so there is no "seats left" to show.
  const seatsLeft = useMemo(
    () =>
      webinar?.capacity != null
        ? Math.max(webinar.capacity - approvedCount, 0)
        : null,
    [webinar, approvedCount],
  )
  const pendingCount = useMemo(
    () => registrations.filter((r) => r.status === 'pending').length,
    [registrations],
  )
  const questionsDirty = useMemo(
    () => JSON.stringify(questionsDraft) !== JSON.stringify(savedQuestions),
    [questionsDraft, savedQuestions],
  )

  // Attendance is keyed by lowercased email — the same definition migration
  // 0096, the stats RPC and the follow-up emailer all use, so the badge, the
  // count and who got a "we missed you" can't tell three different stories.
  const attendedByEmail = useMemo(
    () => new Map(attendance.map((a) => [a.email.toLowerCase(), a])),
    [attendance],
  )
  // Anyone in the room who matches no registration walked up — a newsletter
  // link or a forwarded join URL rather than the registration form.
  const walkUps = useMemo(() => {
    const registered = new Set(registrations.map((r) => r.email.toLowerCase()))
    return attendance.filter((a) => !registered.has(a.email.toLowerCase()))
  }, [attendance, registrations])
  // "Didn't turn up" is only meaningful once there was something to turn up to,
  // and only for people who were actually let in — someone still pending or
  // declined never had the chance. Before the session it would just be a wall
  // of red on a healthy registrations list.
  const showNoShows = webinar?.status === 'ended'

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    ;(async () => {
      try {
        // The token is verified server-side now (migration 0067) — it's the
        // authorisation, and the row it unlocks comes back in the same call.
        const w = token ? await getWebinarByManageToken(slug, token) : null
        if (!active) return
        if (!token || !w) {
          // No token, wrong token, or no such webinar. Fall back to the public
          // row so a locked-out host still sees which webinar they landed on.
          const publicRow = await getWebinarBySlug(slug)
          if (!active) return
          if (!publicRow) {
            setLoadError(getT()('common.not_found_slug', { slug }))
            return
          }
          setTokenInvalid(true)
          setWebinar(publicRow)
          return
        }
        rememberManageToken(slug, token)
        // Strip the token from the URL once we've persisted it, so the host
        // can copy the address bar URL without leaking edit access.
        if (params.get('token')) {
          const next = new URLSearchParams(params)
          next.delete('token')
          setParams(next, { replace: true })
        }
        setWebinar(w)
        setEntryPin(w.entry_pin)
        const regs = await listRegistrationsByToken(w.slug, token)
        if (!active) return
        setRegistrations(regs)
        try {
          const a = await getWebinarAttendanceByToken(w.slug, token)
          if (active) setAttendance(a)
        } catch {
          // Also non-fatal: the attendance RPC is newer than some deployed
          // databases, and a host who can't see who turned up should still get
          // their registrations list rather than an error page.
        }
        try {
          const [q, s] = await Promise.all([
            listSpeakQueueByToken(w.slug, token),
            listSpeakersByToken(w.slug, token),
          ])
          if (active) {
            setSpeakQueue(q)
            setSpeakers(s)
          }
        } catch {
          // Same again — the queue card simply doesn't appear. Both halves go
          // together deliberately: a card showing hands up but not who is
          // already on air would read as "nobody is speaking".
        }
      } catch (err) {
        if (active) setLoadError(getErrorMessage(err, getT()('common.load_failed')))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [slug, token, params, setParams])

  // Hands go up mid-session, and this page can't use realtime for them: the
  // `speak_requests` policies are `to authenticated`, and a manage-token host
  // is anon. So poll — but only while the room is actually live, since that is
  // the only window in which the queue can change.
  useEffect(() => {
    if (!webinar || !token || webinar.status !== 'live') return
    const slugNow = webinar.slug
    let active = true
    const id = setInterval(() => {
      void Promise.all([
        listSpeakQueueByToken(slugNow, token),
        listSpeakersByToken(slugNow, token),
      ])
        .then(([q, s]) => {
          if (!active) return
          setSpeakQueue(q)
          // Picks up a speaker promoted from this host's other tab or device,
          // rather than only what this page did itself.
          setSpeakers(s)
        })
        .catch(() => {
          // A dropped poll is nothing to report — the next one covers it.
        })
    }, SPEAK_QUEUE_POLL_MS)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [webinar, token])

  async function refreshSpeakQueue() {
    if (!webinar || !token) return
    try {
      const [q, s] = await Promise.all([
        listSpeakQueueByToken(webinar.slug, token),
        listSpeakersByToken(webinar.slug, token),
      ])
      setSpeakQueue(q)
      setSpeakers(s)
    } catch (err) {
      setError(getErrorMessage(err, getT()('manage.queue_failed')))
    }
  }

  /** Put this raised hand on air. Their LiveKit token is re-minted with publish
   *  rights on the guest side, so the change is immediate — no rejoin. */
  async function approveSpeaker(row: SpeakQueueRow) {
    if (!webinar || !token) return
    setSpeakBusy(row.request_id)
    try {
      const promoted = await approveSpeakRequestByToken(
        webinar.slug,
        token,
        row.request_id,
      )
      // The RPC resolves every pending request from that person, so drop them
      // from the queue entirely rather than just this row.
      setSpeakQueue((prev) => prev.filter((r) => r.attendee_id !== row.attendee_id))
      setSpeakers((prev) =>
        prev.some((s) => s.id === promoted.id) ? prev : [...prev, promoted],
      )
    } catch (err) {
      // Worth surfacing verbatim: the RPC refuses loudly when the request has
      // already been dealt with, or the person is blocked, banned or gone, and
      // each of those sentences tells the host something they can act on.
      setError(getErrorMessage(err, t('manage.air_failed')))
      // Whatever the reason, this page's idea of the queue is now stale.
      void refreshSpeakQueue()
    } finally {
      setSpeakBusy(null)
    }
  }

  /** Take a speaker back off air — down to a plain viewer. Not a block and not
   *  a ban: they stay in the room and can raise their hand again. */
  async function revokeSpeaker(person: AttendeeRow) {
    if (!webinar || !token) return
    setSpeakBusy(person.id)
    try {
      await revokeSpeakerByToken(webinar.slug, token, person.id)
      setSpeakers((prev) => prev.filter((s) => s.id !== person.id))
    } catch (err) {
      setError(getErrorMessage(err, t('manage.off_failed')))
      void refreshSpeakQueue()
    } finally {
      setSpeakBusy(null)
    }
  }

  /** Turn this one request down. They can raise their hand again. */
  async function cancelSpeakRequest(row: SpeakQueueRow) {
    if (!webinar || !token) return
    setSpeakBusy(row.request_id)
    try {
      await denySpeakRequestByToken(webinar.slug, token, row.request_id)
      setSpeakQueue((prev) => prev.filter((r) => r.request_id !== row.request_id))
    } catch (err) {
      setError(getErrorMessage(err, t('manage.cancel_failed')))
    } finally {
      setSpeakBusy(null)
    }
  }

  /** Stop them asking again for the rest of the session. Not a ban — they stay
   *  in the room, keep watching and keep chatting. */
  async function blockSpeaker(row: SpeakQueueRow) {
    if (!webinar || !token) return
    setSpeakBusy(row.request_id)
    try {
      await setSpeakBlockByToken(webinar.slug, token, row.attendee_id, true)
      // The RPC denies their pending request too, so drop every row for that
      // person rather than just this one.
      setSpeakQueue((prev) => prev.filter((r) => r.attendee_id !== row.attendee_id))
    } catch (err) {
      setError(getErrorMessage(err, t('manage.block_failed')))
    } finally {
      setSpeakBusy(null)
    }
  }

  // Tick while a free webinar is on air, for the last-ten-minutes note.
  useEffect(() => {
    if (!freeLimits?.ends_at || !broadcast) return
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [freeLimits?.ends_at, broadcast])
  const freeMinutesLeft = freeLimits?.ends_at
    ? Math.max(0, Math.ceil((Date.parse(freeLimits.ends_at) - nowMs) / 60_000))
    : null

  async function goOnAir() {
    if (!webinar || !token) return
    setGoingOnAir(true)
    setError(null)
    try {
      // The manage token is the credential: a host may have no session at all.
      const { token: lkToken, url, free_limits } = await getLiveKitToken(
        webinar.id,
        null,
        'host',
        token,
      )
      if (!url) throw new Error(t('manage.no_video_server'))
      setFreeLimits(free_limits ?? null)
      setStageNote(null)
      setBroadcast({ url, token: lkToken })
    } catch (err) {
      if (err instanceof LiveKitLimitError) {
        setStageNote(err.message)
        return
      }
      setError(getErrorMessage(err, t('manage.stage_failed')))
    } finally {
      setGoingOnAir(false)
    }
  }

  // ── Shared document ────────────────────────────────────────────────────────
  // Two steps that must not half-happen: put the bytes in storage, then point
  // the webinar at them. If the second fails the object is deleted again,
  // otherwise every abandoned upload would sit in the bucket forever with
  // nothing referencing it.
  // The button opens the picker; the SDK owns the input, so replacing a
  // document with the same filename still registers.
  const docPicker = useFileDrop({
    onFiles: (files) => { if (files[0]) void shareDocument(files[0]) },
    accept: SHARED_DOC_TYPES.join(','),
    multiple: false,
    clickToBrowse: false,
  })

  async function shareDocument(file: File) {
    if (!webinar || !token) return
    setDocError(null)
    setDocNote(null)
    setDocBusy(true)
    const previous = webinar.shared_doc_url
    try {
      const uploaded = await uploadSharedDoc(webinar.slug, token, file)
      try {
        await patchStrict(
          { shared_doc_url: uploaded.url, shared_doc_name: uploaded.name },
          'shared_doc',
        )
      } catch (err) {
        await removeSharedDoc(webinar.slug, token, uploaded.url)
        throw err
      }
      // Replacing? The old one is now unreferenced.
      if (previous) await removeSharedDoc(webinar.slug, token, previous)
      if (uploaded.size < uploaded.originalSize) {
        setDocNote(
          t('manage.shrunk', { from: formatBytes(uploaded.originalSize), to: formatBytes(uploaded.size) }),
        )
      }
    } catch (err) {
      setDocError(
        getErrorMessage(err, t('manage.upload_failed')),
      )
    } finally {
      setDocBusy(false)
    }
  }

  async function stopSharingDocument() {
    if (!webinar || !token) return
    const url = webinar.shared_doc_url
    setDocError(null)
    setDocNote(null)
    setDocBusy(true)
    try {
      // Clear the reference first. If the delete then fails the host still has
      // an empty stage, which is what they asked for — the orphan goes with the
      // webinar at purge time.
      await patchStrict({ shared_doc_url: null, shared_doc_name: null }, 'shared_doc')
      if (url) await removeSharedDoc(webinar.slug, token, url)
    } catch (err) {
      setDocError(getErrorMessage(err, t('manage.down_failed')))
    } finally {
      setDocBusy(false)
    }
  }

  /** Like `patch`, but lets the failure through so a caller can undo its own
   *  half-finished work (the shared-document upload is the reason this exists). */
  async function patchStrict(update: WebinarUpdate, label: string) {
    if (!webinar || !token) throw new Error(t('manage.not_signed_in'))
    setSaving(label)
    try {
      const next = await updateWebinarByToken(webinar.slug, token, update)
      setWebinar(next)
      setEntryPin(next.entry_pin)
    } finally {
      setSaving(null)
    }
  }

  async function saveDetails(update: WebinarUpdate) {
    try {
      await patchStrict(update, 'details')
      setEditingDetails(false)
      if ('scheduled_at' in update && emailsToTell(registrations).length > 0) {
        setRescheduled(true)
      }
    } catch (err) {
      setError(getErrorMessage(err, t('manage.update_failed')))
    }
  }

  async function copyEmails() {
    await navigator.clipboard.writeText(emailsToTell(registrations).join(', '))
    setEmailsCopied(true)
    setTimeout(() => setEmailsCopied(false), 1500)
  }

  async function patch(update: WebinarUpdate, label: string) {
    if (!webinar || !token) return
    setSaving(label)
    try {
      const next = await updateWebinarByToken(webinar.slug, token, update)
      setWebinar(next)
      setEntryPin(next.entry_pin)
    } catch (err) {
      setError(getErrorMessage(err, t('manage.update_failed')))
    } finally {
      setSaving(null)
    }
  }

  // Approve / waitlist / decline. Approving is also what releases the phase-4
  // confirmation email: send-webinar-confirmation defers on a gated webinar and
  // leaves confirmation_sent_at null, so this second call is the one that
  // actually delivers the join link.
  async function changeStatus(reg: RegistrationRow, next: RegistrationStatus) {
    if (!webinar || !token) return
    setStatusSaving(reg.id)
    try {
      const updated = await setRegistrationStatusByToken(
        webinar.slug,
        token,
        reg.id,
        next,
      )
      setRegistrations((prev) =>
        prev.map((r) => (r.id === reg.id ? { ...r, ...updated } : r)),
      )
      if (next === 'approved') {
        const sent = await sendRegistrationConfirmation(webinar.id, reg.email)
        if (sent) {
          setRegistrations((prev) =>
            prev.map((r) =>
              r.id === reg.id
                ? { ...r, confirmation_sent_at: new Date().toISOString() }
                : r,
            ),
          )
        }
      }
    } catch (err) {
      setError(getErrorMessage(err, t('manage.reg_failed')))
    } finally {
      setStatusSaving(null)
    }
  }

  async function reloadRegistrations() {
    if (!webinar || !token) return
    setRefreshingRegs(true)
    try {
      setRegistrations(await listRegistrationsByToken(webinar.slug, token))
      // Attendance moves faster than registrations during a live session, so
      // the refresh has to pick it up too — otherwise walk-ups only appear on
      // a full page reload. Failing here shouldn't lose the registrations we
      // just fetched, hence the inner catch.
      try {
        setAttendance(await getWebinarAttendanceByToken(webinar.slug, token))
      } catch {
        // Non-fatal, same reasoning as the initial load.
      }
    } catch (err) {
      setError(getErrorMessage(err, t('manage.regs_failed')))
    } finally {
      setRefreshingRegs(false)
    }
  }

  function exportRegistrationsCsv() {
    // Walk-ups are worth exporting even if nobody pre-registered, so the guard
    // is "is there anyone at all", not "are there registrations".
    if (!webinar || (registrations.length === 0 && attendance.length === 0)) return
    downloadCsv(
      buildRegistrationsCsv(registrations, savedQuestions, attendance),
      registrationsCsvFilename(webinar),
    )
  }

  function attemptGoLive() {
    if (!webinar) return
    if (!webinar.host_verified) {
      setVerifyOpen(true)
      return
    }
    const ending = webinar.status === 'live'
    void patch(
      {
        status: ending ? 'ended' : 'live',
        started_at:
          !ending && !webinar.started_at
            ? new Date().toISOString()
            : webinar.started_at,
        ended_at: ending ? new Date().toISOString() : null,
      },
      'status',
    ).then(() => {
      // Ending hands the host straight to the wrap-up, which is where the
      // recording link, the numbers, the export and the keep-or-close decision
      // now live. Navigating rather than leaving them on a control page whose
      // remaining cards all concern a session that just finished.
      if (ending) navigate(`/host/w/${webinar.slug}/wrap`)
    })
  }

  function handleVerified(next: WebinarRow) {
    setWebinar(next)
    // Immediately flip to live after successful verification.
    void patch(
      {
        status: 'live',
        started_at: next.started_at ?? new Date().toISOString(),
        ended_at: null,
      },
      'status',
    )
  }

  async function copyOpenJoinLink() {
    if (!webinar) return
    await navigator.clipboard.writeText(openJoinLink(webinar.slug))
    setOpenCopied(true)
    setTimeout(() => setOpenCopied(false), 1500)
  }

  async function copyShareLink() {
    if (!webinar) return
    await navigator.clipboard.writeText(registerLink(webinar.slug))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  if (loading) {
    return (
      <div className="flex justify-center py-24 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    )
  }

  if (tokenInvalid) {
    return (
      <div className="container py-12">
        <div className="mx-auto max-w-md">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
                {t('manage.need_link')}
              </CardTitle>
              <CardDescription>
                {t('manage.need_link_body')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  const fd = new FormData(e.currentTarget)
                  const t = String(fd.get('token') || '').trim()
                  if (t) {
                    setTokenInvalid(false)
                    setToken(t)
                  }
                }}
              >
                <input
                  name="token"
                  type="text"
                  placeholder="paste-your-manage-token"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm font-mono"
                />
                <Button type="submit" className="w-full">
                  {t('manage.open_view')}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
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
              <Link to="/">{t('manage.back_home')}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Null for anything outside this project's webinar-docs bucket — see
  // trustedSharedDocUrl. The stage still offers "Stop sharing" for it.
  const sharedDocUrl = trustedSharedDocUrl(webinar.shared_doc_url)

  // ── Right-column drag + collapse plumbing ──────────────────────────────────
  // HTML5 drag and drop, matching Ergo Assess's panel reordering. Note it is
  // pointer-only: touch devices don't fire these events, and there is no
  // keyboard equivalent. Acceptable here because order is a preference, not
  // functionality — every card stays reachable in any order, the column
  // collapses to one stack on narrow screens anyway, and collapsing itself
  // (the part that changes what you can see) is a plain button.
  const panelDragProps = (id: PanelId) => ({
    draggable: true as const,
    onDragStart: (e: React.DragEvent) => {
      if (armedGrip.current !== id) {
        e.preventDefault()
        return
      }
      e.dataTransfer.effectAllowed = 'move'
      setDragging(id)
    },
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      setDropTarget(id)
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      if (dragging && dragging !== id) reorderPanels(dragging, id)
      setDragging(null)
      setDropTarget(null)
    },
    onDragEnd: () => {
      armedGrip.current = null
      setDragging(null)
      setDropTarget(null)
    },
    className: cn(
      'transition-opacity',
      dragging === id && 'opacity-30',
      dropTarget === id && dragging !== id && 'outline outline-2 outline-brand-500',
    ),
  })

  const panelProps = (id: PanelId) => ({
    collapsed: isCollapsed(id),
    onToggle: () => toggleCollapsed(id),
    dragProps: panelDragProps(id),
    onGripDown: () => {
      armedGrip.current = id
    },
    onGripUp: () => {
      armedGrip.current = null
    },
  })

  // Each card is declared in reading order below but rendered by the map at the
  // bottom of the column, so the DOM order matches the host's saved order —
  // tab order and screen-reader order follow the layout they actually see,
  // which CSS-only reordering (flex `order`) would silently break.
  //
  // `register` returns null so a declaration renders nothing where it sits.
  // A card with nothing to show registers null and is skipped.
  const panelNodes: Partial<Record<PanelId, React.ReactNode>> = {}
  const register = (id: PanelId, node: React.ReactNode) => {
    panelNodes[id] = node
    return null
  }

  return (
    <div className="container py-8">
      <ActionError message={error} onDismiss={() => setError(null)} />
      <OtpVerifyDialog
        open={verifyOpen}
        onOpenChange={setVerifyOpen}
        webinar={webinar}
        onVerified={handleVerified}
      />

      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          {webinar.logo_url && (
            <img
              src={webinar.logo_url}
              alt={webinar.company_name ?? ''}
              className="h-12 w-12 rounded-lg border border-slate-200 dark:border-slate-800 bg-white object-contain p-1"
            />
          )}
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {webinar.company_name ?? t('manage.host_control')}
            </p>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {webinar.title}{' '}
              <span className="text-slate-500 dark:text-slate-400">·</span>{' '}
              <span className="text-slate-500 dark:text-slate-400 text-base font-mono">
                /{webinar.slug}
              </span>
            </h1>
            {webinar.scheduled_at && webinar.status === 'scheduled' && (
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300" data-testid="manage-when">
                {formatWithZone(new Date(webinar.scheduled_at), localTimezone())}
              </p>
            )}
          </div>
        </div>
        <Button
          size="lg"
          variant={webinar.status === 'live' ? 'destructive' : 'default'}
          onClick={attemptGoLive}
          disabled={saving === 'status'}
        >
          {saving === 'status' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Power className="h-4 w-4" />
          )}
          {webinar.status === 'live' ? t('manage.end') : t('common.go_live')}
        </Button>
      </div>

      {editingDetails && (
        <DetailsEditor
          webinar={webinar}
          saving={saving === 'details'}
          onSave={saveDetails}
          onClose={() => setEditingDetails(false)}
        />
      )}

      {rescheduled && (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm text-amber-900 dark:text-amber-200">
          <CalendarClock className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <p>
              {t('manage.time_saved')}
              {registrations.some((r) => r.reminder_24h_sent_at || r.reminder_1h_sent_at) &&
                ' ' + t('manage.time_reminded')}
            </p>
            <Button size="sm" variant="outline" onClick={() => void copyEmails()}>
              {emailsCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {emailsCopied ? t('common.copied') : t('manage.copy_emails')}
            </Button>
          </div>
          <button type="button" aria-label={t('common.dismiss')} onClick={() => setRescheduled(false)} className="shrink-0 rounded p-0.5 hover:bg-amber-100 dark:hover:bg-amber-900">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!webinar.host_verified && (
        <div className="mb-4 flex items-start gap-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm text-amber-900 dark:text-amber-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <p>
            {t.rich('manage.unverified', { email: <strong>{webinar.host_email}</strong> })}
          </p>
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={copyShareLink}>
          {copied ? (
            <Check className="h-4 w-4" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
          {copied ? t('common.copied') : t('manage.copy_link')}
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link to={`/w/${webinar.slug}/register`} target="_blank">
            {t('manage.open_registration')}
          </Link>
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setEditingDetails((v) => !v)}
          aria-expanded={editingDetails}
        >
          <SlidersHorizontal className="h-4 w-4" />
          {t('manage.title_time')}
        </Button>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('manage.your_stage')}</CardTitle>
              <CardDescription>
                {t('manage.stage_hint')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {/* A shared document takes over the stage area, because it IS
                  what's on the stage — there is no camera feed to sit beside
                  it yet, and once there is, the two need a real layout
                  decision rather than a squeeze. */}
              {webinar.shared_doc_url ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                      <FileText className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                      <span className="truncate">{webinar.shared_doc_name}</span>
                    </span>
                    {sharedDocUrl && (
                      <a
                        href={sharedDocUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-xs text-brand-700 dark:text-brand-400 underline underline-offset-2"
                      >
                        {t('common.open_new')}
                      </a>
                    )}
                  </div>
                  <SharedDocViewer
                    url={webinar.shared_doc_url}
                    name={webinar.shared_doc_name ?? 'Shared document'}
                  />
                </div>
              ) : broadcast ? (
                <div>
                  <HostBroadcast
                    serverUrl={broadcast.url}
                    token={broadcast.token}
                    onLeave={() => setBroadcast(null)}
                    slug={webinar.slug}
                    title={webinar.title}
                    manageToken={token}
                    webinarId={webinar.id}
                    onReplay={(next) => setWebinar(next)}
                  />
                </div>
              ) : (
                // The camera stage with nothing on it yet: the suite's
                // Viewfinder (BRANDING.md → Boxes, D), all four corners muted
                // round the dark picture until there is something in frame
                // (HostBroadcast lights the leading corner then).
                <div className="u-box u-box--frame u-box--empty bg-transparent p-1.5">
                <div className="aspect-video rounded-md bg-slate-900 grid place-items-center text-slate-300 text-sm">
                  <div className="text-center">
                    <Camera className="mx-auto h-10 w-10 text-slate-500 dark:text-slate-400" />
                    <p className="mt-2">
                      {isLiveKitConfigured()
                        ? t('manage.go_on_air_hint')
                        : t('manage.video_off')}
                    </p>
                  </div>
                </div>
                </div>
              )}
              {stageNote && (
                <p className="mt-3 text-sm text-amber-800 dark:text-amber-300">{stageNote}</p>
              )}
              {!broadcast && finishedRecording?.endedByLeaving && (
                <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-400" role="status">
                  {recordingCopy.savedAfterLeaving}
                </p>
              )}
              {broadcast && freeMinutesLeft !== null && freeMinutesLeft <= 10 && (
                <p className="mt-3 text-sm text-amber-800 dark:text-amber-300">
                  {freeMinutesLeft === 0
                    ? t('manage.time_up', { max: freeLimits?.max_minutes ?? 90 })
                    : t.plural('manage.time_left', freeMinutesLeft, { max: freeLimits?.max_minutes ?? 90 })}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {isLiveKitConfigured() && !webinar.shared_doc_url && (
                  broadcast ? (
                    <Button variant="outline" onClick={() => setBroadcast(null)}>
                      <Power className="h-4 w-4" />
                      {t('manage.leave_stage')}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={goingOnAir}
                      onClick={() => void goOnAir()}
                    >
                      {goingOnAir ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Camera className="h-4 w-4" />
                      )}
                      {t('manage.go_on_air')}
                    </Button>
                  )
                )}
                <Button
                  variant="outline"
                  disabled={docBusy}
                  onClick={docPicker.open}
                  title={
                    webinar.host_verified
                      ? undefined
                      : t('manage.verify_first')
                  }
                >
                  {docBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('manage.uploading')}
                    </>
                  ) : (
                    <>
                      <FileUp className="h-4 w-4" />
                      {webinar.shared_doc_url ? t('manage.replace_doc') : t('manage.share_doc')}
                    </>
                  )}
                </Button>
                <input {...docPicker.inputProps} className="hidden" />
                {webinar.shared_doc_url && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={docBusy}
                    onClick={() => void stopSharingDocument()}
                  >
                    <X className="h-4 w-4" />
                    {t('manage.take_down')}
                  </Button>
                )}
              </div>
              {/* Two different meanings of "live", and a host can hit both in
                  the wrong order. Being on the LiveKit stage publishes your
                  camera; guests only connect once the WEBINAR is live. That
                  gap is useful — it's how you check your camera beforehand —
                  but it has to be said, or you're presenting to nobody. */}
              {broadcast && webinar.status !== 'live' && (
                <p className="mt-2 rounded-md bg-amber-50 dark:bg-amber-950/40 px-2.5 py-2 text-xs text-amber-900 dark:text-amber-200">
                  {t.rich('manage.nobody_yet', { go: <strong>{t('common.go_live')}</strong> })}
                </p>
              )}
              {docNote && (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{docNote}</p>
              )}
              {docError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">{docError}</p>
              )}
              {!webinar.shared_doc_url && !docError && (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {t('manage.doc_hint')}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Hidden entirely when requests are switched off and nobody is
              waiting — an empty card for a feature the host has turned off is
              pure noise. A queue left over from before the toggle was flipped
              still shows, so those people don't get silently stranded. */}
          {(webinar.allow_speak_requests ||
            speakQueue.length > 0 ||
            speakers.length > 0) && (
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Hand className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      {t('manage.queue')}
                      {speakQueue.length > 0 && (
                        <span className="rounded-full bg-brand-50 dark:bg-brand-950/40 px-2 py-0.5 text-xs font-medium text-brand-700 dark:text-brand-400">
                          {speakQueue.length}
                        </span>
                      )}
                    </CardTitle>
                    <CardDescription>
                      {webinar.allow_speak_requests
                        ? t('manage.queue_hint')
                        : t('manage.queue_off')}
                    </CardDescription>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshSpeakQueue()}
                    title={t('common.refresh')}
                    className="mt-0.5 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-300"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>
              </CardHeader>
              <CardContent>
                {speakQueue.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {t('manage.queue_empty')}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {speakQueue.map((r) => (
                      <li
                        key={r.request_id}
                        className="flex items-center justify-between gap-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {r.name}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {r.email}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t('manage.asked', { when: formatWithZone(new Date(r.requested_at), localTimezone()) })}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {/* The one thing the host is actually here to do, so
                              it is a labelled button rather than a third
                              anonymous icon next to "turn down" and "stop". */}
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={speakBusy === r.request_id}
                            onClick={() => void approveSpeaker(r)}
                            title={t('manage.put_on_air', { name: r.name })}
                          >
                            {speakBusy === r.request_id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Mic className="h-3 w-3" />
                            )}
                            {t('stage.on_air')}
                          </Button>
                          <button
                            type="button"
                            disabled={speakBusy === r.request_id}
                            onClick={() => void cancelSpeakRequest(r)}
                            title={t('manage.turn_down_long', { name: r.name })}
                            aria-label={t('manage.turn_down', { name: r.name })}
                            className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-50"
                          >
                            <X className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={speakBusy === r.request_id}
                            onClick={() => void blockSpeaker(r)}
                            title={t('manage.stop_long', { name: r.name })}
                            aria-label={t('manage.stop', { name: r.name })}
                            className="rounded-md p-1.5 text-slate-400 transition hover:bg-red-50 dark:hover:bg-red-900/50 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Who is on air, and the only way back off it. Kept in this
                    card rather than a new one because approving is what puts
                    people here — and a host looking at a queue needs to see
                    that three people are already speaking before they add a
                    fourth. Survives a reload because it comes from its own
                    RPC, not from what this page happened to click. */}
                {speakers.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {t('manage.on_air_count', { count: speakers.length })} {speakers.length}
                    </p>
                    <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {speakers.map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {s.name}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {s.email}
                            </p>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            className="shrink-0"
                            disabled={speakBusy === s.id}
                            onClick={() => void revokeSpeaker(s)}
                            title={t('manage.take_off_long', { name: s.name })}
                          >
                            {speakBusy === s.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <MicOff className="h-3 w-3" />
                            )}
                            {t('manage.take_off')}
                          </Button>
                        </li>
                      ))}
                    </ul>
                    {webinar.status !== 'live' && (
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        {t('manage.air_when_live')}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          {register('room', (
            <PanelCard
              key="room"
              {...panelProps('room')}
              icon={<Settings2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />}
              title={t('manage.tune')}
            >
              <div className="space-y-1">
              <ToggleRow
                icon={
                  webinar.show_guest_count ? (
                    <Eye className="h-4 w-4" />
                  ) : (
                    <EyeOff className="h-4 w-4" />
                  )
                }
                label={t('manage.show_count')}
                hint={t('manage.show_count_hint')}
                checked={webinar.show_guest_count}
                disabled={saving === 'show_guest_count'}
                onChange={(next) =>
                  patch({ show_guest_count: next }, 'show_guest_count')
                }
              />
              <ToggleRow
                icon={<Hand className="h-4 w-4" />}
                label={t('manage.allow_speak')}
                hint={t('manage.allow_speak_hint')}
                checked={webinar.allow_speak_requests}
                disabled={saving === 'allow_speak_requests'}
                onChange={(next) =>
                  patch(
                    { allow_speak_requests: next },
                    'allow_speak_requests',
                  )
                }
              />
              <ToggleRow
                icon={<UserCheck className="h-4 w-4" />}
                label={t('manage.approve_self')}
                hint={t('manage.approve_self_hint')}
                checked={webinar.require_approval}
                disabled={saving === 'require_approval'}
                onChange={(next) =>
                  patch({ require_approval: next }, 'require_approval')
                }
              />
              <ToggleRow
                icon={<Lock className="h-4 w-4" />}
                label={t('manage.pin_lock')}
                hint={
                  webinar.pin_required
                    ? t('manage.pin_on_hint')
                    : t('manage.pin_off_hint')
                }
                checked={webinar.pin_required}
                disabled={saving === 'entry_pin'}
                onChange={(next) =>
                  // Turning it on mints a PIN rather than leaving an empty
                  // field to fill in: the toggle promises the room is locked,
                  // and it has to be true the moment it flips.
                  patch({ entry_pin: next ? randomPin() : null }, 'entry_pin')
                }
              />

              {webinar.pin_required && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                  <label
                    htmlFor="entry-pin"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {t('manage.room_pin')}
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <Input
                      id="entry-pin"
                      // Not type="password": the host is meant to read this out.
                      defaultValue={entryPin ?? ''}
                      key={entryPin ?? ''}
                      minLength={4}
                      maxLength={16}
                      disabled={saving === 'entry_pin'}
                      className="w-32 font-mono tracking-widest"
                      onBlur={(e) => {
                        const next = e.target.value.trim()
                        if (next === (entryPin ?? '')) return
                        if (next.length < 4 || next.length > 16) {
                          e.target.value = entryPin ?? ''
                          setError(t('manage.pin_length'))
                          return
                        }
                        void patch({ entry_pin: next }, 'entry_pin')
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving === 'entry_pin'}
                      onClick={() => void patch({ entry_pin: randomPin() }, 'entry_pin')}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {t('manage.new_pin')}
                    </Button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {t('manage.pin_share')}
                  </p>
                </div>
              )}

              {/* Seat limit lives here rather than in a card of its own: it is
                  a room rule like the toggles above it, and one number did not
                  justify its own panel. */}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                <div className="flex items-start justify-between gap-3 p-2.5 pt-0">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 text-slate-500 dark:text-slate-400">
                      <Users className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{t('form.seat_limit')}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {seatsLeft === null
                          ? t('manage.seat_unlimited')
                          : seatsLeft > 0
                            ? t.plural('manage.seats_left', webinar.capacity ?? 0, { left: seatsLeft, max: webinar.capacity ?? 0 })
                            : waitlistedCount > 0 ? t('manage.full_waiting', { count: waitlistedCount }) : t('manage.full')}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Input
                      type="number"
                      min={1}
                      placeholder="∞"
                      defaultValue={webinar.capacity ?? ''}
                      disabled={saving === 'capacity'}
                      aria-label={t('form.seat_limit')}
                      onBlur={(e) => {
                        const raw = e.target.value.trim()
                        const next = raw === '' ? null : Number(raw)
                        if (next !== null && (!Number.isFinite(next) || next < 1)) {
                          e.target.value = String(webinar.capacity ?? '')
                          return
                        }
                        if (next === webinar.capacity) return
                        void patch({ capacity: next }, 'capacity')
                      }}
                      className="w-24"
                    />
                    {saving === 'capacity' && (
                      <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                    )}
                  </div>
                </div>
                <p className="px-2.5 text-xs text-slate-500 dark:text-slate-400">
                  {t(webinar.require_approval ? 'manage.seats_approval' : 'manage.seats_auto')}
                </p>
              </div>
              </div>
            </PanelCard>
          ))}

          {/* The three emails that go out on the host's behalf, lifted out of
              Fine-tune the room (was Room settings). They are the one group here with a consequence
              outside the room — mail landing in a stranger's inbox — and they
              were buried between "show attendee count" and a Phase 6 stub. */}
          {register('communication', (
            <PanelCard
              key="communication"
              {...panelProps('communication')}
              icon={<Mail className="h-4 w-4 text-slate-500 dark:text-slate-400" />}
              title={t('manage.communication')}
              description={t('manage.communication_hint')}
            >
              <div className="space-y-1">
                <ToggleRow
                  icon={<Mail className="h-4 w-4" />}
                  label={t('form.send_confirm')}
                  hint={t('form.send_confirm_hint')}
                  checked={webinar.send_confirmation}
                  disabled={saving === 'send_confirmation'}
                  onChange={(next) =>
                    patch({ send_confirmation: next }, 'send_confirmation')
                  }
                />
                <ToggleRow
                  icon={<BellRing className="h-4 w-4" />}
                  label={t('form.send_remind')}
                  hint={
                    webinar.scheduled_at
                      ? t('manage.remind_hint')
                      : t('manage.remind_no_date')
                  }
                  checked={webinar.send_reminders}
                  disabled={saving === 'send_reminders'}
                  onChange={(next) =>
                    patch({ send_reminders: next }, 'send_reminders')
                  }
                />
                <ToggleRow
                  icon={<MailCheck className="h-4 w-4" />}
                  label={t('form.send_follow')}
                  hint={t('form.send_follow_hint')}
                  checked={webinar.send_followup}
                  disabled={saving === 'send_followup'}
                  onChange={(next) =>
                    patch({ send_followup: next }, 'send_followup')
                  }
                />
              </div>
            </PanelCard>
          ))}

          {register('openJoin', (
            <PanelCard
              key="openJoin"
              {...panelProps('openJoin')}
              icon={<DoorOpen className="h-4 w-4 text-slate-500 dark:text-slate-400" />}
              title={t('manage.open_link')}
              description={t('manage.open_hint')}
            >
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate rounded-md bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-600 dark:text-slate-300">
                  {openJoinLink(webinar.slug)}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyOpenJoinLink}
                  disabled={!webinar.open_join}
                >
                  {openCopied ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {openCopied ? t('common.copied') : t('manage.copy')}
                </Button>
              </div>
              <ToggleRow
                icon={
                  webinar.open_join ? (
                    <DoorOpen className="h-4 w-4" />
                  ) : (
                    <DoorClosed className="h-4 w-4" />
                  )
                }
                label={webinar.open_join ? t('manage.link_on') : t('manage.link_off')}
                hint={
                  webinar.open_join
                    ? t('manage.link_on_hint')
                    : t('manage.link_off_hint')
                }
                checked={webinar.open_join}
                disabled={saving === 'open_join'}
                onChange={(next) => patch({ open_join: next }, 'open_join')}
              />
              {webinar.require_approval && webinar.open_join && (
                <p className="rounded-md bg-amber-50 dark:bg-amber-950/40 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-200">
                  {t('manage.link_approval')}
                </p>
              )}
            </div>
            </PanelCard>
          ))}

          {/* Setup-time only. The questions ARE the registration form, so they
              belong in the create flow (HostNewForm has the same editor) and
              are still editable while sign-ups are open. Once the room goes
              live or ends, nobody is filling that form in again — leaving the
              editor on screen only invites edits that can't change anything. */}
          {register('questions', webinar.status === 'scheduled' && (
            <PanelCard
              key="questions"
              {...panelProps('questions')}
              icon={<Settings2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />}
              title={t('questions.title')}
              description={t('manage.questions_hint')}
            >
            <div className="space-y-3">
              <CustomQuestionsEditor
                value={questionsDraft}
                onChange={setQuestionsDraft}
                disabled={saving === 'custom_questions'}
              />
              {questionsDirty && (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving === 'custom_questions'}
                    onClick={() =>
                      patch({ custom_questions: parseQuestions(questionsDraft) }, 'custom_questions')
                    }
                  >
                    {saving === 'custom_questions' ? (
                      <><Loader2 className="h-4 w-4 animate-spin" /> {t('common.saving')}</>
                    ) : (
                      t('manage.save_questions')
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={saving === 'custom_questions'}
                    onClick={() => setQuestionsDraft(savedQuestions)}
                  >
                    {t('manage.discard')}
                  </Button>
                </div>
              )}
            </div>
            </PanelCard>
          ))}

          {register('registrations', (
            <PanelCard
              key="registrations"
              {...panelProps('registrations')}
              icon={<Users className="h-4 w-4 text-slate-500 dark:text-slate-400" />}
              title={t('manage.registrations')}
              description={
                <>
                  {t.plural('manage.registered', registrations.length)}
                  {pendingCount > 0 && (
                    <span className="font-medium text-amber-700 dark:text-amber-400">
                      {' · '}
                      {t('manage.n_pending', { count: pendingCount })}
                    </span>
                  )}
                  {waitlistedCount > 0 &&
                    ` · ${t('manage.n_waitlisted', { count: waitlistedCount })}`}
                  {walkUps.length > 0 && ` · ${t.plural('manage.walked', walkUps.length)}`}
                </>
              }
              actions={
                <button
                  type="button"
                  onClick={reloadRegistrations}
                  disabled={refreshingRegs}
                  title={t('common.refresh')}
                  className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-300 disabled:opacity-50"
                >
                  <RefreshCw
                    className={cn('h-4 w-4', refreshingRegs && 'animate-spin')}
                  />
                </button>
              }
            >
            <>
              {registrations.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t('manage.none_yet')}
                </p>
              ) : (
                <>
                  <ul className="max-h-80 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto text-sm">
                    {registrations.map((r) => {
                      const ans = r.custom_answers ?? {}
                      const answered = savedQuestions.filter((q) => (ans[q.id] ?? '').trim())
                      const attended = attendedByEmail.get(r.email.toLowerCase())
                      const noShow =
                        showNoShows && !attended && r.status === 'approved'
                      return (
                        <li key={r.id} className="flex flex-col py-2">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {r.name}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {r.email}
                          </span>
                          <span className="flex items-center gap-1.5 text-xs text-slate-400">
                            {formatWithZone(
                              new Date(r.registered_at),
                              localTimezone(),
                            )}
                            {r.confirmation_sent_at && (
                              <span
                                className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"
                                title={t('manage.emailed_at', { when: stamp(r.confirmation_sent_at) })}
                              >
                                <Mail className="h-3 w-3" />
                                {t('manage.emailed')}
                              </span>
                            )}
                            {(r.reminder_24h_sent_at || r.reminder_1h_sent_at) && (
                              <span
                                className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"
                                title={[
                                  r.reminder_24h_sent_at &&
                                    t('manage.reminded_day', { when: stamp(r.reminder_24h_sent_at) }),
                                  r.reminder_1h_sent_at &&
                                    t('manage.reminded_hour', { when: stamp(r.reminder_1h_sent_at) }),
                                ]
                                  .filter(Boolean)
                                  .join('\n')}
                              >
                                <BellRing className="h-3 w-3" />
                                {t('manage.reminded')}
                              </span>
                            )}
                            {r.followup_sent_at && (
                              <span
                                className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"
                                title={t('manage.followed_at', { when: stamp(r.followup_sent_at) })}
                              >
                                <MailCheck className="h-3 w-3" />
                                {t('manage.followed')}
                              </span>
                            )}
                          </span>
                          {/* Attendance is a fact about the person, not about
                              an email, so it sits with the status chip rather
                              than in the row of send markers above. */}
                          {(attended || noShow) && (
                            <span
                              className="mt-1 inline-flex w-fit"
                              title={
                                attended
                                  ? attended.last_left_at ? t('manage.joined_left', { when: stamp(attended.first_joined_at), left: stamp(attended.last_left_at) }) : t('manage.joined', { when: stamp(attended.first_joined_at) })
                                  : t('manage.never_joined')
                              }
                            >
                              {attended ? (
                                <ValueChip size="sm" tone="good" label={<UserCheck />}>
                                  {t('manage.attended')}
                                </ValueChip>
                              ) : (
                                <ValueChip size="sm" label={<UserX />}>
                                  {t('manage.absent')}
                                </ValueChip>
                              )}
                            </span>
                          )}
                          {r.status !== 'approved' && (
                            <span className="mt-1 inline-flex w-fit">
                              {r.status === 'waitlisted' ? (
                                <Chip size="sm">{t('manage.waitlisted')}</Chip>
                              ) : (
                                <ValueChip size="sm" tone={r.status === 'pending' ? 'warn' : 'crit'}>
                                  {r.status === 'pending' ? t('manage.awaiting') : t('manage.declined')}
                                </ValueChip>
                              )}
                            </span>
                          )}
                          {webinar.require_approval && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {r.status !== 'approved' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={statusSaving === r.id}
                                  onClick={() => void changeStatus(r, 'approved')}
                                >
                                  {statusSaving === r.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}
                                  {t('manage.approve')}
                                </Button>
                              )}
                              {r.status !== 'waitlisted' && r.status !== 'declined' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={statusSaving === r.id}
                                  onClick={() => void changeStatus(r, 'waitlisted')}
                                >
                                  {t('manage.waitlist')}
                                </Button>
                              )}
                              {r.status !== 'declined' && (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={statusSaving === r.id}
                                  onClick={() => void changeStatus(r, 'declined')}
                                >
                                  <X className="h-3 w-3" />
                                  {t('manage.decline')}
                                </Button>
                              )}
                            </div>
                          )}
                          {answered.length > 0 && (
                            <dl className="mt-1.5 space-y-1 border-l-2 border-slate-100 dark:border-slate-800 pl-2">
                              {answered.map((q) => (
                                <div key={q.id}>
                                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    {q.label}
                                  </dt>
                                  <dd className="whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
                                    {ans[q.id]}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}

              {/* Walk-ups sit outside the registrations branch on purpose: they
                  are people the registrations list can never contain, so a
                  webinar with nothing but walk-ups must still show them rather
                  than only "no one has registered yet". */}
              {walkUps.length > 0 && (
                <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {t('manage.walkups', { count: walkUps.length })} {walkUps.length}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {t('manage.walkups_hint')}
                  </p>
                  <ul className="mt-2 max-h-48 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto text-sm">
                    {walkUps.map((a) => (
                      <li key={a.email} className="flex flex-col py-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{a.name}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">{a.email}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {t('manage.joined', { when: formatWithZone(new Date(a.first_joined_at), localTimezone()) })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(registrations.length > 0 || walkUps.length > 0) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full justify-start"
                  onClick={exportRegistrationsCsv}
                  icon={<Download />}
                >
                  {t('common.export_csv')}
                </Button>
              )}
            </>
            </PanelCard>
          ))}


          {/* Everything above only registered itself. This is what renders. */}
          {panelOrder.map((id) => panelNodes[id])}

          {/* During the webinar as well as after: the file holds the chat so far. */}
          {token && <ChatDownload slug={webinar.slug} token={token} size="sm" />}

          {/* Only after the event. Before and during, the wrap-up is nothing a
              host can act on — no attendance yet, no recording to paste — and
              a link to "closing" next to the live controls is an invitation to
              misclick. "End webinar" navigates there; this is how you get back.
              An unstarted webinar that just needs closing is still reachable
              by URL, and from the webinars list. */}
          {webinar.status === 'ended' && (
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link to={`/host/w/${webinar.slug}/wrap`}>
                <Archive className="h-4 w-4" />
                {t('manage.wrap_link')}
              </Link>
            </Button>
          )}

          <button
            type="button"
            onClick={resetLayout}
            className="w-full pt-1 text-center text-xs text-slate-500 dark:text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-300"
          >
            {t('manage.reset_cards')}
          </button>
        </aside>
      </div>
    </div>
  )
}

function ToggleRow({
  icon,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  icon: React.ReactNode
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className={cn(
        'group flex w-full items-start justify-between gap-3 rounded-lg p-2.5 text-left transition',
        disabled ? 'opacity-60' : 'hover:bg-slate-50 dark:hover:bg-slate-800',
      )}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-slate-500 dark:text-slate-400">{icon}</span>
        <div>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{label}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
        </div>
      </div>
      <span
        className={cn(
          'mt-0.5 relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
          checked ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-600',
        )}
        aria-hidden
      >
        <span
          className={cn(
            'inline-block h-5 w-5 transform rounded-full bg-white dark:bg-slate-900 shadow transition-transform',
            checked ? 'translate-x-5' : 'translate-x-0.5',
          )}
        />
      </span>
    </button>
  )
}
