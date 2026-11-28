# Guardian Pulse — website

Heart and vital-sign monitoring for patients and their care teams: a landing page with a 3D heart, and patient, doctor and admin panels with live data, alerts, chat and an emergency camera.

**Stack:** Next.js (App Router), React, Tailwind CSS, Framer Motion, WebGL, Supabase (database and live updates), Clerk (sign-in).

## Run it on your computer

```bash
git clone -b redesign https://github.com/Pranjal240/GUARDIAN-PULSE-.git
cd GUARDIAN-PULSE-/website
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

Open <http://localhost:3000>. Your computer's clock must be set automatically, or sign-in is refused.

## Your own database and sign-in (recommended for development)

1. Create a free Supabase project, then apply the schema: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`.
2. Create a Clerk application. Activate its Supabase integration at <https://dashboard.clerk.com/setup/supabase>.
3. In Supabase open Authentication → Third-party auth, add Clerk and paste the Clerk domain.
4. Put both projects' keys in `.env.local`.

The first administrator is the address in `src/lib/roles.ts` (and in the migrations); change both to use your own.

## Deploying (Vercel)

1. In the Vercel project set **Root Directory** to `website`.
2. Add the variables from `.env.example`. Use the **production** Clerk keys (`pk_live`, `sk_live`).
3. In Clerk, on the **Production** instance, activate the Supabase integration; in Supabase, add that instance's domain under Authentication → Third-party auth.
4. Apply the database changes first: `npx supabase db push`.
5. Remove the sample patients if you do not want them live (commands at the top of `supabase/sample-activity.sql`).
6. Merge into `main`; only that branch deploys.

## Working on it

- Tests: `npm test` (runs the real migrations in an in-memory Postgres and checks who can do what).
- Never edit a migration that has been applied; add a new file in `supabase/migrations`.
- Branches other than `main` are not deployed (see `vercel.json`). Branch from `redesign` and open a pull request.

Medical kits write to `vitals` and `ecg_readings` with `source = 'device'` using the secret key, from a server only.
Until a patient has device data, switching their monitor on makes the database job `gp-data-feed` fill sample readings (`source = 'generated'`). Remove that job once every account has a device.

The 3D heart model is from HuBMAP (CC BY 4.0), see `public/models/ATTRIBUTION.txt`.

## 🔐 Licensing
Project Intellectual Property is strictly protected under a "No-License" / "All Rights Reserved" copyright notice. Viewing the repository is permitted, but the usage, reproduction, or deployment of the associated IP is restricted.

