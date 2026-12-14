// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  if (!audioContext) {
    audioContext = new Ctor();
  }
  return audioContext;
}

// Synthesizes a short double-click metallic latch sound for locked portals
export function playLockedSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  if (ctx.state === "suspended") {
    void ctx.resume().then(
      () => triggerLatchTone(ctx),
      (err) => {
        console.warn("[True Sightlines] AudioContext resume blocked:", err);
      }
    );
    return;
  }
  triggerLatchTone(ctx);
}

function triggerLatchTone(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const pulses = [
    { offset: 0, freq: 240, duration: 0.045 },
    { offset: 0.065, freq: 185, duration: 0.065 },
  ];

  for (const pulse of pulses) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(pulse.freq, now + pulse.offset);
    osc.frequency.exponentialRampToValueAtTime(
      pulse.freq * 0.65,
      now + pulse.offset + pulse.duration
    );

    gain.gain.setValueAtTime(0.001, now + pulse.offset);
    gain.gain.linearRampToValueAtTime(0.22, now + pulse.offset + 0.008);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      now + pulse.offset + pulse.duration
    );

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + pulse.offset);
    osc.stop(now + pulse.offset + pulse.duration + 0.01);
  }
}
