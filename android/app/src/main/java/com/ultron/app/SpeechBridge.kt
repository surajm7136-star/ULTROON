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
 * Gives the web page a speech recognizer. WebViews don't provide the browser speech API,
 * so this bridge exposes Android's recognizer as `window.webkitSpeechRecognition`.
 * The page's existing mic button and wake word then work unchanged.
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
    if(type==="result"){
      var ev={resultIndex:0,results:[[{transcript:text,confidence:1}]]};
      ev.results[0].isFinal=true;
      if(r.onresult) r.onresult(ev);
    } else if(type==="error"){
      if(r.onerror) r.onerror({error:text});
    } else if(type==="end"){
      active=null;
      if(r.onend) r.onend();
    }
  };
  function Rec(){this.lang="en-US";this.continuous=false;this.interimResults=false;this.onresult=null;this.onerror=null;this.onend=null;}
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

    @JavascriptInterface
    fun stopSpeaking() {
        main.post { tts?.stop() }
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
        tts?.setLanguage(Locale.US)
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
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if (text.isNotEmpty()) emit("result", text)
                emit("end", "")
            }

            override fun onError(error: Int) {
                emit("error", error.toString())
                emit("end", "")
            }

            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        recognizer = rec
        rec.startListening(intent)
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
