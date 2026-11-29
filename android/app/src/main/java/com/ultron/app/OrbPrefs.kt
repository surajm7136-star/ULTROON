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
