package com.ultron.app

import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Recognises the owner's voice on this phone.
 *
 * Method: the mean and spread of 13 cepstral (MFCC) features across the speech are compared
 * with a profile saved from a few short recordings. It is approximate, works offline, and
 * stores only numbers, never audio. It is a convenience signal only: it never approves an
 * action. Approvals always need the fingerprint or face check.
 */
object VoiceId {

    private const val PREFS = "ultron_voice"
    private const val KEY = "profile"
    const val SAMPLE_RATE = 16000
    private const val FRAME = 400       // 25 ms
    private const val HOP = 160         // 10 ms
    private const val NFFT = 512
    private const val MELS = 26
    private const val CEPS = 13
    private const val DIM = CEPS * 2
    private const val MIN_FRAMES = 40   // about 0.4 s of speech

    /** Saved voice statistics. [threshold] is the largest distance still counted as a match. */
    class Profile(val name: String, val mu: DoubleArray, val sd: DoubleArray, val threshold: Double) {
        fun distance(x: DoubleArray): Double {
            var s = 0.0
            for (i in x.indices) {
                val z = (x[i] - mu[i]) / sd[i]
                s += z * z
            }
            return sqrt(s / x.size)
        }
    }

    private val hann = DoubleArray(FRAME) { 0.5 - 0.5 * cos(2 * PI * it / (FRAME - 1)) }
    private val melBank: Array<DoubleArray> by lazy { buildMelBank() }
    private val dct: Array<DoubleArray> by lazy {
        Array(CEPS) { k -> DoubleArray(MELS) { n -> cos(PI * (k + 1) * (n + 0.5) / MELS) } }
    }

    private fun hzToMel(f: Double) = 2595 * log10(1 + f / 700)
    private fun melToHz(m: Double) = 700 * (10.0.pow(m / 2595) - 1)

    private fun buildMelBank(): Array<DoubleArray> {
        val lo = hzToMel(100.0)
        val hi = hzToMel(7600.0)
        val pts = DoubleArray(MELS + 2) { melToHz(lo + (hi - lo) * it / (MELS + 1)) }
        val bins = NFFT / 2 + 1
        return Array(MELS) { m ->
            DoubleArray(bins) { b ->
                val f = b * SAMPLE_RATE.toDouble() / NFFT
                val l = pts[m]
                val c = pts[m + 1]
                val r = pts[m + 2]
                when {
                    f < l || f > r -> 0.0
                    f <= c -> (f - l) / (c - l)
                    else -> (r - f) / (r - c)
                }
            }
        }
    }

    /** In-place radix-2 FFT. Size must be a power of two. */
    private fun fft(re: DoubleArray, im: DoubleArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while ((j and bit) != 0) {
                j = j xor bit
                bit = bit shr 1
            }
            j = j xor bit
            if (i < j) {
                val tr = re[i]; re[i] = re[j]; re[j] = tr
                val ti = im[i]; im[i] = im[j]; im[j] = ti
            }
        }
        var len = 2
        while (len <= n) {
            val ang = -2 * PI / len
            val half = len / 2
            var i = 0
            while (i < n) {
                for (k in 0 until half) {
                    val wr = cos(ang * k)
                    val wi = sin(ang * k)
                    val a = i + k
                    val b = a + half
                    val xr = re[b] * wr - im[b] * wi
                    val xi = re[b] * wi + im[b] * wr
                    re[b] = re[a] - xr
                    im[b] = im[a] - xi
                    re[a] += xr
                    im[a] += xi
                }
                i += len
            }
            len = len shl 1
        }
    }

    /** Cepstra 1..13 for each frame that is loud enough to be speech. */
    private fun frameFeatures(pcm: ShortArray): List<DoubleArray> {
        val cepstra = ArrayList<DoubleArray>()
        val energies = ArrayList<Double>()
        var start = 0
        while (start + FRAME <= pcm.size) {
            val x = DoubleArray(FRAME) { pcm[start + it] / 32768.0 * hann[it] }
            var e = 0.0
            for (v in x) e += v * v
            val re = DoubleArray(NFFT)
            val im = DoubleArray(NFFT)
            System.arraycopy(x, 0, re, 0, FRAME)
            fft(re, im)
            val power = DoubleArray(NFFT / 2 + 1) { re[it] * re[it] + im[it] * im[it] }
            val logMel = DoubleArray(MELS) { m ->
                val filter = melBank[m]
                var s = 0.0
                for (b in power.indices) s += filter[b] * power[b]
                ln(s + 1e-10)
            }
            cepstra.add(DoubleArray(CEPS) { k ->
                var s = 0.0
                for (n in 0 until MELS) s += dct[k][n] * logMel[n]
                s
            })
            energies.add(ln(e + 1e-10))
            start += HOP
        }
        if (cepstra.isEmpty()) return emptyList()
        val peak = energies.maxOrNull() ?: return emptyList()
        // Keep frames within about 20 dB of the loudest frame. Quieter frames are silence or noise.
        return cepstra.filterIndexed { i, _ -> energies[i] > peak - 2.3 }
    }

    /** Voice fingerprint for one recording: mean and spread of the cepstra. Null if too little speech. */
    fun embed(pcm: ShortArray): DoubleArray? {
        val frames = frameFeatures(pcm)
        if (frames.size < MIN_FRAMES) return null
        val out = DoubleArray(DIM)
        for (k in 0 until CEPS) {
            var mean = 0.0
            for (f in frames) mean += f[k]
            mean /= frames.size
            var v = 0.0
            for (f in frames) v += (f[k] - mean) * (f[k] - mean)
            out[k] = mean
            out[CEPS + k] = sqrt(v / frames.size)
        }
        return out
    }

    fun load(ctx: Context): Profile? {
        val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
        return try {
            val o = JSONObject(raw)
            Profile(o.getString("name"), toArr(o.getJSONArray("mu")), toArr(o.getJSONArray("sd")), o.getDouble("t"))
        } catch (e: Exception) {
            null
        }
    }

    /** Builds and saves a profile from two or more samples. Only the statistics are stored. */
    fun save(ctx: Context, name: String, samples: List<DoubleArray>): Boolean {
        if (samples.size < 2 || name.isBlank()) return false
        val mu = DoubleArray(DIM) { d -> samples.sumOf { it[d] } / samples.size }
        val sd = DoubleArray(DIM) { d ->
            max(1.0, sqrt(samples.sumOf { (it[d] - mu[d]).pow(2) } / samples.size))
        }
        val probe = Profile(name, mu, sd, 0.0)
        // Allow for natural variation: the threshold sits above the worst enrolment sample.
        val threshold = max(1.5, samples.maxOf { probe.distance(it) } * 1.8)
        val o = JSONObject()
            .put("name", name.trim().take(40))
            .put("mu", JSONArray(mu.toList()))
            .put("sd", JSONArray(sd.toList()))
            .put("t", threshold)
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, o.toString()).apply()
        return true
    }

    fun clear(ctx: Context) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).apply()
    }

    /** Compares a recording with the saved profile. Returns a small JSON-ready result. */
    fun identify(ctx: Context, pcm: ShortArray?): JSONObject {
        val profile = load(ctx) ?: return JSONObject().put("status", "none")
        val e = pcm?.let { embed(it) } ?: return JSONObject().put("status", "unclear")
        val d = profile.distance(e)
        return JSONObject()
            .put("status", "ok")
            .put("name", profile.name)
            .put("match", d <= profile.threshold)
            .put("distance", Math.round(d * 100) / 100.0)
    }

    private fun toArr(a: JSONArray) = DoubleArray(a.length()) { a.getDouble(it) }

    /**
     * Records from the microphone until [stop] is called or [maxMs] passes.
     * If the microphone is busy or unavailable, [start] returns false.
     */
    class Capture(private val maxMs: Int = 15000) {
        @Volatile private var running = false
        private var thread: Thread? = null
        private val chunks = ArrayList<ShortArray>()

        fun start(): Boolean {
            val min = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
            if (min <= 0) return false
            val rec = try {
                AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, min * 2
                )
            } catch (e: Exception) {
                return false
            }
            if (rec.state != AudioRecord.STATE_INITIALIZED) {
                rec.release()
                return false
            }
            running = true
            thread = Thread {
                val buf = ShortArray(min / 2)
                try {
                    rec.startRecording()
                    val began = System.currentTimeMillis()
                    while (running && System.currentTimeMillis() - began < maxMs) {
                        val n = rec.read(buf, 0, buf.size)
                        if (n > 0) synchronized(chunks) { chunks.add(buf.copyOf(n)) }
                        else if (n < 0) break
                    }
                } catch (e: Exception) {
                    // Microphone unavailable or permission revoked. The result is simply empty.
                } finally {
                    try {
                        rec.stop()
                    } catch (e: Exception) {
                    }
                    rec.release()
                }
            }.apply {
                isDaemon = true
                start()
            }
            return true
        }

        /** Stops recording and returns the captured audio, or null if nothing was captured. */
        fun stop(): ShortArray? {
            running = false
            thread?.join(2000)
            val all = synchronized(chunks) { chunks.toList() }
            val total = all.sumOf { it.size }
            if (total == 0) return null
            val pcm = ShortArray(total)
            var p = 0
            for (c in all) {
                System.arraycopy(c, 0, pcm, p, c.size)
                p += c.size
            }
            return pcm
        }
    }
}
