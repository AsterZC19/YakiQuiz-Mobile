package com.yakiquiz.app;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.StatFs;
import android.system.Os;
import android.system.OsConstants;
import android.util.Log;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Persistent crash & runtime diagnostic logger for YakiQuiz Android.
 *
 * Captures:
 * 1. Device fingerprint (model, Android version, ABIs, memory page size, native libs).
 * 2. Rolling flushed runtime events (TTS init/synthesis/AudioTrack steps, JS errors).
 * 3. Java UncaughtExceptionHandler full stack traces (files/last_crash.log).
 * 4. Android 11+ ApplicationExitInfo history (captures native C/C++ SIGSEGV/SIGABRT/OOM).
 */
public final class AppLogger {

    private static final String TAG = "YakiQuizDiag";
    private static final String LOG_FILE = "diagnostics.log";
    private static final String CRASH_FILE = "last_crash.log";
    private static final long MAX_LOG_BYTES = 160 * 1024L;
    private static final int TRIM_KEEP_BYTES = 96 * 1024;
    private static final Object LOCK = new Object();

    private static volatile Context appCtx;
    private static volatile boolean initialized;
    private static volatile boolean crashDetectedOnBoot;

    private AppLogger() {}

    public static void init(Context context) {
        synchronized (LOCK) {
            if (initialized) return;
            Context app = context.getApplicationContext();
            appCtx = app != null ? app : context;
            initialized = true;

            File crashFile = new File(appCtx.getFilesDir(), CRASH_FILE);
            if (crashFile.isFile() && crashFile.length() > 0) {
                crashDetectedOnBoot = true;
            }
            if (!crashDetectedOnBoot) {
                crashDetectedOnBoot = hasRecentNativeOrJavaCrash(appCtx);
            }

            final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
            Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
                try {
                    recordUncaughtCrash(thread, throwable);
                } catch (Throwable ignored) {
                }
                if (prev != null) {
                    prev.uncaughtException(thread, throwable);
                }
            });
        }
        i("APP", "===== Session start (" + shortDeviceSummary() + ") =====");
    }

    public static boolean hasCrashLog() {
        if (crashDetectedOnBoot) return true;
        Context ctx = appCtx;
        if (ctx == null) return false;
        File crashFile = new File(ctx.getFilesDir(), CRASH_FILE);
        return crashFile.isFile() && crashFile.length() > 0;
    }

    public static void i(String tag, String msg) {
        Log.i(TAG + "/" + tag, msg == null ? "" : msg);
        appendLine("I", tag, msg);
    }

    public static void w(String tag, String msg) {
        Log.w(TAG + "/" + tag, msg == null ? "" : msg);
        appendLine("W", tag, msg);
    }

    public static void w(String tag, String msg, Throwable t) {
        Log.w(TAG + "/" + tag, msg == null ? "" : msg, t);
        appendLine("W", tag, (msg == null ? "" : msg) + "\n" + stackTraceOf(t));
    }

    public static void e(String tag, String msg) {
        Log.e(TAG + "/" + tag, msg == null ? "" : msg);
        appendLine("E", tag, msg);
    }

    public static void e(String tag, String msg, Throwable t) {
        Log.e(TAG + "/" + tag, msg == null ? "" : msg, t);
        appendLine("E", tag, (msg == null ? "" : msg) + "\n" + stackTraceOf(t));
    }

    private static void recordUncaughtCrash(Thread thread, Throwable t) {
        Context ctx = appCtx;
        if (ctx == null) return;
        String text = nowStamp() + " UNCAUGHT on thread=" + (thread != null ? thread.getName() : "?")
                + "\n" + stackTraceOf(t) + "\n";
        synchronized (LOCK) {
            writeBytes(new File(ctx.getFilesDir(), CRASH_FILE), text.getBytes(StandardCharsets.UTF_8), false);
            appendLineLocked("F", "CRASH", text);
        }
    }

    private static void appendLine(String level, String tag, String msg) {
        synchronized (LOCK) {
            appendLineLocked(level, tag, msg);
        }
    }

    private static void appendLineLocked(String level, String tag, String msg) {
        Context ctx = appCtx;
        if (ctx == null) return;
        File f = new File(ctx.getFilesDir(), LOG_FILE);
        try {
            if (f.isFile() && f.length() > MAX_LOG_BYTES) {
                trimFile(f, TRIM_KEEP_BYTES);
            }
            String line = nowStamp() + " [" + level + "/" + (tag == null ? "APP" : tag) + "] "
                    + (msg == null ? "" : msg) + "\n";
            writeBytes(f, line.getBytes(StandardCharsets.UTF_8), true);
        } catch (Throwable ignored) {
        }
    }

    private static void writeBytes(File f, byte[] data, boolean append) {
        try (FileOutputStream out = new FileOutputStream(f, append)) {
            out.write(data);
            out.flush();
            try {
                out.getFD().sync();
            } catch (Throwable ignored) {
            }
        } catch (Throwable ignored) {
        }
    }

    private static void trimFile(File f, int keepBytes) {
        try {
            byte[] all = readAllBytes(f);
            if (all.length <= keepBytes) return;
            int start = all.length - keepBytes;
            while (start < all.length && all[start] != '\n') start++;
            if (start < all.length) start++;
            byte[] tail = Arrays.copyOfRange(all, start, all.length);
            writeBytes(f, tail, false);
        } catch (Throwable ignored) {
        }
    }

    public static void clearLogs() {
        Context ctx = appCtx;
        synchronized (LOCK) {
            crashDetectedOnBoot = false;
            if (ctx != null) {
                new File(ctx.getFilesDir(), LOG_FILE).delete();
                new File(ctx.getFilesDir(), CRASH_FILE).delete();
            }
        }
        i("APP", "Logs cleared by user");
    }

    public static String buildReport(String ttsCapsJson) {
        Context ctx = appCtx;
        StringBuilder sb = new StringBuilder(16384);
        sb.append("=== YakiQuiz Android Diagnostics Report ===\n");
        sb.append("Generated: ").append(nowStamp()).append('\n');

        if (ctx != null) {
            appendDeviceInfo(ctx, sb, ttsCapsJson);
            appendHistoricalExits(ctx, sb);
            appendLastJavaCrash(ctx, sb);
            appendRuntimeLog(ctx, sb);
        } else {
            sb.append("(AppLogger not initialized)\n");
        }
        return sb.toString();
    }

    private static void appendDeviceInfo(Context ctx, StringBuilder sb, String ttsCapsJson) {
        sb.append("\n--- [1] Device & Environment ---\n");
        try {
            PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long vc = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
            sb.append("App: ").append(pi.versionName).append(" (code ").append(vc).append(")\n");
        } catch (Throwable ignored) {}
        sb.append("Device: ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL)
                .append(" (device=").append(Build.DEVICE)
                .append(", hw=").append(Build.HARDWARE).append(")\n");
        sb.append("Android: ").append(Build.VERSION.RELEASE)
                .append(" (SDK ").append(Build.VERSION.SDK_INT).append(")\n");
        sb.append("Fingerprint: ").append(Build.FINGERPRINT).append('\n');
        sb.append("ABIs: ").append(Arrays.toString(Build.SUPPORTED_ABIS)).append('\n');
        try {
            long pageSize = Os.sysconf(OsConstants._SC_PAGESIZE);
            sb.append("PageSize: ").append(pageSize).append(" bytes")
                    .append(pageSize > 4096 ? " (16KB PAGE DEVICE!)" : "").append('\n');
        } catch (Throwable t) {
            sb.append("PageSize: unknown (").append(t.getMessage()).append(")\n");
        }
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                sb.append("RAM: avail=").append(mi.availMem / (1024 * 1024))
                        .append("MB / total=").append(mi.totalMem / (1024 * 1024))
                        .append("MB, lowMem=").append(mi.lowMemory).append('\n');
            }
        } catch (Throwable ignored) {}
        try {
            StatFs sf = new StatFs(ctx.getFilesDir().getAbsolutePath());
            sb.append("DiskFree: ").append(sf.getAvailableBytes() / (1024 * 1024)).append("MB\n");
        } catch (Throwable ignored) {}
        try {
            String nDir = ctx.getApplicationInfo().nativeLibraryDir;
            sb.append("nativeLibraryDir: ").append(nDir).append('\n');
            if (nDir != null) {
                File[] libs = new File(nDir).listFiles();
                if (libs != null) {
                    StringBuilder lb = new StringBuilder();
                    for (File lf : libs) {
                        if (lb.length() > 0) lb.append(", ");
                        lb.append(lf.getName()).append('(').append(lf.length() / 1024).append("KB)");
                    }
                    sb.append("nativeLibs: ").append(lb).append('\n');
                }
            }
        } catch (Throwable ignored) {}
        if (ttsCapsJson != null) {
            sb.append("TTS Caps: ").append(ttsCapsJson).append('\n');
        }
    }

    private static boolean hasRecentNativeOrJavaCrash(Context ctx) {
        if (Build.VERSION.SDK_INT < 30) return false;
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) return false;
            List<ApplicationExitInfo> list = am.getHistoricalProcessExitReasons(ctx.getPackageName(), 0, 3);
            if (list == null || list.isEmpty()) return false;
            ApplicationExitInfo latest = list.get(0);
            int r = latest.getReason();
            return r == ApplicationExitInfo.REASON_CRASH
                    || r == ApplicationExitInfo.REASON_CRASH_NATIVE
                    || r == ApplicationExitInfo.REASON_ANR
                    || r == ApplicationExitInfo.REASON_LOW_MEMORY;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static void appendHistoricalExits(Context ctx, StringBuilder sb) {
        sb.append("\n--- [2] OS Historical Process Exits (Native/Java Crashes) ---\n");
        if (Build.VERSION.SDK_INT < 30) {
            sb.append("(Requires Android 11+)\n");
            return;
        }
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) {
                sb.append("(ActivityManager unavailable)\n");
                return;
            }
            List<ApplicationExitInfo> list = am.getHistoricalProcessExitReasons(ctx.getPackageName(), 0, 5);
            if (list == null || list.isEmpty()) {
                sb.append("(No previous process exits recorded)\n");
                return;
            }
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US);
            for (int i = 0; i < list.size(); i++) {
                ApplicationExitInfo info = list.get(i);
                sb.append("#").append(i + 1).append(' ')
                        .append(fmt.format(new Date(info.getTimestamp())))
                        .append(" reason=").append(reasonName(info.getReason()))
                        .append(" status=").append(info.getStatus())
                        .append(" pss=").append(info.getPss() / 1024).append("MB")
                        .append(" desc=").append(info.getDescription()).append('\n');
                if (info.getReason() == ApplicationExitInfo.REASON_CRASH_NATIVE
                        || info.getReason() == ApplicationExitInfo.REASON_CRASH
                        || info.getReason() == ApplicationExitInfo.REASON_ANR) {
                    String trace = readTraceSnippet(info, 8 * 1024);
                    if (trace != null && !trace.isEmpty()) {
                        sb.append("  [Native/Exit Trace #").append(i + 1).append("]\n").append(trace).append('\n');
                    }
                }
            }
        } catch (Throwable t) {
            sb.append("(Error reading exit reasons: ").append(t.getMessage()).append(")\n");
        }
    }

    private static String readTraceSnippet(ApplicationExitInfo info, int maxChars) {
        if (Build.VERSION.SDK_INT < 30) return null;
        try (InputStream in = info.getTraceInputStream()) {
            if (in == null) return null;
            BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null && out.length() < maxChars) {
                out.append("  ").append(line).append('\n');
            }
            return out.toString();
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static String reasonName(int reason) {
        switch (reason) {
            case ApplicationExitInfo.REASON_CRASH: return "CRASH_JAVA";
            case ApplicationExitInfo.REASON_CRASH_NATIVE: return "CRASH_NATIVE";
            case ApplicationExitInfo.REASON_ANR: return "ANR";
            case ApplicationExitInfo.REASON_LOW_MEMORY: return "LOW_MEMORY";
            case ApplicationExitInfo.REASON_USER_REQUESTED: return "USER_REQUESTED";
            case ApplicationExitInfo.REASON_EXIT_SELF: return "EXIT_SELF";
            case ApplicationExitInfo.REASON_SIGNALED: return "SIGNALED";
            default: return "REASON_" + reason;
        }
    }

    private static void appendLastJavaCrash(Context ctx, StringBuilder sb) {
        sb.append("\n--- [3] Last Java Uncaught Crash ---\n");
        File f = new File(ctx.getFilesDir(), CRASH_FILE);
        if (!f.isFile() || f.length() == 0) {
            sb.append("(None)\n");
            return;
        }
        synchronized (LOCK) {
            sb.append(new String(readAllBytes(f), StandardCharsets.UTF_8));
            if (sb.charAt(sb.length() - 1) != '\n') sb.append('\n');
        }
    }

    private static void appendRuntimeLog(Context ctx, StringBuilder sb) {
        sb.append("\n--- [4] Runtime Log (Recent) ---\n");
        File f = new File(ctx.getFilesDir(), LOG_FILE);
        if (!f.isFile() || f.length() == 0) {
            sb.append("(Empty)\n");
            return;
        }
        synchronized (LOCK) {
            byte[] raw = readAllBytes(f);
            int maxShow = 48 * 1024;
            if (raw.length > maxShow) {
                raw = Arrays.copyOfRange(raw, raw.length - maxShow, raw.length);
                sb.append("...(truncated earlier lines)...\n");
            }
            sb.append(new String(raw, StandardCharsets.UTF_8));
        }
    }

    private static byte[] readAllBytes(File f) {
        try (FileInputStream in = new FileInputStream(f)) {
            int len = (int) Math.min(f.length(), 256 * 1024L);
            byte[] buf = new byte[Math.max(0, len)];
            int off = 0, n;
            while (off < buf.length && (n = in.read(buf, off, buf.length - off)) > 0) {
                off += n;
            }
            return off == buf.length ? buf : Arrays.copyOf(buf, off);
        } catch (Throwable ignored) {
            return new byte[0];
        }
    }

    private static String shortDeviceSummary() {
        long ps = 0;
        try { ps = Os.sysconf(OsConstants._SC_PAGESIZE); } catch (Throwable ignored) {}
        return Build.MANUFACTURER + " " + Build.MODEL + " / Android " + Build.VERSION.RELEASE
                + " (SDK " + Build.VERSION.SDK_INT + ") / page=" + ps;
    }

    private static String nowStamp() {
        return new SimpleDateFormat("MM-dd HH:mm:ss.SSS", Locale.US).format(new Date());
    }

    private static String stackTraceOf(Throwable t) {
        if (t == null) return "(null throwable)";
        StringWriter sw = new StringWriter();
        t.printStackTrace(new PrintWriter(sw));
        return sw.toString().trim();
    }
}
