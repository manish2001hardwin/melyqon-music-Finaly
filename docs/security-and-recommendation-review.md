# MELYQON Music — Engineering & Security Review

**Reviewed source:** `melyqon-music1-main.zip`  
**Source version:** 1.5.1  
**Review date:** 2026-11-18  
**Scope:** radio/autoplay recommendations, Windows release trust, desktop Electron boundary, local server exposure, downloader behavior.

## Executive summary

- Search/playback code was left intact.
- Radio results previously came directly from YouTube Music `getUpNext()` with no use of the user's favorites or listening history.
- The Windows installer is unsigned by default. The release workflow did not provide Windows signing credentials.
- The standalone server exposed unauthenticated library endpoints on `0.0.0.0` by default. This review changes the default to loopback and makes the supplied Docker port mapping loopback-only.
- The desktop app downloads and runs yt-dlp and Deno on first launch, and downloads FFmpeg in the background. These are expected media dependencies, not evidence of a botnet, but binary integrity verification remains an open supply-chain hardening item.
- This review does **not** certify the app as 100% safe. No malware lab analysis, installer scan, or signed-binary verification was possible from source alone.

## Changes made

### 1. Personalized radio

**Files**
- `web/src/player/recommendations.ts` (new)
- `web/src/player/player.ts`
- `web/tests/recommendations.test.mjs` (new)
- `web/package.json`

Radio now keeps YouTube Music's related-track order as its baseline, then applies local personalization:
- boosts artists present in Favorites;
- boosts artists that recur in recent listening history;
- demotes tracks played recently;
- reduces immediate repetition of artists heard in the last few plays;
- keeps source order as a stable tie-breaker.

The library profile is processed locally; favorites/history are not sent to the radio endpoint for this ranking.

The asynchronous radio flow also checks whether the listener changed tracks while the radio request was in flight, preventing a stale response from unexpectedly replacing the current selection.

**Limitations:** this is a transparent, lightweight artist-affinity recommender, not a Spotify-scale machine-learning model. The current track schema has no reliable genre, mood, skip, dislike, or listening-duration signals. Better recommendations will require collecting explicit feedback (e.g. Not interested) and richer metadata, with user consent.

### 2. Windows installer trust

**Files**
- `.github/workflows/release.yml`
- `README.md`

Changes:
- Windows release builds now accept `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` GitHub Actions secrets.
- If signing credentials are configured, the workflow verifies the installer Authenticode signature and fails if it is invalid.
- If no certificate is configured, the workflow explicitly reports that the installer is unsigned.
- Release assets now include `SHA256SUMS.txt`.

**Still required:** a trusted Windows code-signing certificate. The workflow cannot sign the installer without it. A valid signature identifies the publisher and protects integrity, but it does not guarantee immediate removal of every Chrome Safe Browsing or Windows SmartScreen warning.

### 3. Local API exposure

**Files**
- `server/src/config.ts`
- `server/src/index.ts`
- `docker-compose.yml`
- `README.md`

The library API has no authentication and exposes favorites, playlists, history, and library mutation routes. Previously the standalone server defaulted to `0.0.0.0`.

Changes:
- standalone server now defaults to `127.0.0.1`;
- LAN addresses are printed only when the server is deliberately bound beyond loopback;
- Docker Compose publishes the port on `127.0.0.1` by default;
- README documents that LAN sharing is an explicit choice and that the unauthenticated API must never be exposed to the public internet.

**Important:** setting `HOST=0.0.0.0` or changing Docker port publishing makes the API reachable by other devices on that network. Do so only on a trusted private network.

### 4. Electron navigation boundary

**File:** `desktop/src/main.mts`

Changes:
- explicitly disables Node integration;
- explicitly enables web security and blocks insecure content;
- checks navigation by parsed origin instead of `startsWith(url)`, which could incorrectly treat a URL with a similar textual prefix as the app's own origin;
- only opens external HTTP/HTTPS links in the system browser; malformed and non-web protocols are ignored.

## YouTube "bot" behavior — what the source actually does

The source recognizes YouTube's `Sign in to confirm you're not a bot` response and returns a `bot_check` error. It also tries a YouTube API audio fallback if yt-dlp is blocked.

This is a provider-side anti-automation challenge/rate-limit. The reviewed code does not show a botnet, remote-control agent, credential stealer, or code that uses the listener's device to attack other devices.

The app does execute local media tools:
- yt-dlp;
- Deno;
- FFmpeg.

The desktop bootstrap downloads these from configured upstream HTTPS release URLs and stores them in the app's private data folder. The current bootstrap does not pin versions or verify cryptographic checksums/signatures before execution. This remains a **supply-chain hardening item** and should be addressed before making a broad public safety claim.

## Verification performed

| Check | Result |
|---|---|
| Personalized recommendation unit tests | PASS — 4 tests |
| Recommendation module strict TypeScript check | PASS |
| Modified package JSON parsing | PASS |
| Modified workflow/Docker Compose YAML parsing | PASS |
| Full web TypeScript project check | NOT VERIFIED — dependencies are not installed in this environment |
| Full pnpm typecheck/build | NOT VERIFIED — pnpm registry access unavailable in this environment |
| Windows installer build/signature | NOT VERIFIED — Windows runner and signing certificate unavailable |
| Google Safe Browsing classification of the published installer | NOT VERIFIED — exact warning and binary scan unavailable |
| Full malware/antivirus analysis | NOT VERIFIED |

## Release decision

**Do not describe this build as 100% safe or fully release-verified yet.**

Before a public Windows release:
1. configure a trusted Authenticode certificate in GitHub Actions;
2. run the full CI workflow;
3. inspect and scan the exact Windows installer;
4. verify its Authenticode signature and published SHA-256;
5. complete checksum/signature verification for yt-dlp, Deno and FFmpeg downloads;
6. decide whether to add authentication before enabling LAN access to the library API.

For a Google Chrome download warning, identify the exact warning category first. Do not tell users to disable Safe Browsing or antivirus.
