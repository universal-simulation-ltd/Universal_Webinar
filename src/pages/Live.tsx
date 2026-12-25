import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  LiveKitRoom,
  VideoConference,
  useConnectionState,
  useTracks,
  VideoTrack,
  AudioTrack,
} from '@livekit/components-react'
import { ConnectionState, Track } from 'livekit-client'
import { AlertCircle, FileText, Hand, Heart, Loader2, Mic, MicOff, Users } from 'lucide-react'
import { Chip, ValueChip } from '@unisim/sdk'
import { Button } from '@/components/ui/button'
import { ActionError } from '@/components/ActionError'
import { CameraBubble } from '@/components/CameraBubble'
import { RecordingChip, RecordingWatcher } from '@/components/RecordingBadge'
import { useRecordingCopy } from '@/lib/recordingCopy'
import { CAMERA_BUBBLE_GUEST_KEY } from '@/lib/resetPrefs'
import { ChatPanel } from '@/components/ChatPanel'
import { SharedDocViewer } from '@/components/SharedDocViewer'
import { trustedSharedDocUrl } from '@/lib/sharedDoc'
import {
  FloatingReactions,
  type FloatingReactionsHandle,
} from '@/components/FloatingReactions'
import {
  type SharedDoc,
  addReaction,
  getMyAttendee,
  getSharedDoc,
  getWebinarBySlug,
  listMessages,
  listReactionsForWebinar,
  listSpeakRequests,
  raiseSpeakRequest,
  removeReaction,
  sendMessage,
  webinarRowFromRealtime,
} from '@/lib/db'
import { getErrorMessage } from '@/lib/errors'
import { getLiveKitToken, isLiveKitConfigured, LiveKitLimitError } from '@/lib/livekit'
import {
  broadcastFloatingReaction,
  joinWebinarChannel,
  leaveChannel,
} from '@/lib/realtime'
import type {
  AttendeeRow,
  MessageRow,
  ReactionRow,
  SpeakRequestRow,
  WebinarRow,
} from '@/lib/database.types'

const FLOATING_EMOJIS = ['❤️', '👏', '🎉', '🔥'] as const

// ── Video stage ────────────────────────────────────────────────────────────────
// Renders the host's published tracks (video + audio) from a LiveKit room.
// Falls back to a placeholder when the host hasn't published yet.
function HostStage({
  serverUrl,
  token,
  onRecordingChange,
}: {
  serverUrl: string
  token: string
  onRecordingChange: (recording: boolean) => void
}) {
  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      connect
      audio={false}
      video={false}
      style={{ height: '100%', width: '100%', background: 'transparent' }}
    >
      <RecordingWatcher onChange={onRecordingChange} />
      <HostStageInner />
    </LiveKitRoom>
  )
}

function HostStageInner() {
  const connectionState = useConnectionState()
  const videoTracks = useTracks([Track.Source.Camera, Track.Source.ScreenShare], {
    onlySubscribed: true,
  })
  const audioTracks = useTracks([Track.Source.Microphone], {
    onlySubscribed: true,
  })

  // Pick the screen share deliberately rather than taking videoTracks[0] and
  // hoping: with both published the array order is not guaranteed, so a guest
  // could have been shown the host's face while a slide deck went unseen.
  const screenTrack = videoTracks.find((t) => t.source === Track.Source.ScreenShare)
  const cameraTrack = videoTracks.find((t) => t.source === Track.Source.Camera)
  const hostVideoTrack = screenTrack ?? cameraTrack
  // Only a bubble when there is something behind it to sit on top of.
  const hostBubbleTrack = screenTrack ? cameraTrack : undefined
  const hostAudioTrack = audioTracks[0]

  if (connectionState === ConnectionState.Connecting) {
    return (
      <div className="absolute inset-0 grid place-items-center text-slate-300">
        <div className="text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-slate-500 dark:text-slate-400" />
          <p className="mt-2 text-sm">Connecting to live video…</p>
        </div>
      </div>
    )
  }

  if (!hostVideoTrack) {
    return (
      <div className="absolute inset-0 grid place-items-center text-slate-300">
        <p className="text-sm">Host hasn't started the camera yet.</p>
      </div>
    )
  }

  return (
    <>
      {hostAudioTrack && <AudioTrack trackRef={hostAudioTrack} />}
      <VideoTrack
        trackRef={hostVideoTrack}
        style={{
          width: '100%',
          height: '100%',
          // A shared screen is cropped by `cover` — losing the edges of a slide
          // or the taskbar you were pointing at. Contain it; a camera feed
          // still fills the frame.
          objectFit: screenTrack ? 'contain' : 'cover',
        }}
      />
      {hostBubbleTrack && (
        <CameraBubble
          trackRef={hostBubbleTrack}
          storageKey={CAMERA_BUBBLE_GUEST_KEY}
          label="Presenter camera"
        />
      )}
    </>
  )
}

// ── Speaker stage (for an approved speaker) ────────────────────────────────────
function SpeakerConferenceStage({
  serverUrl,
  token,
  onRecordingChange,
}: {
  serverUrl: string
  token: string
  onRecordingChange: (recording: boolean) => void
}) {
  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      connect
      audio
      video
      style={{ height: '100%', width: '100%', background: 'transparent' }}
    >
      <RecordingWatcher onChange={onRecordingChange} />
      <VideoConference />
    </LiveKitRoom>
  )
}

// ── Main page ────────────────────────────────────────────────────────────────
export function Live() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()

  const [webinar, setWebinar] = useState<WebinarRow | null>(null)
  // Set by the LiveKit room (RecordingWatcher): the host is recording, in their
  // browser or in the cloud.
  const [recording, setRecording] = useState(false)
  const recordingCopy = useRecordingCopy()
  const [attendee, setAttendee] = useState<AttendeeRow | null>(null)
  const [sharedDoc, setSharedDoc] = useState<SharedDoc | null>(null)
  const [messages, setMessages] = useState<MessageRow[]>([])
  const [reactions, setReactions] = useState<ReactionRow[]>([])
  const [viewerCount, setViewerCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Speak request state
  const [speakRequest, setSpeakRequest] = useState<SpeakRequestRow | null>(null)
  const [raisingHand, setRaisingHand] = useState(false)
  // Shown for a few seconds after the host takes someone off air. Being on air
  // is self-evident (your own camera appears); being taken off it is not —
  // without this the stage just quietly changes back and you are left
  // wondering whether you were cut off or something broke.
  const [offAirNotice, setOffAirNotice] = useState(false)

  // LiveKit
  const [lkToken, setLkToken] = useState<string | null>(null)
  const [lkUrl, setLkUrl] = useState<string>('')
  const [lkFetching, setLkFetching] = useState(false)
  // A free webinar's cap (full / out of time) — said plainly instead of
  // "Could not connect".
  const [lkLimit, setLkLimit] = useState<string | null>(null)

  const floatingHandleRef = useRef<FloatingReactionsHandle | null>(null)
  const channelRef = useRef<ReturnType<typeof joinWebinarChannel> | null>(null)
  const knownMessageIds = useRef<Set<string>>(new Set())

  // ── Load webinar + attendee ──────────────────────────────────────────────
  useEffect(() => {
    let active = true
    setLoading(true)
    ;(async () => {
      try {
        const w = await getWebinarBySlug(slug)
        if (!active) return
        if (!w) {
          setLoadError(`No webinar found for "${slug}".`)
          return
        }
        setWebinar(w)

        const me = await getMyAttendee(w.id)
        if (!active) return
        if (!me) {
          navigate(`/w/${w.slug}`, { replace: true })
          return
        }
        if (me.role === 'banned') {
          navigate(`/w/${w.slug}?banned=1`, { replace: true })
          return
        }
        setAttendee(me)

        const [initialMessages, initialReactions, pendingRequests] =
          await Promise.all([
            listMessages(w.id),
            listReactionsForWebinar(w.id),
            listSpeakRequests(w.id),
          ])
        if (!active) return
        setMessages(initialMessages)
        setReactions(initialReactions)
        const myRequest = pendingRequests.find((r) => r.attendee_id === me.id)
        if (myRequest) setSpeakRequest(myRequest)
        knownMessageIds.current = new Set(initialMessages.map((m) => m.id))
      } catch (err) {
        if (active) setLoadError(getErrorMessage(err, 'Could not load the room.'))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [slug, navigate])

  // ── Pick up what the host changes mid-session ────────────────────────────
  // Chiefly the shared document appearing, changing or being taken down, and
  // the room going live or ending.
  //
  // This used to be a 15-second poll, written that way because nobody had
  // established that a CDC payload for a `webinars` UPDATE couldn't carry
  // `manage_token`. It can't: Realtime filters columns by the subscriber's
  // grants, verified against prod on 2026-08-05 (SUPABASE.md). So the row now
  // arrives on the channel this page already holds — see the onWebinarUpdate
  // handler below — and this is only the fallback path for when it doesn't.
  //
  // ⚠️ A realtime payload is NOT filtered by WEBINAR_COLUMNS, so it is narrowed
  // by `webinarRowFromRealtime` rather than trusted to match. A full refetch
  // through `getWebinarBySlug` is by definition the right shape.
  const refreshWebinar = useCallback(async () => {
    try {
      const next = await getWebinarBySlug(slug)
      if (next) setWebinar(next)
    } catch {
      // Best-effort. The subscription is the primary path; a failed catch-up
      // read shouldn't put an error on a room that is otherwise working.
    }
  }, [slug])

  // Fallback 2 of 2 (the other is the refetch on every (re)SUBSCRIBED). A tab
  // that has been in the background — a phone with the screen off, most often —
  // can have had its socket killed by the OS without the client noticing yet,
  // so anything the host changed while it was away would never arrive. Reading
  // once on the way back costs a single request at the moment somebody is
  // actually looking, which is cheaper than any poll and covers the one case a
  // reconnect can't.
  const roomLoaded = webinar !== null
  useEffect(() => {
    if (!roomLoaded) return
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refreshWebinar()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [roomLoaded, refreshWebinar])

  // ── The shared document (platform 0253) ──────────────────────────────────
  // Read through the PIN-gated RPC rather than from the row: in a PIN room the
  // document is only for people who got in with the PIN. Re-read whenever the
  // row changes (updated_at moves on every host edit, and it arrives over
  // realtime) and once we have an attendee row, which is what the RPC checks.
  const docWebinarId = webinar?.id ?? null
  const webinarUpdatedAt = webinar?.updated_at ?? null
  const attendeeRowId = attendee?.id ?? null
  useEffect(() => {
    if (!docWebinarId) return
    let cancelled = false
    void getSharedDoc(docWebinarId).then((doc) => {
      if (!cancelled) setSharedDoc(doc)
    })
    return () => {
      cancelled = true
    }
  }, [docWebinarId, webinarUpdatedAt, attendeeRowId])

  // ── Fetch LiveKit token when webinar goes live ───────────────────────────
  useEffect(() => {
    if (!webinar || !attendee || webinar.status !== 'live' || lkToken) return
    if (!isLiveKitConfigured()) return

    setLkFetching(true)
    const role = attendee.role === 'speaker' ? 'speaker' : 'viewer'
    getLiveKitToken(webinar.id, attendee.id, role)
      .then(({ token, url }) => {
        setLkToken(token)
        setLkUrl(url)
      })
      .catch((err) => {
        // Non-fatal; fall back to placeholder — naming a free webinar's cap.
        if (err instanceof LiveKitLimitError) setLkLimit(err.message)
      })
      .finally(() => setLkFetching(false))
  }, [webinar, attendee, lkToken])

  // ── Realtime subscription ────────────────────────────────────────────────
  // Identity of the room and of this guest, pulled out as primitives so the
  // effect below does not depend on the `webinar` / `attendee` objects.
  //
  // ⚠️ Load-bearing now that host edits arrive on this channel. Depending on
  // the webinar object meant every change to the row tore the channel down and
  // rebuilt it — merely wasteful when the row only changed on a 15s poll (which
  // dropped and re-tracked presence every 15 seconds), but with the webinars
  // subscription in the same channel it is a loop: update → new object →
  // rebuild → SUBSCRIBED → refetch → new object → rebuild.
  const webinarId = webinar?.id ?? null
  const webinarSlug = webinar?.slug ?? null
  const attendeeId = attendee?.id ?? null
  const attendeeName = attendee?.name ?? null
  const attendeeRole = attendee?.role ?? null

  useEffect(() => {
    if (!webinarId || !webinarSlug || !attendeeId || !attendeeName) return
    const channel = joinWebinarChannel(
      webinarId,
      { attendeeId, name: attendeeName },
      {
        onMessageInsert: (row) => {
          if (knownMessageIds.current.has(row.id)) return
          knownMessageIds.current.add(row.id)
          setMessages((prev) => [...prev, row])
        },
        onMessageUpdate: (row) => {
          setMessages((prev) => prev.map((m) => (m.id === row.id ? row : m)))
        },
        onReactionInsert: (row) => {
          setReactions((prev) =>
            prev.some((r) => r.id === row.id) ? prev : [...prev, row],
          )
        },
        onReactionDelete: (id) => {
          setReactions((prev) => prev.filter((r) => r.id !== id))
        },
        onFloatingReaction: ({ emoji }) => {
          floatingHandleRef.current?.spawn(emoji)
        },
        onPresence: setViewerCount,
        // The host changed the room under us. The payload is narrowed to the
        // columns a `select` would have returned and MERGED over what we hold,
        // so a column the database hasn't granted us leaves its last known
        // value alone rather than blanking it — a replace would silently turn
        // an unlisted column into `undefined` mid-session.
        onWebinarUpdate: (row) => {
          const patch = webinarRowFromRealtime(row)
          setWebinar((prev) => (prev ? { ...prev, ...patch } : prev))
        },
        // Fallback 1 of 2. Runs on the first subscribe (harmless — the row was
        // just loaded) and, crucially, again after every reconnect, so a
        // dropped socket costs one stale window instead of the rest of the
        // session. Without it, replacing the poll would have traded "15 seconds
        // behind" for "never updates again".
        onSubscribed: () => {
          void refreshWebinar()
        },
        onAttendeeUpdate: (row) => {
          if (row.id !== attendeeId) return
          if (row.role === 'banned') {
            navigate(`/w/${webinarSlug}?banned=1`, { replace: true })
            return
          }
          if (row.left_at) {
            navigate(`/w/${webinarSlug}?kicked=1`, { replace: true })
            return
          }
          const promoted = attendeeRole !== 'speaker' && row.role === 'speaker'
          const demoted = attendeeRole === 'speaker' && row.role !== 'speaker'
          setAttendee(row)
          // A LiveKit token has `canPublish` baked in at mint time, so a role
          // change invalidates whichever one this browser is holding. Dropping
          // it makes the fetch effect above mint a fresh one for the new role.
          //
          // ⚠️ This must NOT be conditional on there being no token yet, which
          // is what it used to say. A guest in a live room ALWAYS already holds
          // a viewer token — precisely the case where a promotion has to
          // replace it — so being put on air swapped them onto the speaker
          // stage still carrying `canPublish: false`, and their camera and mic
          // buttons then failed for no visible reason.
          if (promoted || demoted) setLkToken(null)
          if (demoted) {
            // Their request is spent. Clearing it is what puts the "Request to
            // speak" button back, rather than leaving them on an 'approved'
            // request that renders nothing at all.
            setSpeakRequest(null)
            setOffAirNotice(true)
          }
          if (promoted) setOffAirNotice(false)
        },
        onSpeakRequestUpdate: (row) => {
          if (row.attendee_id === attendeeId) {
            setSpeakRequest(row)
          }
        },
      },
    )
    channelRef.current = channel
    return () => {
      channelRef.current = null
      void leaveChannel(channel)
    }
    // `lkToken` is deliberately NOT a dependency: the handlers no longer read
    // it, and leaving it in tore the whole channel down and rebuilt it every
    // time a token arrived.
  }, [
    webinarId,
    webinarSlug,
    attendeeId,
    attendeeName,
    attendeeRole,
    navigate,
    refreshWebinar,
  ])

  // Clear the off-air line on its own rather than leaving it up for the rest of
  // the session — by then it is telling someone something they worked out
  // several minutes ago.
  useEffect(() => {
    if (!offAirNotice) return
    const id = setTimeout(() => setOffAirNotice(false), 10_000)
    return () => clearTimeout(id)
  }, [offAirNotice])

  const handleSend = useCallback(
    async (content: string) => {
      if (!webinar || !attendee) return
      await sendMessage(webinar.id, attendee.id, content)
    },
    [webinar, attendee],
  )

  const handleAddReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!attendee) return
      await addReaction(messageId, attendee.id, emoji)
    },
    [attendee],
  )

  const handleRemoveReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!attendee) return
      await removeReaction(messageId, attendee.id, emoji)
    },
    [attendee],
  )

  const handleFloating = useCallback(
    async (emoji: string) => {
      if (!attendee || !channelRef.current) return
      floatingHandleRef.current?.spawn(emoji)
      await broadcastFloatingReaction(channelRef.current, {
        emoji,
        fromName: attendee.name,
      })
    },
    [attendee],
  )

  const handleRaiseHand = useCallback(async () => {
    if (!webinar || !attendee || speakRequest?.status === 'pending') return
    setRaisingHand(true)
    try {
      const req = await raiseSpeakRequest({
        webinar_id: webinar.id,
        attendee_id: attendee.id,
      })
      setSpeakRequest(req)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send request.'))
    } finally {
      setRaisingHand(false)
    }
  }, [webinar, attendee, speakRequest])

  // ── Render ───────────────────────────────────────────────────────────────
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
        <div className="mx-auto max-w-md text-center">
          <h1 className="text-xl font-semibold">{loadError ?? 'Room unavailable'}</h1>
          <Button asChild className="mt-6" variant="outline">
            <Link to="/">Go home</Link>
          </Button>
        </div>
      </div>
    )
  }

  const isSpeaker = attendee?.role === 'speaker'
  const lkReady = lkToken && lkUrl && isLiveKitConfigured()
  // Only a document in this project's own bucket reaches the page — see
  // trustedSharedDocUrl for why the column alone can't be trusted.
  const sharedDocUrl = trustedSharedDocUrl(sharedDoc?.url ?? null)
  const sharedDocName = sharedDoc?.name ?? 'Shared document'

  return (
    <div className="container py-6">
      <ActionError message={error} onDismiss={() => setError(null)} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {webinar.logo_url && (
            <img
              src={webinar.logo_url}
              alt={webinar.company_name ?? ''}
              className="h-10 w-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-white object-contain p-1"
            />
          )}
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {webinar.title}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {webinar.company_name ? `${webinar.company_name} · ` : ''}
              Welcome{attendee ? `, ${attendee.name.split(' ')[0]}` : ''} —
              enjoy the show.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {webinar.show_guest_count && viewerCount > 0 && (
            <ValueChip label={<Users />}>{viewerCount} watching</ValueChip>
          )}
          {recording && <RecordingChip />}
          {webinar.status === 'live' ? (
            <ValueChip tone="crit">
              <span className="mr-1.5 h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />
              LIVE
            </ValueChip>
          ) : (
            <Chip size="sm">Waiting to start</Chip>
          )}
        </div>
      </div>

      {/* Consent: say it in words as well as with the badge, once, at the top. */}
      {recording && (
        <div
          role="status"
          className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-sm text-red-900 dark:text-red-200"
        >
          <span aria-hidden className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-red-600" />
          {recordingCopy.inRoomNotice}
        </div>
      )}

      {attendee?.muted_by_admin && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200">
          <MicOff className="h-4 w-4 shrink-0" />
          The host has muted you. You can still read the chat.
        </div>
      )}

      {/* Being put on air changes the video panel from something you watch into
          something you are in, which is a big enough surprise to say out loud —
          and the camera and mic are NOT switched on for them, so somebody has
          to mention where the buttons are. */}
      {isSpeaker && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-green-200 dark:border-green-900 bg-green-50 dark:bg-green-950/40 px-4 py-2.5 text-sm text-green-900 dark:text-green-200">
          <Mic className="h-4 w-4 shrink-0" />
          The host has put you on air. Use the camera and microphone buttons
          under the video to join in — everyone in the room can see and hear
          you.
        </div>
      )}

      {offAirNotice && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-300">
          <MicOff className="h-4 w-4 shrink-0" />
          You're off air now — your camera and microphone are off. You can carry
          on watching and chatting, and raise your hand again any time.
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <div className="relative aspect-video overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 shadow-soft">
            {isSpeaker && lkReady ? (
              <SpeakerConferenceStage serverUrl={lkUrl} token={lkToken!} onRecordingChange={setRecording} />
            ) : lkReady ? (
              <HostStage serverUrl={lkUrl} token={lkToken!} onRecordingChange={setRecording} />
            ) : (
              <div className="absolute inset-0 grid place-items-center text-center text-slate-300">
                <div>
                  {lkFetching ? (
                    <Loader2 className="mx-auto h-8 w-8 animate-spin text-slate-500 dark:text-slate-400" />
                  ) : webinar.status === 'live' ? (
                    <>
                      <AlertCircle className="mx-auto h-8 w-8 text-slate-500 dark:text-slate-400" />
                      <p className="mt-2 text-sm">
                        {lkLimit
                          ? lkLimit
                          : isLiveKitConfigured()
                            ? 'Could not connect to video stream.'
                            : 'Live video coming soon.'}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm">
                      Video will appear when the host goes live.
                    </p>
                  )}
                </div>
              </div>
            )}
            <FloatingReactions
              registerHandle={(h) => (floatingHandleRef.current = h)}
            />
          </div>

          {/* Shown BELOW the video rather than replacing it: the host may be
              talking over the document, and a guest who loses the speaker to
              see a slide has lost the webinar. Scrolling, zooming and paging
              are the browser's own — nothing here follows the host's page. */}
          {sharedDocUrl && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-soft">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5">
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                  <FileText className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                  <span className="truncate">
                    {sharedDocName}
                  </span>
                </span>
                <a
                  href={sharedDocUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-xs text-brand-700 dark:text-brand-400 underline underline-offset-2"
                >
                  Open ↗
                </a>
              </div>
              <SharedDocViewer
                url={sharedDocUrl}
                name={sharedDocName}
                className="h-[480px]"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {/* A host who has stopped this person asking doesn't get told
                again — the button simply goes. The insert trigger from 0097
                is the actual enforcement; hiding it is just manners. */}
            {webinar.allow_speak_requests &&
              !isSpeaker &&
              !attendee?.speak_blocked && (
                <SpeakRequestButton
                  speakRequest={speakRequest}
                  loading={raisingHand}
                  onRaise={handleRaiseHand}
                />
              )}
            {isSpeaker && (
              <ValueChip tone="good">You're on air</ValueChip>
            )}
            <div className="flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1 shadow-soft">
              <Heart className="h-3.5 w-3.5 text-brand-500" />
              {FLOATING_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleFloating(emoji)}
                  className="text-base leading-none p-1 hover:scale-125 transition-transform"
                  aria-label={`Send ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside className="flex h-[600px] flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-soft">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Chat</h2>
            {attendee?.muted_by_admin && (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                muted by host
              </span>
            )}
          </div>
          <div className="flex-1 min-h-0">
            <ChatPanel
              messages={messages}
              reactions={reactions}
              currentAttendeeId={attendee?.id ?? null}
              isAdmin={false}
              readOnly={attendee?.muted_by_admin}
              onSend={handleSend}
              onAddReaction={handleAddReaction}
              onRemoveReaction={handleRemoveReaction}
            />
          </div>
        </aside>
      </div>
    </div>
  )
}

function SpeakRequestButton({
  speakRequest,
  loading,
  onRaise,
}: {
  speakRequest: SpeakRequestRow | null
  loading: boolean
  onRaise: () => void
}) {
  if (speakRequest?.status === 'pending') {
    return (
      <Button variant="secondary" disabled>
        <Hand className="h-4 w-4" />
        Request sent — waiting…
      </Button>
    )
  }
  if (speakRequest?.status === 'approved') {
    // They're on air (or a beat away from it — the two realtime events can
    // arrive either way round); the "You're on air" badge is what shows. Being
    // taken back off air clears the request, so this can't strand anyone
    // buttonless afterwards.
    return null
  }
  if (speakRequest?.status === 'denied') {
    return (
      <Button variant="outline" disabled>
        <Hand className="h-4 w-4" />
        Request denied by host
      </Button>
    )
  }
  return (
    <Button onClick={onRaise} disabled={loading}>
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Hand className="h-4 w-4" />
      )}
      Request to speak
    </Button>
  )
}
