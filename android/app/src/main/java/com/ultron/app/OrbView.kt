package com.ultron.app

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.view.View
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * Animated holographic orb drawn on a Canvas: a glowing orange core, tilted cyan and orange
 * orbital rings, orbiting particles and a light pulse. Each [OrbState] changes the motion.
 */
class OrbView(context: Context) : View(context) {

    private class Dot(val angle: Float, val radius: Float, val speed: Float, val size: Float, val cyan: Boolean)

    private val dots = List(26) { i ->
        Dot(
            angle = i * 137.5f * (PI.toFloat() / 180f),
            radius = 1.3f + (i % 7) * 0.09f,
            speed = 0.25f + (i % 5) * 0.12f,
            size = 0.6f + (i % 3) * 0.35f,
            cyan = i % 3 != 0
        )
    }

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val cyan = Color.rgb(56, 200, 255)
    private val orange = Color.rgb(255, 138, 43)

    private var state = OrbState.IDLE
    private var animated = true
    private var clock = 0f          // seconds of animation time
    private var flash = 0f          // 1 → 0 after approve/reject
    private var flashColor = orange
    private var lastNanos = 0L
    private var running = false

    private val frame = object : Runnable {
        override fun run() {
            val now = System.nanoTime()
            val dt = if (lastNanos == 0L) 0f else (now - lastNanos) / 1_000_000_000f
            lastNanos = now
            if (animated) clock += dt.coerceAtMost(0.1f)
            flash = (flash - dt * 0.7f).coerceAtLeast(0f)
            invalidate()
            if (running) postOnAnimation(this)
        }
    }

    /** Sets the look for [next]. When [animated] is false the orb holds still. */
    fun setState(next: OrbState, animated: Boolean) {
        state = next
        this.animated = animated
        when (next) {
            OrbState.APPROVED -> {
                flash = 1f
                flashColor = Color.rgb(46, 204, 113)
            }
            OrbState.REJECTED -> {
                flash = 1f
                flashColor = Color.rgb(231, 76, 60)
            }
            else -> Unit
        }
        invalidate()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        running = true
        lastNanos = 0L
        postOnAnimation(frame)
    }

    override fun onDetachedFromWindow() {
        running = false
        removeCallbacks(frame)
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width / 2f
        val cy = height / 2f
        val base = minOf(width, height) * 0.2f
        val locked = state == OrbState.LOCKED

        val speed = when (state) {
            OrbState.LISTENING -> 1.6f
            OrbState.PROCESSING -> 3.2f
            OrbState.LOCKED -> 0.05f
            else -> 0.4f
        }
        val pulseHz = when (state) {
            OrbState.LISTENING -> 2.2f
            OrbState.PROCESSING -> 1.3f
            else -> 0.7f
        }
        val pulseAmp = when (state) {
            OrbState.LISTENING -> 0.10f
            OrbState.PROCESSING -> 0.05f
            OrbState.LOCKED -> 0f
            else -> 0.04f
        }
        val pulse = 1f + pulseAmp * sin(2f * PI.toFloat() * pulseHz * clock)
        val r = base * pulse
        val spin = clock * speed

        // A rejected action shakes the orb sideways.
        val shake = if (state == OrbState.REJECTED && flash > 0f) sin(flash * 40f) * base * 0.15f * flash else 0f
        canvas.save()
        canvas.translate(shake, 0f)

        // 1. Soft outer glow.
        val glow = if (locked) Color.rgb(90, 98, 115) else orange
        paint.style = Paint.Style.FILL
        paint.shader = RadialGradient(
            cx, cy, r * 2.4f,
            intArrayOf(withAlpha(glow, 90), withAlpha(glow, 0)),
            null, Shader.TileMode.CLAMP
        )
        canvas.drawCircle(cx, cy, r * 2.4f, paint)
        paint.shader = null

        // 2. Tilted orbital rings (cyan and orange), drawn as flattened circles for a 3D look.
        paint.style = Paint.Style.STROKE
        drawRing(canvas, cx, cy, r * 1.55f, spin, 60f, cyan, if (locked) 60 else 230, base * 0.035f)
        drawRing(canvas, cx, cy, r * 1.85f, -spin * 0.7f, -35f, orange, if (locked) 50 else 210, base * 0.03f)
        drawRing(canvas, cx, cy, r * 1.25f, spin * 1.3f, 110f, cyan, if (locked) 40 else 140, base * 0.02f)

        // 3. Light pulse that travels outward while listening.
        if (state == OrbState.LISTENING) {
            val p = (clock * 0.9f) % 1f
            paint.color = withAlpha(cyan, ((1f - p) * 200).toInt())
            paint.strokeWidth = base * 0.02f
            canvas.drawCircle(cx, cy, r * (1.1f + p * 1.1f), paint)
        }

        // 4. Orbiting particles.
        if (!locked) {
            paint.style = Paint.Style.FILL
            val boost = if (state == OrbState.PROCESSING) 2.5f else 1f
            for (d in dots) {
                val a = d.angle + clock * d.speed * boost
                val rr = base * d.radius * (1f + 0.04f * sin(clock * 1.7f + d.angle))
                val x = cx + rr * cos(a)
                val y = cy + rr * sin(a) * 0.5f
                paint.color = withAlpha(if (d.cyan) cyan else orange, 210)
                canvas.drawCircle(x, y, d.size * base * 0.04f, paint)
            }
        }

        // 5. Energy core: white-hot centre fading to deep orange.
        paint.style = Paint.Style.FILL
        paint.shader = RadialGradient(
            cx, cy, r,
            intArrayOf(
                if (locked) Color.rgb(200, 205, 215) else Color.rgb(255, 250, 235),
                if (locked) Color.rgb(120, 126, 140) else Color.rgb(255, 170, 70),
                if (locked) Color.rgb(60, 64, 74) else Color.rgb(230, 90, 20)
            ),
            floatArrayOf(0f, 0.45f, 1f),
            Shader.TileMode.CLAMP
        )
        canvas.drawCircle(cx, cy, r, paint)
        paint.shader = null

        // 6. Approve or reject flash: a ring that expands and fades.
        if (flash > 0f) {
            paint.style = Paint.Style.STROKE
            paint.color = withAlpha(flashColor, (flash * 170).toInt())
            paint.strokeWidth = base * 0.08f
            canvas.drawCircle(cx, cy, r * (1.2f + (1f - flash) * 0.8f), paint)
        }

        canvas.restore()
    }

    private fun drawRing(
        c: Canvas, cx: Float, cy: Float, radius: Float,
        rotation: Float, tiltDeg: Float, color: Int, alpha: Int, stroke: Float
    ) {
        c.save()
        c.translate(cx, cy)
        c.rotate(tiltDeg + Math.toDegrees(rotation.toDouble()).toFloat())
        c.scale(1f, 0.36f)
        paint.color = withAlpha(color, alpha)
        paint.strokeWidth = stroke
        c.drawCircle(0f, 0f, radius, paint)
        c.restore()
    }

    private fun withAlpha(c: Int, a: Int): Int =
        Color.argb(a.coerceIn(0, 255), Color.red(c), Color.green(c), Color.blue(c))
}
