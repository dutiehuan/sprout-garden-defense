package com.sproutgarden.defense;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import org.junit.Test;
import static org.junit.Assert.*;

public class AudioFocusStateTest implements AudioFocusState.Service {
    private final List<String> events = new ArrayList<>();
    private final List<Consumer<String>> callbacks = new ArrayList<>();
    private final AudioFocusState state = new AudioFocusState(this, (id, result) -> events.add(id + "/" + result));
    private boolean busy, broken;
    private int releases;

    @Override public boolean request(Consumer<String> callback) {
        callbacks.add(callback);
        if (broken) throw new IllegalStateException();
        return !busy;
    }

    @Override public void abandon() {
        releases++;
        callbacks.get(callbacks.size() - 1).accept("granted");
        if (broken) throw new IllegalStateException();
    }

    @Test public void foregroundOnlyAndStaleListenerAfterReturn() {
        state.setActive(1, true);
        assertTrue(callbacks.isEmpty());
        state.resume();
        state.resume();
        state.pause();
        state.resume();
        callbacks.get(0).accept("denied");
        callbacks.get(1).accept("interrupted");
        callbacks.get(1).accept("granted");
        state.destroy();
        callbacks.get(1).accept("granted");
        assertEquals(2, releases);
        assertEquals(2, callbacks.size());
        assertEquals(List.of("1/granted", "1/interrupted", "1/granted", "1/interrupted", "1/granted"), events);
    }

    @Test public void permanentLossWaitsForGestureAndMuteDropsFocus() {
        state.resume();
        state.setActive(1, true);
        callbacks.get(0).accept("denied");
        state.pause();
        state.resume();
        assertEquals(1, callbacks.size());
        state.setActive(2, true);
        callbacks.get(0).accept("granted");
        state.setActive(3, false);
        callbacks.get(1).accept("interrupted");
        assertEquals(2, releases);
        assertEquals(List.of("1/granted", "1/denied", "2/granted"), events);
    }

    @Test public void failuresDoNotStrandRequest() {
        state.resume();
        busy = true;
        state.setActive(4, true);
        busy = false;
        broken = true;
        state.setActive(5, true);
        broken = false;
        state.setActive(6, true);
        state.setActive(7, true);
        callbacks.get(2).accept("denied");
        assertEquals(3, releases);
        assertEquals(List.of("4/denied", "5/denied", "6/granted", "7/granted"), events);
    }
}
