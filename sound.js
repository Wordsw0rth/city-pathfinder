// Soft notes that climb and come faster as a search gets closer to the goal, over a quiet chord that opens up with them.
const LADDER = [0, 2, 4, 7, 9].flatMap((s, i, a) => [0, 12, 24].map((o) => s + o)).sort((a, b) => a - b), STEP = [0, 2, 1, 3], hz = (s) => 146.83 * 2 ** (s / 12);   // D major, five notes to the octave
const LOUD = .5;                                  // the whole sound, already halved once: keep it quiet

export function createSound(ctx) {
  const out = ctx.createGain(), soft = ctx.createBiquadFilter(), bed = ctx.createGain(), dark = ctx.createBiquadFilter();
  out.gain.value = LOUD; soft.type = dark.type = "lowpass"; soft.frequency.value = 2400; dark.frequency.value = 180; bed.gain.value = 0;
  dark.connect(bed).connect(out); soft.connect(out); out.connect(ctx.destination);
  for (const s of [-12, -5, 0]) for (const cents of [-4, 4]) { const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = hz(s); o.detune.value = cents; o.connect(dark); o.start(); }
  const voices = [0, 1].map(() => ({ next: 0, count: 0 }));

  function note(t, pitch, loud, side, long = .32) {
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner(); o.type = "sine"; o.frequency.value = pitch; p.pan.value = side;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .012); g.gain.exponentialRampToValueAtTime(.0004, t + long); o.connect(g).connect(p).connect(soft); o.start(t); o.stop(t + long + .02);
  }
  return {
    // near: for each search on screen, 0 when it has just begun to 1 when it is there, or null when it isn't running.
    play(near, t = ctx.currentTime) {
      near.forEach((k, i) => {
        const v = voices[i]; if (k === null) { v.next = 0; v.count = 0; return; }
        if (v.next < t - .2) v.next = t;
        while (v.next <= t + .02) {
          const at = Math.min(LADDER.length - 1, Math.floor(k * 11) + STEP[v.count++ % 4]), side = near.length > 1 ? (i ? .45 : -.45) : 0;
          note(Math.max(t, v.next), hz(LADDER[at]), (.07 + .06 * k) / near.length ** .5, side); v.next += .27 - .185 * k ** 1.4;
        }
      });
      const most = Math.max(0, ...near.map((k) => k ?? 0)), on = near.some((k) => k !== null); bed.gain.setTargetAtTime(on ? .012 + .05 * most * most : 0, t, on ? .25 : .35); dark.frequency.setTargetAtTime(180 + 900 * most * most, t, .25);
    },
    arrive(i, many, t = ctx.currentTime) { [0, 7, 12, 16, 24].forEach((s, k) => note(t + k * .06, hz(s), .085 / many ** .5, many > 1 ? (i ? .45 : -.45) : 0, 1.7)); },
  };
}
