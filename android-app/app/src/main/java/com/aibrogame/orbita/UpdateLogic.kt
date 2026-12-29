package com.aibrogame.orbita

import java.net.URI

/** Pure update-decision logic (no Android dependencies) so it can be unit-tested on the JVM. */
object UpdateLogic {
    const val MANIFEST_URL = "https://office.aibrogame.com/orbita-apk.json"
    const val CHECK_INTERVAL_MS = 6L * 60L * 60L * 1000L
    private val ALLOWED_HOSTS = setOf("office.aibrogame.com", "github.com")

    data class Manifest(
        val version: String,
        val versionCode: Int,
        val url: String,
        val sha256: String,
        val notesRu: String,
        val notesEn: String,
    )

    /** Minimal JSON object parser for flat manifests (strings, numbers, booleans, null). */
    fun parseFlatJson(text: String): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        var i = 0
        val n = text.length
        fun skipWs() { while (i < n && text[i].isWhitespace()) i++ }
        fun parseString(): String {
            if (i >= n || text[i] != '"') throw IllegalArgumentException("expected string")
            i++
            val sb = StringBuilder()
            while (i < n) {
                val c = text[i++]
                if (c == '"') return sb.toString()
                if (c == '\\') {
                    if (i >= n) break
                    when (val e = text[i++]) {
                        '"', '\\', '/' -> sb.append(e)
                        'b' -> sb.append('\b')
                        'f' -> sb.append('\u000C')
                        'n' -> sb.append('\n')
                        'r' -> sb.append('\r')
                        't' -> sb.append('\t')
                        'u' -> {
                            if (i + 4 > n) throw IllegalArgumentException("bad unicode escape")
                            sb.append(text.substring(i, i + 4).toInt(16).toChar())
                            i += 4
                        }
                        else -> throw IllegalArgumentException("bad escape")
                    }
                } else {
                    sb.append(c)
                }
            }
            throw IllegalArgumentException("unterminated string")
        }
        skipWs()
        if (i >= n || text[i] != '{') throw IllegalArgumentException("expected object")
        i++
        skipWs()
        if (i < n && text[i] == '}') return out
        while (true) {
            skipWs()
            val key = parseString()
            skipWs()
            if (i >= n || text[i] != ':') throw IllegalArgumentException("expected ':'")
            i++
            skipWs()
            if (i >= n) throw IllegalArgumentException("unexpected end")
            val value: String
            if (text[i] == '"') {
                value = parseString()
            } else {
                val start = i
                while (i < n && text[i] != ',' && text[i] != '}' && !text[i].isWhitespace()) i++
                value = text.substring(start, i)
                if (value.isEmpty() || value.startsWith("{") || value.startsWith("[")) {
                    throw IllegalArgumentException("unsupported value")
                }
            }
            out[key] = value
            skipWs()
            if (i < n && text[i] == ',') { i++; continue }
            if (i < n && text[i] == '}') { i++; break }
            throw IllegalArgumentException("expected ',' or '}'")
        }
        return out
    }

    /** Parses and validates the update manifest. Throws IllegalArgumentException if invalid or untrusted. */
    fun parseManifest(text: String): Manifest {
        val m = parseFlatJson(text.trim().removePrefix("\uFEFF"))
        val version = m["version"]?.trim().orEmpty()
        val code = m["versionCode"]?.trim()?.toIntOrNull() ?: -1
        val url = m["url"]?.trim().orEmpty()
        val sha = m["sha256"]?.trim()?.lowercase().orEmpty()
        require(version.isNotEmpty() && version.length <= 32) { "bad version" }
        require(code > 0) { "bad versionCode" }
        require(isAllowedDownloadUrl(url)) { "untrusted url" }
        require(sha.length == 64 && sha.all { it in '0'..'9' || it in 'a'..'f' }) { "bad sha256" }
        return Manifest(version, code, url, sha, m["notes_ru"].orEmpty(), m["notes_en"].orEmpty())
    }

    /** Only https URLs on office.aibrogame.com or github.com (no userinfo, default port). */
    fun isAllowedDownloadUrl(url: String): Boolean {
        return try {
            val u = URI(url)
            u.scheme.equals("https", ignoreCase = true) &&
                u.rawUserInfo == null &&
                (u.port == -1 || u.port == 443) &&
                (u.host?.lowercase() in ALLOWED_HOSTS) &&
                !u.path.isNullOrEmpty() && u.path != "/"
        } catch (_: Exception) {
            false
        }
    }

    fun isNewer(remoteVersionCode: Int, installedVersionCode: Int): Boolean =
        remoteVersionCode > installedVersionCode

    /** Automatic checks run at most once per ~6 hours. */
    fun shouldAutoCheck(lastCheckMs: Long, nowMs: Long): Boolean {
        if (lastCheckMs <= 0L) return true
        if (nowMs < lastCheckMs) return true // clock moved backwards
        return nowMs - lastCheckMs >= CHECK_INTERVAL_MS
    }

    fun sha256Hex(bytes: ByteArray): String =
        bytes.joinToString("") { "%02x".format(it) }

    /** Picks the dialog language: explicit app language from the web UI, else system language. */
    fun resolveLang(appLang: String?, systemLang: String?): String {
        val a = appLang?.lowercase().orEmpty()
        if (a == "ru" || a == "en") return a
        return if (systemLang?.lowercase()?.startsWith("ru") == true) "ru" else "en"
    }
}
