package com.ultron.app

import android.content.Intent
import android.provider.Settings
import android.webkit.JavascriptInterface
import org.json.JSONArray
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
            .put("orbOpacity", OrbPrefs.orbOpacity(c))
            .put("panelOpacity", OrbPrefs.panelOpacity(c))
            .put("greeting", OrbPrefs.greetingOn(c))
            .put("notificationAccess", NotificationReader.hasAccess(c))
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
        OrbService.refresh(activity)
    }

    /** Orb transparency, 30 to 100 percent. Applies at once. */
    @JavascriptInterface
    fun setOrbOpacity(percent: Int) {
        OrbPrefs.setOrbOpacity(activity, percent)
        OrbService.refresh(activity)
    }

    /** Solid part of the floating orb menu's background, 10 to 100 percent. Applies at once. */
    @JavascriptInterface
    fun setPanelOpacity(percent: Int) {
        OrbPrefs.setPanelOpacity(activity, percent)
        OrbService.refresh(activity)
    }

    /** The floating orb menu as JSON: `[{"id":"ask","on":true}, ...]` in display order. */
    @JavascriptInterface
    fun menu(): String {
        val arr = JSONArray()
        OrbPrefs.menuItems(activity).forEach { (id, on) ->
            arr.put(JSONObject().put("id", id).put("on", on))
        }
        return arr.toString()
    }

    /** Saves the floating orb menu from JSON in the same shape as [menu]. */
    @JavascriptInterface
    fun setMenu(json: String) {
        val items = mutableListOf<Pair<String, Boolean>>()
        try {
            val arr = JSONArray(json)
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                items.add(o.getString("id") to o.optBoolean("on", true))
            }
        } catch (e: Exception) {
            return
        }
        OrbPrefs.setMenuItems(activity, items)
        OrbService.refresh(activity)
    }

    @JavascriptInterface
    fun resetMenu() {
        OrbPrefs.resetMenu(activity)
        OrbService.refresh(activity)
    }

    /** Moves the orb back to its default place. It takes effect the next time the orb starts. */
    @JavascriptInterface
    fun resetOrbPosition() {
        OrbPrefs.resetOrbPosition(activity)
    }

    /** Keeps the floating orb able to answer on its own: passcode, memories and voice choice. */
    @JavascriptInterface
    fun setAssistant(passcode: String, memoriesJson: String, voiceKind: String, voiceId: String) {
        OrbPrefs.setAssistConfig(activity, passcode, memoriesJson, voiceKind, voiceId)
    }

    /** Unlock greeting: Ultron greets the owner after an hour unused, and offers notification updates. */
    @JavascriptInterface
    fun setGreeting(on: Boolean) {
        OrbPrefs.setGreeting(activity, on)
    }

    /** Opens the system page where notification access is allowed for Ultron. */
    @JavascriptInterface
    fun openNotificationAccess() {
        activity.startActivity(
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
    }

    @JavascriptInterface
    fun openGoogle() {
        activity.openGoogleFromWeb()
    }
}
