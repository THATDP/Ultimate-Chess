"use client";
// Sons sintetizados com WebAudio (sem arquivos externos).
let ctx: AudioContext | null = null;
export type Snd = "move" | "capture" | "check" | "end" | "start" | "error";
export function playSound(kind: Snd, volume = 0.5) {
  if (typeof window === "undefined") return;
  try {
    ctx = ctx || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime;
    const tone = (f: number, d: number, type: OscillatorType = "sine", at = 0, g = 1) => {
      const o = ctx!.createOscillator();
      const gn = ctx!.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t + at);
      gn.gain.setValueAtTime(0.0001, t + at);
      gn.gain.exponentialRampToValueAtTime(volume * 0.4 * g, t + at + 0.01);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + at + d);
      o.connect(gn).connect(ctx!.destination);
      o.start(t + at);
      o.stop(t + at + d + 0.02);
    };
    if (kind === "move") tone(220, 0.09, "triangle");
    else if (kind === "capture") {
      tone(140, 0.14, "sawtooth", 0, 0.9);
      tone(90, 0.12, "square", 0.02, 0.6);
    } else if (kind === "check") {
      tone(660, 0.1, "square");
      tone(880, 0.12, "square", 0.1);
    } else if (kind === "end") {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, "triangle", i * 0.11));
    } else if (kind === "start") {
      tone(440, 0.1, "sine");
      tone(660, 0.12, "sine", 0.1);
    } else tone(110, 0.18, "sawtooth");
  } catch {
    /* sem áudio */
  }
}
