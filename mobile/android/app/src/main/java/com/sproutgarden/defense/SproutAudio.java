package com.sproutgarden.defense;

import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.function.Consumer;

/** Only the foreground game can hold focus. The Web Audio graph remains in the WebView. */
@CapacitorPlugin(name = "SproutAudio")
public final class SproutAudio extends Plugin {
    private final AudioFocusState focus = new AudioFocusState(new FocusService(), this::report);

    @PluginMethod
    public void setActive(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            focus.setActive(call.getInt("generation", 0), call.getBoolean("active", false));
            call.resolve();
        });
    }

    private void report(int generation, String state) {
        JSObject data = new JSObject();
        data.put("generation", generation);
        data.put("state", state);
        notifyListeners("focus", data);
    }

    @Override protected void handleOnPause() { focus.pause(); }
    @Override protected void handleOnResume() { focus.resume(); }
    @Override protected void handleOnDestroy() { focus.destroy(); }

    @SuppressWarnings("deprecation")
    private final class FocusService implements AudioFocusState.Service {
        private AudioManager manager;
        private AudioFocusRequest request;
        private AudioManager.OnAudioFocusChangeListener listener;

        @Override public boolean request(Consumer<String> onChange) {
            manager = getContext().getSystemService(AudioManager.class);
            if (manager == null) return false;
            listener = change -> {
                if (change == AudioManager.AUDIOFOCUS_GAIN) onChange.accept("granted");
                else if (change == AudioManager.AUDIOFOCUS_LOSS) onChange.accept("denied");
                else onChange.accept("interrupted");
            };
            int result;
            if (Build.VERSION.SDK_INT >= 26) {
                request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setWillPauseWhenDucked(true)
                    .setOnAudioFocusChangeListener(listener)
                    .build();
                result = manager.requestAudioFocus(request);
            } else {
                result = manager.requestAudioFocus(listener, AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN);
            }
            return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        }

        @Override public void abandon() {
            if (manager == null || listener == null) return;
            try {
                if (Build.VERSION.SDK_INT >= 26 && request != null)
                    manager.abandonAudioFocusRequest(request);
                else manager.abandonAudioFocus(listener);
            } finally {
                request = null;
                listener = null;
                manager = null;
            }
        }
    }
}
