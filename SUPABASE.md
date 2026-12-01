# Supabase setup

This walks you through the **one-time backend setup** for Universal Webinar. Total time: ~10 minutes. No credit card required.

You'll create a Supabase project, run the migration SQL, and paste two env vars locally and on Vercel.

---

## 1. Create the Supabase project

1. Go to <https://supabase.com/dashboard> and sign in (GitHub login is easiest).
2. Click **New project**.
3. Fill in:
   - **Name**: `universal-webinar` (or anything you like)
   - **Database password**: generate a strong one and save it in your password manager. You won't need it day-to-day.
   - **Region**: pick the one nearest you (e.g. London for UK).
   - **Plan**: Free.
4. Click **Create new project**. Wait ~2 minutes for provisioning.

---

## 2. Run the migration SQL

In **SQL Editor → New query**, paste each migration file in order and click **Run** for each. You should see *"Success. No rows returned."*

1. [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) — creates the tables, base RLS, and the Realtime publication.
2. [`supabase/migrations/0002_phase3_chat.sql`](supabase/migrations/0002_phase3_chat.sql) — adds the guest-chat RLS policies, identity helper functions, and the `author_name` trigger.
3. [`supabase/migrations/0003_multihost.sql`](supabase/migrations/0003_multihost.sql) — pivots to multi-host SaaS: adds host-email / company / logo fields to webinars, the `manage_token`-based RPC for unverified hosts, the OTP-verification RPC, and the `logos` storage bucket. Pins `is_admin()` to `accounts@unisim.co.uk` so OTP-verified hosts don't inherit platform-admin rights.
4. [`supabase/migrations/0005_registration_list.sql`](supabase/migrations/0005_registration_list.sql) — the read counterpart of the `manage_token` write RPC: `list_registrations_by_token(slug, token)` lets an unverified host see their own registrations on `/host/w/:slug`. Also tightens the authenticated registration policies so an OTP-verified host only sees / manages registrations for their own webinars (the old policy let any host read every host's registrant emails).

(`0004_phase4_livekit.sql` is the Phase 4 video migration — see the LiveKit section below; run it when you reach Phase 4.)

All migrations are idempotent and safe to re-run.

---

## 3. No admin user needed

Earlier versions had an admin sign-in at `/admin/login` and an admin dashboard. That area was removed on 2026-12-01 (any `/admin` address now redirects to `/host/new`). Hosts create a webinar at `/host/new` and run it from their private host link (`/host/w/:slug`), so there is no account to create here.

> Leave email sign-ups **on** under **Authentication → Providers → Email**: hosts confirm their address with a one-time code when they go live, and that creates their account.

---

## 4. Get your project credentials

In **Project Settings → API** (left nav, near the bottom), copy:

- **Project URL** (e.g. `https://abcdefgh.supabase.co`) → goes into `VITE_SUPABASE_URL`
- **anon / public** API key (the long JWT under "Project API keys") → goes into `VITE_SUPABASE_ANON_KEY`

> Use the **anon** key, not the `service_role` key. The anon key is safe in the browser; the service_role key is **not** — never put it in `VITE_*` vars.

---

## 5. Configure local development

In the project root, create a file `.env.local`:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT-ID.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGci...your-anon-key
```

Then:

```bash
npm run dev
```

Open <http://localhost:5173/host/new> and create a webinar. You should land on its host page.

---

## 6. Configure Vercel

In your Vercel project → **Settings → Environment Variables**, add the same two variables:

| Name | Value | Environments |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://YOUR-PROJECT-ID.supabase.co` | Production, Preview, Development |
| `VITE_SUPABASE_ANON_KEY` | `eyJhbGci...` | Production, Preview, Development |

Click **Save**, then **Deployments → … → Redeploy** to apply.

---

## 7. Verify end-to-end

1. **Create a webinar**: open `https://your-vercel-url/host/new` and fill in the form. You land on the host page (`/host/w/:slug`).
2. **Copy the registration link** from the host page (top of the page).
3. **Open it in another browser / incognito**, fill in name + email, submit.
4. Back on the host page: your registration appears in the **Registrations** panel.

If all four steps work, the backend is set up. 🎉

---

## Troubleshooting

**"Supabase isn't connected"** banner on the login page
> Env vars aren't loaded. Restart `npm run dev` after creating `.env.local`. On Vercel, you must redeploy after adding env vars.

**Login error: "Invalid login credentials"**
> The email/password don't match. Either the user wasn't created, the email wasn't auto-confirmed (try the *"Auto Confirm User"* step again), or the password is wrong.

**"new row violates row-level security policy"** when registering as a guest
> RLS denied the insert. Verify the migration ran cleanly — the `registrations anon insert` policy must exist. Re-run `0001_init.sql`; it's idempotent.

**"Could not find the table 'public.webinars'"**
> The migration didn't run. Re-run it from the SQL editor.

**Realtime not working** (relevant in Phase 3+)
> Confirm under **Database → Replication** that `webinars`, `messages`, `reactions`, `speak_requests`, `attendees` are in the `supabase_realtime` publication. The migration adds them, but you can re-toggle from the UI if anything looks off.

**Is it safe for `webinars` to be in that publication, when the table holds `manage_token`?** — **Yes. Verified against prod on 2026-08-05, don't re-litigate it.**
> Realtime honours **column-level grants**, not just row-level RLS. Two subscribers — one holding only the shipped anon key, one on an anonymous guest session — were subscribed to `postgres_changes` on `public.webinars` while a row was inserted and then updated through `update_webinar_by_token` (a `security definer` function, i.e. the write ran as the table owner). Both received **32 columns**, and **neither `manage_token` nor `entry_pin` was among them** — the revokes from migrations 0067/0068 and 0102 cover the replication path exactly as they cover PostgREST.
>
> Consequences: nothing needs dropping from the publication, and no token needs rotating. It also means a `postgres_changes` subscription on `webinars` **is** available for host-driven live updates — which is what the guest page now uses (`joinWebinarChannel` → `onWebinarUpdate`), replacing the 15-second poll it used to run. Two caveats if you build on it: a subscriber only receives events for rows its RLS lets it read, and any column added to `webinars` is public over realtime the moment it exists unless `sync_webinar_public_column_grants()` revokes it — which is another reason that call is mandatory at the end of every migration touching this table.
>
> Re-verified 2026-08-05 on the guest page's exact channel (nine bindings + presence, on an anonymous guest session): three `update_webinar_by_token` writes each arrived as **32 columns**, matching `WEBINAR_COLUMN_NAMES` exactly, with no `manage_token` and no `entry_pin` — including the write that *set* a PIN, where only the trigger-maintained `pin_required` mirror came through.

---

## Phase 4 — LiveKit video setup

Phase 4 adds live video and audio for the host, approved speakers, and all viewers.

**Free tier note:** LiveKit Cloud gives you 25,000 participant-minutes/month for free — no credit card needed. A 1-hour webinar with 50 viewers uses ~3,000 participant-minutes, so you can run roughly 8 webinars like that per month before paying anything (~$0.006/participant-minute after that).

---

### Step 1 — Create a LiveKit Cloud project

1. Go to <https://livekit.io/cloud> and sign up (GitHub login works).
2. Click **New Project**.
3. Give it a name (e.g. `universal-webinar`) and pick the region nearest your audience (London for UK).
4. Click **Create**.
5. On the project dashboard, note the **WebSocket URL** — it looks like `wss://universal-webinar-abc123.livekit.cloud`. Copy this.
6. In the left nav, go to **Settings → Keys**.
7. Click **Generate new key**.
8. Copy the **API Key** (starts with `API...`) and the **Secret Key** (a long random string). Save both somewhere safe — the secret is only shown once.

---

### Step 2 — Add env vars locally

Open `Universal_Apps/Universal_Webinar/.env.local` (create it if it doesn't exist) and add:

```
VITE_LIVEKIT_URL=wss://YOUR-PROJECT.livekit.cloud
```

Replace `wss://YOUR-PROJECT.livekit.cloud` with the WebSocket URL you copied in Step 1.

Your full `.env.local` will look something like:

```
VITE_SUPABASE_URL=https://abcdefgh.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGci...
VITE_LIVEKIT_URL=wss://universal-webinar-abc123.livekit.cloud
```

Restart `npm run dev` after editing the file.

---

### Step 3 — Add LiveKit secrets to Supabase

The Edge Function that mints LiveKit tokens needs the API key and secret server-side (never in the browser).

1. Go to your Supabase dashboard → your Universal Webinar project.
2. Left nav → **Project Settings → Edge Functions**.
3. Click **Add new secret** for each of the three values:

| Name | Value |
|---|---|
| `LIVEKIT_API_KEY` | the API Key from Step 1 |
| `LIVEKIT_API_SECRET` | the Secret Key from Step 1 |
| `LIVEKIT_URL` | `wss://YOUR-PROJECT.livekit.cloud` |

Click **Save** after each one.

---

### Step 4 — Deploy the Edge Function

The `livekit-token` Edge Function is already written at `supabase/functions/livekit-token/index.ts`. You just need to push it to Supabase.

You'll need the Supabase CLI installed (`npm install -g supabase` or `brew install supabase/tap/supabase`). You'll also need your **project ref** — this is the part of your Supabase URL before `.supabase.co` (e.g. if your URL is `https://abcdefgh.supabase.co` then the ref is `abcdefgh`).

Run these commands:

```
cd /Users/jamesmarkey/Github/UNISIM/Universal_Apps/Universal_Webinar
npx supabase login
npx supabase link --project-ref abcdefgh
npx supabase functions deploy livekit-token --no-verify-jwt
```

You should see `Deployed Functions livekit-token`. The `--no-verify-jwt` flag is intentional — the function does its own auth check internally by calling `auth.getUser()` with the caller's JWT.

---

### Step 5 — Run the Phase 4 database migration

In your Supabase dashboard → **SQL Editor → New query**, paste the contents of:

```
supabase/migrations/0004_phase4_livekit.sql
```

Click **Run**. You should see `Success. No rows returned.`

This migration adds:
- Guest RLS policies on the `speak_requests` table so attendees can submit and read their own requests.
- A `resolve_speak_request(request_id, status)` function a platform admin can call to atomically approve/deny a request and update the attendee's role in one transaction.

---

### Step 6 — Add env var to Cloudflare Pages (production)

1. Go to your Cloudflare dashboard → Pages → your `universal-webinar` project.
2. **Settings → Environment variables → Production**.
3. Add a new variable:
   - **Variable name:** `VITE_LIVEKIT_URL`
   - **Value:** `wss://YOUR-PROJECT.livekit.cloud`
4. Click **Save**.
5. Trigger a redeploy: **Deployments → your latest deployment → … → Retry deployment**.

---

### Step 7 — Test it end-to-end

Open two browser windows — one for the host, one for a test guest.

**Browser permissions:** the first time you use the camera/mic, your browser will ask for permission. Click **Allow**. If you accidentally clicked Block, reset it in your browser's address bar (click the lock icon → Permissions).

1. **Host** → create a webinar at `/host/new` (or open your host link, `/host/w/:slug`).
2. **Guest** → open `/w/:slug` in a second browser/incognito → fill in name + email → join.
3. **Host** → click **Go live** (the first time, confirm your email with the code it sends). Your camera preview should appear in the stage area. If it asks for camera permission, click Allow.
4. **Guest** → refresh (or the status will update automatically via realtime) → you should see the host's video stream appear.
5. **Guest** → click **Request to speak**. The button changes to "Request sent — waiting…"
6. **Host** → the speaker queue shows the guest's name → click **On air** (or ✕ to turn the request down, or the block icon to stop them asking again).
7. **Guest** → their view switches to the full `VideoConference` stage. They can now turn on their camera/mic.
8. **Host** → click **End webinar** → the session closes and you land on the wrap-up page.

---

### Troubleshooting

**"LiveKit is not configured" shown in the host stage**
> `VITE_LIVEKIT_URL` is not set. Add it to `.env.local` and restart `npm run dev`, or add it to Cloudflare Pages env vars and redeploy.

**Camera/mic not working**
> The browser blocked access. Click the lock icon in the address bar, find Camera and Microphone, set both to Allow, then reload the page.

**"Could not get LiveKit token" in the browser console**
> The Edge Function isn't deployed or the Supabase secrets aren't set. Re-run Step 3 and Step 4. Check the function logs in Supabase → **Edge Functions → livekit-token → Logs**.

**Video not appearing for guests**
> The host hasn't published their camera yet (LiveKit only sends a stream once the host has turned on camera in the `VideoConference` UI). Also confirm the guest's browser allows autoplay — some block audio until the user interacts with the page.

**"Only this webinar’s host may broadcast" error**
> A host token needs the webinar's manage token (the host's link) or a signed-in platform admin. Platform admins are the user ids in the `platform_admins` table, which the Edge Function reads with the service role. Check the host opened their own manage link, or that the admin's user id is in that table.

**Speaker request fails with RLS error**
> Migration 0004 hasn't been run. Re-run Step 5.
