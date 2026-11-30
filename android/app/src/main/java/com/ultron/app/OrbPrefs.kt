package com.ultron.app

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

/** Small persistent store for device identity, orb position and status. */
object OrbPrefs {
    private const val FILE = "ultron"

    private fun prefs(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun deviceId(c: Context): String {
        val p = prefs(c)
        return p.getString("device_id", null) ?: UUID.randomUUID().toString().also {
            p.edit().putString("device_id", it).apply()
        }
    }

    fun isRegistered(c: Context) = prefs(c).getBoolean("registered", false)

    fun setRegistered(c: Context, value: Boolean) {
        prefs(c).edit().putBoolean("registered", value).apply()
    }

    fun isOrbEnabled(c: Context) = prefs(c).getBoolean("orb_enabled", false)

    fun setOrbEnabled(c: Context, value: Boolean) {
        prefs(c).edit().putBoolean("orb_enabled", value).apply()
    }

    fun position(c: Context): Pair<Int, Int> {
        val p = prefs(c)
        return p.getInt("orb_x", 0) to p.getInt("orb_y", 200)
    }

    fun setPosition(c: Context, x: Int, y: Int) {
        prefs(c).edit().putInt("orb_x", x).putInt("orb_y", y).apply()
    }

    // ---- user settings ----

    /** Orb snaps to the nearest screen edge after a drag. Default on. */
    fun snapEdges(c: Context) = prefs(c).getBoolean("snap_edges", true)
    fun setSnapEdges(c: Context, v: Boolean) { prefs(c).edit().putBoolean("snap_edges", v).apply() }

    /** Background notification when an approval is waiting. Default on. */
    fun approvalAlerts(c: Context) = prefs(c).getBoolean("approval_alerts", true)
    fun setApprovalAlerts(c: Context, v: Boolean) { prefs(c).edit().putBoolean("approval_alerts", v).apply() }

    /** Breathing and pulse animation on the orb. Default on. */
    fun orbAnimations(c: Context) = prefs(c).getBoolean("orb_animations", true)
    fun setOrbAnimations(c: Context, v: Boolean) { prefs(c).edit().putBoolean("orb_animations", v).apply() }

    fun resetOrbPosition(c: Context) { setPosition(c, 0, 200) }

    /** Floating orb opacity in percent, 30 to 100. Default 100. */
    fun orbOpacity(c: Context) = prefs(c).getInt("orb_opacity", 100).coerceIn(30, 100)
    fun setOrbOpacity(c: Context, percent: Int) { prefs(c).edit().putInt("orb_opacity", percent.coerceIn(30, 100)).apply() }

    /** Menu item ids in display order. "hide" is always present and always on. */
    val MENU_IDS = listOf("ask", "approvals", "web", "hide")

    /** The orb menu, in order, each item with on/off. */
    fun menuItems(c: Context): List<Pair<String, Boolean>> {
        val raw = prefs(c).getString("menu_items", null)
        val parsed = raw?.split(",")
            ?.map { it.split(":") }
            ?.filter { it.size == 2 && it[0] in MENU_IDS }
            ?.map { it[0] to (it[1] == "1") }
            ?.distinctBy { it.first }
            ?: emptyList()
        val missing = MENU_IDS.filter { id -> parsed.none { it.first == id } }.map { it to true }
        return (parsed + missing).map { if (it.first == "hide") "hide" to true else it }
    }

    fun setMenuItems(c: Context, items: List<Pair<String, Boolean>>) {
        val clean = items.filter { it.first in MENU_IDS }
            .distinctBy { it.first }
            .map { if (it.first == "hide") "hide" to true else it }
        prefs(c).edit().putString("menu_items", clean.joinToString(",") { "${it.first}:${if (it.second) 1 else 0}" }).apply()
    }

    fun resetMenu(c: Context) { prefs(c).edit().remove("menu_items").apply() }

    /** Voice name chosen from the phone's voices. Empty means the phone's default for English. */
    /** Solid part of the orb menu background, 10 (see-through) to 100 (solid). */
    fun panelOpacity(c: Context) = prefs(c).getInt("panel_opacity", 94).coerceIn(10, 100)
    fun setPanelOpacity(c: Context, percent: Int) { prefs(c).edit().putInt("panel_opacity", percent.coerceIn(10, 100)).apply() }

    /** When the screen last turned off. Used to tell whether the phone has been unused for an hour. */
    fun lastScreenOff(c: Context) = prefs(c).getLong("last_screen_off", 0L)
    fun setLastScreenOff(c: Context, ms: Long) { prefs(c).edit().putLong("last_screen_off", ms).apply() }

    /** Greet the owner after an unlock that follows an hour of no use. On by default. */
    fun greetingOn(c: Context) = prefs(c).getBoolean("greeting", true)
    fun setGreeting(c: Context, v: Boolean) { prefs(c).edit().putBoolean("greeting", v).apply() }

    fun phoneVoice(c: Context): String = prefs(c).getString("phone_voice", "") ?: ""
    fun setPhoneVoice(c: Context, name: String) { prefs(c).edit().putString("phone_voice", name).apply() }

    /** Settings the floating orb needs to answer on its own. The web page keeps these in step. */
    fun assistPasscode(c: Context) = prefs(c).getString("assist_pass", "") ?: ""
    fun assistMemories(c: Context) = prefs(c).getString("assist_mems", "[]") ?: "[]"
    fun assistVoiceKind(c: Context) = prefs(c).getString("assist_voice_kind", "auto") ?: "auto"
    fun assistVoiceId(c: Context) = prefs(c).getString("assist_voice_id", "") ?: ""

    fun setAssistConfig(c: Context, passcode: String, memoriesJson: String, voiceKind: String, voiceId: String) {
        prefs(c).edit()
            .putString("assist_pass", passcode)
            .putString("assist_mems", memoriesJson)
            .putString("assist_voice_kind", voiceKind)
            .putString("assist_voice_id", voiceId)
            .apply()
    }

    fun pendingCount(c: Context) = prefs(c).getInt("pending_count", 0)

    fun setPendingCount(c: Context, count: Int) {
        prefs(c).edit().putInt("pending_count", count).apply()
    }

    fun setLastUnlock(c: Context, ms: Long) {
        prefs(c).edit().putLong("last_unlock", ms).apply()
    }

    fun lastUnlockText(c: Context): String {
        val ms = prefs(c).getLong("last_unlock", 0L)
        if (ms == 0L) return "not yet"
        return SimpleDateFormat("d MMM, HH:mm", Locale.getDefault()).format(Date(ms))
    }
}
