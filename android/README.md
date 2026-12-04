# MediMate AI — Native Android "Hey Sakhi" Wake-Word Architecture

This directory contains the production-grade native Android integration layer for **MediMate Sakhi AI**, providing compliant background wake-word activation on Android 8.0 to Android 14+ (API levels 26–34+).

---

## 1. Technical Architecture Overview

| Capability | Browser Web App (Chrome / Edge / Safari) | Native Android Packaging (`android/`) |
| :--- | :--- | :--- |
| **Wake-Word when App is Open** | Supported via continuous Web Speech API | Supported via On-Device SpeechRecognizer |
| **Wake-Word in Background** | Restricted by Browser Security Sandbox | Supported via Foreground Service (`microphone`) |
| **Screen-Locked Activation** | Blocked by OS (No background mic in web) | Supported via Partial `WakeLock` + `SCREEN_BRIGHT_WAKE_LOCK` |
| **Device Reboot Auto-Recovery** | Not possible in web apps | Supported via `BootReceiver` (`BOOT_COMPLETED`) |
| **Battery Optimization Resilience** | N/A | Supported via `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` |
| **Privacy / Local Processing** | Processed in-browser, no audio streaming | Processed 100% on-device CPU, zero audio streaming |

---

## 2. Key Components

### 1. `SakhiWakeWordService.kt`
- Declared in `AndroidManifest.xml` with `android:foregroundServiceType="microphone"`, fulfilling strict Android 14 (API 34) requirements.
- Posts a non-dismissible ongoing notification to `sakhi_wakeword_channel`:
  - **Title**: `MediMate Sakhi AI Companion`
  - **Body**: `Listening for "Hey Sakhi" • Audio processed strictly on-device`
  - **Interactive Actions**: `Pause / Resume`, `Stop`.
- Keyword Spotting: Continuously listens for `"Hey Sakhi"`, `"Sakhi"`, `"Hai Sakhi"`, or Kannada `"ಹೇ ಸಖಿ"`.
- When triggered:
  - Vibrates device (haptic confirmation).
  - Wakes screen if dimmed or locked (`setShowWhenLocked` & `turnScreenOn`).
  - Launches `MainActivity` and forwards the detected spoken health request to the MediMate backend.

### 2. `BootReceiver.kt`
- Subscribes to `android.intent.action.BOOT_COMPLETED`.
- Reads user preferences from `SharedPreferences`.
- If wake-word was active prior to reboot, automatically starts `SakhiWakeWordService` in the background.

### 3. `SakhiWebBridge.kt`
- Injected into the WebView DOM as `window.AndroidSakhiBridge`.
- Enables the React UI buttons to:
  - Check whether the native background service is genuinely running (`isWakeWordServiceRunning()`).
  - Start or stop the native foreground service (`startWakeWordService()`, `stopWakeWordService()`).
  - Sync language preferences between web and Android (`setListeningLanguage("kn" | "en")`).
  - Check and request battery optimization exemption.

---

## 3. How to Build & Package APK

### Prerequisites:
- Android Studio Hedgehog (2023.1.1) or newer, or Android SDK Command-line Tools.
- Java JDK 17.

### Steps:
1. Build the production React frontend:
   ```bash
   cd client
   npm run build
   ```
2. Open the `android/` directory in Android Studio or build with Gradle:
   ```bash
   cd android
   ./gradlew assembleDebug
   ```
3. Install the APK on a physical Android device or emulator:
   ```bash
   adb install app/build/outputs/apk/debug/app-debug.apk
   ```
4. On first launch, grant **Microphone** and **Notification** permissions when prompted. The persistent notification `"Listening for 'Hey Sakhi'"` will appear in the system tray.

