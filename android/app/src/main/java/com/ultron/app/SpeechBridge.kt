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
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.util.Locale

/**
 * Gives the web page a speech recognizer and a phone voice.
 *
 * Recognition: exposed as `window.webkitSpeechRecognition`, so the page's mic button and wake
 * word work unchanged. Sends live partial text, picks the most confident of the alternatives,
 * and reports errors by name ("no-match", "network", "not-allowed", ...).
 *
 * Speech: `speak()` reads replies with the phone's own voice when the cloud voice is unavailable.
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
    private var ttsQueue: String? = null

    /**
     * Reads text aloud with the phone's own voice. The page uses this when the cloud voice
     * is unavailable. The page's `window.__ultronTtsEnd` runs when speaking finishes.
     */
    @JavascriptInterface
    fun speak(text: String) {
        main.post { speakOnMain(text) }
    }

    /** Stops the phone voice at once. Does not fire the end callback (the page resets itself). */
    @JavascriptInterface
    fun stopSpeaking() {
        main.post {
            ttsQueue = null
            tts?.stop()
        }
    }

    private fun speakOnMain(text: String) {
        if (tts == null) {
            ttsQueue = text
            tts = TextToSpeech(ctx) { status ->
                main.post {
                    if (status != TextToSpeech.SUCCESS) {
                        tts = null
                        ttsQueue = null
                        emitTtsEnd()
                        return@post
                    }
                    ttsReady = true
                    tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {}
                        override fun onDone(utteranceId: String?) = emitTtsEnd()
                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) = emitTtsEnd()
                        override fun onError(utteranceId: String?, errorCode: Int) = emitTtsEnd()
                    })
                    ttsQueue?.let { speakOnMain(it) }
                    ttsQueue = null
                }
            }
            return
        }
        if (!ttsReady) {
            ttsQueue = text
            return
        }
        // Prefer an Indian English voice when the phone has one; otherwise US English.
        val indian = Locale.forLanguageTag("en-IN")
        val available = tts?.isLanguageAvailable(indian) ?: TextToSpeech.LANG_NOT_SUPPORTED
        tts?.setLanguage(if (available >= TextToSpeech.LANG_AVAILABLE) indian else Locale.US)
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "ultron-reply")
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
        main.post { recognizer?.cancel() }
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
        recognizer?.destroy()
        val rec = SpeechRecognizer.createSpeechRecognizer(ctx)
        rec.setRecognitionListener(object : RecognitionListener {
            override fun onResults(results: Bundle?) {
                val text = bestOf(results)
                if (text.isNotEmpty()) emit("result", text)
                emit("end", "")
            }

            override fun onPartialResults(partialResults: Bundle?) {
                val text = bestOf(partialResults)
                if (text.isNotEmpty()) emit("partial", text)
            }

            override fun onError(error: Int) {
                emit("error", errorName(error))
                emit("end", "")
            }

            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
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
        rec.startListening(intent)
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
}
