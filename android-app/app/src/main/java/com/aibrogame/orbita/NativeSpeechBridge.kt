package com.aibrogame.orbita

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Native Android SpeechRecognizer bridge for Luna live voice dialog.
 * - Requests RECORD_AUDIO only when the user explicitly enables voice.
 * - Supports RU/EN locale following app language, partial results, continuous
 *   hands-free restart, and echo-gating pause/resume while Luna speaks.
 */
class NativeSpeechBridge(
    private val activity: AppCompatActivity,
    private val webView: WebView,
) {
    companion object {
        const val REQ_RECORD_AUDIO = 4107
        private const val RESTART_DELAY_MS = 250L
        private const val BUSY_RESTART_DELAY_MS = 700L
        private const val RESUME_AFTER_ECHO_MS = 120L
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var wantListening = false
    private var isContinuous = false
    private var echoPaused = false
    private var pendingPermissionStart = false
    private var currentLocale = "ru-RU"

    private val restartRunnable = Runnable {
        if (wantListening && !echoPaused) {
            beginListeningInternal()
        }
    }

    fun isAvailable(): Boolean = SpeechRecognizer.isRecognitionAvailable(activity)

    fun hasAudioPermission(): Boolean =
        ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    fun start(lang: String?, continuous: Boolean) {
        mainHandler.post {
            currentLocale = if (lang != null && lang.lowercase().startsWith("en")) "en-US" else "ru-RU"
            isContinuous = continuous
            wantListening = true
            echoPaused = false
            mainHandler.removeCallbacks(restartRunnable)

            if (!isAvailable()) {
                wantListening = false
                emitEvent("error", JSONObject().put("error", "unavailable"))
                emitEvent("state", JSONObject().put("listening", false))
                return@post
            }

            if (!hasAudioPermission()) {
                pendingPermissionStart = true
                ActivityCompat.requestPermissions(
                    activity,
                    arrayOf(Manifest.permission.RECORD_AUDIO),
                    REQ_RECORD_AUDIO,
                )
                return@post
            }

            pendingPermissionStart = false
            beginListeningInternal()
        }
    }

    fun stop() {
        mainHandler.post {
            wantListening = false
            pendingPermissionStart = false
            echoPaused = false
            mainHandler.removeCallbacks(restartRunnable)
            cancelRecognizerInternal()
            emitEvent("state", JSONObject().put("listening", false))
        }
    }

    /**
     * Echo gating hook: pauses active recognition while Luna's clip or TTS plays,
     * then resumes automatically when continuous hands-free mode is active.
     */
    fun setEchoPaused(paused: Boolean) {
        mainHandler.post {
            if (echoPaused == paused) return@post
            echoPaused = paused
            mainHandler.removeCallbacks(restartRunnable)
            if (paused) {
                cancelRecognizerInternal()
            } else if (wantListening && isContinuous) {
                mainHandler.postDelayed(restartRunnable, RESUME_AFTER_ECHO_MS)
            }
        }
    }

    fun onRequestPermissionsResult(requestCode: Int, grantResults: IntArray): Boolean {
        if (requestCode != REQ_RECORD_AUDIO) return false
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        emitEvent("permission", JSONObject().put("granted", granted))
        if (granted && pendingPermissionStart && wantListening) {
            pendingPermissionStart = false
            beginListeningInternal()
        } else {
            pendingPermissionStart = false
            wantListening = false
            emitEvent("error", JSONObject().put("error", "not-allowed"))
            emitEvent("state", JSONObject().put("listening", false))
        }
        return true
    }

    fun onHostPause() {
        mainHandler.post {
            mainHandler.removeCallbacks(restartRunnable)
            cancelRecognizerInternal()
            if (wantListening) {
                wantListening = false
                emitEvent("state", JSONObject().put("listening", false))
            }
        }
    }

    fun onHostDestroy() {
        mainHandler.post {
            wantListening = false
            pendingPermissionStart = false
            mainHandler.removeCallbacks(restartRunnable)
            destroyRecognizerInternal()
        }
    }

    private fun ensureRecognizer(): SpeechRecognizer {
        recognizer?.let { return it }
        val sr = SpeechRecognizer.createSpeechRecognizer(activity)
        sr.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
                if (wantListening && !echoPaused) {
                    emitEvent("state", JSONObject().put("listening", true))
                }
            }

            override fun onBeginningOfSpeech() {
                if (wantListening && !echoPaused) {
                    emitEvent("speechStart", JSONObject())
                }
            }

            override fun onRmsChanged(rmsdB: Float) = Unit
            override fun onBufferReceived(buffer: ByteArray?) = Unit
            override fun onEndOfSpeech() = Unit
            override fun onEvent(eventType: Int, params: Bundle?) = Unit

            override fun onPartialResults(partialResults: Bundle?) {
                if (!wantListening || echoPaused) return
                val text = partialResults
                    ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    ?.firstOrNull()
                    ?.trim()
                    .orEmpty()
                if (text.isNotEmpty()) {
                    emitEvent("partial", JSONObject().put("text", text))
                }
            }

            override fun onResults(results: Bundle?) {
                val text = results
                    ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    ?.firstOrNull()
                    ?.trim()
                    .orEmpty()
                if (wantListening && !echoPaused && text.isNotEmpty()) {
                    emitEvent("final", JSONObject().put("text", text))
                }
                if (wantListening && isContinuous) {
                    if (!echoPaused) {
                        scheduleRestart(RESTART_DELAY_MS)
                    }
                } else {
                    wantListening = false
                    emitEvent("state", JSONObject().put("listening", false))
                }
            }

            override fun onError(error: Int) {
                if (!wantListening || echoPaused) return

                if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                    wantListening = false
                    emitEvent("error", JSONObject().put("error", "not-allowed"))
                    emitEvent("state", JSONObject().put("listening", false))
                    return
                }

                val isRecoverableSilence =
                    error == SpeechRecognizer.ERROR_NO_MATCH ||
                        error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT

                if (isContinuous && (isRecoverableSilence || error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT)) {
                    val delay = if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) BUSY_RESTART_DELAY_MS else RESTART_DELAY_MS
                    if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT) {
                        destroyRecognizerInternal()
                    }
                    scheduleRestart(delay)
                    return
                }

                val code = mapErrorCode(error)
                emitEvent("error", JSONObject().put("error", code))
                if (isContinuous && (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT)) {
                    scheduleRestart(1500L)
                } else {
                    wantListening = false
                    emitEvent("state", JSONObject().put("listening", false))
                }
            }
        })
        recognizer = sr
        return sr
    }

    private fun beginListeningInternal() {
        if (!wantListening || echoPaused) return
        try {
            val sr = ensureRecognizer()
            sr.cancel()
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, currentLocale)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, currentLocale)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.packageName)
            }
            sr.startListening(intent)
        } catch (_: Exception) {
            wantListening = false
            emitEvent("error", JSONObject().put("error", "audio"))
            emitEvent("state", JSONObject().put("listening", false))
        }
    }

    private fun scheduleRestart(delayMs: Long) {
        mainHandler.removeCallbacks(restartRunnable)
        mainHandler.postDelayed(restartRunnable, delayMs)
    }

    private fun cancelRecognizerInternal() {
        try {
            recognizer?.cancel()
        } catch (_: Exception) {
        }
    }

    private fun destroyRecognizerInternal() {
        try {
            recognizer?.cancel()
            recognizer?.destroy()
        } catch (_: Exception) {
        }
        recognizer = null
    }

    private fun mapErrorCode(error: Int): String = when (error) {
        SpeechRecognizer.ERROR_AUDIO -> "audio"
        SpeechRecognizer.ERROR_CLIENT -> "client"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "not-allowed"
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network"
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no-speech"
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
        SpeechRecognizer.ERROR_SERVER -> "service-not-allowed"
        else -> "unknown"
    }

    private fun emitEvent(type: String, payload: JSONObject) {
        payload.put("type", type)
        val json = payload.toString()
        val js = "window.__orbitaNativeSpeechEvent && window.__orbitaNativeSpeechEvent($json);"
        mainHandler.post {
            try {
                webView.evaluateJavascript(js, null)
            } catch (_: Exception) {
            }
        }
    }
}
