# CINOVA — Watch Together, Stay Connected

CINOVA is a full-stack watch-party platform supporting **Private Rooms** (invite/code only, uploaded videos & YouTube) and **Public Rooms** (community discovery lobby, synchronized YouTube playback with host-controlled timelines), real-time chat with replies/reactions/read receipts, friend system, personal Watch History, and WebRTC voice/video calls.

## Tech Stack

- **Frontend:** React 19, Vite 6, Tailwind CSS v4, React Router v7, Socket.IO Client, Axios, Lucide React
- **Backend:** Node.js (ES Modules), Express 5, Socket.IO 4, MySQL2 (TiDB Cloud / MySQL 8), Multer, bcryptjs, JWT, Helmet, express-rate-limit
- **Deployment Targets:** Frontend on **Vercel**, Backend on **Render** (or any Node host), Database on **TiDB Cloud** (or local MySQL 8)

---

## Project Structure

```text
cinova/
├── backend/
│   ├── config/          # Environment validation & MySQL/TiDB pool
│   ├── controllers/     # Auth, rooms, videos, history, buddies, notifications
│   ├── middleware/      # JWT & stream auth, rate limiters, Multer upload filters
│   ├── routes/          # Express route definitions
│   ├── services/        # Schema migrations, presence, retention, storage abstraction
│   ├── socket/          # Real-time sync, chat & WebRTC call signaling
│   └── utils/           # Token helpers, URL validators, magic-byte file checks
├── frontend/
│   ├── public/avatars/  # Bundled avatars (WebP + PNG kept for legacy DB compatibility)
│   └── src/
│       ├── components/  # Navbar, Footer, AvatarPicker, UserAvatar, Video players, Calls
│       ├── context/     # Auth, Buddy, Notification, Call contexts
│       ├── hooks/       # Fullscreen player & WebRTC hooks
│       ├── pages/       # Route-split pages (Landing, PublicRooms, Dashboard, Room, Legal, etc.)
│       ├── services/    # Axios API client & Socket.IO singleton
│       └── utils/       # Formatting, platform validation, avatars
└── database.sql         # Complete database schema
```

---

## Key Features

- **Public & Private Rooms**
  - **Private Rooms:** Hidden from listings, accessible via invite link or room code (for signed-in users), up to 5 seats, supports uploaded videos and YouTube.
  - **Public Rooms:** Discoverable on `/rooms` with search and category filters, no code required, synchronized YouTube playback only, host-controlled playback timeline.
- **Security Hardening**
  - Strict room-membership checks on video details, streaming, duration updates, and watch-progress recording.
  - Short-lived, single-video signed stream URLs (`?st=...`) instead of exposing long-lived JWTs in query strings.
  - Session revocation (`token_version`) on password change/reset.
  - Helmet security headers, restricted Socket.IO CORS origins, rate limiting on auth/reset/room-join/upload endpoints.
  - Magic-byte file signature checks on uploaded avatars and safe URL validation.
- **Independent Chatboard Scrolling**
  - Fixed-height, independently scrolling chat panel with `min-h-0`, `shrink-0` header/composer, smart bottom auto-scroll, and new-message indicator.
  - Positioned directly below the video player on mobile screens so users can watch and chat comfortably.
- **Watch History & Retention**
  - Personal watch history records are preserved (with video/room title snapshots) even when rooms close or are deleted.
  - Uploaded videos in closed/expired rooms stay replayable for `RETENTION_DAYS` (default: 7 days).
- **Legal Pages**
  - `/privacy` — Privacy Policy
  - `/terms` — Terms of Service
  - `/dmca` — Copyright & DMCA Policy

---

## Local Setup

### 1. Database

Import [database.sql](database.sql) into MySQL 8 or TiDB Cloud:

```bash
mysql -u root -p < database.sql
```

On startup, the backend also runs idempotent additive migrations via `backend/services/schemaService.js` (`ensureUpgradeSchema`), `buddyService.js`, and `platformService.js` — existing user data is never deleted.

### 2. Backend

```bash
cd backend
cp .env.example .env   # Fill in DB credentials and a strong JWT_SECRET (>=32 chars)
npm install
npm run dev
```

### 3. Frontend

```bash
cd frontend
cp .env.example .env   # Optional locally (Vite proxies /api and /socket.io to port 5000)
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Environment Variables

See `backend/.env.example` and `frontend/.env.example`.

### Optional External Services (Required Only When Enabling These Features)

| Feature | Required Env Vars | Notes |
|---|---|---|
| **Forgot Password Email Delivery** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Reset tokens & pages are implemented. Actual email dispatch requires configuring SMTP credentials and mail transport (e.g., Nodemailer/Resend). |
| **Durable Cloud Storage (Cloudflare R2)** | `STORAGE_DRIVER=r2`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | Defaults to local disk (`STORAGE_DRIVER=local`), which is ephemeral on Render/Railway free tiers. Add `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` when enabling R2. |
| **WebRTC Calls Across Strict NATs** | `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | STUN servers are configured by default; a TURN server is strongly recommended for reliable mobile/corporate network calls. |

---

## Deployment Checklist

### Frontend (Vercel)
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Set `VITE_API_URL` and `VITE_SOCKET_URL` to your deployed backend HTTPS URL (no trailing slash).

### Backend (Render)
- Root directory: `backend`
- Build command: `npm install`
- Start command: `npm start`
- Set `NODE_ENV=production`
- Set a strong random `JWT_SECRET` (minimum 32 characters — server refuses to boot in production without one).
- Set `CLIENT_URL` to your Vercel URL (comma-separated for multiple origins).
- Set `API_PUBLIC_URL` to your Render HTTPS URL.
- Set TiDB `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `DB_SSL=true`.
