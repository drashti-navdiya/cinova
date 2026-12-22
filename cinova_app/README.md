# CINOVA SyncWorld — Flutter Android App (`cinova_app`)

Separate native Android application connected to the existing CINOVA Node.js/Express + Socket.IO + MySQL/TiDB backend (`../backend/`). The existing React web app (`../frontend/`) remains completely untouched.

## Architecture (Feature-First Clean Architecture)

```text
lib/
├── main.dart
├── core/
│   ├── config/        # Env flags (API_URL, SOCKET_URL)
│   ├── theme/         # Exact CINOVA design tokens & ThemeData
│   ├── network/       # Dio client (JWT + 401 interceptor) & Socket.IO singleton
│   ├── storage/       # flutter_secure_storage (key: cinova_token)
│   ├── router/        # go_router with StatefulShellRoute.indexedStack (5 tabs)
│   ├── utils/         # Formatters, streaming platform validator, 20 avatars
│   └── widgets/       # Reusable CINOVA components
└── features/
    ├── auth/          # Splash, login, register, forgot/reset, invite join
    ├── dashboard/     # Command Lounge, rooms, scheduled watch parties
    ├── public_rooms/  # Discovery lobby, search, categories
    ├── room/          # Theater room (pinned player + chat/polls/people/queue)
    ├── calls/         # WebRTC mesh signaling & CallOverlay / PiP
    ├── buddies/       # Buddy ID, search, requests, squad, room invites
    ├── notifications/ # Bell badge & real-time NotificationsSheet
    ├── history/       # Replay Vault & solo video/YouTube players
    ├── analytics/     # KPIs & fl_chart bar/donut analytics
    ├── profile/       # Identity, 20 Gen-Z avatars, custom upload, security
    └── legal/         # Privacy, Terms, DMCA
```

## Setup (Requires Flutter 3.x / Dart 3.x)

1. Generate the Android Gradle runner files matching your installed Flutter version (preserves `lib/`, `assets/`, `pubspec.yaml`, and `AndroidManifest.xml` — review any merge prompts for `AndroidManifest.xml`):
   ```bash
   cd cinova_app
   flutter create . --org com.cinova --platforms=android
   ```
2. Install packages and verify static analysis:
   ```bash
   flutter pub get
   flutter analyze
   ```
3. Run against local backend (Android emulator):
   ```bash
   flutter run --dart-define=API_URL=http://10.0.2.2:5000 --dart-define=SOCKET_URL=http://10.0.2.2:5000
   ```
4. Build production APK:
   ```bash
   flutter build apk --dart-define=API_URL=https://YOUR_BACKEND_URL --dart-define=SOCKET_URL=https://YOUR_BACKEND_URL
   ```

> **Note:** `android:usesCleartextTraffic="true"` is enabled in `AndroidManifest.xml` for local development against `http://10.0.2.2:5000`. Before Play Store / production release, switch to a `network_security_config.xml` that permits HTTPS only in release builds.

## Assets Bundled

- `assets/avatars/` — 20 Gen-Z WebP avatars (`female-01.webp`–`female-10.webp`, `male-01.webp`–`male-10.webp`) copied from `../frontend/public/avatars/`.
- `assets/lottie/bdFDNhKTy2.json` — Cinema Lottie animation copied from `../frontend/src/assets/`.
- `assets/images/cinova-logo.png` — Brand logo copied from `../frontend/src/assets/images/`.
