# Local Event Hub

A social media platform for local event management, built with **React** (frontend) and **Node.js/Express + Socket.io** (backend), backed by **MongoDB Atlas**. Users can discover, create, and manage local events, RSVP, like, comment, and upload a real event photo — all in real time.

## Features
- **Design**: one dark navy→purple theme (coral actions, teal accents, gold tags) used on every page.
- **Discovery**: search, category (multi), city, locality, date range, budget presets + custom ₹ range, student discount, sort (upcoming / newest / popular / price / nearest), pagination, URL-shareable filters, clear-all.
- **Nearby map**: Leaflet + OpenStreetMap, list/map toggle, marker popups with details + Google Maps directions, manual city or optional "use my location" (never stored).
- **Event page**: poster, times, full address, organizer, fee, age limit, contact, accessibility (shown as confirmed only when admin-verified, otherwise "Not specified"), YouTube videos, gallery, share (WhatsApp etc.), Google Calendar / .ics, reviews (registered attendees only, after the event), reports.
- **Saved events & reminders**: bookmark page, per-event reminder (in-app + email), sent once, never for cancelled events.
- **Roles**: member, organizer (submits events for approval), admin (everything). Admin dashboard: stats, events (publish/unpublish/cancel/complete/delete), approvals, registrations, users/roles/block, reports, categories.
- **Campaigns**: audience filters (city, locality, interests, registered-for-event), preview, test send, background queue, sent/delivered/failed stats, opt-out + unsubscribe respected, duplicates blocked. Email works with SMTP (else console); WhatsApp only if the official API is configured.
- **Ticket booking (demo payments)**: ticket types per event (e.g. General / VIP with their own price and quantity), quantity picker, a name for every ticket, coupon codes, a 10-minute seat hold with countdown, mock payment (UPI, card, net banking, wallet), per-ticket QR codes, **PDF ticket download**, My Tickets page, cancel with full mock refund (until 24 h before the event, or automatically if the event is cancelled/deleted). Organizers/admin get a bookings list, entrance **check-in by ticket code**, CSV export; admin gets Bookings and Coupons tabs. **No real money is ever charged**: card numbers and CVV are checked and discarded, only a masked reference (e.g. •••• 4242) is saved. Test values: card `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined, UPI IDs starting with `fail` are declined.
- **Languages**: English, हिन्दी, ਪੰਜਾਬੀ across the whole UI; events can carry translated title/description.
- **Demo data**: `cd backend && npm run seed:demo` adds sample events (titles start with [Demo]).

## Tech stack
- **Frontend:** React 18, React Router, Axios, Socket.io-client, Vite
- **Backend:** Node.js, Express, Socket.io, JWT auth, bcrypt, Multer (image uploads)
- **Database:** MongoDB Atlas (via Mongoose)

## Project structure
```
local-event-hub/
  backend/     Express API + Socket.io server + Mongoose models
  frontend/    React (Vite) client
```

---

## Admin & roles
- **Only admins can add or delete events** (and upload event images). Everyone else can browse, RSVP, like and comment.
- An admin account is created automatically on first start from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env`.
  Defaults if you set nothing: **admin@eventhub.com / Admin@123**. Change these before deploying.
- Want your own account to be the admin? Set `ADMIN_EMAIL` to that account's email and restart the backend; it is promoted to admin (its password is not touched).
- Anyone who signs up through the Register page is always a normal user.
- Admins get a **Create Event** page and a **Dashboard** (totals, all events, delete).

## Themes & animations
Click the 🎨 button in the navbar to switch between **Violet, Ocean, Sunset, Forest and Midnight (dark)**. The choice is remembered in the browser. All colours live in CSS variables in `frontend/src/index.css`, so adding a theme is one new `[data-theme='name']` block (plus an entry in `ThemeSwitcher.jsx`).
Animations include staggered card entrances, a moving gradient hero, hover lifts and image zoom, skeleton loaders, count-up stats, and a pop on likes. They switch off automatically for users who prefer reduced motion.

---

## 1. Set up MongoDB Atlas (free tier)

1. Go to [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas/register) and create a free account.
2. Create a new **free (M0) cluster** — any cloud provider/region is fine.
3. Under **Database Access**, add a database user with a username and password (save these).
4. Under **Network Access**, add an IP entry. For development, `0.0.0.0/0` (allow from anywhere) is simplest; for production, add your hosting provider's IPs once deployed.
5. Click **Connect → Drivers**, copy the connection string. It looks like:
   ```
   mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
   ```
6. Add a database name to the path (Mongoose will create it automatically on first write), e.g.:
   ```
   mongodb+srv://<username>:<password>@<cluster>.mongodb.net/local-event-hub?retryWrites=true&w=majority
   ```
7. Paste that full string into `backend/.env` as `MONGODB_URI` (see below).

---

## 2. Run locally

### Backend
```bash
cd backend
npm install
cp .env.example .env   # then fill in MONGODB_URI and JWT_SECRET
npm run dev             # or: npm start
```
Runs on http://localhost:5000 and connects to your Atlas cluster.

### Frontend
In a second terminal:
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Runs on http://localhost:5173

Open the frontend URL, register an account, and start creating events — try uploading a real photo when creating one. Open the app in two browser windows to see real-time updates (new events, RSVPs, comments) sync live.

---

## 3. Deploy it live

A common free-tier setup: **backend on Render**, **frontend on Vercel (or Netlify)**, **database on MongoDB Atlas** (already set up above).

### Backend → Render
1. Push this project to a GitHub repo.
2. On [render.com](https://render.com), create a **New → Web Service**, connect your repo.
3. Set:
   - **Root directory:** `backend`
   - **Build command:** `npm install`
   - **Start command:** `npm start`
4. Add environment variables (Render → Environment):
   - `MONGODB_URI` — your Atlas connection string
   - `JWT_SECRET` — a long random string
   - `CLIENT_URL` — your frontend's deployed URL (you'll set this after step below; you can update it later)
5. Deploy. Note the resulting backend URL, e.g. `https://local-event-hub-api.onrender.com`.

### Frontend → Vercel
1. On [vercel.com](https://vercel.com), import the same repo.
2. Set:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
3. Add environment variables:
   - `VITE_API_URL` — `https://<your-backend-domain>/api`
   - `VITE_SOCKET_URL` — `https://<your-backend-domain>`
4. Deploy. Note the resulting frontend URL, e.g. `https://local-event-hub.vercel.app`.

### Connect them
Go back to Render and update the backend's `CLIENT_URL` env var to your Vercel URL (you can pass more than one, comma-separated, e.g. to also keep `http://localhost:5173` working for local dev):
```
CLIENT_URL=https://local-event-hub.vercel.app,http://localhost:5173
```
Redeploy the backend so the new CORS setting takes effect. Your site is now live end-to-end.

### Images
The browser shrinks each photo (max 1600px JPEG), then sends it as `multipart/form-data`. **Multer** receives it in memory (no disk), validates type and size (JPG/PNG/GIF/WEBP, max 5MB), and the backend stores the bytes in your MongoDB Atlas database in an `images` collection. Images are served from `/api/images/:id`, so they survive redeploys on any host with no extra storage service. Atlas's free tier (512MB) holds thousands of compressed photos.

---

## API overview
| Method | Endpoint | Description |
|---|---|---|
| POST | /api/auth/register | Create an account |
| POST | /api/auth/login | Log in |
| GET | /api/auth/me | Verify current token |
| GET | /api/events | List events (supports `?search=` & `?category=`) |
| POST | /api/events | Create an event (**admin only**) |
| GET | /api/events/:id | Get one event |
| PUT | /api/events/:id | Update event (**admin only**) |
| DELETE | /api/events/:id | Delete event (**admin only**) |
| POST | /api/events/:id/rsvp | Retired (returns 410): registering now happens by booking tickets |
| POST | /api/events/:id/like | Toggle like (auth required) |
| POST | /api/events/:id/comments | Add a comment (auth required) |
| GET | /api/bookings/availability/:eventId | Ticket types with seats left |
| POST | /api/bookings/quote | Price a selection + coupon (no reservation) |
| POST | /api/bookings | Reserve seats for 10 minutes (free events confirm instantly) |
| POST | /api/bookings/:id/pay | Mock payment; issues tickets on success |
| GET | /api/bookings/mine, /api/bookings/:id | My bookings / one booking with QR codes |
| GET | /api/bookings/:id/ticket.pdf | Download the PDF ticket |
| POST | /api/bookings/:id/cancel | Cancel and (demo) refund |
| GET | /api/bookings/event/:eventId[?format=csv] | Organizer/admin: who booked |
| POST | /api/bookings/checkin | Organizer/admin: check in a ticket code |
| GET | /api/bookings/admin/list | Admin: all bookings + totals |
| GET/POST/PUT/DELETE | /api/coupons | Admin: manage coupon codes |
| POST | /api/images | Upload an image (`multipart/form-data`, field `image`, **admin only**); returns `{ imageUrl }` |
| GET | /api/images/:id | Serve a stored image |

## Notes / next steps
- Payments are a **mock gateway** (`backend/utils/bookings.js`, `runMockGateway`). To take real money, replace it with a provider such as Razorpay/Stripe and confirm bookings from the provider's webhook; never store card data yourself.
- PDF tickets use the built-in Helvetica font, so they print English/Latin text only (event titles in Hindi/Punjabi would not render).
- Add pagination for the event feed once volume grows.
- Add password-reset / email verification for a production-grade auth flow.
- For very high image volume, move image storage to a CDN-backed bucket (Cloudinary/S3).
