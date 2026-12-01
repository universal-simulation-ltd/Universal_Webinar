# Universal Webinar

> Open source — self-host free or PRO hosted by UNI SIM.

A modern, mobile-friendly webinar platform — host live Q&A with chat, reactions, and on-demand speakers.

Built as an installable PWA. Anyone can host a webinar from `/host/new`, no sign-up needed to start; the host runs the room from their own private link. Guests join with a name and email, watch the stream, chat with emoji reactions and floating hearts, and can request to come on camera for live Q&A. The host approves speakers, takes them off air, blocks repeat requests, screen-shares and can lock the room with a PIN.

## Stack

- **Frontend:** Vite + React 18 + TypeScript + Tailwind CSS
- **PWA:** `vite-plugin-pwa` (Workbox)
- **UI:** shadcn/ui primitives + lucide-react icons
- **Routing:** React Router v6
- **Realtime + DB + Auth + Storage:** Supabase *(wires up in Phase 2)*
- **Video/audio:** LiveKit Cloud *(wires up in Phase 4)*
- **Hosting:** Cloudflare Pages, served at <https://opensource.unisim.co.uk/webinar> via the `opensource-portal` Worker

## Routes

A host creates a webinar, shares the pre-registration link, and runs the room from their private host link. See [SUPABASE.md](SUPABASE.md) for one-time backend setup (~10 minutes, no card).

| Route | Page |
| --- | --- |
| `/` | Landing |
| `/w/:slug/register` | Pre-registration (name + email) |
| `/w/:slug` | Guest join (name + email at the door) |
| `/w/:slug/live` | Guest live room (video + chat — Phases 3–4) |
| `/replay/:id` | Replay of a recorded session |
| `/host/new` | Host a webinar (create one) |
| `/host/w/:slug` | The host's room: settings, registrations, speaker queue, go live |
| `/host/w/:slug/wrap` | After "End webinar": keep, replay and close decisions |

The old admin area (`/admin`, `/admin/login`, `/admin/w/:slug`) was removed on 2026-12-01; any `/admin` address now redirects to `/host/new`.

## Local development

Requires **Node 20+**.

```bash
npm install
cp .env.example .env.local   # fill in Supabase keys, see SUPABASE.md
npm run dev
```

Open <http://localhost:5173>.

To install on iOS Safari or Android Chrome: open the deployed URL, tap *Share → Add to Home Screen*.

## Build

```bash
npm run typecheck   # tsc --noEmit
npm run build       # produces dist/
npm run preview     # serve the production build locally
```

## Deploy

The hosted instance lives at <https://opensource.unisim.co.uk/webinar> — a Cloudflare Pages project served by path via the `opensource-portal` Worker, which proxies `/webinar/*` to the Pages deployment. Production builds use `base: '/webinar/'` (see [`vite.config.ts`](vite.config.ts)); local dev stays at `/`.

To self-host a fork, set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_PLATFORM_SUPABASE_URL`, `VITE_PLATFORM_SUPABASE_ANON_KEY`, then run `npm run build`. The static `dist/` output is portable — host it on any static host (Cloudflare Pages, Vercel, Netlify, the user's shared hosting via FTP, etc.). If you serve it from the domain root rather than under `/webinar/`, build with the base path overridden accordingly.

## Roadmap

This is built in phases. Each phase ends with a verification checkpoint before the next begins.

- **Phase 1** — Branded PWA shell ✅
- **Phase 2** — Supabase + admin auth + webinar CRUD + pre-registration *(current)*
- **Phase 3** — Guest join + realtime chat + reactions
- **Phase 4** — LiveKit video (admin broadcasts)
- **Phase 5** — Speaker requests + admin moderation
- **Phase 6** — PIN lock + screen-share polish
- **Phase 7** — Recording ✅ free in-browser recording + uploaded replays; cloud recording (LiveKit Egress) built, switched off — see [`docs/README.md`](docs/README.md#recording)
- **Phase 8** — PWA polish, mobile QA, custom domain

## Project structure

```
src/
  components/
    ui/                shadcn primitives (Button, Input, Card, Dialog, Label)
    Layout.tsx         Public layout (suite nav bar + footer)
    Logo.tsx           Brand mark
  lib/
    auth.tsx           Auth provider + useAuth hook (Supabase)
    brand.ts           Color tokens
    database.types.ts  Typed table rows / inserts
    db.ts              Webinar + registration data access
    slug.ts            URL-safe slug generation
    supabase.ts        Browser Supabase client
    utils.ts           cn() helper
  pages/
    Landing.tsx
    Join.tsx            Join with name + email (at door)
    Register.tsx        Pre-registration
    Live.tsx            (stubbed — Phase 3)
    NotFound.tsx
    host/
      New.tsx           Create a webinar
      Manage.tsx        The host's room (manage-token link)
      WrapUp.tsx        After the session ends
  index.css
  App.tsx
  main.tsx
supabase/
  migrations/
    0001_init.sql       Tables, RLS, realtime publication
public/
  favicon.svg
  apple-touch-icon.png
  icons/                PWA icons (192, 512, maskable)
```

## License

[AGPL-3.0-or-later](LICENSE), with an added permission for app-store distribution.
