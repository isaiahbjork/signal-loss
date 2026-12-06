// Broadcast shader for photographs. A WebGL layer over [data-signal] that shows the slides the way a weak
// UHF signal would: line jitter, an RGB split that grows with scroll speed and near the pointer, a rolling
// tear band, grain, scanlines, and a burst of static when it changes channel (slide).
// The <img> elements stay in the DOM (LCP, alt text, no-JS); the canvas fades in once the first texture is ready.
// Reduced motion, no WebGL or Save-Data: nothing runs and the first photo stays as a still.

const VERT = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}`;
const FRAG = `precision mediump float;
varying vec2 v;
uniform sampler2D a,b;uniform vec2 ra,rb,res,m;uniform float t,mixv,g,fx;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n1(float x){float i=floor(x);return mix(h(vec2(i,0.)),h(vec2(i+1.,0.)),smoothstep(0.,1.,fract(x)));}
vec2 cover(vec2 uv,vec2 r){float s=res.x/res.y,i=r.x/r.y;vec2 k=s>i?vec2(1.,i/s):vec2(s/i,1.);return (uv-.5)*k+vec2(.5,.5);}
vec3 tap(sampler2D s,vec2 r,vec2 uv,float sp){vec2 c=cover(uv,r);return vec3(texture2D(s,c+vec2(sp,0.)).r,texture2D(s,c).g,texture2D(s,c-vec2(sp,0.)).b);}
void main(){
  vec2 uv=v;
  float burst=sin(mixv*3.14159);
  float d=distance(uv*vec2(res.x/res.y,1.),m*vec2(res.x/res.y,1.));
  float near=smoothstep(.28,0.,d)*fx;
  float G=clamp(g+burst*1.2+near*.6,0.,2.);
  float row=floor(uv.y*res.y/3.);
  float band=smoothstep(.06,0.,abs(fract(uv.y*.5-t*.045)-.5));
  uv.x+=(n1(row*.37+t*9.)-.5)*.012*G+(h(vec2(row,floor(t*24.)))-.5)*.05*G*step(.86,h(vec2(floor(uv.y*28.),floor(t*7.))));
  uv.x+=band*.004*(1.+G);
  float sp=.0012+.006*G+near*.004;
  vec3 c=mix(tap(a,ra,uv,sp),tap(b,rb,uv,sp),smoothstep(.35,.65,mixv));
  float st=h(uv*res+t*61.);
  c=mix(c,vec3(st),clamp(burst*1.1-.15,0.,.85));
  c+=(st-.5)*.07;
  c*=.9+.1*sin(uv.y*res.y*3.14159/1.5);
  c+=band*.035;
  c*=1.-.35*pow(length(v-.5)*1.25,2.);
  gl_FragColor=vec4(c,1.);
}`;

export function initSignal(root) {
  const imgs = [...root.querySelectorAll('[data-signal-slide] img')];
  if (!imgs.length) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;
  if (reduce) return;
  const cv = document.createElement('canvas');
  cv.className = 'signal__gl';
  cv.setAttribute('aria-hidden', 'true');
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  if (!gl) return;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['a', 'b', 'ra', 'rb', 'res', 'm', 't', 'mixv', 'g', 'fx'].map((k) => [k, gl.getUniformLocation(pr, k)]));
  gl.uniform1i(U.a, 0); gl.uniform1i(U.b, 1);

  const tex = new Map();
  const load = (img) => new Promise((res) => {
    if (tex.has(img)) return res(tex.get(img));
    const go = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); } catch { return res(null); }
      const o = { t, r: [img.naturalWidth, img.naturalHeight] }; tex.set(img, o); res(o);
    };
    if (img.complete && img.naturalWidth) go();
    else {
      img.addEventListener('load', go, { once: true }); img.addEventListener('error', () => res(null), { once: true });
      if (img.dataset.signalSrc && !img.getAttribute('src')) img.src = img.dataset.signalSrc; else img.loading = 'eager';
    }
  });

  let cur = 0, nxt = 0, A = null, B = null, mixv = 0, switching = 0, running = false, raf = 0, last = performance.now();
  let g = 0, mx = 0.5, my = 0.5, tmx = 0.5, tmy = 0.5, fx = 0, sy = scrollY, vel = 0, visible = true;
  const slides = [...root.querySelectorAll('[data-signal-slide]')];
  const label = root.querySelector('[data-signal-ch]');
  const setActive = (i) => { slides.forEach((s, k) => s.classList.toggle('is-on', k === i)); if (label) label.textContent = slides[i].dataset.signalSlide; };

  const size = () => {
    const r = root.getBoundingClientRect(); const dpr = Math.min(devicePixelRatio || 1, 1.5);
    cv.width = Math.max(2, Math.round(r.width * dpr)); cv.height = Math.max(2, Math.round(r.height * dpr));
    gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U.res, cv.width, cv.height);
  };
  const bind = () => {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.t); gl.uniform2f(U.ra, ...A.r);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, (B || A).t); gl.uniform2f(U.rb, ...(B || A).r);
  };
  const frame = (now) => {
    raf = 0; if (!running) return;
    const dt = Math.min(64, now - last); last = now;
    vel += (Math.abs(scrollY - sy) - vel) * 0.25; sy = scrollY;
    g += (Math.min(1, vel / 60) - g) * 0.12;
    mx += (tmx - mx) * 0.08; my += (tmy - my) * 0.08;
    if (switching) { mixv = Math.min(1, mixv + dt / 900); if (mixv >= 1) { A = B; B = null; mixv = 0; switching = 0; cur = nxt; bind(); } }
    gl.uniform1f(U.t, now / 1000); gl.uniform1f(U.mixv, mixv); gl.uniform1f(U.g, g); gl.uniform1f(U.fx, fx); gl.uniform2f(U.m, mx, my);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    raf = requestAnimationFrame(frame);
  };
  const play = () => { if (running || !visible || document.hidden) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); };
  const stop = () => { running = false; cancelAnimationFrame(raf); raf = 0; };
  const go = async (i) => {
    if (switching || i === cur) return;
    const o = await load(imgs[i]); if (!o) return;
    B = o; nxt = i; switching = 1; mixv = 0; bind(); setActive(i);
  };
  const auto = () => setInterval(() => { if (running && slides.length > 1) go((cur + 1) % slides.length); }, 6500);

  (async () => {
    A = await load(imgs[0]); if (!A) return;
    root.appendChild(cv); size(); bind(); setActive(0);
    new ResizeObserver(size).observe(root);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? play() : stop(); }).observe(root);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : play()));
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      root.addEventListener('pointermove', (e) => { const r = root.getBoundingClientRect(); tmx = (e.clientX - r.left) / r.width; tmy = (e.clientY - r.top) / r.height; fx = 1; });
      root.addEventListener('pointerleave', () => { fx = 0; });
    }
    root.querySelectorAll('[data-signal-go]').forEach((b) => b.addEventListener('click', () => go(+b.dataset.signalGo)));
    play();
    requestAnimationFrame(() => root.classList.add('is-gl'));
    imgs.slice(1).forEach((im) => load(im));
    auto();
  })();
}

// Photos "tune in" once, the first time they scroll into view: a short burst of static and a stepped RGB split.
export function initTune() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { document.documentElement.classList.add('no-tune'); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-tuned'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  document.querySelectorAll('[data-tune]').forEach((el) => io.observe(el));
}
