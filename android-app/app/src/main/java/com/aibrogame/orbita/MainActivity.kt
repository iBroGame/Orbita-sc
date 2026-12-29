package com.aibrogame.orbita

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var updater: AppUpdater
    private lateinit var speechBridge: NativeSpeechBridge

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemUI()
        WebView.setWebContentsDebuggingEnabled(false)

        val assetsHandler = WebViewAssetLoader.AssetsPathHandler(this)
        val assetLoader = WebViewAssetLoader.Builder()
            .setHttpAllowed(true)
            .addPathHandler("/") { path ->
                val clean = path.trimStart('/')
                val target = if (clean.isEmpty()) "web/index.html" else "web/$clean"
                assetsHandler.handle(target)
            }
            .build()

        webView = WebView(this).apply {
            keepScreenOn = true
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            setBackgroundColor(0xFF07090D.toInt())
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.mediaPlaybackRequiresUserGesture = false
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            addJavascriptInterface(OrbitaBridge(this@MainActivity), "OrbitaNative")
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String) {
                    super.onPageFinished(view, url)
                    // Remember the language chosen inside the app so native update dialogs match it.
                    view.evaluateJavascript(
                        "(function(){try{return localStorage.getItem('orbita.lang')||''}catch(e){return ''}})()"
                    ) { value ->
                        val lang = value?.trim('"')
                        if (::updater.isInitialized) updater.rememberLang(lang)
                    }
                }

                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    if (uri.host == "appassets.androidplatform.net") {
                        return false
                    }
                    if (uri.scheme == "https") {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: Exception) {
                        }
                    }
                    return true
                }
            }
            // Load over http://appassets.androidplatform.net/ so ws://192.168.x.x:2943 to the local PC bridge is never blocked as mixed content.
            loadUrl("http://appassets.androidplatform.net/")
        }
        setContentView(webView)

        speechBridge = NativeSpeechBridge(this, webView)

        // v1.2.15: in-app update check (at most once per ~6 h).
        updater = AppUpdater(this)
        updater.onAppStart()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        if (::speechBridge.isInitialized && speechBridge.onRequestPermissionsResult(requestCode, grantResults)) {
            return
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            @Suppress("DEPRECATION")
            super.onBackPressed()
        }
    }

    override fun onPause() {
        super.onPause()
        if (::speechBridge.isInitialized) speechBridge.onHostPause()
        if (::webView.isInitialized) webView.onPause()
    }

    override fun onDestroy() {
        if (::speechBridge.isInitialized) speechBridge.onHostDestroy()
        super.onDestroy()
    }

    override fun onResume() {
        super.onResume()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemUI()
        if (::updater.isInitialized) updater.onResume()
        if (::webView.isInitialized) {
            webView.keepScreenOn = true
            webView.onResume()
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            hideSystemUI()
        }
    }

    @Suppress("DEPRECATION")
    private fun hideSystemUI() {
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        )
    }

    inner class OrbitaBridge(private val ctx: Context) {
        @JavascriptInterface
        fun vibrate(ms: Long) {
            @Suppress("DEPRECATION")
            val v = ctx.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
            val dur = ms.coerceIn(5, 300)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(dur, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                v.vibrate(dur)
            }
        }

        @JavascriptInterface
        fun getPlatform(): String = "android-apk"

        /** v1.2.15: manual «Проверить обновления» from the About page. */
        @JavascriptInterface
        fun checkForUpdates(lang: String?) {
            runOnUiThread { if (::updater.isInitialized) updater.checkManually(lang) }
        }

        @JavascriptInterface
        fun setUiLang(lang: String?) {
            if (::updater.isInitialized) updater.rememberLang(lang)
        }

        /** Native Android SpeechRecognizer bridge for Luna voice dialog. */
        @JavascriptInterface
        fun isSpeechAvailable(): Boolean =
            ::speechBridge.isInitialized && speechBridge.isAvailable()

        @JavascriptInterface
        fun hasAudioPermission(): Boolean =
            ::speechBridge.isInitialized && speechBridge.hasAudioPermission()

        @JavascriptInterface
        fun startSpeech(lang: String?, continuous: Boolean) {
            if (::speechBridge.isInitialized) speechBridge.start(lang, continuous)
        }

        @JavascriptInterface
        fun stopSpeech() {
            if (::speechBridge.isInitialized) speechBridge.stop()
        }

        @JavascriptInterface
        fun setSpeechPaused(paused: Boolean) {
            if (::speechBridge.isInitialized) speechBridge.setEchoPaused(paused)
        }
    }
}
