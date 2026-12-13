# LocalLink setup guide (beginner friendly)

This guide takes about **30–40 minutes**. Everything uses free plans. You only do it once.

Your website will live at: **https://emilystarz.github.io/locallink/**

> **How it fits together**
> - **GitHub Pages** hosts the website (the pages people see).
> - **Supabase** is the database (stores listings, reviews, reports) and handles sign-in.
> - **GitHub sign-in (OAuth)** lets visitors log in with their GitHub account, through Supabase.
> - **GitHub Actions** builds the site automatically and runs the monthly update.
>
> Until you finish Part 2, the website still works in **preview mode**: the map, search and the researched starter listings all work, but submitting, reviews and sign-in are switched off (the site says so clearly).

---

## Part 1 — Turn on the website (5 minutes)

1. Open **https://github.com/emilystarz/locallink/settings/pages**
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Open **https://github.com/emilystarz/locallink/actions**, click **Deploy to GitHub Pages** on the left, then **Run workflow → Run workflow**.
4. Wait for the green tick (about 2 minutes). Your site is now live at **https://emilystarz.github.io/locallink/** in preview mode.

---

## Part 2 — Create the database (10 minutes)

1. Go to **https://supabase.com/dashboard** and sign in (you can use "Continue with GitHub").
2. Click **New project**.
   - Name: `locallink`
   - Database password: click **Generate a password** and save it somewhere safe (you won't need it often).
   - Region: pick the one closest to most of your visitors.
   - Plan: **Free**.
3. Wait until the project finishes setting up (1–2 minutes).
4. In the left menu, open **SQL Editor** → **New query**.
5. Open the file **`supabase/migrations/001_schema.sql`** from this repository on GitHub, click the **copy** button (two overlapping squares, top right of the file), paste it into the SQL Editor, and click **Run**. You should see "Success. No rows returned".
6. Click **New query** again, do the same with **`supabase/migrations/002_seed.sql`**, and click **Run**. This adds the 44 researched starter listings.

### Copy your project's public address and key
7. In Supabase, open **Project Settings** (gear icon) → **API** (it may be called **Data API** / **API Keys**).
8. Copy and keep these two values for Part 4:
   - **Project URL** — looks like `https://abcdefghijklm.supabase.co`
   - **Publishable key** (starts with `sb_publishable_`), or the legacy **anon public** key. This one is safe to put in a website.
9. Also copy the **service_role** key (or **Secret key**, starting with `sb_secret_`). ⚠️ **This one is private.** It only goes into a GitHub *secret* in Part 4, never anywhere else.

---

## Part 3 — Set up "Sign in with GitHub" (10 minutes)

### 3a. Find your Supabase callback address
1. In Supabase, open **Authentication** → **Sign In / Providers** (sometimes just **Providers**) → **GitHub**.
2. You'll see a **Callback URL**, like `https://abcdefghijklm.supabase.co/auth/v1/callback`. Copy it. Leave this page open.

### 3b. Create a GitHub OAuth app
3. In a new tab open **https://github.com/settings/developers** → **OAuth Apps** → **New OAuth App**.
4. Fill in:
   - **Application name:** `LocalLink`
   - **Homepage URL:** `https://emilystarz.github.io/locallink/`
   - **Authorization callback URL:** paste the Supabase callback URL from step 2.
5. Click **Register application**.
6. Copy the **Client ID**. Click **Generate a new client secret** and copy the secret (GitHub only shows it once).

### 3c. Connect them
7. Back on the Supabase GitHub provider page: switch **Enable Sign in with GitHub** on, paste the **Client ID** and **Client Secret**, and click **Save**.
8. In Supabase open **Authentication** → **URL Configuration**:
   - **Site URL:** `https://emilystarz.github.io/locallink/`
   - Under **Redirect URLs**, click **Add URL** and add:
     - `https://emilystarz.github.io/locallink/**`
     - `http://localhost:5173/**` (only needed if you run the site on your own computer)
   - Click **Save**.

---

## Part 4 — Connect the website to the database (5 minutes)

1. Open **https://github.com/emilystarz/locallink/settings/variables/actions**
2. On the **Variables** tab, click **New repository variable** twice:
   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | your Project URL from Part 2 |
   | `VITE_SUPABASE_ANON_KEY` | your anon / publishable key from Part 2 |
3. Switch to the **Secrets** tab (https://github.com/emilystarz/locallink/settings/secrets/actions) and click **New repository secret** twice:
   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | your Project URL (same as above) |
   | `SUPABASE_SERVICE_ROLE_KEY` | your **service_role / secret** key |
4. Go to **Actions** → **Deploy to GitHub Pages** → **Run workflow**. When it's green, the site is fully live.
5. Go to **Actions** → **Monthly update** → **Run workflow** once now. This checks every starter listing's link and fills in the "Last checked" dates. After that it runs by itself on the 1st of every month.

---

## Part 5 — Make yourself the moderator (2 minutes)

1. Visit your site and click **Sign in with GitHub** once (this creates your account).
2. In Supabase, open **SQL Editor** → **New query**, paste this and click **Run**:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where raw_user_meta_data->>'user_name' = 'emilystarz';
   ```
3. Refresh the site. Click your avatar (top right) → **Moderation**. From there you can review reports, hide content, mark listings Verified (with an evidence link), apply corrections and lift or add 30-day suspensions.

---

## Part 6 — Test the live site (5 minutes)

Do these on **https://emilystarz.github.io/locallink/**:

- [ ] The map shows markers worldwide; zoom and drag work.
- [ ] Search "Lisbon" (or your own city / postal code) — the map moves there.
- [ ] Turn categories on/off, and switch **AI Found** / **People Sent** off and on.
- [ ] Click a marker or a card — details open; **Open full page** works and the link can be refreshed.
- [ ] **Discover**: filter by country, age, cost; sort by "Upcoming deadlines".
- [ ] Sign in with GitHub. You come back to the same page, signed in.
- [ ] **Contribute**: add a test listing with a map location → it appears immediately with a **People Sent** label, on the map and in Discover.
- [ ] Try adding the same listing again → you're told it already exists.
- [ ] Leave a review → try to add a second one (you can only edit or delete your first).
- [ ] Report something, change the language to **العربية** (the layout flips right-to-left), then back.
- [ ] Open it on your phone: the list is a bottom sheet you can pull up with **Show list**.
- [ ] Delete your test listing afterwards: Moderation → it's easiest to run in the SQL Editor:
      `delete from public.resources where title = 'YOUR TEST TITLE';`

---

## Good to know

- **Free-plan limits.** Supabase Free includes a 500 MB database and pauses a project after about a week with no activity. The **Keep database awake** workflow pings it twice a week to prevent that. GitHub turns off scheduled workflows after 60 days without commits to the repository; if that happens, re-enable them under **Actions**.
- **Map tiles** come from OpenStreetMap's free tile server, which is fine for a small site. If traffic grows a lot, switch providers by setting the `VITE_TILE_URL` and `VITE_TILE_ATTRIBUTION` variables (no code changes).
- **Never** put the service_role / secret key in a variable, a file, or the website. Only in the `SUPABASE_SERVICE_ROLE_KEY` secret.
- **Running on your own computer (optional):** install Node.js 22, then in the project folder run `npm install`, copy `.env.example` to `.env.local` and fill in the two public values, then `npm run dev` and open http://localhost:5173.
