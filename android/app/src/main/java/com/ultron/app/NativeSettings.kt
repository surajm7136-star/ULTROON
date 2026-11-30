package com.ultron.app

import android.provider.Settings
import android.webkit.JavascriptInterface
import org.json.JSONObject

/**
 * Native settings for the web Settings screen, exposed as `window.UltronNative`.
 * Each setter saves to the same preferences the native settings screen uses, so both stay in step.
 */
class NativeSettings(private val activity: MainActivity) {

    @JavascriptInterface
    fun status(): String {
        val c = activity
        val overlay = Settings.canDrawOverlays(c)
        return JSONObject()
            .put("orbOn", OrbPrefs.isOrbEnabled(c) && overlay)
            .put("overlayAllowed", overlay)
            .put("snapEdges", OrbPrefs.snapEdges(c))
            .put("approvalAlerts", OrbPrefs.approvalAlerts(c))
            .put("orbAnimations", OrbPrefs.orbAnimations(c))
            .put("registered", OrbPrefs.isRegistered(c))
            .put("lastUnlock", OrbPrefs.lastUnlockText(c))
            .toString()
    }

    /** Turns the floating orb on or off. Turning it on asks for the overlay permission if needed. */
    @JavascriptInterface
    fun setOrb(on: Boolean) {
        activity.setOrbFromWeb(on)
    }

    @JavascriptInterface
    fun setSnapEdges(on: Boolean) {
        OrbPrefs.setSnapEdges(activity, on)
    }

    @JavascriptInterface
    fun setApprovalAlerts(on: Boolean) {
        OrbPrefs.setApprovalAlerts(activity, on)
    }

    @JavascriptInterface
    fun setOrbAnimations(on: Boolean) {
        OrbPrefs.setOrbAnimations(activity, on)
    }

    /** Moves the orb back to its default place. It takes effect the next time the orb starts. */
    @JavascriptInterface
    fun resetOrbPosition() {
        OrbPrefs.resetOrbPosition(activity)
    }

    @JavascriptInterface
    fun openGoogle() {
        activity.openGoogleFromWeb()
    }
}
