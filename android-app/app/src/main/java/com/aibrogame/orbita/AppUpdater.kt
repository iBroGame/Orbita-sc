package com.aibrogame.orbita

import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * In-app update checker for the Orbita APK.
 * Checks https://office.aibrogame.com/orbita-apk.json, offers «Обновить» / «Позже»,
 * downloads the APK, verifies SHA-256 and opens the system package installer.
 * Never installs silently: the user always confirms in the Android installer.
 */
class AppUpdater(private val activity: MainActivity) {
    private val main = Handler(Looper.getMainLooper())
    private val prefs = activity.getSharedPreferences("orbita_updater", Context.MODE_PRIVATE)
    @Volatile private var busy = false
    private var pendingInstall: File? = null
    private var waitingForPermission = false
    private var dialog: AlertDialog? = null

    private val installedVersionCode: Int
        get() {
            val info = activity.packageManager.getPackageInfo(activity.packageName, 0)
            @Suppress("DEPRECATION")
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode.toInt() else info.versionCode
        }

    private val installedVersionName: String
        get() = activity.packageManager.getPackageInfo(activity.packageName, 0).versionName ?: ""

    fun onAppStart() {
        val now = System.currentTimeMillis()
        if (!UpdateLogic.shouldAutoCheck(prefs.getLong(KEY_LAST_CHECK, 0L), now)) return
        check(manual = false)
    }

    /** Called from the web UI («Проверить обновления»). */
    fun checkManually(lang: String?) {
        if (!lang.isNullOrBlank()) prefs.edit().putString(KEY_LANG, lang).apply()
        main.post { check(manual = true) }
    }

    fun rememberLang(lang: String?) {
        if (lang == "ru" || lang == "en") prefs.edit().putString(KEY_LANG, lang).apply()
    }

    fun onResume() {
        if (waitingForPermission) {
            waitingForPermission = false
            val apk = pendingInstall
            if (apk != null && apk.exists()) {
                if (canInstall()) {
                    launchInstaller(apk)
                } else {
                    toast(t("Чтобы обновить «Орбиту», разрешите установку из этого приложения.", "To update Orbita, allow installs from this app."))
                }
            }
        }
    }

    private fun lang(): String =
        UpdateLogic.resolveLang(prefs.getString(KEY_LANG, null), java.util.Locale.getDefault().language)

    private fun t(ru: String, en: String): String = if (lang() == "ru") ru else en

    private fun toast(msg: String) = main.post { Toast.makeText(activity, msg, Toast.LENGTH_LONG).show() }

    private fun check(manual: Boolean) {
        if (busy) {
            if (manual) toast(t("Проверка уже идёт…", "Check already in progress…"))
            return
        }
        busy = true
        if (manual) toast(t("Проверяю обновления…", "Checking for updates…"))
        Thread {
            var manifest: UpdateLogic.Manifest? = null
            var failed = false
            try {
                manifest = UpdateLogic.parseManifest(httpGetText(UpdateLogic.MANIFEST_URL))
                prefs.edit().putLong(KEY_LAST_CHECK, System.currentTimeMillis()).apply()
            } catch (_: Exception) {
                failed = true
            }
            val m = manifest
            main.post {
                busy = false
                if (activity.isFinishing || activity.isDestroyed) return@post
                if (failed || m == null) {
                    if (manual) toast(t("Не удалось проверить обновления. Проверьте интернет.", "Could not check for updates. Check your internet connection."))
                    return@post
                }
                if (UpdateLogic.isNewer(m.versionCode, installedVersionCode)) {
                    showUpdateDialog(m)
                } else if (manual) {
                    toast(t("У вас последняя версия $installedVersionName.", "You have the latest version $installedVersionName."))
                }
            }
        }.start()
    }

    private fun showUpdateDialog(m: UpdateLogic.Manifest) {
        dialog?.dismiss()
        val notes = if (lang() == "ru") m.notesRu else m.notesEn
        val message = buildString {
            append(t("Доступна версия ${m.version}. Обновить?", "Version ${m.version} is available. Update?"))
            if (notes.isNotBlank()) append("\n\n").append(notes.trim())
        }
        dialog = AlertDialog.Builder(activity)
            .setTitle(t("Обновление «Орбиты»", "Orbita update"))
            .setMessage(message)
            .setPositiveButton(t("Обновить", "Update")) { _, _ -> downloadAndInstall(m) }
            .setNegativeButton(t("Позже", "Later"), null)
            .create()
        dialog?.show()
    }

    private fun downloadAndInstall(m: UpdateLogic.Manifest) {
        if (busy) return
        busy = true
        val progress = AlertDialog.Builder(activity)
            .setTitle(t("Скачиваю версию ${m.version}…", "Downloading version ${m.version}…"))
            .setMessage("0%")
            .setCancelable(false)
            .create()
        progress.show()
        Thread {
            var apk: File? = null
            var error: String? = null
            try {
                apk = downloadVerified(m) { pct -> main.post { if (progress.isShowing) progress.setMessage("$pct%") } }
            } catch (e: SecurityException) {
                error = t("Файл обновления не прошёл проверку целостности. Установка отменена.", "The update file failed the integrity check. Installation cancelled.")
            } catch (_: Exception) {
                error = t("Не удалось скачать обновление. Проверьте интернет.", "Could not download the update. Check your internet connection.")
            }
            val result = apk
            val err = error
            main.post {
                busy = false
                try { progress.dismiss() } catch (_: Exception) {}
                if (activity.isFinishing || activity.isDestroyed) return@post
                if (result == null) {
                    toast(err ?: t("Не удалось скачать обновление.", "Could not download the update."))
                    return@post
                }
                pendingInstall = result
                if (canInstall()) launchInstaller(result) else askInstallPermission()
            }
        }.start()
    }

    private fun canInstall(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || activity.packageManager.canRequestPackageInstalls()

    private fun askInstallPermission() {
        AlertDialog.Builder(activity)
            .setTitle(t("Разрешение на обновление", "Update permission"))
            .setMessage(
                t(
                    "Android попросит разрешить «Орбите» устанавливать обновления. Включите «Разрешить из этого источника» и вернитесь назад — установка продолжится.",
                    "Android will ask to allow Orbita to install updates. Turn on \"Allow from this source\" and go back — the installation will continue."
                )
            )
            .setPositiveButton(t("Открыть настройки", "Open settings")) { _, _ ->
                waitingForPermission = true
                try {
                    activity.startActivity(
                        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
                    )
                } catch (_: Exception) {
                    waitingForPermission = false
                    toast(t("Не удалось открыть настройки.", "Could not open settings."))
                }
            }
            .setNegativeButton(t("Отмена", "Cancel"), null)
            .show()
    }

    private fun launchInstaller(apk: File) {
        try {
            val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", apk)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
        } catch (_: Exception) {
            toast(t("Не удалось открыть установщик.", "Could not open the installer."))
        }
    }

    private fun open(url: String): HttpURLConnection {
        var current = url
        var hops = 0
        while (true) {
            require(UpdateLogic.isAllowedDownloadUrl(current) || isAllowedRedirect(current)) { "untrusted url" }
            val conn = URL(current).openConnection() as HttpURLConnection
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 15000
            conn.readTimeout = 30000
            conn.setRequestProperty("User-Agent", "Orbita-Android/$installedVersionName")
            conn.setRequestProperty("Cache-Control", "no-cache")
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (loc == null || ++hops > 5) throw IllegalStateException("too many redirects")
                current = URL(URL(current), loc).toString()
                continue
            }
            if (code != 200) {
                conn.disconnect()
                throw IllegalStateException("HTTP $code")
            }
            return conn
        }
    }

    /** GitHub release assets redirect to its own CDN hosts; allow those only as redirect targets. */
    private fun isAllowedRedirect(url: String): Boolean {
        return try {
            val u = java.net.URI(url)
            val host = u.host?.lowercase() ?: return false
            u.scheme.equals("https", true) && u.rawUserInfo == null &&
                (host == "office.aibrogame.com" || host == "github.com" || host.endsWith(".github.com") ||
                    host == "githubusercontent.com" || host.endsWith(".githubusercontent.com"))
        } catch (_: Exception) {
            false
        }
    }

    private fun httpGetText(url: String): String {
        val conn = open(url)
        try {
            val out = ByteArrayOutputStream()
            conn.inputStream.use { input ->
                val buf = ByteArray(8192)
                while (true) {
                    val r = input.read(buf)
                    if (r < 0) break
                    out.write(buf, 0, r)
                    if (out.size() > 256 * 1024) throw IllegalStateException("manifest too large")
                }
            }
            return out.toString("UTF-8")
        } finally {
            conn.disconnect()
        }
    }

    private fun downloadVerified(m: UpdateLogic.Manifest, onProgress: (Int) -> Unit): File {
        val dir = File(activity.cacheDir, "updates").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val part = File(dir, "orbita-update.apk.part")
        val conn = open(m.url)
        val digest = MessageDigest.getInstance("SHA-256")
        try {
            val total = conn.contentLength.toLong()
            var done = 0L
            var lastPct = -1
            conn.inputStream.use { input ->
                FileOutputStream(part).use { output ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val r = input.read(buf)
                        if (r < 0) break
                        output.write(buf, 0, r)
                        digest.update(buf, 0, r)
                        done += r
                        if (done > MAX_APK_BYTES) throw IllegalStateException("apk too large")
                        if (total > 0) {
                            val pct = ((done * 100) / total).toInt().coerceIn(0, 100)
                            if (pct != lastPct) { lastPct = pct; onProgress(pct) }
                        }
                    }
                }
            }
        } finally {
            conn.disconnect()
        }
        val actual = UpdateLogic.sha256Hex(digest.digest())
        if (!actual.equals(m.sha256, ignoreCase = true)) {
            part.delete()
            throw SecurityException("sha256 mismatch")
        }
        // The downloaded package must be Orbita itself and newer than what is installed.
        val archive = activity.packageManager.getPackageArchiveInfo(part.absolutePath, 0)
        if (archive == null || archive.packageName != activity.packageName) {
            part.delete()
            throw SecurityException("not an Orbita package")
        }
        @Suppress("DEPRECATION")
        val archiveCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) archive.longVersionCode.toInt() else archive.versionCode
        if (archiveCode <= installedVersionCode) {
            part.delete()
            throw SecurityException("not newer")
        }
        val apk = File(dir, "orbita-v${m.version}.apk")
        if (!part.renameTo(apk)) throw IllegalStateException("rename failed")
        return apk
    }

    companion object {
        private const val KEY_LAST_CHECK = "last_check_ms"
        private const val KEY_LANG = "ui_lang"
        private const val MAX_APK_BYTES = 200L * 1024L * 1024L
    }
}
