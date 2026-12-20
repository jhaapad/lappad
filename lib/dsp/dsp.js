/* Small signal helpers shared by lappad experiments: FFT, Hann window, microphone recording. */
window.DSP = (function () {
  'use strict';
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const k = i + j + len / 2, tr = re[k] * cr - im[k] * ci, ti = re[k] * ci + im[k] * cr; re[k] = re[i + j] - tr; im[k] = im[i + j] - ti; re[i + j] += tr; im[i + j] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
    }
  }
  const hann = n => { const w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = .5 - .5 * Math.cos(2 * Math.PI * i / (n - 1)); return w; };
  // magnitude spectra of overlapping frames
  function stft(x, n, hop) {
    const w = hann(n), frames = [];
    for (let s = 0; s + n <= x.length; s += hop) { const re = new Float32Array(n), im = new Float32Array(n); for (let i = 0; i < n; i++) re[i] = x[s + i] * w[i]; fft(re, im); const m = new Float32Array(n / 2); for (let i = 0; i < n / 2; i++) m[i] = Math.hypot(re[i], im[i]); frames.push(m); }
    return frames;
  }
  async function mic() { return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  // records raw samples from a stream for up to maxSec; returns { stop(), done: Promise<Float32Array>, level() }
  function record(ac, stream, maxSec) {
    const src = ac.createMediaStreamSource(stream), sp = ac.createScriptProcessor(2048, 1, 1), mute = ac.createGain(); mute.gain.value = 0;
    const chunks = []; let n = 0, lvl = 0, stopped = false, res;
    const done = new Promise(r => res = r);
    sp.onaudioprocess = e => { if (stopped) return; const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d)); n += d.length; let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i]; lvl = Math.sqrt(s / d.length); if (n >= maxSec * ac.sampleRate) stop(); };
    src.connect(sp); sp.connect(mute); mute.connect(ac.destination);
    function stop() { if (stopped) return; stopped = true; try { src.disconnect(); sp.disconnect(); } catch (e) { } const out = new Float32Array(n); let o = 0; chunks.forEach(c => { out.set(c, o); o += c.length; }); res(out); }
    return { stop, done, level: () => lvl, seconds: () => n / ac.sampleRate };
  }
  return { fft, hann, stft, mic, record };
})();
