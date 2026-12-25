// Absolute links that leave the app: the ones a host copies and a guest saves
// in their calendar. The hosted copy lives under /webinar/, so an address built
// from the origin alone is a 404. No imports, so the unit test runs it in Node.

/** `base` is Vite's BASE_URL ('/webinar/' in production, '/' in dev). */
export function absoluteLink(origin: string, base: string, path: string): string {
  return `${origin}${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

const here = (path: string) =>
  absoluteLink(window.location.origin, import.meta.env.BASE_URL, path)

export const registerLink = (slug: string) => here(`w/${slug}/register`)
export const openJoinLink = (slug: string) => here(`w/${slug}`)
export const liveRoomLink = (slug: string) => here(`w/${slug}/live`)
