// Perspective table and accessories, rendered only on a change to the public board.
// The cabinet and raised rim are drawn from the Blender vertices. The daylight and
// engraved details share the Cycles light map for the same camera.
import { turnPawn, ivory, cinnabar } from './model.js';
import { common, pieceVert, createProgram, object } from './mesh.js';
import { fabric, geometry } from '../art/knight-data.js';
import { cases } from '../art/cabinet.js';
import { finish } from './finish.js';
const deskVert =
  common +
  `
layout(location=0) in vec3 xyz;
layout(location=1) in vec3 direction;
layout(location=2) in float medium;
out vec4 plane;
out vec3 local;
void main(){
 vec3 p=xyz/2500.;p.x*=gate.z;
 local=p;
 plane=vec4(direction,medium);
 gl_Position=camera(p);
}`;
const deskFrag = `#version 300 es
precision highp float;
in vec4 plane;
in vec3 local;
uniform sampler2D photographic;
uniform vec2 dimensions;
uniform vec3 sweep;
out vec4 result;
void main(){
 vec2 uv=gl_FragCoord.xy/dimensions;uv.y=1.-uv.y;
 vec3 base=texture(photographic,uv).rgb;
 float flash=0.;
 if(abs(plane.w-2.)<.5){
  float across=local.x+.32*local.y-sweep.x;
  flash=exp(-across*across*3.)*sweep.y*(.2+.8*max(dot(plane.xyz,vec3(-.4,.62,.67)),0.));
 }
 result=vec4(base+vec3(.17,.13,.069)*flash,1.);
}`;
const shadowVert =
  common +
  `
layout(location=0) in vec2 corner;
uniform vec4 footprint;
out vec2 dx;
void main(){
 dx=corner*2.45;
 vec3 p=vec3(footprint.xy+dx*footprint.z, .013);
 gl_Position=camera(p);
}`;
const shadowFrag = `#version 300 es
precision highp float;
in vec2 dx;
uniform vec4 footprint;
out vec4 result;
void main(){
 float u=length(dx);
 float v=length((dx-vec2(.48,-.18))*vec2(.75,1.08));
 float ink=(1.-smoothstep(.69,1.12,u))*.65+.42*exp(-v*v*1.1)+.46*exp(-u*u*.90);
 result=vec4(.026,.053,.036,clamp(ink*footprint.w,0.,.84));
}`;
const decode = async (data) => {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
};
async function decodedImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
function paintTexture(gl, levels) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}
const headingOf = (p, eye, cos) => Math.atan2(-p.x, eye * cos + p.y) + (p.hero ? 0.115 : 0);
const pieceScale = (p) => p.r / (p.hero ? 2.015 : 0.51);
const tableHeight = 0.014,
  liftScale = 0.55,
  fullLift = 0.68;
function prepare(gl) {
  const cabinet = createProgram(gl, deskVert, deskFrag),
    root = createProgram(gl, shadowVert, shadowFrag),
    piece = createProgram(gl, pieceVert, finish);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Int8Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.BYTE, false, 2, 0);
  gl.enableVertexAttribArray(0);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.clearColor(0, 0, 0, 0);
  const atlas = paintTexture(gl, 5);
  gl.texStorage2D(gl.TEXTURE_2D, 5, gl.SRGB8_ALPHA8, 1024, 824);
  const daylight = paintTexture(gl, 6);
  const pawn = object(gl, turnPawn());
  let knight,
    body,
    state,
    disposed = false,
    pending = null,
    revision = 0;
  const ready = Promise.all([
    decode(geometry),
    Promise.all(fabric.map(async ([x, y, w, h, u]) => [x, y, await decodedImage(u)])),
  ]).then(([data, labels]) => {
    if (disposed) return;
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    for (const [x, y, img] of labels)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    knight = object(gl, data);
  });
  async function layout(name) {
    // A quick rotate can finish decoding an earlier camera after the current one.
    // Only the newest request can write the texture or replace the depth mesh.
    const version = ++revision;
    if (state === name) {
      pending = null;
      return;
    }
    if (pending?.name !== name) {
      pending = {
        name,
        data: Promise.all([
          decodedImage(globalThis.AVALON_ASSETS[name + '.webp']),
          decode(cases[name].mesh),
          ready,
        ]),
      };
    }
    const [map, bytes] = await pending.data;
    if (disposed || version !== revision) return;
    pending = null;
    gl.bindTexture(gl.TEXTURE_2D, daylight);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, map);
    gl.generateMipmap(gl.TEXTURE_2D);
    body?.remove();
    body = object(gl, bytes, true);
    state = name;
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Table texture');
  }
  // Invert the same camera as pieceVert at the lower edge of the plaque above.
  // Each vertex supplies an upper bound on vertical travel. This runs once per
  // selection, never in the frame loop, and needs no GPU readback.
  function allowedLift(p, edge) {
    const { center, focal, ratio, eye, cos, sin } = cases[state];
    const t = (center - edge) / (focal * ratio);
    const slope = (t * cos - sin) / (cos + t * sin);
    const yaw = headingOf(p, eye, cos);
    const dx = slope * Math.sin(yaw),
      dy = slope * Math.cos(yaw);
    const xyz = (p.hero ? knight : pawn).vertices;
    let limit = Infinity;
    for (let i = 0; i < xyz.length; i += 8) {
      limit = Math.min(limit, dx * xyz[i] + dy * xyz[i + 1] - xyz[i + 2]);
    }
    const room =
      (t * eye) / (cos + t * sin) + slope * p.y - tableHeight + pieceScale(p) * (limit / 7000 - 2.448);
    return Math.max(0, Math.min(fullLift, room / (p.r * liftScale)));
  }
  function draw(r, places, glint, amount) {
    if (disposed || !state) return;
    const cfg = cases[state],
      { sin, cos, eye, center, focal, ratio } = cfg;
    const use = (o) => {
      gl.useProgram(o.p);
      gl.uniform4f(o.u.gate, cos, sin, r / ratio, 0);
      gl.uniform4f(o.u.lens, eye, (2 * focal * ratio) / r, 2 * focal * ratio, center);
    };
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    use(cabinet);
    gl.bindTexture(gl.TEXTURE_2D, daylight);
    gl.uniform2f(cabinet.u.dimensions, gl.canvas.width, gl.canvas.height);
    gl.uniform3f(cabinet.u.sweep, glint, amount, 0);
    body.draw();
    use(root);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(vao);
    for (const p of places) {
      gl.uniform4f(root.u.footprint, p.x, p.y, p.r, 1 - 0.37 * p.up);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    use(piece);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    for (const p of places) {
      const heading = headingOf(p, eye, cos);
      gl.uniform4f(piece.u.move, p.x, p.y, pieceScale(p), tableHeight + p.r * p.up * liftScale);
      gl.uniform2f(piece.u.angle, Math.cos(heading), Math.sin(heading));
      if (p.hero) gl.uniform3f(piece.u.coat, 0.823, 0.68, 0.483);
      else gl.uniform3fv(piece.u.coat, p.selected ? cinnabar : ivory);
      (p.hero ? knight : pawn).draw();
    }
  }
  function dispose() {
    disposed = true;
    knight?.remove();
    body?.remove();
    pawn.remove();
    for (const x of [piece, root, cabinet]) gl.deleteProgram(x.p);
    gl.deleteTexture(daylight);
    gl.deleteTexture(atlas);
    gl.deleteBuffer(corners);
    gl.deleteVertexArray(vao);
  }
  return { layout, draw, allowedLift, dispose };
}

// Public DOM controls define the seat centres. Intersect each camera ray with z=0 to
// obtain the 3D footprint. The readout remains upright and independent of the lens.
function anchors(page, cfg, box) {
  if (page.classList.contains('phase-over')) return [];
  const { center, focal, ratio, eye, sin, cos } = cfg;
  const f = focal * ratio,
    aspect = box.width / box.height;
  return Array.from(page.querySelectorAll('.markbase'), (el) => {
    const b = el.getBoundingClientRect(),
      seat = el.parentElement;
    const u = (b.left + b.width * 0.5 - box.left) / box.width - 0.5;
    const t = (center - (b.top + b.height * 0.5 - box.top) / box.height) / f;
    const y = (t * eye) / (sin - t * cos),
      d = (eye + cos * y) / f;
    return {
      x: u * aspect * d,
      y,
      r: (b.width * 0.5 * d) / box.height,
      up: 0,
      hero: seat.classList.contains('leader'),
      selected: seat.classList.contains('chosen'),
    };
  });
}
function liftEdge(page, index, box) {
  const base = page.querySelectorAll('.markbase')[index].getBoundingClientRect();
  const reach = base.width * 0.18;
  let edge = box.top;
  // A seat ends at the resting plaque edge. Do not measure the plaque itself:
  // it may still be returning from its two-pixel hover offset.
  for (const seat of page.querySelectorAll('.place')) {
    const b = seat.getBoundingClientRect();
    if (b.bottom > base.top + base.height * 0.5 || b.right < base.left - reach || b.left > base.right + reach)
      continue;
    edge = Math.max(edge, b.bottom);
  }
  return (edge - box.top + 2.5) / box.height;
}
export function showSurface(stage, prefs) {
  let page = null,
    slot,
    canvas,
    gl,
    painter,
    observer,
    disposed = false;
  let request = 0,
    timer = 0,
    generation = 0,
    key = '',
    prior = [],
    profile = '',
    lean = false;
  const clear = () => {
    generation++;
    clearTimeout(timer);
    cancelAnimationFrame(request);
    observer?.disconnect();
    painter?.dispose();
    painter = null;
    prior = [];
    key = '';
    profile = '';
    if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
    canvas?.remove();
    slot?.classList.remove('ready');
    canvas = null;
    slot = null;
    page = null;
  };
  function fail(e) {
    if (!slot) return;
    console.warn('牌桌使用预渲染画面', String(e).slice(0, 130));
    cancelAnimationFrame(request);
    slot.classList.remove('ready');
    painter?.dispose();
    painter = null;
  }
  async function refresh(resize = false) {
    if (disposed || !page?.isConnected || !painter || document.hidden) return;
    const box = page.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const aspect = box.width / box.height;
    const chosen = getComputedStyle(page).getPropertyValue('--format').trim();
    const cfg = cases[chosen];
    if (!cfg) return;
    const places = anchors(page, cfg, box),
      list = places.map((p) => [+p.x.toFixed(4), +p.y.toFixed(4), +p.r.toFixed(4), p.hero, p.selected]);
    const small = lean || prefs.quality === 'low';
    const signature = JSON.stringify([
      chosen,
      box.width,
      box.height,
      globalThis.devicePixelRatio,
      prefs.quality,
      prefs.reduce,
      list,
    ]);
    if (!resize && signature === key) return;
    const switched = profile !== chosen;
    if (switched) {
      slot.classList.remove('ready');
      profile = chosen;
    }
    key = signature;
    const tick = ++generation;
    cancelAnimationFrame(request);
    try {
      await painter.layout(chosen);
      if (tick !== generation || !page?.isConnected || !painter) return;
      const limit = small ? 1260 : prefs.quality === 'high' ? 2700 : 2180;
      const dpr = Math.min(
        limit / Math.max(box.width, box.height),
        small ? 1.15 : Math.max(1.31, Math.min(globalThis.devicePixelRatio || 1, 2))
      );
      const w = Math.round(box.width * dpr),
        h = Math.round(box.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const lift = places.findIndex((p, i) => p.selected && !prior[i]?.selected);
      const previous = prior.findIndex((p) => p.hero),
        next = places.findIndex((p) => p.hero);
      const fly = previous !== next && previous >= 0 && next >= 0;
      const canMove =
        !small &&
        !prefs.reduce &&
        !resize &&
        !switched &&
        prior.length === places.length &&
        (lift >= 0 || fly) &&
        !stage.parentElement.querySelector('dialog[open]');
      const travel = canMove && lift >= 0 ? painter.allowedLift(places[lift], liftEdge(page, lift, box)) : 0;
      const animate = canMove && (fly || travel > 0);
      const draw = (now, start) => {
        if (disposed || tick !== generation || !painter) return;
        const t = animate ? Math.max(0, Math.min(1, (now - start) / (fly ? 470 : 314))) : 1.0;
        const rise = 4 * t * (1 - t);
        const current = places.map((p, i) => {
          if (fly && i === next && t < 1) {
            const a = places[previous],
              s = t * t * (3 - 2 * t);
            return {
              ...p,
              x: a.x * (1 - s) + p.x * s,
              y: a.y * (1 - s) + p.y * s,
              r: a.r * (1 - s) + p.r * s,
              up: rise * 2.45,
            };
          }
          return i === lift && t < 1 ? { ...p, up: rise * travel } : p;
        });
        try {
          painter.draw(aspect, current, ((t * 2 - 1) * cfg.bounds[0] * aspect) / cfg.ratio, fly ? rise : 0);
          if (t < 1) request = requestAnimationFrame((u) => draw(u, start));
        } catch (err) {
          fail(err);
        }
      };
      const start = performance.now();
      draw(start, start);
      if (painter) slot.classList.add('ready');
      prior = places;
    } catch (err) {
      if (generation === tick) fail(err);
    }
  }

  function changing() {
    clearTimeout(timer);
    timer = setTimeout(() => refresh(false), 42);
  }
  function visibility() {
    if (document.hidden) {
      generation++;
      cancelAnimationFrame(request);
      return;
    }
    refresh(true);
  }
  document.addEventListener('visibilitychange', visibility);
  function mount() {
    const scene = stage.querySelector('.council');
    if (page !== scene) {
      clear();
      page = scene;
      if (!scene || !globalThis.DecompressionStream) return;
      slot = page.querySelector('.model-slot');
      canvas = document.createElement('canvas');
      slot.appendChild(canvas);
      try {
        gl = canvas.getContext('webgl2', {
          alpha: true,
          antialias: true,
          depth: true,
          premultipliedAlpha: true,
          stencil: false,
          preserveDrawingBuffer: false,
          powerPreference: 'default',
        });
        if (!gl) return;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        lean = ext && /swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
        const n = canvas;
        canvas.addEventListener('webglcontextlost', (e) => {
          if (canvas !== n) return;
          e.preventDefault();
          generation++;
          slot.classList.remove('ready');
          cancelAnimationFrame(request);
          painter?.dispose();
          painter = null;
          key = '';
          prior = [];
          profile = '';
        });
        canvas.addEventListener('webglcontextrestored', () => {
          if (canvas !== n || !gl) return;
          try {
            painter = prepare(gl);
            refresh(true);
          } catch (e) {
            fail(e);
          }
        });
        painter = prepare(gl);
        observer = new ResizeObserver(changing);
        observer.observe(page);
      } catch (e) {
        fail(e);
      }
    }
    if (page && painter) refresh(false);
  }
  return {
    mount,
    dispose() {
      disposed = true;
      clear();
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}
