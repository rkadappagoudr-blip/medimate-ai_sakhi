package ai.medimate.app.bridge

import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.ContactsContract
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import ai.medimate.app.service.SakhiWakeWordService
import org.json.JSONArray
import org.json.JSONObject

/**
 * SakhiWebBridge:
 * JavaScript Interface injected into the WebView window as `window.AndroidSakhiBridge`.
 * Provides bidirectional communication between MediMate React web UI and native Android OS capabilities.
 */
class SakhiWebBridge(
    private val activity: Activity,
    private val webView: WebView
) {

    companion object {
        const val PREFS_NAME = "medimate_app_prefs"
        const val KEY_WAKEWORD_ENABLED = "wakeword_enabled"
        const val KEY_LANGUAGE = "wakeword_language"
    }

    @JavascriptInterface
    fun isNativeApp(): Boolean {
        return true
    }

    @JavascriptInterface
    fun isWakeWordServiceRunning(): Boolean {
        return SakhiWakeWordService.isServiceRunning && !SakhiWakeWordService.isPaused
    }

    @JavascriptInterface
    fun openDialer(phoneNumber: String): Boolean {
        return try {
            val clean = phoneNumber.replace(Regex("[^\\d+*#]"), "")
            if (clean.isEmpty()) return false
            val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$clean")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        } catch (e: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun openSmsComposer(phoneNumber: String, messageBody: String): Boolean {
        return try {
            val clean = phoneNumber.replace(Regex("[^\\d+*#]"), "")
            if (clean.isEmpty()) return false
            val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$clean")).apply {
                putExtra("sms_body", messageBody)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        } catch (e: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun hasContactsPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            android.Manifest.permission.READ_CONTACTS
        ) == PackageManager.PERMISSION_GRANTED
    }

    @JavascriptInterface
    fun requestContactsPermission() {
        ActivityCompat.requestPermissions(
            activity,
            arrayOf(android.Manifest.permission.READ_CONTACTS),
            1002
        )
    }

    @JavascriptInterface
    fun getDeviceContactsJson(): String {
        if (!hasContactsPermission()) return "[]"
        val arr = JSONArray()
        val cursor = activity.contentResolver.query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            arrayOf(
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                ContactsContract.CommonDataKinds.Phone.NUMBER
            ),
            null,
            null,
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC"
        )
        cursor?.use {
            val nameIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
            val numIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
            var count = 0
            while (it.moveToNext() && count < 100) {
                val name = if (nameIdx >= 0) it.getString(nameIdx) ?: "" else ""
                val num = if (numIdx >= 0) it.getString(numIdx) ?: "" else ""
                if (name.isNotBlank() && num.isNotBlank()) {
                    arr.put(JSONObject().apply {
                        put("name", name)
                        put("phone", num)
                        put("relation", "Android Contact")
                    })
                    count++
                }
            }
        }
        return arr.toString()
    }

    @JavascriptInterface
    fun scheduleLocalNotification(id: String, title: String, body: String, triggerAtMillis: Long): Boolean {
        return try {
            val delay = (triggerAtMillis - System.currentTimeMillis()).coerceAtLeast(0L)
            Handler(Looper.getMainLooper()).postDelayed({
                val manager = activity.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                val channelId = "sakhi_reminders_channel"
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    val ch = NotificationChannel(channelId, "Sakhi Reminders", NotificationManager.IMPORTANCE_HIGH)
                    manager.createNotificationChannel(ch)
                }
                val notif = NotificationCompat.Builder(activity, channelId)
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setAutoCancel(true)
                    .build()
                manager.notify(id.hashCode(), notif)
            }, delay)
            true
        } catch (e: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun startWakeWordService() {
        activity.runOnUiThread {
            if (!hasMicrophonePermission()) {
                requestMicrophonePermission()
                return@runOnUiThread
            }

            saveWakeWordPreference(true)
            val intent = Intent(activity, SakhiWakeWordService::class.java).apply {
                action = SakhiWakeWordService.ACTION_START_LISTENING
            }
            ContextCompat.startForegroundService(activity, intent)
        }
    }

    @JavascriptInterface
    fun stopWakeWordService() {
        activity.runOnUiThread {
            saveWakeWordPreference(false)
            val intent = Intent(activity, SakhiWakeWordService::class.java).apply {
                action = SakhiWakeWordService.ACTION_STOP_LISTENING
            }
            activity.startService(intent)
        }
    }

    @JavascriptInterface
    fun setListeningLanguage(language: String) {
        val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_LANGUAGE, language).apply()

        if (SakhiWakeWordService.isServiceRunning) {
            val intent = Intent(activity, SakhiWakeWordService::class.java).apply {
                action = SakhiWakeWordService.ACTION_START_LISTENING
                putExtra(SakhiWakeWordService.EXTRA_LANGUAGE, language)
            }
            ContextCompat.startForegroundService(activity, intent)
        }
    }

    @JavascriptInterface
    fun hasMicrophonePermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            android.Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
    }

    @JavascriptInterface
    fun requestMicrophonePermission() {
        ActivityCompat.requestPermissions(
            activity,
            arrayOf(android.Manifest.permission.RECORD_AUDIO),
            1001
        )
    }

    @JavascriptInterface
    fun isIgnoringBatteryOptimizations(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val powerManager = activity.getSystemService(Context.POWER_SERVICE) as PowerManager
            return powerManager.isIgnoringBatteryOptimizations(activity.packageName)
        }
        return true
    }

    @JavascriptInterface
    fun requestIgnoreBatteryOptimizations() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:${activity.packageName}")
                }
                activity.startActivity(intent)
            } catch (e: Exception) {
                // Fallback to general battery settings
                val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                activity.startActivity(fallback)
            }
        }
    }

    private fun saveWakeWordPreference(enabled: Boolean) {
        val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putBoolean(KEY_WAKEWORD_ENABLED, enabled).apply()
    }
}

