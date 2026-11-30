package com.ultron.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Gives the web page a speech recognizer, a phone voice, and voice recognition.
 *
 * Recognition: exposed as `window.webkitSpeechRecognition`, so the page's mic button and wake
 * word work unchanged. Sends live partial text, picks the most confident of the alternatives,
 * and reports errors by name ("no-match", "network", "not-allowed", ...).
 *
 * Speech: `speak()` reads replies with the phone's own voice, or the voice the user picked in
 * Settings. `voices()` lists the phone's English voices for that choice.
 *
 * Voice ID: `enrollSample()` records short samples of the owner's voice, `saveVoice()` keeps a
 * profile on this phone, and each recognition session reports whether the speaker matches it
 * through `window.__ultronVoice("speaker", json)`.
 */
class SpeechBridge(private val ctx: Context, private val web: WebView) {

    companion object {
        /** Injected before the page loads. Replaces the browser speech API with the bridge. */
        const val POLYFILL = """
(function(){
  if(!window.UltronSpeech) return;
  var active=null;
  window.__ultronSpeech=function(type,text){
    var r=active; if(!r) return;
    if(type==="result"||type==="partial"){
      var ev={resultIndex:0,results:[[{transcript:text,confidence:1}]]};
      ev.results[0].isFinal=(type==="result");
      if(r.onresult) r.onresult(ev);
    } else if(type==="error"){
      if(r.onerror) r.onerror({error:text});
    } else if(type==="end"){
      active=null;
      if(r.onend) r.onend();
    }
  };
  function Rec(){this.lang="en-US";this.continuous=false;this.interimResults=false;this.maxAlternatives=1;this.onresult=null;this.onerror=null;this.onend=null;}
  Rec.prototype.start=function(){active=this;window.UltronSpeech.start(String(this.lang||"en-US"));};
  Rec.prototype.stop=function(){window.UltronSpeech.stop();};
  Rec.prototype.abort=function(){active=null;window.UltronSpeech.abort();};
  window.SpeechRecognition=Rec;
  window.webkitSpeechRecognition=Rec;
})();
"""
    }

    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val ttsWaiters = ArrayList<() -> Unit>()

    // Voice ID state. Samples are kept only until the profile is saved or forgotten.
    private val enrollSamples = CopyOnWriteArrayList<DoubleArray>()
    @Volatile private var live: VoiceId.Capture? = null

    /**
     * Reads text aloud with the phone's voice (or the one chosen in Settings). The page uses this
     * when the cloud voice is unavailable or turned off. `window.__ultronTtsEnd` runs when done.
     */
    @JavascriptInterface
    fun speak(text: String) {
        main.post { ensureTts { speakNow(text) } }
    }

    /** Stops the phone voice at once. Does not fire the end callback (the page resets itself). */
    @JavascriptInterface
    fun stopSpeaking() {
        main.post {
            ttsWaiters.clear()
            tts?.stop()
        }
    }

    /** The phone's English voices as JSON `[{"name","label"}]`. Waits up to 4 s for the engine. */
    @JavascriptInterface
    fun voices(): String {
        val latch = CountDownLatch(1)
        main.post { ensureTts { latch.countDown() } }
        latch.await(4, TimeUnit.SECONDS)
        val engine = tts
        if (engine == null || !ttsReady) return "[]"
        val all: Set<Voice> = engine.voices ?: emptySet()
        val arr = JSONArray()
        all.filter { it.locale.language == "en" }
            .sortedBy { it.name }
            .forEach { v ->
                val network = if (v.isNetworkConnectionRequired) "online" else "offline"
                arr.put(JSONObject().put("name", v.name).put("label", "${v.locale.toLanguageTag()} · $network"))
            }
        return arr.toString()
    }

    /** Sets the phone voice used for replies. An empty name returns to the default. */
    @JavascriptInterface
    fun setPhoneVoice(name: String) {
        OrbPrefs.setPhoneVoice(ctx, name.take(120))
    }

    /** Makes sure the phone's speech engine is ready, then runs [then] on the main thread. */
    private fun ensureTts(then: () -> Unit) {
        if (ttsReady && tts != null) {
            then()
            return
        }
        ttsWaiters.add(then)
        if (tts != null) return // already starting up
        tts = TextToSpeech(ctx) { status ->
            main.post {
                if (status == TextToSpeech.SUCCESS) {
                    ttsReady = true
                    tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {}
                        override fun onDone(utteranceId: String?) = emitTtsEnd()
                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) = emitTtsEnd()
                        override fun onError(utteranceId: String?, errorCode: Int) = emitTtsEnd()
                    })
                } else {
                    tts = null
                }
                val waiting = ttsWaiters.toList()
                ttsWaiters.clear()
                waiting.forEach { it() }
            }
        }
    }

    private fun speakNow(text: String) {
        val engine = tts
        if (engine == null || !ttsReady) {
            emitTtsEnd()
            return
        }
        val chosen = OrbPrefs.phoneVoice(ctx)
        val voice = if (chosen.isNotEmpty()) engine.voices?.firstOrNull { it.name == chosen } else null
        if (voice != null) {
            engine.setVoice(voice)
        } else {
            // Prefer an Indian English voice when the phone has one; otherwise US English.
            val indian = Locale.forLanguageTag("en-IN")
            val available = engine.isLanguageAvailable(indian)
            engine.setLanguage(if (available >= TextToSpeech.LANG_AVAILABLE) indian else Locale.US)
        }
        engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "ultron-reply")
    }

    private fun emitTtsEnd() {
        main.post {
            web.evaluateJavascript("window.__ultronTtsEnd && window.__ultronTtsEnd()", null)
        }
    }

    @JavascriptInterface
    fun start(lang: String) {
        main.post { startOnMain(lang) }
    }

    @JavascriptInterface
    fun stop() {
        main.post { recognizer?.stopListening() }
    }

    @JavascriptInterface
    fun abort() {
        main.post {
            recognizer?.cancel()
            cancelLive()
        }
    }

    private fun startOnMain(lang: String) {
        if (ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            emit("error", "not-allowed")
            emit("end", "")
            return
        }
        if (!SpeechRecognizer.isRecognitionAvailable(ctx)) {
            emit("error", "no-speech-service")
            emit("end", "")
            return
        }
        cancelLive()
        recognizer?.destroy()
        val rec = SpeechRecognizer.createSpeechRecognizer(ctx)
        rec.setRecognitionListener(object : RecognitionListener {
            override fun onResults(results: Bundle?) {
                finishLive()
                val text = bestOf(results)
                if (text.isNotEmpty()) emit("result", text)
                emit("end", "")
            }

            override fun onPartialResults(partialResults: Bundle?) {
                val text = bestOf(partialResults)
                if (text.isNotEmpty()) emit("partial", text)
            }

            override fun onError(error: Int) {
                finishLive()
                emit("error", errorName(error))
                emit("end", "")
            }

            override fun onEndOfSpeech() {
                finishLive()
            }

            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
            // End the utterance after a short pause, so replies feel quick without cutting off words.
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 900L)
        recognizer = rec
        // Only when a voice profile exists: record alongside the recognizer for the speaker check.
        live = if (VoiceId.load(ctx) != null) VoiceId.Capture(15000).takeIf { it.start() } else null
        rec.startListening(intent)
    }

    /** Stops the speaker recording and reports who it sounds like. Runs off the main thread. */
    private fun finishLive() {
        val cap = live ?: return
        live = null
        Thread {
            val result = try {
                VoiceId.identify(ctx, cap.stop())
            } catch (e: Exception) {
                JSONObject().put("status", "unclear")
            }
            emitVoice("speaker", result.toString())
        }.apply {
            isDaemon = true
            start()
        }
    }

    /** Stops the speaker recording without reporting, when the session is cancelled. */
    private fun cancelLive() {
        val cap = live ?: return
        live = null
        Thread { cap.stop() }.apply {
            isDaemon = true
            start()
        }
    }

    // ---- voice ID: enrol, save, forget ----

    /** Returns `{"enrolled":bool,"name":"...","samples":n}` for the settings screen. */
    @JavascriptInterface
    fun voiceStatus(): String {
        val p = VoiceId.load(ctx)
        return JSONObject()
            .put("enrolled", p != null)
            .put("name", p?.name ?: "")
            .put("samples", enrollSamples.size)
            .toString()
    }

    /** Records one short sample of the owner's voice. Reports via `window.__ultronVoice("enroll", json)`. */
    @JavascriptInterface
    fun enrollSample() {
        Thread {
            if (ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                emitVoice("enroll", JSONObject().put("ok", false).put("reason", "not-allowed").toString())
                return@Thread
            }
            val cap = VoiceId.Capture(4000)
            if (!cap.start()) {
                emitVoice("enroll", JSONObject().put("ok", false).put("reason", "mic-busy").toString())
                return@Thread
            }
            Thread.sleep(3600)
            val embedding = cap.stop()?.let { VoiceId.embed(it) }
            if (embedding == null) {
                emitVoice("enroll", JSONObject().put("ok", false).put("reason", "too-quiet").toString())
            } else {
                enrollSamples.add(embedding)
                emitVoice("enroll", JSONObject().put("ok", true).put("count", enrollSamples.size).toString())
            }
        }.apply {
            isDaemon = true
            start()
        }
    }

    /** Saves the profile from the recorded samples. Reports via `window.__ultronVoice("saved", json)`. */
    @JavascriptInterface
    fun saveVoice(name: String) {
        Thread {
            val ok = VoiceId.save(ctx, name, enrollSamples.toList())
            if (ok) enrollSamples.clear()
            emitVoice("saved", JSONObject().put("ok", ok).put("name", name.trim()).toString())
        }.apply {
            isDaemon = true
            start()
        }
    }

    /** Deletes the saved voice profile and any unsaved samples. */
    @JavascriptInterface
    fun forgetVoice() {
        Thread {
            VoiceId.clear(ctx)
            enrollSamples.clear()
            emitVoice("forgotten", "{}")
        }.apply {
            isDaemon = true
            start()
        }
    }

    /** Picks the alternative the recognizer is most confident about. */
    private fun bestOf(b: Bundle?): String {
        if (b == null) return ""
        val list = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return ""
        if (list.isEmpty()) return ""
        val scores = b.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)
        if (scores == null || scores.size != list.size) return list[0]
        var best = 0
        for (i in scores.indices) if (scores[i] > scores[best]) best = i
        return list[best]
    }

    private fun errorName(code: Int): String = when (code) {
        SpeechRecognizer.ERROR_NO_MATCH -> "no-match"
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "speech-timeout"
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "not-allowed"
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
        SpeechRecognizer.ERROR_AUDIO -> "audio-capture"
        SpeechRecognizer.ERROR_SERVER -> "server"
        SpeechRecognizer.ERROR_CLIENT -> "client"
        else -> "unknown"
    }

    /** Sends an event to the page's speech handler on the main thread. */
    private fun emit(type: String, text: String) {
        main.post {
            web.evaluateJavascript(
                "window.__ultronSpeech && window.__ultronSpeech(${JSONObject.quote(type)}, ${JSONObject.quote(text)})",
                null
            )
        }
    }

    /** Sends a voice-ID event to the page's `window.__ultronVoice` handler. Safe from any thread. */
    private fun emitVoice(type: String, json: String) {
        main.post {
            web.evaluateJavascript(
                "window.__ultronVoice && window.__ultronVoice(${JSONObject.quote(type)}, ${JSONObject.quote(json)})",
                null
            )
        }
    }
}
