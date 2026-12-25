import type { RegistrationRow, WebinarRow, WebinarUpdate } from './database.types'

// What changing a webinar's details sends to the server: only what changed.
// No runtime imports, so the unit test runs it in Node.

export type DetailsProblem = 'title' | 'past'

export interface DetailsForm {
  title: string
  description: string
  /** A datetime-local value in the host's own time zone, or '' for no date. */
  when: string
}

type Current = Pick<WebinarRow, 'title' | 'description' | 'scheduled_at'>

export function detailsPatch(
  current: Current,
  form: DetailsForm,
  now: number,
): { patch: WebinarUpdate; problem: DetailsProblem | null } {
  const patch: WebinarUpdate = {}
  const title = form.title.trim()
  if (!title) return { patch, problem: 'title' }
  if (title !== current.title) patch.title = title
  const description = form.description.trim()
  if (description !== (current.description ?? '').trim()) patch.description = description

  const next = form.when ? new Date(form.when).getTime() : null
  const before = current.scheduled_at ? Date.parse(current.scheduled_at) : null
  // The field holds whole minutes, so compare in minutes: opening the editor
  // on a time saved with seconds isn't a change.
  const minute = (ms: number | null) => (ms === null ? null : Math.floor(ms / 60_000))
  if (minute(next) !== minute(before)) {
    if (next !== null && !(next > now)) return { patch: {}, problem: 'past' }
    patch.scheduled_at = next === null ? null : new Date(next).toISOString()
  }
  return { patch, problem: null }
}

/** Who a host should tell about a change: everyone who asked for a place and
 *  wasn't turned down, once each. */
export function emailsToTell(
  registrations: Pick<RegistrationRow, 'email' | 'status'>[],
): string[] {
  return [
    ...new Set(
      registrations.filter((r) => r.status !== 'declined').map((r) => r.email.toLowerCase()),
    ),
  ]
}
