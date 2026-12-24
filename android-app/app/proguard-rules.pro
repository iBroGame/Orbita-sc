# Keep JavascriptInterface methods for WebView bridge (OrbitaNative)
-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.aibrogame.orbita.MainActivity$OrbitaBridge { *; }
