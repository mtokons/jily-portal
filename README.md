# Jily Enterprises Portal

Simple web app for your sales staff: add a sale, add a purchase, and view reports
(P&L, cash in hand, inventory) — usable from any phone or computer browser.

Built with Next.js + Firebase Firestore. No login screen — anyone with the link
can use it (fine for internal use; see note in `firestore.rules` if you later
want to add a login).

## What's inside
- `app/page.js` — Home dashboard (today's sales, cash in hand, low stock, big buttons)
- `app/sale/page.js` — New Sale entry form
- `app/purchase/page.js` — New Purchase entry form (existing item or brand new item)
- `app/reports/page.js` — P&L / Cash & Market / Inventory tabs
- `lib/firebase.js` — Firebase connection
- `lib/seedItems.js` — Your starting 17 items (loaded once via a button on Home)

## One-time setup (about 15 minutes)

### 1. Create a Firebase project
1. Go to https://console.firebase.google.com → **Add project** → name it e.g. `jily-enterprises`.
2. Once created, click the **Web** icon (`</>`) to add a web app. Name it anything.
3. Firebase will show you a config object (apiKey, authDomain, etc.) — keep this tab open, you'll need it in step 3.

### 2. Turn on Firestore
1. In the Firebase Console, go to **Build → Firestore Database → Create database**.
2. Choose **Start in production mode**, pick a location close to you (e.g. `eur3` for Europe), click Create.

### 3. Configure the project on your computer
1. Install Node.js (v18+) from https://nodejs.org if you don't have it.
2. Unzip this project folder, open a terminal inside it.
3. Run:
   ```
   npm install
   ```
4. Copy `.env.local.example` to `.env.local`:
   ```
   cp .env.local.example .env.local
   ```
5. Open `.env.local` and paste in the values from your Firebase config (step 1.3).

### 4. Deploy to Firebase Hosting
1. Install the Firebase CLI (one time):
   ```
   npm install -g firebase-tools
   ```
2. Log in:
   ```
   firebase login
   ```
3. Connect this folder to your Firebase project:
   ```
   firebase init hosting
   ```
   - Choose **Use an existing project** → select the project you made in step 1.
   - Public directory: type `out`
   - Configure as single-page app: **Yes**
   - Set up automatic builds with GitHub: **No** (unless you want that later)
   - It may ask to overwrite `firebase.json` — say **No** (keep the one included here).
4. Deploy the Firestore security rules:
   ```
   firebase deploy --only firestore:rules
   ```
5. Build and deploy the site:
   ```
   npm run build
   firebase deploy --only hosting
   ```
6. Firebase will print a live URL like `https://jily-enterprises.web.app` —
   that's your portal. Open it on your phone, bookmark it / add to home screen.

### 5. First-time data load
- Open the site. Since Firestore is empty, you'll see a **"Load Starting Items"** button — tap it once. This loads your 17 items with their current buy/sell prices and stock levels.
- After that, everyone just uses **New Sale**, **New Purchase**, and **Reports**.

## Updating the site later
Whenever you want to change something (prices, styling, add a feature), edit the
code and run:
```
npm run build
firebase deploy --only hosting
```

## Notes
- Stock and prices update live in Firestore, so the Home dashboard, Reports,
  and both entry forms always reflect the same numbers.
- P&L and transport allocation use the same method we used in your spreadsheet:
  transport cost is spread across items in proportion to purchase value, and
  only the portion tied to sold goods hits this period's P&L.
- The "Due / Credit" option on the sale form tracks money owed by customers —
  shown as "To Collect" on the Home screen and in Reports → Cash.
- If you ever want a login screen so only your staff can access it, tell me —
  I can add Firebase Authentication (email/password) in a follow-up.
