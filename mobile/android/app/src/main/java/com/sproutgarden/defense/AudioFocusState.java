package com.sproutgarden.defense;

import java.util.function.BiConsumer;
import java.util.function.Consumer;

/** Serialized by the Activity's UI thread. Each system request outlives at most one foreground visit. */
final class AudioFocusState {
    interface Service {
        boolean request(Consumer<String> onChange);
        void abandon();
    }

    private final Service service;
    private final BiConsumer<Integer, String> report;
    private boolean foreground, wanted;
    private int generation;
    private Consumer<String> listener;

    AudioFocusState(Service service, BiConsumer<Integer, String> report) {
        this.service = service;
        this.report = report;
    }

    void setActive(int generation, boolean active) {
        release();
        this.generation = generation;
        wanted = active;
        acquire();
    }

    void resume() {
        foreground = true;
        acquire();
    }

    void pause() {
        foreground = false;
        release();
        if (wanted) report.accept(generation, "interrupted");
    }

    void destroy() {
        foreground = wanted = false;
        release();
    }

    private void acquire() {
        if (!foreground || !wanted || listener != null) return;
        Consumer<String> next = new Consumer<String>() {
            @Override public void accept(String state) {
                // Resume can reuse the JS generation while replacing the OS listener.
                if (listener != this) return;
                if (state.equals("denied")) {
                    wanted = false;
                    release();
                }
                report.accept(generation, state);
            }
        };
        listener = next;
        boolean granted;
        try {
            granted = service.request(next);
        } catch (RuntimeException ignored) {
            granted = false;
        }
        next.accept(granted ? "granted" : "denied");
    }

    private void release() {
        if (listener == null) return;
        listener = null;
        try {
            service.abandon();
        } catch (RuntimeException ignored) {
            // Late callbacks have already been detached.
        }
    }
}
