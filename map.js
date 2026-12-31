// Draws the city with WebGL. The whole search is worked out beforehand and stored as "time reached" on every street,
// so one number (the clock) decides what lights up, and playing, pausing and scrubbing are all free.
const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uSize, uCam; uniform float uScale, uPx; uniform vec4 uRip[4];
// Ripples push the streets aside a little as they pass, like a ring on water. x, y, radius, strength (all in pixels).
vec2 place(vec2 m, out float lit) {
  vec2 p = (m - uCam) * uScale + uSize * .5; lit = 0.; vec2 off = vec2(0.);
  for (int i = 0; i < 4; i++) { vec4 r = uRip[i]; if (r.w <= 0.) continue; vec2 d = p - r.xy; float l = max(length(d), 1.), k = (l - r.z) / (46. * uPx), f = exp(-k * k) * r.w; off += d / l * f * 2.5 * uPx; lit += f; }
  return p + off;
}
vec4 screen(vec2 p) { return vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., 0., 1.); }
`;
const WATER = [COMMON + `in vec2 aPos; void main() { float l; gl_Position = screen(place(aPos, l)); }`, `#version 300 es
precision mediump float; out vec4 o; void main() { o = vec4(.027, .031, .037, 1.); }`];
const STREET = [COMMON + `
in vec2 aCorner; in vec4 aSeg; in float aRank, aJam; in vec3 aRun;
uniform int uPass; uniform float uNow;
out float vAcross, vAlong, vLong, vHalf, vTime, vAgain, vLit, vRank, vJam;
void main() {
  vRank = aRank; vAgain = aRun.z; vJam = aJam;
  float zoom = clamp(uScale / uPx * 6., .55, 6.), w = (uPass == 2 || aRank < -.5 ? 2.4 + zoom * .5 : (aRank < .5 ? 1.15 : aRank < 1.5 ? .95 : aRank < 2.5 ? .7 : .5) * (.55 + zoom * .55) + (uPass == 4 ? .5 : 0.)) * uPx;
  float halo = uPass == 0 ? 1. : (uPass == 2 ? 13. : uPass == 3 ? 7. : 1.) * uPx;
  if (uPass > 0 && uPass < 4 && uNow < min(aRun.x, aRun.y)) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float la, lb; vec2 a = place(aSeg.xy, la), b = place(aSeg.zw, lb), d = b - a; float l = length(d); d = l > 1e-4 ? d / l : vec2(1., 0.);
  float ext = w + halo, at = mix(-ext, l + ext, aCorner.x), part = l > 1e-4 ? at / l : 0.; vec2 p = a + d * at;      // room for round ends
  vAlong = at; vLong = l; vTime = mix(aRun.x, aRun.y, clamp(part, 0., 1.)); vHalf = w; vAcross = aCorner.y * ext; vLit = mix(la, lb, aCorner.x);
  gl_Position = screen(p + vec2(-d.y, d.x) * vAcross);
}`, `#version 300 es
precision highp float; precision highp int;
in float vAcross, vAlong, vLong, vHalf, vTime, vAgain, vLit, vRank, vJam; out vec4 o;
uniform int uPass; uniform vec3 uColour; uniform float uNow, uRate, uTotal, uDim, uPx, uCalm, uJams, uVeil;
void main() {
  float d = length(vec2(vAcross, max(max(-vAlong, vAlong - vLong), 0.))), core = clamp(vHalf - d + .5, 0., 1.) * min(1., vHalf * 2.);
  if (uPass == 0) {
    float g = vRank < .5 ? .34 : vRank < 1.5 ? .29 : vRank < 2.5 ? .225 : .165;
    vec3 plain = vec3(g, g * 1.02, g * 1.06), jam = vJam < .3 ? mix(vec3(.12, .36, .25), vec3(.62, .5, .14), vJam / .3) : mix(vec3(.62, .5, .14), vec3(.76, .24, .12), min(1., (vJam - .3) / .4));      // green, amber, red
    if (uJams > .5) plain = mix(plain * .8, jam, vRank < 2.5 ? .9 : smoothstep(.0, .12, vJam) * .7);
    vec3 c = plain + mix(uColour, vec3(1.), .35) * vLit * .09; o = vec4(c, core); return;
  }
  if (uPass == 4) { o = vec4(uColour, core); return; }      // closed, or about to change
  float age = (uNow - vTime) / uRate; if (age < 0.) discard;
  if (uPass != 2) {     // 1: the street itself, 3: the glow around it
    float again = (uNow - vAgain) / uRate, heat = exp(-age * 4.5) + (again > 0. && vAgain > vTime ? .55 * exp(-again * 4.) : 0.);
    float crest = uCalm * pow(.5 + .5 * cos(6.2832 * age / 1.25), 7.) * exp(-age * .28);
    float level = (.5 + .28 * clamp(vTime / uTotal, 0., 1.) + .28 * crest) * uDim + heat;
    vec3 c = mix(uColour, vec3(1.), clamp(heat * .5, 0., .5));
    if (uPass == 1) { o = vec4(c * min(level, 1.), core * max(uVeil, min(1., heat))); return; }
    o = vec4(c * min(exp(-d * d / (9. * uPx * uPx)) * (.15 * uDim + .1 * crest * uDim + .42 * heat), 1.), 1.); return;
  }
  float run = uCalm * pow(.5 + .5 * cos(6.2832 * (vAgain - uNow / uRate * .55)), 24.) * smoothstep(.2, 1., age);
  float glow = exp(-d * d / (30. * uPx * uPx)) * (.5 + .4 * run);
  o = vec4(max(mix(uColour, vec3(1.), .82 + .18 * run) * core, uColour * glow), 1.);
}`];

export const SHUT = [.56, .17, .14];
export function createMap(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" }); if (!gl) return null;
  const program = ([v, f]) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k.replace("[0]", "")] = gl.getUniformLocation(p, k); }
    return { p, u, a: (k) => gl.getAttribLocation(p, k) };
  };
  const water = program(WATER), street = program(STREET), buf = () => gl.createBuffer();
  const fill = (b, data, how = gl.STATIC_DRAW, kind = gl.ARRAY_BUFFER) => { gl.bindBuffer(kind, b); gl.bufferData(kind, data, how); };
  const corner = buf(); fill(corner, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]));
  // Street pieces: where they are, and when they light up. The two sides of a race share the first and have their own second.
  const place = { seg: buf(), rank: buf(), jam: buf(), n: 0 };
  const strips = (seg, rank, jam) => {
    const vao = gl.createVertexArray(), run = buf(); gl.bindVertexArray(vao);
    const at = (b, name, n, div) => { const l = street.a(name); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(l, div); };
    at(corner, "aCorner", 2, 0); at(seg, "aSeg", 4, 1); at(rank, "aRank", 1, 1); at(run, "aRun", 3, 1); if (jam) at(jam, "aJam", 1, 1); return { vao, seg, rank, run, n: 0 };
  };
  const views = [0, 1].map(() => ({ all: strips(place.seg, place.rank, place.jam), path: strips(buf(), buf()) })), shut = strips(buf(), buf()), hint = strips(buf(), buf()), other = strips(buf(), buf()), wVao = gl.createVertexArray(), wPos = buf(), wIdx = buf(); let wn = 0;
  gl.bindVertexArray(wVao); gl.bindBuffer(gl.ARRAY_BUFFER, wPos); gl.enableVertexAttribArray(water.a("aPos")); gl.vertexAttribPointer(water.a("aPos"), 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wIdx); gl.bindVertexArray(null);
  let g, part, jams = false, tint = true;                                    // part[i]: how far along its street piece i begins and ends

  const mark = (s, list, wide = []) => {      // the ones on a route are drawn wide enough to cover it
    const seg = [], rank = [], on = new Set(wide); for (const e of list) for (let k = g.shapeAt[e]; k < g.shapeAt[e + 1] - 1; k++) { seg.push(g.shape[k * 2], g.shape[k * 2 + 1], g.shape[k * 2 + 2], g.shape[k * 2 + 3]); rank.push(on.has(e) ? -1 : g.rank[e]); }
    s.n = rank.length; fill(s.seg, new Float32Array(seg), gl.DYNAMIC_DRAW); fill(s.rank, new Float32Array(rank), gl.DYNAMIC_DRAW); fill(s.run, new Float32Array(s.n * 3), gl.DYNAMIC_DRAW);
  };

  return {
    setCity(city) {
      g = city; const n = g.shape.length / 2 - g.m, seg = new Float32Array(n * 4), rank = new Float32Array(n); part = new Float32Array(n * 2); let i = 0;
      for (let e = 0; e < g.m; e++) {
        const s = g.shapeAt[e], t = g.shapeAt[e + 1] - 1; let L = 0; const first = i;
        for (let k = s; k < t; k++, i++) { const x = g.shape[k * 2], y = g.shape[k * 2 + 1], X = g.shape[k * 2 + 2], Y = g.shape[k * 2 + 3]; seg.set([x, y, X, Y], i * 4); rank[i] = g.rank[e]; part[i * 2] = L; L += Math.hypot(X - x, Y - y); part[i * 2 + 1] = L; }
        for (let k = first * 2; k < i * 2; k++) part[k] /= L || 1;
      }
      place.n = n; fill(place.seg, seg); fill(place.rank, rank); const never = new Float32Array(n * 3).fill(1e9); for (let k = 2; k < n * 3; k += 3) never[k] = -1;      // no search yet: plain grey streets
      for (const { all, path } of views) { all.n = n; path.n = 0; fill(all.run, never, gl.DYNAMIC_DRAW); } shut.n = hint.n = other.n = 0; fill(place.jam, new Float32Array(n), gl.DYNAMIC_DRAW); jams = false;
      gl.bindVertexArray(null); fill(wPos, g.water); fill(wIdx, g.waterTri, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER); wn = g.waterTri.length;
      gl.bindVertexArray(wVao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wIdx); gl.bindVertexArray(null);
    },
    // begin/end/again: search step at which each street starts lighting up at its first end, reaches its other end, and was last looked at.
    setSearch(view, begin, end, again) {
      const { all } = views[view], run = new Float32Array(place.n * 3); let i = 0;
      for (let e = 0; e < g.m; e++) for (let k = g.shapeAt[e + 1] - g.shapeAt[e] - 1; k-- > 0; i++) { const d = end[e] - begin[e]; run[i * 3] = begin[e] + d * part[i * 2]; run[i * 3 + 1] = begin[e] + d * part[i * 2 + 1]; run[i * 3 + 2] = again[e]; }
      all.n = place.n; fill(all.run, run, gl.DYNAMIC_DRAW);
    },
    setPath(view, nodes, edges, from, to) {       // lights up between the two steps, measured in metres along the route
      const { path } = views[view], seg = [], run = [], total = edges.reduce((a, e) => a + g.len[e], 0) || 1; let m = 0;
      edges.forEach((e, i) => {
        const back = g.from[e] !== nodes[i], s = g.shapeAt[e], c = g.shapeAt[e + 1] - s, at = (k) => (back ? s + c - 1 - k : s + k) * 2; let L = 0;
        for (let k = 0; k < c - 1; k++) { const a = at(k), b = at(k + 1), l = Math.hypot(g.shape[b] - g.shape[a], g.shape[b + 1] - g.shape[a + 1]); seg.push(g.shape[a], g.shape[a + 1], g.shape[b], g.shape[b + 1]); run.push(from + (to - from) * Math.min(1, (m + L) / total), from + (to - from) * Math.min(1, (m + L + l) / total), (m + L) / Math.max(2500, total / 5)); L += l; }
        m += g.len[e];
      });
      path.n = seg.length / 4; fill(path.seg, new Float32Array(seg), gl.DYNAMIC_DRAW); fill(path.rank, new Float32Array(path.n), gl.DYNAMIC_DRAW); fill(path.run, new Float32Array(run), gl.DYNAMIC_DRAW);
    },
    // How jammed each street is, from 0 to 1, to colour it by. null for plain grey streets.
    setJam(jam) {
      jams = !!jam; if (!jam) return; const a = new Float32Array(place.n); let i = 0; for (let e = 0; e < g.m; e++) for (let k = g.shapeAt[e + 1] - g.shapeAt[e] - 1; k-- > 0;) a[i++] = jam[e]; fill(place.jam, a, gl.DYNAMIC_DRAW);
    },
    tint(on) { tint = on; },
    setOther(list) { mark(other, list); },        // the route to compare with
    // Lists of streets to draw on top: the closed ones, and the ones the pointer is about to close (or reopen).
    setShut(list, routes) { mark(shut, list, routes); }, setHint(list, routes, colour) { mark(hint, list, routes); hint.colour = colour; },
    // box: the part of the canvas this view fills, in CSS pixels from its top left corner.
    draw(view, { box, cam, scale, px, now, rate, total, dim, colour, ripples, calm, veil = 1, rival = false }) {
      const { all, path } = views[view], w = Math.round(box.w * px), h = Math.round(box.h * px), left = Math.round(box.x * px), low = canvas.height - Math.round(box.y * px) - h; gl.viewport(left, low, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(left, low, w, h); gl.clearColor(.062, .066, .073, 1); gl.clear(gl.COLOR_BUFFER_BIT); if (!all.n) return;
      const rip = new Float32Array(16); ripples.slice(-4).forEach((r, i) => rip.set([(r.x - cam.x) * scale * px + w / 2, (r.y - cam.y) * scale * px + h / 2, r.radius * px, r.power], i * 4));
      const shared = (p) => { gl.useProgram(p.p); gl.uniform2f(p.u.uSize, w, h); gl.uniform2f(p.u.uCam, cam.x, cam.y); gl.uniform1f(p.u.uScale, scale * px); gl.uniform1f(p.u.uPx, px); gl.uniform4fv(p.u.uRip, rip); };
      gl.disable(gl.BLEND); shared(water); gl.bindVertexArray(wVao); gl.drawElements(gl.TRIANGLES, wn, gl.UNSIGNED_INT, 0);
      shared(street); const u = street.u; gl.uniform3fv(u.uColour, colour); gl.uniform1f(u.uNow, now); gl.uniform1f(u.uRate, rate); gl.uniform1f(u.uTotal, total); gl.uniform1f(u.uDim, dim); gl.uniform1f(u.uCalm, calm ? 0 : 1); gl.uniform1f(u.uJams, jams && tint ? 1 : 0); gl.uniform1f(u.uVeil, veil);
      const pass = (k, s) => { gl.uniform1i(u.uPass, k); gl.bindVertexArray(s.vao); if (s.n) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.n); };
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE); pass(0, all); pass(1, all);
      if (rival && other.n) { gl.uniform3f(u.uColour, .62, .65, .7); pass(4, other); gl.uniform3fv(u.uColour, colour); }
      gl.blendEquation(gl.MAX); pass(3, all); pass(2, path); gl.blendEquation(gl.FUNC_ADD);
      for (const [s, c] of [[shut, jams && tint ? [.4, .36, .72] : SHUT], [hint, hint.colour]]) if (s.n) { gl.uniform3fv(u.uColour, c); pass(4, s); } gl.bindVertexArray(null);
    },
  };
}
