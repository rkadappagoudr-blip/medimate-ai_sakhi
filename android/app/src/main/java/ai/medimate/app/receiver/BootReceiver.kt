package ai.medimate.app.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat
import ai.medimate.app.service.SakhiWakeWordService

/**
 * BootReceiver:
 * Automatically restores the Sakhi wake-word service when the user's Android device boots up,
 * ensuring high availability without requiring manual re-launch of the app.
 */
class BootReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "SakhiBootReceiver"
        const val PREFS_NAME = "medimate_app_prefs"
        const val KEY_WAKEWORD_ENABLED = "wakeword_enabled"
        const val KEY_LANGUAGE = "wakeword_language"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (Intent.ACTION_BOOT_COMPLETED == action ||
            "android.intent.action.QUICKBOOT_POWERON" == action ||
            "com.htc.intent.action.QUICKBOOT_POWERON" == action
        ) {
            Log.i(TAG, "Device reboot completed. Checking Sakhi wake-word preference...")

            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val isEnabled = prefs.getBoolean(KEY_WAKEWORD_ENABLED, true) // Enabled by default
            val language = prefs.getString(KEY_LANGUAGE, "en") ?: "en"

            if (isEnabled) {
                Log.i(TAG, "Restoring SakhiWakeWordService...")
                val serviceIntent = Intent(context, SakhiWakeWordService::class.java).apply {
                    this.action = SakhiWakeWordService.ACTION_START_LISTENING
                    putExtra(SakhiWakeWordService.EXTRA_LANGUAGE, language)
                }
                try {
                    ContextCompat.startForegroundService(context, serviceIntent)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to start Sakhi foreground service on boot: ${e.message}")
                }
            } else {
                Log.i(TAG, "Sakhi wake-word was disabled by user. Skipping auto-start.")
            }
        }
    }
}

