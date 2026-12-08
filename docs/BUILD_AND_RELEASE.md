# ORBITO — Build, sign and release

## 0. Owner decisions before any store build
| Item | Status |
|------|--------|
| Application ID / bundle ID | Placeholder `com.example.orbito` in `capacitor.config.ts` (Play refuses it). **Set your own, once; it can never change after publishing.** Then run `npx cap sync`. |
| Android SDK licences | **Not accepted** (an owner decision). `sdkmanager --licenses` is needed for Build-Tools 36 and Platform 37. |
| Developer name, support email, privacy-policy URL | ⟦OWNER⟧ (see `docs/store/LISTING.md`). |
| Name / trademark | See `docs/store/TRADEMARK_CHECK.md`: a risk is documented, and the name was not changed. |
| Signing keys | Create and keep your own (never commit them). |

## 1. Web build (every platform starts here)
```bash
npm ci
```
```bash
npm run build
```
This produces `dist/index.html`, a single offline file. The standalone check rejects external references and network APIs.

## 2. Android
Requires JDK 21, Node ≥ 24 for the Capacitor CLI (the game's own tools need Node ≥ 22.18), and the Android SDK with the licences accepted.
```bash
npx cap sync android
```
```bash
cd android && ./gradlew assembleDebug
```
The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.
```bash
cd android && ./gradlew bundleRelease
```
The unsigned AAB is written to `android/app/build/outputs/bundle/release/app-release.aab`. Sign it with your upload key (Play App Signing):
```bash
keytool -genkeypair -v -keystore orbito-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
```
```bash
jarsigner -keystore orbito-upload.jks android/app/build/outputs/bundle/release/app-release.aab upload
```
- Target API 37 and min SDK 26 (`android/variables.gradle`). Google Play requires new apps and updates to target **API 36+ from 31 Aug 2026**.
- Permissions: none requested by the app (the haptics plugin merges VIBRATE). There is no INTERNET permission.
- Version: `versionCode` / `versionName` in `android/app/build.gradle`. Raise the code for every upload.

## 3. iOS (needs macOS + Xcode; not available in this environment)
```bash
npx cap sync ios
```
```bash
npx cap open ios
```
In Xcode:
1. Set the Team and the bundle ID.
2. Add `App/PrivacyInfo.xcprivacy` to the App target (File › Add Files).
3. Set the version and build number.
4. Archive, then Distribute to App Store Connect.

`Info.plist` already declares `ITSAppUsesNonExemptEncryption = false`, so no export-compliance documents are needed.

## 4. Store assets
- Icons: `assets/brand/icon-1024.png` (store icon, no transparency). Launcher, adaptive and splash images come from `node tools/native-assets.ts`.
- Feature graphic (Play, 1024×500): `assets/brand/banner-1024x500.png`.
- Screenshots: `docs/store/screenshots/`, made with `node tools/store-screenshots.ts` after `npm run build`. Sizes: Play phone 1080×1920; iPhone 6.9" 1290×2796; iPad 13" 2048×2732. JPEG, no transparency.
- Texts: `docs/store/LISTING.md`. Privacy: `docs/store/PRIVACY_POLICY.md`. Checklist: `docs/store/CHECKLIST.md`.

## 5. Verified store facts (8 Dec 2026, official pages through web search)
- Google Play: new apps and updates must target Android 16 (API 36) or higher by 31 Aug 2026 ([Play Console Help](https://support.google.com/googleplay/android-developer/answer/11926878), [developer.android.com](https://developer.android.com/google/play/requirements/target-sdk)).
- App Store: if the app runs on iPad, at least one 13-inch iPad screenshot is required. The 6.9" iPhone set is the primary iPhone set, and screenshots may not contain transparency ([App Store Connect Help](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)).
- Pixel sizes were confirmed only on third-party guides. Check them against Apple's live table before uploading.
