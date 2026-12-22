package io.github.jhaapad.ghadi;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.Looper;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Finds the other device on the same Wi-Fi or hotspot, and passes lines of text both ways. No internet, no account. */
public final class Link {
    public interface Listener {
        void onLine(String line);
        void onState(String state);
        void onFound(List<NsdServiceInfo> found);
    }
    /** For streams of raw bytes, such as sound: the socket is handed over instead of being read as lines. */
    public interface Raw { void onSocket(Socket s, boolean incoming); }

    final Context ctx; final String type; final Listener cb; final Handler ui = new Handler(Looper.getMainLooper());
    NsdManager nsd; NsdManager.RegistrationListener reg; NsdManager.DiscoveryListener disc; WifiManager.MulticastLock lock;
    ServerSocket server; final CopyOnWriteArrayList<Socket> peers = new CopyOnWriteArrayList<>();
    final List<NsdServiceInfo> found = Collections.synchronizedList(new ArrayList<>());
    public volatile int port;
    volatile boolean closed;

    public Link(Context c, String serviceType, Listener l) {
        ctx = c.getApplicationContext(); type = serviceType; cb = l;
        nsd = (NsdManager) ctx.getSystemService(Context.NSD_SERVICE);
        try { WifiManager w = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE); lock = w.createMulticastLock("link"); lock.setReferenceCounted(false); lock.acquire(); } catch (Exception ignored) { }
    }

    // ---------- the device that is found ----------
    public void host(String name) {
        new Thread(() -> {
            try {
                server = new ServerSocket(0); port = server.getLocalPort();
                ui.post(() -> advertise(name));
                state("Waiting for the other device · " + myIp() + ":" + port);
                while (!closed) { Socket s = server.accept(); s.setTcpNoDelay(true); peers.add(s); if (cb instanceof Raw) { ((Raw) cb).onSocket(s, true); state("Connected"); } else { state("Connected"); read(s); } }
            } catch (Exception e) { if (!closed) state("Could not start: " + e.getMessage()); }
        }).start();
    }
    void advertise(String name) {
        NsdServiceInfo info = new NsdServiceInfo(); info.setServiceName(name); info.setServiceType(type); info.setPort(port);
        reg = new NsdManager.RegistrationListener() {
            public void onRegistrationFailed(NsdServiceInfo i, int e) { state("Could not announce on this network. Connect by address: " + myIp() + ":" + port); }
            public void onUnregistrationFailed(NsdServiceInfo i, int e) { }
            public void onServiceRegistered(NsdServiceInfo i) { }
            public void onServiceUnregistered(NsdServiceInfo i) { }
        };
        try { nsd.registerService(info, NsdManager.PROTOCOL_DNS_SD, reg); } catch (Exception e) { reg = null; }
    }

    // ---------- the device that looks ----------
    public void look() {
        found.clear();
        disc = new NsdManager.DiscoveryListener() {
            public void onStartDiscoveryFailed(String t, int e) { state("Could not look on this network. Type the address shown on the other device."); }
            public void onStopDiscoveryFailed(String t, int e) { }
            public void onDiscoveryStarted(String t) { state("Looking for the other device…"); }
            public void onDiscoveryStopped(String t) { }
            public void onServiceFound(NsdServiceInfo s) { resolve(s); }
            public void onServiceLost(NsdServiceInfo s) { synchronized (found) { found.removeIf(f -> f.getServiceName().equals(s.getServiceName())); } post(); }
        };
        try { nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, disc); } catch (Exception e) { disc = null; state("Could not look on this network. Type the address shown on the other device."); }
    }
    @SuppressWarnings("deprecation")
    void resolve(NsdServiceInfo s) {
        try {
            nsd.resolveService(s, new NsdManager.ResolveListener() {
                public void onResolveFailed(NsdServiceInfo i, int e) { if (e == NsdManager.FAILURE_ALREADY_ACTIVE) ui.postDelayed(() -> resolve(s), 400); }
                public void onServiceResolved(NsdServiceInfo i) { synchronized (found) { found.removeIf(f -> f.getServiceName().equals(i.getServiceName())); found.add(i); } post(); }
            });
        } catch (Exception ignored) { }
    }
    void post() { List<NsdServiceInfo> copy; synchronized (found) { copy = new ArrayList<>(found); } ui.post(() -> cb.onFound(copy)); }
    @SuppressWarnings("deprecation")
    public void connect(NsdServiceInfo s) { connect(s.getHost().getHostAddress(), s.getPort()); }
    public void connect(String host, int p) {
        new Thread(() -> {
            try {
                Socket s = new Socket(); s.connect(new InetSocketAddress(host, p), 5000); s.setTcpNoDelay(true);
                for (Socket o : peers) try { o.close(); } catch (Exception ignored) { }
                peers.clear(); peers.add(s); if (cb instanceof Raw) { state("Connected"); ((Raw) cb).onSocket(s, false); } else { state("Connected"); read(s); }
            } catch (Exception e) { state("Could not connect: " + e.getMessage()); }
        }).start();
    }

    // ---------- both ----------
    void read(Socket s) {
        new Thread(() -> {
            try (BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8))) {
                String line; while ((line = r.readLine()) != null) { final String l = line; ui.post(() -> cb.onLine(l)); }
            } catch (Exception ignored) { }
            peers.remove(s); if (!closed) state(peers.isEmpty() ? "Disconnected" : "Connected");
        }).start();
    }
    public void send(String line) {
        final byte[] b = (line.replace("\n", " ") + "\n").getBytes(StandardCharsets.UTF_8);
        new Thread(() -> { for (Socket s : peers) { try { OutputStream o = s.getOutputStream(); synchronized (s) { o.write(b); o.flush(); } } catch (Exception e) { peers.remove(s); } } }).start();
    }
    public boolean connected() { return !peers.isEmpty(); }
    public int count() { return peers.size(); }
    public String peerHost() { for (Socket s : peers) return s.getInetAddress().getHostAddress(); return null; }
    public void drop(Socket s) { peers.remove(s); try { s.close(); } catch (Exception ignored) { } if (!closed) state(peers.isEmpty() ? "Disconnected" : "Connected"); }
    void state(String s) { ui.post(() -> cb.onState(s)); }
    public void close() {
        closed = true;
        try { if (reg != null) nsd.unregisterService(reg); } catch (Exception ignored) { }
        try { if (disc != null) nsd.stopServiceDiscovery(disc); } catch (Exception ignored) { }
        try { if (server != null) server.close(); } catch (Exception ignored) { }
        for (Socket s : peers) try { s.close(); } catch (Exception ignored) { }
        try { if (lock != null) lock.release(); } catch (Exception ignored) { }
    }
    public static String myIp() {
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
            }
        } catch (Exception ignored) { }
        return "?";
    }
}
