// The night sky behind the loading and sign-in screens. A band of stars turns
// slowly around an arc. Moving the pointer smears it, then it flows back.
const vertexSource = `
attribute vec2 position;
attribute float size;
attribute vec4 color;
uniform vec2 resolution;
varying vec4 tint;
void main() {
  vec2 clip = position / resolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = size;
  tint = color;
}`;
const fragmentSource = `
precision mediump float;
uniform float streak;
varying vec4 tint;
void main() {
  float light = tint.a;
  if (streak < 0.5) {
    // A sharp point with very little bloom, like a photographed star.
    float d = length(gl_PointCoord * 2.0 - 1.0);
    light *= min(1.0, smoothstep(0.5, 0.08, d) + pow(max(0.0, 1.0 - d), 3.0) * 0.22);
  }
  gl_FragColor = vec4(tint.rgb * light, light);
}`;

// Real stars are mostly white; only a few lean blue or warm.
const starColors = [[1, 1, 1], [.93, .96, 1], [.86, .92, 1], [.74, .85, 1], [1, .95, .88], [1, .86, .7]];
export const spread = 1.5;

// Repeatable positions: the sky looks the same on every visit.
function randomSource(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createStars(count, seed = 63) {
  const random = randomSource(seed);
  // Slightly uneven drifts keep the band from looking like an even pattern.
  const drift = angle => .5 + .28 * Math.sin(angle * 5.1 + 1.3) + .22 * Math.sin(angle * 11.7 + 4);
  return Array.from({ length: count }, () => {
    let angle = (random() * 2 - 1) * spread;
    if (random() > .7 + drift(angle) * .6) angle = (random() * 2 - 1) * spread;
    // A fine bright rim draws the arc, a wider veil falls away below it.
    const place = random();
    const rim = place < .42;
    const depth = rim ? (random() + random() + random() - 1.5) * .034
      : place < .95 ? Math.min(.95, -Math.log(1 - random() * .985) * (.1 + .06 * drift(angle + 2)))
        : -random() * .3;
    // Many faint stars, very few bright ones.
    const magnitude = random() ** 7;
    return {
      angle, depth,
      size: 1.7 + random() * 1.3 + magnitude * 5,
      light: Math.min(1, (rim ? .5 : .26) + random() * .5 + magnitude) * (1 - Math.max(0, depth) * .8),
      color: starColors[Math.floor(random() ** 1.5 * starColors.length)],
      phase: random() * 6.283,
      speed: .4 + random() * 1.2,
      dx: 0, dy: 0, vx: 0, vy: 0
    };
  });
}

// Drag nearby stars along with the pointer. The falloff keeps the edge soft.
export function smear(star, x, y, pointer, radius) {
  const ox = x - pointer.x, oy = y - pointer.y;
  const distance = Math.hypot(ox, oy);
  if (distance >= radius) return;
  const pull = (1 - distance / radius) ** 2;
  const away = 26 * pull / (distance + 12);
  star.vx += (pointer.vx * .34 + ox * away * .12) * pull;
  star.vy += (pointer.vy * .34 + oy * away * .12) * pull;
}

// Turning the sample card sends one soft ring outwards through the sky.
export function ripple(star, x, y, wave, reach, step) {
  const ox = x - wave.x, oy = y - wave.y;
  const distance = Math.hypot(ox, oy) || 1;
  const push = Math.max(0, 1 - Math.abs(distance - reach) / 70) * Math.max(0, 1 - reach / 900) * 1.1 * step;
  star.vx += ox / distance * push;
  star.vy += oy / distance * push;
}

// step = 1 at 60 Hz. A soft spring lets the smear linger before it closes.
export function settle(star, step) {
  if (!star.vx && !star.vy && !star.dx && !star.dy) return;
  const drag = .915 ** step;
  star.vx = (star.vx - star.dx * .0026 * step) * drag;
  star.vy = (star.vy - star.dy * .0026 * step) * drag;
  star.dx += star.vx * step;
  star.dy += star.vy * step;
  if (Math.abs(star.dx) + Math.abs(star.dy) < .05 && Math.abs(star.vx) + Math.abs(star.vy) < .01) {
    star.dx = star.dy = star.vx = star.vy = 0;
  }
}

// Stars dim softly behind words: 1 in the open sky, .14 on the text itself.
export function brightnessAt(x, y, texts, margin = 30) {
  let light = 1;
  for (const box of texts) {
    const dx = Math.max(box.left - x, 0, x - box.right), dy = Math.max(box.top - y, 0, y - box.bottom);
    if (dx < margin && dy < margin) light = Math.min(light, .14 + .86 * Math.min(1, Math.hypot(dx, dy) / margin));
  }
  return light;
}

function createProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

export function bindStarfield(sky, screens) {
  const canvas = sky.querySelector('canvas');
  const guide = sky.querySelector('.sky-star');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Without WebGL the CSS sky and its guiding star remain.
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return;

  const stride = 7;
  const waves = [];
  let program, uniforms, stars = [], points, streaks;
  let width = 0, height = 0, scale = 1, apex = 0, middle = 0;
  const words = screens.flatMap(screen => [...screen.querySelectorAll(
    '.brand-copy, .auth-copy, .boot-panel h1, .auth-loading, .auth-legal-links'
  )]);
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let texts = [], frames = 0;
  let frame = 0, last = 0, time = 0, started = 0, stopTimer = 0;
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, moved: false, known: false };

  function prepare() {
    program = createProgram(gl);
    if (!program) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    let offset = 0;
    for (const [name, length] of [['position', 2], ['size', 1], ['color', 4]]) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, length, gl.FLOAT, false, stride * 4, offset * 4);
      offset += length;
    }
    uniforms = { resolution: gl.getUniformLocation(program, 'resolution'), streak: gl.getUniformLocation(program, 'streak') };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }

  function resize() {
    width = sky.clientWidth;
    height = sky.clientHeight;
    if (!width || !height) return;
    scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const count = Math.round(Math.min(10500, Math.max(5200, width * height / 115)));
    if (stars.length !== count) {
      stars = createStars(count);
      points = new Float32Array(count * stride);
      streaks = new Float32Array(count * stride * 2);
    }
  }

  function write(target, at, x, y, size, color, alpha) {
    target[at] = x * scale; target[at + 1] = y * scale; target[at + 2] = size * scale;
    target[at + 3] = color[0]; target[at + 4] = color[1]; target[at + 5] = color[2]; target[at + 6] = alpha;
  }

  function draw(step) {
    const still = reduced.matches;
    // CSS moves the guiding star between the screens. The arc travels with it.
    apex = guide.offsetTop;
    middle = guide.offsetLeft;
    if (frames++ % 20 === 0) texts = words.map(word => word.getBoundingClientRect()).filter(box => box.width);
    const rx = Math.max(width * .62, 330), ry = Math.max(height * .8, rx * .7);
    const reveal = still ? 9 : (performance.now() - started) / 700;
    const radius = Math.min(150, 70 + width * .07);
    let trails = 0;
    for (let i = 0; i < stars.length; i++) {
      const star = stars[i];
      let angle = star.angle + time * .012;
      angle = ((angle + spread) % (spread * 2) + spread * 2) % (spread * 2) - spread;
      const reach = 1 - star.depth;
      const x = middle + rx * reach * Math.sin(angle);
      const y = apex + ry - ry * reach * Math.cos(angle);
      if (pointer.moved) smear(star, x + star.dx, y + star.dy, pointer, radius);
      for (const wave of waves) ripple(star, x + star.dx, y + star.dy, wave, (time - wave.start) * 620, step);
      settle(star, step);
      const px = x + star.dx, py = y + star.dy;
      const edge = Math.min(1, (spread - Math.abs(angle)) * 5);
      const floor = Math.min(1, Math.max(0, (height * 1.02 - py) / (height * .35)));
      const shown = Math.min(1, Math.max(0, reveal - (angle + spread) / (spread * 2)));
      const twinkle = still ? 1 : .78 + .22 * Math.sin(time * star.speed + star.phase);
      const alpha = star.light * edge * floor * shown * twinkle * brightnessAt(px, py, texts);
      const speed = Math.hypot(star.vx, star.vy);
      write(points, i * stride, px, py, star.size * 1.7, star.color, alpha);
      if (speed > .6 && alpha > .05) {
        const length = Math.min(9, 34 / speed);
        write(streaks, trails++ * stride, px, py, 1, star.color, alpha * .5);
        write(streaks, trails++ * stride, px - star.vx * length, py - star.vy * length, 1, star.color, 0);
      }
    }
    pointer.moved = false;
    while (waves.length && time - waves[0].start > 1.5) waves.shift();
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
    if (trails) {
      gl.uniform1f(uniforms.streak, 1);
      gl.bufferData(gl.ARRAY_BUFFER, streaks.subarray(0, trails * stride), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.LINES, 0, trails);
    }
    gl.uniform1f(uniforms.streak, 0);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, stars.length);
  }

  function tick(now) {
    frame = 0;
    const elapsed = Math.min(50, now - last || 16.7);
    last = now;
    time += elapsed / 1000;
    if (width && height && !gl.isContextLost()) draw(elapsed / 16.7);
    if (!reduced.matches) frame = requestAnimationFrame(tick);
  }
  const isActive = () => screens.some(screen => !screen.hidden);
  function start() {
    clearTimeout(stopTimer);
    if (frame) return;
    // Reading the size also restores the buffer released by stop().
    resize();
    started ||= performance.now();
    frames = 0;
    last = 0;
    frame = requestAnimationFrame(tick);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    started = 0;
    pointer.known = false;
    canvas.width = canvas.height = 1;
  }
  function update() {
    // After the saved appearance has set its own browser bar colour.
    setTimeout(() => {
      themeColor?.setAttribute('content', isActive() ? '#05070b'
        : getComputedStyle(document.documentElement).getPropertyValue('--background').trim());
    });
    if (isActive()) start();
    // The sky fades out above the library before it stops.
    else { clearTimeout(stopTimer); stopTimer = setTimeout(stop, 600); }
  }

  if (!prepare()) return;
  canvas.addEventListener('webglcontextlost', event => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { if (prepare()) resize(); });
  const observer = new MutationObserver(update);
  for (const screen of screens) observer.observe(screen, { attributes: true, attributeFilter: ['hidden'] });
  new ResizeObserver(() => { if (isActive()) { resize(); if (reduced.matches) start(); } }).observe(sky);
  reduced.addEventListener('change', () => { if (isActive()) start(); });
  const limit = value => Math.max(-42, Math.min(42, value));
  function move(x, y) {
    if (!frame || reduced.matches) return;
    if (pointer.known) {
      // Several events can arrive between two frames.
      pointer.vx = limit((pointer.moved ? pointer.vx : 0) + x - pointer.x);
      pointer.vy = limit((pointer.moved ? pointer.vy : 0) + y - pointer.y);
      pointer.moved = true;
    }
    pointer.x = x;
    pointer.y = y;
    pointer.known = true;
  }
  addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') move(event.clientX, event.clientY);
  }, { passive: true });
  document.querySelector('#auth-preview-toggle')?.addEventListener('click', event => {
    if (!frame || reduced.matches) return;
    const box = event.currentTarget.getBoundingClientRect();
    waves.push({ x: box.left + box.width / 2, y: box.top + box.height / 2, start: time });
  });
  // Touch events continue while the page scrolls; pointer events would stop.
  addEventListener('touchstart', () => { pointer.known = false; }, { passive: true });
  addEventListener('touchmove', event => move(event.touches[0].clientX, event.touches[0].clientY), { passive: true });
  update();
}

const sky = globalThis.document?.querySelector?.('#sky');
if (sky) bindStarfield(sky, [document.querySelector('#boot-screen'), document.querySelector('#auth-screen')]);
