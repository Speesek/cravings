# Cravings

Hungry but can't decide? Cravings asks a few fun this-or-that questions (solo or as a couple), then picks the exact dish you're craving from **every restaurant and coffee shop near you**. Players rate the food, not the restaurant, so dishes get ranked over time.

---

## Put it online (about an hour, on a computer)

You'll create four free accounts, paste keys into one place, and deploy. Do the steps in order.

### 1. Supabase: database and logins (free to start)
1. Go to supabase.com, then **New project**. Pick a strong database password and the region closest to you.
2. Open **SQL Editor** → **New query**, paste everything from `supabase/schema.sql`, and click **Run**.
3. Go to **Project Settings → API Keys** and copy three values: the **Project URL**, the **publishable** key (older projects call it *anon public*), and the **secret** key (or *service_role*). The secret key stays secret, so never put it in the website code.
4. Go to **Authentication → URL Configuration**. Set **Site URL** to your website address (you'll get it in step 4; come back then). Add the same address to **Redirect URLs**.
5. Go to **Authentication → Providers**:
   - **Email**: leave it on and turn **Confirm email** off, so people sign in with email + password right away with no email needed. "Forgot password?" still sends an email, so add your own sender under **Authentication → Emails → SMTP Settings** before launch (the built-in one sends only 2 emails an hour, only to your own team).
   - **Google** (optional): turn it on, then set `GOOGLE_SIGNIN=1` in Vercel so the button shows. It needs a Google OAuth client ID and secret. Follow the link on that page: Google Cloud → APIs & Services → Credentials → Create OAuth client (Web). Paste Supabase's callback URL into Google's **Authorized redirect URIs**.

### 2. Google Maps Platform: places
1. Go to console.cloud.google.com and create a project. Add a billing account (required, even for the free tier).
2. Under **APIs & Services → Library**, enable **Places API (New)** and **Geocoding API**.
3. Under **Credentials**, create an **API key**. Restrict it to those two APIs.
4. **Set a budget alert:** Billing → Budgets & alerts → for example $50/month, with email alerts at 50%, 90% and 100%.
5. **Set hard caps:** APIs & Services → Places API (New) → **Quotas**. Lower "Place Details requests per day" to a number you're comfortable with, for example 1,000.

### 3. Anthropic: reads restaurant menus
1. Go to console.anthropic.com, add billing, and create an **API key**.
2. Optional: set a monthly spend limit under **Limits**.

### 4. Vercel: hosting
1. Put this folder in a GitHub repository. GitHub Desktop is the easiest way: drag the folder in, then click **Publish**.
2. Go to vercel.com → **Add New → Project** → import that repository. You don't need any build settings.
3. Before clicking Deploy, open **Environment Variables** and add every line from `.env.example` with your real values. Also add `CRON_SECRET`, set to any long random text.
4. Click **Deploy**. You'll get an address like `cravings.vercel.app`. Put that address into Supabase (step 1.4).
5. Optional: add your own domain under **Settings → Domains**.

The free Hobby plan is for non-commercial use, so switch to **Pro** before you add ads, affiliate links or paid plans. On Pro, change the cron schedule in `vercel.json` to `*/10 * * * *` so menus for new areas finish reading in the background. Hobby only allows a once-a-day job.

### 5. Before you tell people
- Fill in the bracketed parts of `public/terms.html` and `public/privacy.html`, and have a lawyer review them. Google requires both pages.
- Sign in on your phone. Use your location, play a round, rate a dish, and play as a couple.
- Visit 2–3 nearby towns once, so their menus are read before friends try them.

---

## How it works

1. **Find everything nearby (free).** The area is split into map squares about 1.7 miles wide. Google's ID-only search, which is free and unlimited, lists every restaurant, coffee shop, bakery and dessert spot in each square. Busy squares get split into four so nothing is cut off. Only place IDs are saved, which Google allows.
2. **Read each menu once (about 3¢ per place).** One Google lookup gets the website. The server fetches the menu page (or PDF), and Claude Haiku lists the real items with taste tags. **Any item that isn't actually on the page is thrown out.** Chains like Starbucks, Dunkin' and Chick-fil-A are read once and reused at every location.
3. **Play with everything.** The game scores every dish nearby on your answers, your saved taste profile, and player ratings.
4. **Check the winners live (about 2¢ each).** Hours, address, phone, price level and Google rating are fetched for your top 5–8 spots and shown right away. They're never stored. Each finished game uses one of your 5 free picks.
5. **Ratings make it smarter.** Players rate the dish, then answer taste, cooking, value and **wait time**. That feeds "Players say…", wait estimates, and **🔥 Trending near you**, which shows dishes loved by players in the last 30 days.

### What's stored, and what isn't
- **Stored (yours):** place IDs, which map square each was found in, dish lists from restaurants' own menus, the name printed on each restaurant's site, and player profiles and ratings.
- **Never stored:** anything from Google beyond place IDs. That means names, hours, ratings, reviews, photos and exact coordinates. Those are fetched live and shown with "Google Maps" attribution.

### Costs (estimates; check current prices)
| Item | Cost |
|---|---|
| Area scan | Free |
| Reading a new place's menu | ≈ 2¢ Google (Place Details Enterprise, first 1,000/month free) + under 1¢ Claude Haiku |
| One game's live details | ≈ 10¢ for 5 places after Google's free 1,000 lookups/month |
| Supabase Pro / Vercel Pro | ≈ $25 / $20 per month (both free while testing) |

**Built-in limits (change them in Vercel environment variables):**
- `FREE_PICKS_PER_DAY`: 5 per user.
- `MAX_DETAIL_LOOKUPS_PER_DAY`: whole-app cap on paid Google lookups.
- `MAX_MENU_BUILDS_PER_DAY`: whole-app cap on menu reads.
- When a cap is hit, the app tells people to come back tomorrow instead of running up your bill.

---

## Run it on a computer without any accounts (offline test mode)
Requires Node 22 or newer.
```
MOCK=1 node dev/server.js        # open http://localhost:8787 (fake Long Neck, DE data)
MOCK=1 node tests/api.test.js    # 14 server checks
MOCK=1 node tests/ui.test.js     # 8 browser checks (needs Playwright + Chrome)
```

## Files
- `public/index.html`: the app (game, couples mode, profiles, ratings), built from the "What am I craving?" prototype.
- `api/*.js`: server endpoints (Vercel functions, no npm packages needed).
- `lib/core.js`: scanning, menu reading, catalog, live details, limits, trending.
- `lib/db.js`: Supabase (production) or SQLite (offline testing).
- `lib/providers.js`: Google, Anthropic and website fetching (`MOCK=1` swaps in `dev/mocks.js`).
- `supabase/schema.sql`: database tables.
- `dev/build_front.py`: how `public/index.html` and `dev/preview.html` were generated from the prototype. You don't need to run it.

## Not built yet (good next steps)
- Places with no website menu (some food trucks, Facebook-only spots) are found but skipped in dish rounds. Next step: let players add dishes there.
- Menus that are only photos can't be read yet.
- Dish photos are turned off.
- Money: delivery affiliate links, labeled "featured" spots, or a paid tier with more picks.
- App Store / Google Play: wrap the site with Capacitor ($99/year Apple, $25 one-time Google).

## Background search

Every 15 minutes Supabase pokes `/api/cron` (set up by `supabase/background.sql`). Each run:

1. Searches, for free, the 1.7-mile boxes nobody has searched yet, spreading ring by ring: first each area's own radius, then 10 more miles around each, then 10 more, out to 50 miles. Busiest areas go first, Dunn and Long Neck after those; inside a ring, nearest boxes first.
2. Finishes every town someone opened, even if they closed the app halfway: it searches their radius and reads the menus there (the same work as if they'd waited). Most recently opened first.
3. Reads menus in towns nobody opened yet only if `SWEEP_MENUS_PER_DAY` is set in Vercel (default `0`, free only). Each menu read costs about 3–5 cents.
4. If Claude credit runs out or Google says no, it pauses without marking any place as bad.

Settings (Vercel → Environment Variables, then Redeploy): `SWEEP_MENUS_PER_DAY` (default 0), `SWEEP_RING_MILES` (default 10), `SWEEP_MAX_MILES` (default 50), `SWEEP_SEEDS` (`lat,lng,miles;...`).
