package io.github.jhaapad.saath;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** What the services are doing, for the screen to show, and the shared notification. */
final class Hub {
    static volatile String sendState = "", playState = "";
    static volatile boolean sending, playing;
    static volatile int listeners;
    static volatile float level;
    static volatile int delayMs = 120; // how much sound the phone keeps in hand before playing
    static final String CH = "saath";

    static Notification note(Service s, String title, String text) {
        NotificationManager nm = (NotificationManager) s.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) nm.createNotificationChannel(new NotificationChannel(CH, "Saath", NotificationManager.IMPORTANCE_LOW));
        Intent open = new Intent(s, MainActivity.class); open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(s, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(s, CH) : new Notification.Builder(s);
        return b.setContentTitle(title).setContentText(text).setSmallIcon(android.R.drawable.ic_lock_silent_mode_off).setContentIntent(pi).setOngoing(true).build();
    }
}
