import type { WebinarInsert, WebinarRow } from './database.types'

// Hosting a past webinar again: which of its settings the new one takes. The
// time, the people, the PIN, the recording and the shared document belong to
// the old one and stay with it. No runtime imports, for the unit test.

export type HostAgainSettings = Pick<
  WebinarInsert,
  | 'title'
  | 'description'
  | 'capacity'
  | 'custom_questions'
  | 'company_name'
  | 'logo_url'
  | 'show_guest_count'
  | 'allow_speak_requests'
  | 'send_confirmation'
  | 'send_reminders'
  | 'send_followup'
  | 'require_approval'
  | 'open_join'
>

export function hostAgainSettings(w: WebinarRow): HostAgainSettings {
  return {
    title: w.title,
    description: w.description,
    capacity: w.capacity,
    custom_questions: w.custom_questions,
    company_name: w.company_name,
    logo_url: w.logo_url,
    show_guest_count: w.show_guest_count,
    allow_speak_requests: w.allow_speak_requests,
    send_confirmation: w.send_confirmation,
    send_reminders: w.send_reminders,
    send_followup: w.send_followup,
    require_approval: w.require_approval,
    open_join: w.open_join,
  }
}

export const hostAgainPath = (slug: string) => `/host/new?from=${encodeURIComponent(slug)}`
