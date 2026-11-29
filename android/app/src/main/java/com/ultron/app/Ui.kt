package com.ultron.app

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Switch

/** Shared look for the app: dark palette, rounded cards, and consistent buttons and text. */
object Ui {
    val BG = 0xFF060912.toInt()
    val SURFACE = 0xFF111827.toInt()
    val SURFACE_HIGH = 0xFF1B2433.toInt()
    val ACCENT = 0xFF4F8CFF.toInt()
    val TEXT = 0xFFFFFFFF.toInt()
    val TEXT_DIM = 0xFF9AA4B8.toInt()
    val DANGER = 0xFFE74C3C.toInt()

    fun dp(c: Context, v: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), c.resources.displayMetrics
    ).toInt()

    fun roundRect(color: Int, radiusDp: Int, c: Context): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = dp(c, radiusDp).toFloat()
        setColor(color)
    }

    /** A card: rounded surface with vertical content. */
    fun card(c: Context, vararg views: View): LinearLayout = LinearLayout(c).apply {
        orientation = LinearLayout.VERTICAL
        background = roundRect(SURFACE, 16, c)
        setPadding(dp(c, 16), dp(c, 14), dp(c, 16), dp(c, 14))
        views.forEach { addView(it, lp(c)) }
        layoutParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply { setMargins(dp(c, 16), dp(c, 8), dp(c, 16), dp(c, 8)) }
    }

    fun lp(c: Context) = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
    ).apply { topMargin = dp(c, 8) }

    fun title(c: Context, s: String, size: Float = 20f): TextView = TextView(c).apply {
        text = s
        textSize = size
        setTextColor(TEXT)
        setTypeface(typeface, android.graphics.Typeface.BOLD)
    }

    fun body(c: Context, s: String, size: Float = 14f): TextView = TextView(c).apply {
        text = s
        textSize = size
        setTextColor(TEXT_DIM)
        setLineSpacing(0f, 1.15f)
    }

    fun primaryButton(c: Context, label: String, onClick: () -> Unit): Button = Button(c).apply {
        text = label
        isAllCaps = false
        setTextColor(TEXT)
        background = RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), roundRect(ACCENT, 12, c), null)
        setPadding(dp(c, 16), dp(c, 12), dp(c, 16), dp(c, 12))
        setOnClickListener { onClick() }
    }

    fun secondaryButton(c: Context, label: String, onClick: () -> Unit): Button = Button(c).apply {
        text = label
        isAllCaps = false
        setTextColor(TEXT)
        background = RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), roundRect(SURFACE_HIGH, 12, c), null)
        setPadding(dp(c, 16), dp(c, 12), dp(c, 16), dp(c, 12))
        setOnClickListener { onClick() }
    }

    /** One settings row: label and description on the left, switch on the right. */
    fun switchRow(c: Context, label: String, desc: String, checked: Boolean, onChange: (Boolean) -> Unit): LinearLayout {
        val texts = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            addView(title(c, label, 16f))
            addView(body(c, desc, 13f))
        }
        val sw = Switch(c).apply {
            isChecked = checked
            setOnCheckedChangeListener { _, on -> onChange(on) }
        }
        return LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(c, 8), 0, dp(c, 8))
            addView(texts, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            addView(sw)
        }
    }
}
