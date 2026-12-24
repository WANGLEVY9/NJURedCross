// Lazy, single-draw-call WebGL 2 sculpture. No render loop when the view is stationary.
const vert = `#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 material;
layout(location=3) in vec4 pigment;
uniform vec3 pose;
out vec3 n;
out vec3 viewPoint;
out float shade;
flat out float metallic;
flat out float rough;
flat out int printed;
out vec3 albedo;
mat2 turn(float x){float c=cos(x),s=sin(x);return mat2(c,s,-s,c);}
vec3 camera(vec3 p){
 p.xy=turn(pose.x)*p.xy;
 p.yz=turn(-pose.y)*p.yz;
 return vec3(p.x,p.z,-p.y);
}
void main(){
 vec3 p=camera(point/7000.+vec3(0.,0.,.136));
 n=camera(normal);
 viewPoint=p;
 shade=material.x/255.;
 metallic=material.y/255.;
 printed=int(material.z)>>7;
 rough=float(int(material.z)&127)/127.;
 if(printed==1){
   albedo=vec3((pigment.xz+256.*pigment.yw)/65535.,0.);
 }else{
   albedo=pow(pigment.rgb/255.,vec3(2.2));
 }
 float eye=16.7;
 float w=1.-p.z/eye;
 gl_Position=vec4(p.xy*pose.z,-p.z*.102,w);
}`;
const frag = `#version 300 es
precision highp float;
in vec3 n;
in vec3 viewPoint;
in float shade;
flat in float metallic;
flat in float rough;
flat in int printed;
in vec3 albedo;
uniform sampler2D paint;
out vec4 color;
const float PI=3.14159265;
vec3 highlight(vec3 N, vec3 L, vec3 V, vec3 C, vec3 spec, vec3 body, float a) {
 float nl=max(dot(N,L),0.);float nv=max(dot(N,V),.008);
 vec3 H=normalize(L+V);
 float nh=clamp(dot(N,H),0.,1.);
 float k=a*.54;
 float g=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);
 float a2=a*a;
 float D=a2/(PI*pow(nh*nh*(a2-1.)+1.,2.)+.00001);
 vec3 F=spec+(1.-spec)*pow(1.-max(dot(V,H),0.),5.);
 return C*nl*(body/PI+D*g*F/max(4.*nv*nl,.012));
}
// Window and bounce cards, in camera space. One texture sheet holds the original face, bow and insignia.
vec3 env(vec3 r,float rough){
 float a=rough*rough;
 vec3 envColor=mix(vec3(.038,.043,.047),vec3(.58,.71,.88),smoothstep(-.14,.96,r.y));
 envColor*=mix(.4,1.,smoothstep(-.52,.33,r.z));
 envColor+=vec3(.36,.24,.11)*max(-r.y,0.);
 // Soft reflections of the high side window, velvet rail, and warmer rear edge.
 float key=1.-smoothstep(.08,.24+1.3*a,abs(r.x+.58));
 key*=smoothstep(-.2,.44,r.z)*smoothstep(-.77,-.32,r.y);
 float fill=1.-smoothstep(.022,.23+1.1*a,abs(r.x-.74));
 fill*=smoothstep(-.1,.52,r.z)*smoothstep(-.46,-.05,r.y);
 envColor+=vec3(3.85,3.36,2.73)*key+vec3(1.42,1.66,1.96)*fill;
 envColor+=vec3(3.7,2.66,1.25)*smoothstep(.47,.82,-r.x)*smoothstep(.13,.65,-r.z);
 envColor+=vec3(1.3,.91,.6)*smoothstep(.62,.91,r.x)*smoothstep(.13,.38,-r.z);
 envColor+=vec3(3.2,3.06,2.94)*(1.-smoothstep(.038,.19+a,abs(r.y-.81)))*max(0.,r.z);
 return envColor;
}
void main(){
 vec3 N=normalize(n);
 vec3 V=normalize(vec3(0.,0.,16.7)-viewPoint);
 if(dot(N,V)<0.) N=-N;
 vec3 m=printed==1?texture(paint,albedo.xy).rgb:albedo;
 float mt=metallic;
 if(mt<.11 && m.r>.54 && m.g>.27 && m.b<.42){
   m=mix(m,vec3(1.,.65,.20),.16);
   m.b+=.022;
 }
 vec3 spec=mix(vec3(.044),m.rgb,mt);
 vec3 body=m.rgb*(1.-mt);
 float a=rough;float nv=clamp(dot(N,V),0.,1.);
 vec3 f=spec+(1.-spec)*pow(1.-nv,5.);
 vec3 c=body*(vec3(.221,.209,.185)+.08*N.y)+env(reflect(-V,N),a)*f*.69;
 c+=highlight(N,normalize(vec3(-.65,.69,.61)),V,vec3(3.42,2.87,2.48),spec,body,a*.84);
 c+=highlight(N,normalize(vec3(.64,.71,-.62)),V,vec3(3.44,2.64,1.92),spec,body,a*.85);
 c+=highlight(N,normalize(vec3(-.56,.58,-.79)),V,vec3(1.95,2.35,2.76),spec,body,a*.84);
 c+=highlight(N,normalize(vec3(.48,.14,.79)),V,vec3(.81,.90,1.11),spec,body,a);
 c*=shade*(.71+.29*shade);
 c=mix(c,c*c/(c+.07),.60*mt);
 c=clamp((c*(2.04*c+.15))/(c*(2.04*c+.79)+.225),0.,1.);
 color=vec4(pow(c,vec3(.454545)),1.);
}
`;

export async function sculpture(canvas, reduced, setFallback, quality = 'auto') {
  let gl;
  if (!globalThis.DecompressionStream || !canvas.isConnected) {
    setFallback();
    return;
  }
  try {
    const { fabric, geometry } = await import('../art/knight-data.js');
    const compressed = Uint8Array.from(atob(geometry), (c) => c.charCodeAt(0));
    const input = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const [bytes, decals] = await Promise.all([
      new Response(input).arrayBuffer(),
      Promise.all(
        fabric.map(async ([x, y, w, h, url]) => {
          const image = new Image();
          image.src = url;
          await image.decode();
          if (image.naturalWidth !== w || image.naturalHeight !== h) throw new Error('Print dimensions');
          return { x, y, image };
        })
      ),
    ]);
    if (!canvas.isConnected) return;
    const options = { alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: true };
    gl = canvas.getContext('webgl2', {
      ...options,
      antialias: quality !== 'low',
      failIfMajorPerformanceCaveat: true,
    });
    let lean = !gl || quality === 'low';
    if (!gl) gl = canvas.getContext('webgl2', { ...options, antialias: false });
    if (!gl) throw new Error('WebGL unavailable');
    // Some browser backends accept the hardware hint even when running a CPU rasterizer.
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (
      info &&
      /swiftshader|llvmpipe|software|warp\b|microsoft basic render/i.test(
        gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      )
    )
      lean = true;
    const panel = canvas.closest('dialog');
    if (lean) panel?.classList.add('light-view');
    const program = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program, sh);
      gl.deleteShader(sh);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const [count, length] = new Uint32Array(bytes, 0, 2);
    const vb = gl.createBuffer(),
      ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bytes, 8, count * 16), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(bytes, 8 + count * 16, length), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, 0);
    gl.vertexAttribPointer(1, 3, gl.BYTE, true, 16, 6);
    gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, false, 16, 9);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, 16, 12);
    for (let i = 0; i < 4; ++i) gl.enableVertexAttribArray(i);
    const pose = gl.getUniformLocation(program, 'pose');
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texStorage2D(gl.TEXTURE_2D, 5, gl.SRGB8_ALPHA8, 1024, 824);
    for (const { x, y, image } of decals)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(gl.getUniformLocation(program, 'paint'), 0);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Texture upload');
    gl.enable(gl.DEPTH_TEST);
    // Render at interaction resolution while dragging, then supersample one
    // still frame. Zoom uses the camera, never a 2D scale on a rendered bitmap.
    const detail = lean ? 1.55 : quality === 'high' ? 2.25 : 1.85;
    let resolution = 0,
      rest,
      disposed = false,
      previous = 0;
    const points = new Map();
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    let yaw = 0.023,
      pitch = -0.244,
      zoom = 0.332,
      raf = 0,
      speed = 0;
    gl.clearColor(0, 0, 0, 0);
    function draw(factor, interacting = false) {
      if (disposed || !canvas.isConnected || document.hidden || gl.isContextLost()) return;
      const limit = interacting ? (lean ? 296 : quality === 'high' ? 690 : 504) : 1160;
      const px = clamp(Math.round(canvas.clientWidth * factor), interacting ? 224 : 320, limit);
      if (px !== resolution) {
        resolution = canvas.width = canvas.height = px;
        gl.viewport(0, 0, px, px);
      }
      gl.uniform3f(pose, yaw, pitch, zoom);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, length, gl.UNSIGNED_SHORT, 0);
    }
    // Limit outstanding CPU rasterisation work. Motion always uses the most recent pose.
    const pending = [];
    function relief() {
      while (pending.length && gl.clientWaitSync(pending[0], 0, 0) !== gl.TIMEOUT_EXPIRED)
        gl.deleteSync(pending.shift());
      return pending.length >= 2;
    }
    function settle() {
      if (disposed || points.size || raf) return;
      draw(detail);
    }
    function paint(t) {
      raf = 0;
      if (disposed || !canvas.isConnected || document.hidden || gl.isContextLost()) return;
      if (lean && relief()) {
        raf = requestAnimationFrame(paint);
        return;
      }
      const dt = clamp((t - previous) * 0.001, 0.002, 0.052);
      previous = t;
      if (!points.size && Math.abs(speed) > 0.05 && !reduced) {
        yaw += speed * dt;
        speed *= Math.exp(-6.6 * dt);
        raf = requestAnimationFrame(paint);
      }
      draw(quality === 'low' ? 0.78 : quality === 'high' ? 1.18 : 1, true);
      if (lean) {
        const marker = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (marker) {
          pending.push(marker);
          gl.flush();
        }
      }
      clearTimeout(rest);
      if (!raf && !points.size) rest = setTimeout(settle, 128);
    }
    const schedule = () => {
      if (!raf && !disposed) raf = requestAnimationFrame(paint);
    };
    const key = (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', '+', '-', '='].includes(e.key)) {
        e.preventDefault();
        speed = 0;
        if (e.key === 'ArrowLeft') yaw -= 0.19;
        if (e.key === 'ArrowRight') yaw += 0.19;
        if (e.key === 'ArrowUp') pitch += 0.12;
        if (e.key === 'ArrowDown') pitch -= 0.12;
        if (e.key === 'Home') {
          yaw = 0.023;
          pitch = -0.244;
          zoom = 0.332;
        }
        if (e.key === '+' || e.key === '=') zoom += 0.04;
        if (e.key === '-') zoom -= 0.04;
        pitch = clamp(pitch, -1.15, 0.49);
        zoom = clamp(zoom, 0.23, 0.6);
        schedule();
      }
    };
    const reset = () => key({ key: 'Home', preventDefault() {} });
    const distance = () => {
      const [a, b] = points.values();
      return Math.max(5, Math.hypot(a.x - b.x, a.y - b.y));
    };
    const where = (e) => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    canvas.onkeydown = key;
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || points.size >= 2) return;
      speed = 0;
      points.set(e.pointerId, where(e));
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!points.has(e.pointerId)) return;
      if (points.size === 2) {
        const dist = distance();
        points.set(e.pointerId, where(e));
        zoom = clamp((zoom * distance()) / dist, 0.23, 0.6);
        speed = 0;
      } else {
        const prev = points.get(e.pointerId),
          now = where(e);
        const d = ((now.x - prev.x) * 5) / canvas.clientWidth;
        speed = clamp(0.5 * speed + (500 * d) / Math.max(8, now.t - prev.t), -5.5, 5.5);
        yaw += d;
        pitch = clamp(pitch + ((now.y - prev.y) * 2.8) / canvas.clientWidth, -1.15, 0.49);
        points.set(e.pointerId, now);
      }
      schedule();
    };
    canvas.onpointerup =
      canvas.onpointercancel =
      canvas.onlostpointercapture =
        (e) => {
          const last = points.get(e.pointerId);
          if (!last) return;
          if (e.timeStamp - last.t > 86 || e.type !== 'pointerup') speed = 0;
          points.delete(e.pointerId);
          schedule();
        };
    canvas.onwheel = (e) => {
      e.preventDefault();
      zoom = clamp(zoom - e.deltaY * 0.00035, 0.23, 0.6);
      schedule();
    };
    canvas.addEventListener('webglcontextlost', setFallback, { once: true });
    canvas.ondblclick = reset;
    const control = canvas.closest('.sheet').querySelector('.sculpture-tools');
    control.onclick = (e) => {
      const cmd = e.target.closest('[data-model]')?.dataset.model;
      if (cmd) key({ key: cmd, preventDefault() {} });
    };
    const resize = new ResizeObserver(() => {
      if (!points.size && !raf && clamp(Math.round(canvas.clientWidth * detail), 320, 1160) !== resolution)
        settle();
    });
    resize.observe(canvas);
    document.addEventListener('visibilitychange', settle);
    draw(detail);
    canvas.parentNode.classList.add('loaded');
    return () => {
      disposed = true;
      panel?.classList.remove('light-view');
      resize.disconnect();
      clearTimeout(rest);
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', settle);
      canvas.removeEventListener('webglcontextlost', setFallback);
      pending.forEach((f) => gl.deleteSync(f));
      pending.length = 0;
      gl.deleteTexture(tex);
      gl.deleteProgram(program);
      gl.deleteBuffer(vb);
      gl.deleteBuffer(ib);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  } catch (err) {
    canvas.closest('dialog')?.classList.remove('light-view');
    if (canvas.isConnected) {
      setFallback();
      console.warn('三维棋子切换到静态画面。', err.message);
    }
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
