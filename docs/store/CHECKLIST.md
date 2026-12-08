# ORBITO — Store readiness checklist

Legend: ✅ done and verified here · 🟡 prepared, needs an owner action · ⛔ blocked (reason given) · ⬜ not done

## Both stores
| Item | State | Evidence / what is missing |
|---|---|---|
| Game complete: 100 levels, all reference solutions win 3★ | ✅ | `npm test` (campaign tests), e2e `levels.spec` |
| Offline, no network APIs, no tracking | ✅ | `tools/check-standalone.ts`, no INTERNET permission, privacy manifest |
| No ads / IAP / currency | ✅ | By design; no SDKs |
| AR/EN UI and texts | ✅ | e2e locale tests; `docs/store/LISTING.md` |
| Store icon 1024² (no alpha) | ✅ | `assets/brand/icon-1024.png` |
| Screenshots (phone, 6.9" iPhone, 13" iPad; AR + EN) | ✅ | `docs/store/screenshots/` |
| Privacy policy text | 🟡 | Text ready; **must be hosted at a public URL** with developer name and contact filled in |
| Developer name, support email, support URL | 🟡 | ⟦OWNER⟧ (deliberately not invented) |
| App ID / bundle ID | 🟡 | Placeholder `com.example.orbito`; owner sets the final ID |
| Name / trademark clearance | 🟡 | Risk found: `docs/store/TRADEMARK_CHECK.md` |
| Content rating questionnaires (IARC / Apple age rating) | 🟡 | Expected Everyone / 4+; must be answered in the consoles |
| Testing on real devices | ⬜ | Only automated tests on emulated viewports were possible here |

## Google Play
| Item | State | Evidence / what is missing |
|---|---|---|
| Capacitor Android project, target API 37 (≥ 36 required) | ✅ | `android/variables.gradle` |
| Back button, lifecycle pause, haptics | ✅ | `src/platform/native.ts`, unit and e2e tests |
| Launcher, adaptive and round icons; splash | ✅ | `tools/native-assets.ts` |
| Feature graphic 1024×500 | ✅ | `assets/brand/banner-1024x500.png` |
| Debug APK / release AAB built | ⛔ | Android SDK licence acceptance is the owner's decision (Gradle log: Build-Tools 36, Platform 37) |
| Upload key + Play App Signing | 🟡 | Owner creates and keeps the key (`docs/BUILD_AND_RELEASE.md`) |
| Data safety form: "no data collected/shared" | 🟡 | Answers in `PRIVACY_POLICY.md` |
| Developer account, testing track (closed testing is required for new personal accounts) | 🟡 | Owner |

## App Store
| Item | State | Evidence / what is missing |
|---|---|---|
| Capacitor iOS project | ✅ | `ios/` |
| Privacy manifest | 🟡 | `ios/App/App/PrivacyInfo.xcprivacy` must be added to the target in Xcode |
| Export compliance (no non-exempt encryption) | ✅ | `Info.plist` |
| Build, archive, upload | ⛔ | Needs macOS + Xcode + Apple Developer Program (not available here) |
| Privacy label "Data Not Collected" | 🟡 | Answer in App Store Connect |
