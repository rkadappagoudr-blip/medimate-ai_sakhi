package ai.medimate.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import ai.medimate.app.bridge.SakhiWebBridge
import ai.medimate.app.service.SakhiWakeWordService

/**
 * MainActivity:
 * Hosts the MediMate full-stack healthcare web application in a hardware-accelerated WebView.
 * Handles Android 13/14 runtime permissions (Mic, Notifications) and bridges wake-word events.
 */
class MainActivity : AppCompatActivity() {

    companion object {
        private const val PERMISSIONS_REQUEST_CODE = 2002
        private const val SERVER_DEFAULT_URL = "http://10.0.2.2:3001" // Android Emulator localhost bridge or LAN URL
    }

    private lateinit var webView: WebView
    private lateinit var webBridge: SakhiWebBridge

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Wake screen and show over lock screen if triggered by wake-word
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }

        webView = WebView(this).apply {
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = true
                cacheMode = WebSettings.LOAD_DEFAULT
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            }

            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    checkAndDeliverPendingWakeQuery(intent)
                }
            }

            webChromeClient = object : WebChromeClient() {
                // Auto-grant microphone and media permissions to MediMate frontend
                override fun onPermissionRequest(request: PermissionRequest?) {
                    request?.grant(request.resources)
                }
            }
        }

        setContentView(webView)

        // Inject Native Bridge
        webBridge = SakhiWebBridge(this, webView)
        webView.addJavascriptInterface(webBridge, "AndroidSakhiBridge")

        // Request runtime permissions
        requestRequiredPermissions()

        // Load the MediMate Healthcare Web Application
        val targetUrl = intent.getStringExtra("EXTRA_SERVER_URL") ?: SERVER_DEFAULT_URL
        webView.loadUrl(targetUrl)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        checkAndDeliverPendingWakeQuery(intent)
    }

    private fun checkAndDeliverPendingWakeQuery(intent: Intent?) {
        val query = intent?.getStringExtra("EXTRA_WAKE_QUERY")
        val isFromWakeWord = intent?.getBooleanExtra("EXTRA_ACTIVATED_BY_WAKEWORD", false) ?: false

        if (isFromWakeWord && !query.isNullOrBlank()) {
            // Deliver event into the React frontend to open Sakhi and process query
            val escaped = query.replace("'", "\\'")
            val jsCode = """
                if (window.dispatchEvent) {
                    window.dispatchEvent(new CustomEvent('sakhiWakeWordTriggered', {
                        detail: { query: '$escaped' }
                    }));
                }
            """.trimIndent()

            webView.evaluateJavascript(jsCode, null)
        }
    }

    private fun requestRequiredPermissions() {
        val permissionsToRequest = mutableListOf<String>()

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            permissionsToRequest.add(Manifest.permission.RECORD_AUDIO)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        if (permissionsToRequest.isNotEmpty()) {
            ActivityCompat.requestPermissions(
                this,
                permissionsToRequest.toTypedArray(),
                PERMISSIONS_REQUEST_CODE
            )
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == PERMISSIONS_REQUEST_CODE) {
            val audioIndex = permissions.indexOf(Manifest.permission.RECORD_AUDIO)
            if (audioIndex != -1 && grantResults.getOrNull(audioIndex) == PackageManager.PERMISSION_GRANTED) {
                // Mic granted, automatically launch the wake-word service
                val serviceIntent = Intent(this, SakhiWakeWordService::class.java).apply {
                    action = SakhiWakeWordService.ACTION_START_LISTENING
                }
                ContextCompat.startForegroundService(this, serviceIntent)
            } else {
                Toast.makeText(
                    this,
                    "Microphone permission is required for 'Hey Sakhi' wake-word detection.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }
}

