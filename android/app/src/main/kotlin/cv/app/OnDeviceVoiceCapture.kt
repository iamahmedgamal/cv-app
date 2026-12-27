package cv.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat

/** Main-thread, one utterance, on-device factory only. No raw audio buffers, network fallback, recording or logging. */
internal class OnDeviceVoiceCapture(private val context:Context,private val status:(State)->Unit,private val result:(String)->Unit) {
    enum class State { IDLE, LISTENING, FINISHING, UNAVAILABLE, PERMISSION, NO_MATCH, LANGUAGE, FAILED, TIMEOUT }
    private var recognizer:SpeechRecognizer?=null
    private var generation=0
    private val handler=Handler(Looper.getMainLooper())
    private fun main(){check(Looper.myLooper()==Looper.getMainLooper())}
    fun available():Boolean=Build.VERSION.SDK_INT>=31 && runCatching{SpeechRecognizer.isOnDeviceRecognitionAvailable(context)}.getOrDefault(false)
    fun cancel(){main();generation++;handler.removeCallbacksAndMessages(null);val r=recognizer;recognizer=null;r?.let{runCatching{it.cancel()};runCatching{it.destroy()}};status(State.IDLE)}
    fun stop(){main();val r=recognizer?:return;handler.removeCallbacksAndMessages(null);status(State.FINISHING);runCatching{r.stopListening()}.onFailure{cancel();status(State.FAILED)};if(recognizer===r)handler.postDelayed({if(recognizer===r){cancel();status(State.TIMEOUT)}},6000)}
    fun start(language:String){
        main();cancel();if(language !in setOf("ar-EG","en-US")||!available()){status(State.UNAVAILABLE);return}
        if(ContextCompat.checkSelfPermission(context,Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){status(State.PERMISSION);return}
        if(Build.VERSION.SDK_INT<31){status(State.UNAVAILABLE);return}
        val token=generation
        try {
            val r=SpeechRecognizer.createOnDeviceSpeechRecognizer(context);recognizer=r
            fun current()=recognizer===r&&generation==token
            fun complete(s:State){if(current()){cancel();status(s)}}
            r.setRecognitionListener(object:RecognitionListener{
                override fun onReadyForSpeech(params:Bundle?) {if(current())status(State.LISTENING)}
                override fun onBeginningOfSpeech(){}
                override fun onRmsChanged(rmsdB:Float){}
                override fun onBufferReceived(buffer:ByteArray?){} // never retain/copy audio
                override fun onEndOfSpeech(){if(current()){status(State.FINISHING);handler.removeCallbacksAndMessages(null);handler.postDelayed({complete(State.TIMEOUT)},6000)}}
                override fun onError(error:Int){complete(when(error){SpeechRecognizer.ERROR_NO_MATCH,SpeechRecognizer.ERROR_SPEECH_TIMEOUT->State.NO_MATCH;SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS->State.PERMISSION;SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED,SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE->State.LANGUAGE;else->State.FAILED})}
                override fun onResults(results:Bundle?){if(!current())return;val text=results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty();if(text.isBlank()){complete(State.NO_MATCH);return};cancel();if(text.length>4000){status(State.FAILED);return};result(text)}
                override fun onPartialResults(partialResults:Bundle?){}
                override fun onEvent(eventType:Int,params:Bundle?){}
            })
            val intent=Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply{putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);putExtra(RecognizerIntent.EXTRA_LANGUAGE,language);putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true);putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,false);putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1)}
            status(State.LISTENING);r.startListening(intent);if(current())handler.postDelayed({if(current())stop()},30000)
        }catch(_:Exception){cancel();status(State.FAILED)}
    }
}
