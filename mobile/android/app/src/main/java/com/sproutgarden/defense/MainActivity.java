package com.sproutgarden.defense;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(SproutAudio.class);
        super.onCreate(savedInstanceState);
    }
}
