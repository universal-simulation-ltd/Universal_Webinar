import { useState } from 'react'
import {
  LiveKitRoom,
  useLocalParticipant,
  useConnectionState,
  VideoTrack,
  useTracks,
} from '@livekit/components-react'
import { ConnectionState, Track } from 'livekit-client'
import { Camera, CameraOff, Loader2, Mic, MicOff, MonitorUp } from 'lucide-react'
import { ValueChip } from '@unisim/sdk'
import { Button } from '@/components/ui/button'
import { CameraBubble } from '@/components/CameraBubble'
import { RecordControl } from '@/components/RecordControl'
import type { WebinarRow } from '@/lib/database.types'
import { RecordingChip } from '@/components/RecordingBadge'
import { useRoomRecording } from '@/lib/recordingSignal'
import { CAMERA_BUBBLE_HOST_KEY } from '@/lib/resetPrefs'
import { cn } from '@/lib/utils'
import { useT } from '@/i18n'

/**
 * The host's end of the stage: connect, publish, and see what the room sees.
 *
 * Nothing here starts on its own. Joining a LiveKit room grabs the camera and
 * the microphone, and doing that the moment a host opens their management page
 * — potentially hours before the session, quite possibly in an open-plan
 * office — is not a defensible default. `connect` only flips once they press
 * Go on air, and every device starts off.
 */
export function HostBroadcast({
  serverUrl,
  token,
  onLeave,
  slug,
  title,
  manageToken,
  webinarId,
  onReplay,
}: {
  serverUrl: string
  token: string
  onLeave: () => void
  /** For "Record this webinar": the file name, and the cloud option's credential. */
  slug: string
  title: string
  manageToken: string | null
  /** For "Upload as replay" straight after Stop. */
  webinarId?: string
  onReplay?: (next: WebinarRow) => void
}) {
  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      connect
      // Both off at connect time; the controls below turn them on. Passing
      // `video`/`audio` true here would prompt for the camera during connect,
      // before the host has chosen anything.
      video={false}
      audio={false}
      onDisconnected={onLeave}
      style={{ height: '100%', width: '100%', background: 'transparent' }}
    >
      <HostBroadcastInner slug={slug} title={title} manageToken={manageToken} webinarId={webinarId} onReplay={onReplay} />
    </LiveKitRoom>
  )
}

function HostBroadcastInner({
  slug,
  title,
  manageToken,
  webinarId,
  onReplay,
}: {
  slug: string
  title: string
  manageToken: string | null
  webinarId?: string
  onReplay?: (next: WebinarRow) => void
}) {
  const t = useT()
  const connectionState = useConnectionState()
  const recording = useRoomRecording()
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled, isScreenShareEnabled } =
    useLocalParticipant()
  const [busy, setBusy] = useState<string | null>(null)
  const [deviceError, setDeviceError] = useState<string | null>(null)

  // Show the host exactly what the room is looking at: the screen share as the
  // main view when there is one, with the camera as a bubble over it, so they
  // can see whether their face is covering the thing they're presenting.
  const tracks = useTracks([Track.Source.ScreenShare, Track.Source.Camera], {
    onlySubscribed: false,
  })
  const own = tracks.filter((t) => t.participant.isLocal)
  const screen = own.find((t) => t.source === Track.Source.ScreenShare)
  const camera = own.find((t) => t.source === Track.Source.Camera)
  const main = screen ?? camera
  const bubble = screen ? camera : undefined

  async function toggle(what: 'camera' | 'mic' | 'screen') {
    setBusy(what)
    setDeviceError(null)
    try {
      if (what === 'camera') {
        await localParticipant.setCameraEnabled(!isCameraEnabled)
      } else if (what === 'mic') {
        await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)
      } else {
        await localParticipant.setScreenShareEnabled(!isScreenShareEnabled)
      }
    } catch (err) {
      // Refusing the browser prompt lands here, and so does "no camera on this
      // machine". Both are the host's to resolve, so say which happened rather
      // than leaving a button that silently doesn't work.
      const msg = err instanceof Error ? err.message : String(err)
      setDeviceError(
        /permission|denied|notallowed/i.test(msg)
          ? t(what === 'mic' ? 'stage.blocked_mic' : what === 'camera' ? 'stage.blocked_camera' : 'stage.blocked_screen')
          : /notfound|no device/i.test(msg)
            ? t(what === 'mic' ? 'stage.no_mic' : 'stage.no_camera')
            : msg,
      )
    } finally {
      setBusy(null)
    }
  }

  const connecting =
    connectionState === ConnectionState.Connecting ||
    connectionState === ConnectionState.Reconnecting

  return (
    <div className="flex h-full flex-col">
      {/* What the camera or screen is capturing: the suite's Viewfinder
          (BRANDING.md → Boxes, D), its brackets round the picture. The leading
          corner lights once something is in frame; until then all four are
          muted. */}
      <div className={`u-box u-box--frame bg-transparent p-1.5${main ? '' : ' u-box--empty'}`}>
      <div className="relative aspect-video overflow-hidden rounded-md bg-slate-900">
        {main ? (
          <>
            <VideoTrack
              trackRef={main}
              className="h-full w-full object-contain"
            />
            {bubble && (
              <CameraBubble
                trackRef={bubble}
                storageKey={CAMERA_BUBBLE_HOST_KEY}
                label={t('stage.your_camera')}
              />
            )}
          </>
        ) : (
          <div className="absolute inset-0 grid place-items-center text-center text-sm text-slate-300">
            <div>
              {connecting ? (
                <>
                  <Loader2 className="mx-auto h-8 w-8 animate-spin text-slate-500 dark:text-slate-400" />
                  <p className="mt-2">{t('stage.connecting')}</p>
                </>
              ) : (
                <>
                  <Camera className="mx-auto h-8 w-8 text-slate-500 dark:text-slate-400" />
                  <p className="mt-2">
                    {t('stage.on_air_hint')}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t('stage.nobody_yet')}
                  </p>
                </>
              )}
            </div>
          </div>
        )}
        {connectionState === ConnectionState.Connected && (
          <span className="absolute left-3 top-3 flex gap-2">
            <ValueChip tone="crit">
              <span className="mr-1.5 h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />
              {t('stage.on_air')}
            </ValueChip>
            {recording && <RecordingChip />}
          </span>
        )}
      </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          classic
          variant={isCameraEnabled ? 'default' : 'outline'}
          size="sm"
          disabled={busy !== null || connecting}
          onClick={() => void toggle('camera')}
        >
          {busy === 'camera' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isCameraEnabled ? (
            <Camera className="h-4 w-4" />
          ) : (
            <CameraOff className="h-4 w-4" />
          )}
          {isCameraEnabled ? t('stage.camera_on') : t('stage.camera_off')}
        </Button>

        <Button
          type="button"
          classic
          variant={isMicrophoneEnabled ? 'default' : 'outline'}
          size="sm"
          disabled={busy !== null || connecting}
          onClick={() => void toggle('mic')}
        >
          {busy === 'mic' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isMicrophoneEnabled ? (
            <Mic className="h-4 w-4" />
          ) : (
            <MicOff className="h-4 w-4" />
          )}
          {isMicrophoneEnabled ? t('stage.mic_on') : t('stage.mic_off')}
        </Button>

        <Button
          type="button"
          classic
          variant={isScreenShareEnabled ? 'default' : 'outline'}
          size="sm"
          disabled={busy !== null || connecting}
          onClick={() => void toggle('screen')}
        >
          {busy === 'screen' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MonitorUp className="h-4 w-4" />
          )}
          {isScreenShareEnabled ? t('stage.stop_sharing') : t('stage.share_screen')}
        </Button>

        <span
          className={cn(
            'ml-auto text-xs',
            connectionState === ConnectionState.Connected
              ? 'text-slate-500 dark:text-slate-400'
              : 'text-amber-700 dark:text-amber-400',
          )}
        >
          {connectionState === ConnectionState.Connected
            ? t('stage.connected')
            : connectionState === ConnectionState.Reconnecting
              ? t('stage.reconnecting')
              : t(connecting ? 'stage.connecting' : 'stage.offline')}
        </span>
      </div>

      {deviceError && (
        <p className="mt-2 text-xs text-red-600 dark:text-red-400">{deviceError}</p>
      )}

      <RecordControl slug={slug} title={title} manageToken={manageToken} webinarId={webinarId} onReplay={onReplay} />
    </div>
  )
}
