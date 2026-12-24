package com.agricola4017.lolsim;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int BAR_BG_COLOR = Color.parseColor("#1B222C");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (window != null) {
            // Opt into consistent edge-to-edge across all Android versions so our
            // listener below reserves exact status-bar, camera-cutout, nav-bar & IME space.
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.getDecorView().setBackgroundColor(BAR_BG_COLOR);

            useLightBarIcons();
        }

        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(BAR_BG_COLOR);
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // Capacitor's SystemBars plugin switches to theme-based icon colors here
        useLightBarIcons();
    }

    /** The bars are always dark, so their icons must stay light even when the phone is in light mode. */
    private void useLightBarIcons() {
        Window window = getWindow();
        if (window == null) return;
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
    }
}
