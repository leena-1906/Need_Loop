# NeedLoop — Hyperlocal Peer-to-Peer Rental & Delivery Marketplace

> **“Rent what you need. Share what you own.”**
>
> *Hyperlocal peer-to-peer borrowing with doorstep delivery verification, return-time rent settlement, dispute resolution, and refundable security deposit protection.*

NeedLoop is a full-stack peer-to-peer rental marketplace built around the Mumbai Metropolitan Region (MMR) to make temporary borrowing simple, trustworthy, and practical for occasional-use everyday items.

---

## 1. Key Features & Architecture

### Strictly Two Public Account Types
Server-side JWT authentication and role-based authorization (`req.user.role`) enforce strict separation between two public account scopes:

1. **Standard User (`customer` / `provider` / `user`)**
   - Register and sign in through `/register` and `/login`.
   - One unified member account allows any user to **both borrow items and lend/list their own items** (`/orders` with **Items I Rented** and **My Listed Items & Requests** tabs, plus `/lend`).
   - Search nearby listings by keyword, category, condition, rental price, sorting, MMR locality, or GPS coordinates within a configurable radius (`5km`–`25km`).
   - Submit rental requests with conflict-checked dates, chat in real time via Socket.IO, track delivery/return milestones, confirm returns, pay return-time rental charges, resolve disputes, and submit two-way participant reviews.

2. **Delivery Partner (`delivery_partner`)**
   - Separate authentication portal at `/delivery/register` and `/delivery/login`, leading to the dedicated Delivery Partner Dashboard (`/delivery`).
   - Enforces an atomic **single-active-delivery lock** per courier (`POST /api/delivery/orders/:id/accept`).
   - Executes pickup, transit, and two-hop return workflows protected by throttled 6-digit handover OTPs (**Delivery OTP**, **Renter Return OTP**, and **Return-to-Owner OTP**).

### End-to-End Rental, Delivery & Deposit Lifecycle
1. **Hyperlocal Discovery (`/`, `/explore`, `/items/:id`):** Filterable listing grid, distance calculation (Haversine formula) with public coordinate privacy sanitization, refundable deposit display, and clear owner pricing/late-fee terms.
2. **Conflict-Safe Request & Acceptance:** Backend validates future booking windows, item minimum/maximum rental durations, and date overlaps atomically before creating a pending request.
3. **Deposit-Only Confirmation (Demo Mode):** When the owner accepts, the renter confirms **only the refundable security deposit** (`Awaiting Demo Payment` -> `Confirmed`), while rental and delivery fees remain `Payment Pending` until item return.
4. **3-Step OTP Handover Security:** Backend throttles verification (`5` max attempts with a `60s` lockout) for **Delivery OTP** (to mark `Delivered`), **Renter Return OTP** (to mark `Return Collected`), and **Return-to-Owner OTP** (to mark `Returned`).
5. **Post-Return Rent Payment & Mutual Dispute Protection:** Rental charges (plus any policy-configured overdue late fees) are unlocked **strictly after** the owner confirms item return (`Return Confirmed`). Deposit release (`Deposit Refunded`) is blocked until return is confirmed, rent payment is completed, and any open damage dispute is resolved or withdrawn.
6. **Real-Time Communication (`/messages`, `/notifications`):** Authenticated Socket.IO rooms for instant chat, live order/delivery notifications, typing indicators, online presence, and optional WebRTC audio/video calling (`/api/calls`).
7. **Theme Customization & Research Analytics (`/settings`, `/research`):** Persistent Light Mode, Dark Mode, and System Default themes with Indigo, Violet, and Blue accents, alongside an empirical Research Dashboard (`n=15` study sample alongside live platform metrics).

---

## 2. Demo Mode & Prototype Disclosures

- **Simulated Payments & Deposit Settlements (Demo Mode):** Deposit locks (`DEMO-DEP-*`), return-time rental charge payments (`DEMO-RENT-*`), and deposit releases (`DEMO-REF-*`) run in **Demo Mode**. No real payment gateway, UPI rail, card processor, or live financial escrow is connected.
- **Demo Handover OTPs & Password Reset Stub:** Handover OTPs are generated server-side and displayed in the order Trust & Safety panel (`Demo Delivery OTP`, `Demo Return OTP`, `Demo Return-to-Owner OTP`) rather than sent via SMS, and `/forgot-password` provides a prototype demo reset stub.

---

## 3. Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router v6, Recharts, Lucide React, Canvas Confetti, Socket.IO Client
- **Backend:** Node.js, Express, Socket.IO, JWT (`jsonwebtoken`), `bcryptjs`, Multer, Helmet, `express-rate-limit`
- **Active Database Layer:** Persistent file-backed JSON document store (`server/data/*.json`) with serialized per-collection concurrency locks (`LocalCollection.runExclusive`). *(Note: `mongoose` connection scaffolding exists as groundwork for future database migration, while active runtime persistence currently uses the local JSON store.)*
- **File Uploads:** Local disk upload storage (`server/uploads/`) via Multer (`5MB` image validation).

---

## 4. Production Security Hardening

- **`helmet`** security headers configured for API + cross-origin media serving (`crossOriginResourcePolicy: 'cross-origin'`)
- **`express-rate-limit`** protecting authentication, registration, delivery auth, file uploads, and `/api` routes
- **Strict CORS & Socket.IO Origin Allowlisting** driven by `ALLOWED_ORIGINS` / `CLIENT_URL`
- **Environment-Aware `trust proxy`** and sanitized `500` error responses in `NODE_ENV=production`
- **Production Auto-Seed Lockout** requiring non-production `NODE_ENV` plus explicit `ALLOW_DEV_AUTO_SEED=true`
- **Graceful Shutdown** handling `SIGTERM` and `SIGINT`

---

## 5. Local Installation & Startup

### Prerequisites
- **Node.js** (v18+ recommended)
- **npm** (v9+)

### 1. Install Dependencies
```powershell
npm run install:all
```
*(Installs dependencies across root, `server/`, and `client/`.)*

### 2. Configure Environment Variables
Copy `.env.example` into `server/.env` and set a secure `JWT_SECRET`:
```env
NODE_ENV=development
PORT=5000
TRUST_PROXY=false
CLIENT_URL=http://localhost:5173
ALLOWED_ORIGINS=http://localhost:5173
JWT_SECRET=replace-with-a-secure-random-secret-key-32-chars
ALLOW_DEV_AUTO_SEED=false
```

### 3. Available npm Scripts
From the project root (`package.json`):
- `npm run install:all` — install root, server, and client dependencies
- `npm run dev` — start backend and frontend concurrently (requires root `concurrently` installed via `npm run install:all`)
- `npm run server` — start backend dev server (`cd server && npm run dev`)
- `npm run client` — start Vite dev server (`cd client && npm run dev`)
- `npm run build` — typecheck and build client bundle (`cd client && npm run build`)
- `npm run seed` — optional local development seed hook (`server/src/seed.js` is not included in the public repository; create accounts directly via `/register` and `/delivery/register`)

From `server/` (`server/package.json`):
- `npm run dev` — run `node --watch-path=src src/index.js` on `http://localhost:5000`
- `npm start` — run `node src/index.js`
- `npm run seed` — optional local development seed hook (not included in the public repository)

From `client/` (`client/package.json`):
- `npm run dev` — start Vite dev server on `http://localhost:5173` (proxies `/api`, `/uploads`, and `/socket.io` to `http://localhost:5000`)
- `npm run build` — run `tsc && vite build` into `client/dist`
- `npm run preview` — preview the built bundle locally

### 4. Start the Application
**Option A — Two Separate Terminals (Always Works):**
```powershell
# Terminal 1 (Backend)
cd server
npm run dev

# Terminal 2 (Frontend)
cd client
npm run dev
```

**Option B — Single Command (After `npm run install:all`):**
```powershell
npm run dev
```

Open `http://localhost:5173` in your browser.
