package com.navolive.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

/**
 * Foreground Service for Active Ongoing Calls.
 * Keeps microphone capture alive in the background when the user switches to other apps,
 * prevents the Android OS from muting the mic buffer, and prevents the CPU from sleeping.
 */
public class OngoingCallService extends Service {
    private static final String TAG = "OngoingCallService";
    public static final String ACTION_START = "com.navolive.app.START_ONGOING_CALL";
    public static final String ACTION_STOP = "com.navolive.app.STOP_ONGOING_CALL";
    public static final String CHANNEL_ID = "nevo_ongoing_call_channel";
    public static final int NOTIFICATION_ID = 9005;

    private PowerManager.WakeLock wakeLock = null;
    private android.net.wifi.WifiManager.WifiLock wifiLock = null;
    private AudioFocusRequest audioFocusRequest = null;
    private AudioManager audioManager = null;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        Log.d(TAG, "onStartCommand action: " + action);

        if (ACTION_STOP.equals(action)) {
            stopCallService();
            return START_NOT_STICKY;
        }

        if (ACTION_START.equals(action)) {
            String callerName = intent.getStringExtra("callerName");
            if (callerName == null || callerName.trim().isEmpty()) {
                callerName = "Friend";
            }
            String callType = intent.getStringExtra("callType");
            startCallForeground(callerName, callType);
        }

        return START_NOT_STICKY;
    }

    private void startCallForeground(String callerName, String callType) {
        createNotificationChannel();

        Intent returnIntent = new Intent(this, MainActivity.class);
        returnIntent.setAction(Intent.ACTION_MAIN);
        returnIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        returnIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                0,
                returnIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0)
        );

        boolean isVideo = "video".equalsIgnoreCase(callType);
        boolean isParty = "party".equalsIgnoreCase(callType);
        boolean isLive = "live".equalsIgnoreCase(callType);
        String callTypeDesc = isLive ? "Live Stream in progress" : isParty ? "Voice Party in progress" : isVideo ? "Video Call in progress" : "Voice Call in progress";
        String notificationTitle = isLive ? ("Live Stream · " + callerName) : isParty ? ("Party Room · " + callerName) : ("Active Call · " + callerName);
        String subText = isLive ? "Live Active" : isParty ? "Party Active" : "Call Active";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(notificationTitle)
                .setContentText(callTypeDesc + " · Tap to return")
                .setSubText(subText)
                .setContentIntent(pendingIntent)
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(isLive ? NotificationCompat.CATEGORY_SERVICE : NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);

        Notification notification = builder.build();

        boolean hasMicPermission = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            hasMicPermission = androidx.core.content.ContextCompat.checkSelfPermission(
                    this, android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) { // Android 14+ (API 34+)
                int serviceType = 0;
                if (isLive || isParty) {
                    serviceType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
                    if (hasMicPermission) {
                        serviceType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
                    }
                } else {
                    if (hasMicPermission) {
                        serviceType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
                    }
                    try {
                        serviceType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL;
                    } catch (Throwable ignored) {}
                    if (serviceType == 0) {
                        serviceType = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
                    }
                }
                startForeground(NOTIFICATION_ID, notification, serviceType);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) { // Android 10+ (API 29+)
                int serviceType = hasMicPermission ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && (isLive || isParty)) {
                    try {
                        serviceType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
                    } catch (Throwable ignored) {}
                }
                if (serviceType != 0) {
                    startForeground(NOTIFICATION_ID, notification, serviceType);
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            Log.d(TAG, "startForeground succeeded");
        } catch (Throwable e) {
            Log.w(TAG, "startForeground fallback: " + e.getMessage());
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
            } catch (Throwable ex) {
                Log.e(TAG, "startForeground completely failed: " + ex.getMessage());
            }
        }

        // Acquire WakeLock and WifiLock to keep CPU and networking active during stream/call
        acquireWakeLock();

        // Request AudioFocus for voice communication / live media
        requestCallAudioFocus(isLive);

        if (isLive) {
            MainActivity.isLiveActive = true;
        } else if (isParty) {
            MainActivity.isPartyActive = true;
        } else {
            MainActivity.isCallActive = true;
        }
    }

    private void acquireWakeLock() {
        if (wakeLock == null) {
            try {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "NavoLive:OngoingCallWakeLock");
                    wakeLock.acquire(4 * 60 * 60 * 1000L); // 4 hours safety max
                    Log.d(TAG, "OngoingCall WakeLock acquired");
                }
            } catch (Throwable e) {
                Log.w(TAG, "Could not acquire WakeLock: " + e.getMessage());
            }
        }
        if (wifiLock == null) {
            try {
                android.net.wifi.WifiManager wm = (android.net.wifi.WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    wifiLock = wm.createWifiLock(android.net.wifi.WifiManager.WIFI_MODE_FULL_HIGH_PERF, "NavoLive:OngoingCallWifiLock");
                    wifiLock.acquire();
                    Log.d(TAG, "OngoingCall WifiLock acquired");
                }
            } catch (Throwable e) {
                Log.w(TAG, "Could not acquire WifiLock: " + e.getMessage());
            }
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
                Log.d(TAG, "WakeLock released");
            } catch (Throwable ignored) {}
            wakeLock = null;
        }
        if (wifiLock != null && wifiLock.isHeld()) {
            try {
                wifiLock.release();
                Log.d(TAG, "WifiLock released");
            } catch (Throwable ignored) {}
            wifiLock = null;
        }
    }

    private void requestCallAudioFocus(boolean isLive) {
        try {
            AudioRouteManager.getInstance(this).applyAudioRouting(true);
            audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (audioManager != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    AudioAttributes playbackAttributes = new AudioAttributes.Builder()
                            .setUsage(isLive ? AudioAttributes.USAGE_MEDIA : AudioAttributes.USAGE_VOICE_COMMUNICATION)
                            .setContentType(isLive ? AudioAttributes.CONTENT_TYPE_MUSIC : AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build();
                    audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(playbackAttributes)
                            .setAcceptsDelayedFocusGain(true)
                            .setOnAudioFocusChangeListener(focusChange -> {
                                Log.d(TAG, "AudioFocus change in OngoingCall: " + focusChange);
                                if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
                                    AudioRouteManager.getInstance(this).applyAudioRouting(true);
                                }
                            })
                            .build();
                    audioManager.requestAudioFocus(audioFocusRequest);
                } else {
                    audioManager.requestAudioFocus(null, isLive ? AudioManager.STREAM_MUSIC : AudioManager.STREAM_VOICE_CALL, AudioManager.AUDIOFOCUS_GAIN);
                }
            }
        } catch (Throwable e) {
            Log.w(TAG, "Error setting audio focus / mode: " + e.getMessage());
        }
    }

    private void stopCallService() {
        Log.d(TAG, "stopCallService called");
        MainActivity.isCallActive = false;
        MainActivity.isPartyActive = false;
        MainActivity.isLiveActive = false;

        releaseWakeLock();

        try {
            AudioRouteManager.getInstance(this).resetAudioRouting();
        } catch (Throwable ignored) {}

        if (audioManager != null) {
            try {
                audioManager.setMode(AudioManager.MODE_NORMAL);
            } catch (Throwable ignored) {}
        }

        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
                Log.d(TAG, "WakeLock released");
            } catch (Throwable ignored) {}
            wakeLock = null;
        }

        if (audioManager != null) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                    audioManager.abandonAudioFocusRequest(audioFocusRequest);
                    audioFocusRequest = null;
                } else {
                    audioManager.abandonAudioFocus(null);
                }
                audioManager.setMode(AudioManager.MODE_NORMAL);
            } catch (Throwable ignored) {}
        }

        try {
            stopForeground(true);
        } catch (Throwable ignored) {}

        stopSelf();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel channel = nm.getNotificationChannel(CHANNEL_ID);
                if (channel == null) {
                    channel = new NotificationChannel(
                            CHANNEL_ID,
                            "Active Call Service",
                            NotificationManager.IMPORTANCE_LOW
                    );
                    channel.setDescription("Keeps microphone active during background calls");
                    channel.setShowBadge(false);
                    channel.setSound(null, null);
                    channel.enableVibration(false);
                    nm.createNotificationChannel(channel);
                }
            }
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        stopCallService();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
