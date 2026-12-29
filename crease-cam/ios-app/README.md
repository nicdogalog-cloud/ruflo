# Crease Cam iPhone app

This folder turns the Crease Cam web app (`../app`) into a real iPhone app for the App Store, using Capacitor 9.
The web app stays the one place where the app is changed. This folder only wraps it.

## After changing the app
1. Change files in `../app` as usual.
2. Run `npm run sync` here. It copies the app in, adds the iPhone-only bits, and updates the Xcode project.
3. Push. The cloud Mac (`.github/workflows/ios-build.yml`, lives at `.github/workflows/ios-build.yml`) checks it builds.

## What is iPhone-only (`native/`)
- `native.js`: hides Pro (1.0 is free), keeps the screen awake while filming (KeepAwake plugin), sends Save/Send through the iPhone share sheet (Share + Filesystem plugins), turns off the web offline cache, swaps Safari wording.
- `native.css`: hides Pro buttons and the "Add to Home Screen" sheet.
- `fonts.css` + `fonts/`: fonts packed into the app, so it makes no internet requests ("Data Not Collected").
- Coach tips: the MediaPipe body checker (npm `@mediapipe/tasks-vision`, pinned) and the pose model (`assets/mediapipe/`, checksum-checked) are packed into the app, so nothing is downloaded. Both Apache 2.0; licence and NOTICE ship in `mediapipe/`.
- `scripts/prepare-www.mjs` stops with an error if the web app changes in a way it no longer recognises.

## Settings already made
- Bundle ID `com.creasecam.app`, version 1.0, iPhone only, iOS 16+.
- Camera and microphone permission text, `ITSAppUsesNonExemptEncryption = NO`, privacy manifest `PrivacyInfo.xcprivacy` (no tracking, no data collected).
- Icon and splash from `assets/` (`npm run assets` remakes them).

## Sending a build to TestFlight
Needs the paid Apple Developer account. Add the 4 repo secrets listed at the top of `.github/workflows/ios-build.yml`,
then Actions > iOS app > Run workflow > upload = yes. The listing text is in `../app-store/apple-submission-pack.md`.

Needs Node 24 or newer.
