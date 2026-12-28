// The 3D stage every reconstruction shares: camera, light, sky, ground, fire, smoke, people, labels.
// A scene is `export default st => { …build…; return t => { …move things to second t… } }`. Everything is a function of t.
import * as THREE from 'three';
import { makePost } from '/core/three/post.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { THREE };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), lerp = (a, b, k) => a + (b - a) * k, clamp = x => Math.max(0, Math.min(1, x));
export const ease = (t, a, d) => { const x = clamp((t - a) / d); return x * x * x * (x * (6 * x - 15) + 10); };
export const lin = (t, a, d) => clamp((t - a) / d);
export const rng = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
export const PALE = '#ece6d8', AMBER = '#ffa257', DIM = '#a9adb2', BLUE = '#a9cbe6';
export const NOISE = `float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n1(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n1(p);p=p*2.03+17.;a*=.5;}return s;}`;
export const mat = (color, roughness = .6, metalness = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
export const glow = (color, k = 1, o = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), ...o });

// one broken pixel (NaN or infinity) on a thin shiny edge becomes a black square once the glow spreads it: take a neighbour's colour instead.
// Checked by its bits, because graphics drivers may optimise isnan() away.
const noBadPixels = post => { const m = post.dof.coc.material, a = 'vec3 col = texture2D(tColor, vUv).rgb;'; if (!m.fragmentShader.includes(a)) throw new Error('post.js changed: the bad-pixel guard no longer fits');
  m.fragmentShader = m.fragmentShader.replace('void main(){', `bool bad(vec3 c){ return any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u))); }
    void main(){`).replace(a, `${a} if (bad(col)) { vec2 px = 1. / vec2(textureSize(tColor, 0)); vec3 s = vec3(0.); float n = 0.;
      for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec3 q = texture2D(tColor, vUv + vec2(x, y) * px).rgb; if (!bad(q)) { s += q; n += 1.; } } col = s / max(n, 1.); }`); m.needsUpdate = true; };

// The page's own size decides the format. In a 9:16 Short (st.short) the centre of the shot sits at y 700, clear of the
// captions below it; st.tall = { back, fov } moves every camera back and widens it; a label's `short: {…}` replaces its settings.
const qs = new URLSearchParams(location.search), TEST = Object.fromEntries(['ao', 'sky', 'blur'].map(k => [k, qs.get(k) !== '0']));
// 11 motion blur: the shutter stays open for half a frame; N moments are averaged as light, before tone mapping. Each is shifted by part of a pixel, which also smooths edges.
const makeShutter = (R, post, W, H, N) => { const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType }), out = post.composer.passes.at(-1); post.composer.removePass(out); post.composer.renderToScreen = false; out.renderToScreen = true;
  const add = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { a: { value: null }, k: { value: 1 / N } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D a; uniform float k; void main(){ gl_FragColor=vec4(texture2D(a,u).rgb*k,1.); }', depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  return { shoot(draw) { const auto = R.autoClear; for (let i = 0; i < N; i++) { draw(i); post.composer.render(); add.material.uniforms.a.value = post.composer.readBuffer.texture; R.autoClear = false; R.setRenderTarget(rt); if (!i) { R.setClearColor(0, 0); R.clear(); } add.render(R); R.autoClear = auto; } R.setRenderTarget(null); out.render(R, null, rt); } }; };
export function makeStage(words, allowed) {
  const W = innerWidth, H = innerHeight, short = H > W;
  const R = new THREE.WebGLRenderer({ canvas: document.getElementById('c') }); R.setSize(W, H, false); R.toneMapping = THREE.ACESFilmicToneMapping;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, W / H, .5, 3000), time = { value: 0 }, st = { S, cam, R, time, dur: words.dur, exposure: 1.05, short, tall: { back: 1.25, fov: 1.5 } }; if (short) cam.setViewOffset(W, H, 0, 260, W, H);
  S.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), .04).texture; S.environmentIntensity = .25;
  let post; st.post = (o = {}) => { post = makePost(R, S, cam, W, H, { ssaa: 1, ao: TEST.ao, aoRadius: .16, aoScale: 1.3, aoAmt: .7, ...o }); noBadPixels(post); post.bloom.strength = .32; post.bloom.radius = .65; post.bloom.threshold = .95; post.vig.uniforms.amt.value = .5; return post; };

  // when a word is spoken, in seconds of this beat; n = which time it is said
  st.W = (word, n = 1) => { const c = s => s.toLowerCase().replace(/[^a-z0-9-]/g, ''), hit = words.words.filter(w => c(w.w) === c(word))[n - 1]; if (!hit) throw new Error(`"${word}" is not spoken in this beat`); return hit.a; };
  st.add = (...o) => (o.forEach(x => S.add(x)), o[0]);
  st.mesh = (g, m, x = 0, y = 0, z = 0, parent = S) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = !(m.isMeshBasicMaterial || m.transparent); parent.add(o); return o; };
  st.box = (w, h, d, m, x, y, z, p) => st.mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, p);
  // real surfaces and objects from the episode's recon/lib (recorded in its IMAGES.md). Both return at once; the page waits for the files.
  st.loading = [];
  const img = (f, srgb) => { const x = new THREE.Texture(); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; st.loading.push(new THREE.ImageLoader().loadAsync(f).then(i => { x.image = i; x.needsUpdate = true; })); return x; };
  st.surface = (name, o = {}) => new THREE.MeshStandardMaterial({ map: img(`lib/${name}/diff.jpg`, true), normalMap: img(`lib/${name}/nor.jpg`), roughnessMap: img(`lib/${name}/rough.jpg`), roughness: 1, ...o });
  // lay a texture on a mesh in metres (m = how wide one picture is), along each face's own direction, so it never stretches
  st.tile = (o, m = 1) => { const g = o.geometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const k = i - i % 3, a = [0, 1, 2].map(c => [n.getX, n.getY, n.getZ][c].call(n, k) ** 2), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (a[1] >= a[0] && a[1] >= a[2]) uv.setXY(i, x / m, -z / m); else if (a[0] > a[2]) uv.setXY(i, z / m, y / m); else uv.setXY(i, x / m, y / m); } return o; };
  st.model = (name, x = 0, y = 0, z = 0, turn = 0, size = 1, parent = S) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = turn; g.scale.setScalar(size); parent.add(g); st.loading.push(new GLTFLoader().loadAsync(`lib/${name}/model.gltf`).then(m => { m.scene.traverse(q => { if (q.isMesh) q.castShadow = q.receiveShadow = true; }); g.add(m.scene); g.onload?.(m.scene); })); return g; };
  st.sun = (x, y, z, k = 3, color = 0xcfe2ff, size = 60, shadow = true) => { const l = new THREE.DirectionalLight(color, k); l.position.set(x, y, z); if (shadow) { l.castShadow = true; l.shadow.mapSize.set(4096, 4096); Object.assign(l.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 900 }); l.shadow.bias = -.0004; l.shadow.normalBias = .05; } S.add(l, l.target); return l; };
  st.skyLight = (dome, { moon = V(1, 1, 1), glow: g = [3.6, 4.1, 4.8], ground = [.055, .07, .095], k = 1 } = {}) => { if (!TEST.sky) return; const E = new THREE.Scene(), d = new THREE.Mesh(dome.geometry, dome.material); E.add(d);
    const f = new THREE.Mesh(new THREE.CircleGeometry(1400, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(...ground), side: 2 })); f.rotation.x = -Math.PI / 2; f.position.y = -30; E.add(f);
    const m = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(...g) })); m.position.copy(moon.clone().normalize().multiplyScalar(1000)); E.add(m);
    S.environment = new THREE.PMREMGenerator(R).fromScene(E, .02, 1, 3000).texture; S.environmentIntensity = k; };
  st.fill = (up = 0x6f8fb6, down = 0x2c3a4c, k = 1) => st.add(new THREE.HemisphereLight(up, down, k));
  st.lamp = (x, y, z, k, color = 0xffa257, reach = 30) => { const l = new THREE.PointLight(color, k, reach, 1.7); l.position.set(x, y, z); S.add(l); return l; };

  // sky: floor 'cloud' = seen from above the clouds; otherwise a dusk sky with cloud overhead
  st.sky = ({ floor = '', top = [.012, .02, .034], hor = [.05, .085, .13], cloud = [.085, .12, .165] } = {}) => { const v = a => `vec3(${a.map(x => x.toFixed(4)).join(',')})`;
    const m = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 32), new THREE.ShaderMaterial({ side: 1, depthWrite: false, fog: false, uniforms: { time }, vertexShader: `varying vec3 w; void main(){ w=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 w; uniform float time; ${NOISE} void main(){ vec3 d=normalize(w), c=mix(${v(top)},${v(hor)},smoothstep(.5,-.05,d.y)); float s=${floor === 'cloud' ? '-d.y' : 'd.y'};
        if(s>.02){ vec2 q=d.xz/s*${floor === 'cloud' ? '2.2' : '1.1'}+vec2(time*.03,0.); float f=fb(q), g=fb(q+.35), k=smoothstep(.3,.75,f); vec3 cc=mix(${v(top)},${v(cloud)},k)*(1.+1.5*(f-g)); c=mix(c,cc,smoothstep(.02,.26,s)*${floor === 'cloud' ? '1.' : '.85'}); } gl_FragColor=vec4(c,1.); }` }));
    // never culled: a dome left behind by a fast camera would drop out of view and stay lost
    m.frustumCulled = false; m.onBeforeRender = () => { m.position.copy(cam.position); m.updateMatrixWorld(); }; S.add(m); S.fog = new THREE.Fog(new THREE.Color(...hor), 250, 1300); return m; };
  // an airfield at dusk: grass with worn patches, fading into the horizon
  st.field = (y = 0, a = '#2b322f', b = '#4a4f45', scale = .06) => { const m = mat(0xffffff, .95); m.onBeforeCompile = s => { s.vertexShader = 'varying vec3 gp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n gp=(modelMatrix*vec4(position,1.)).xyz;');
      const c = h => { const q = new THREE.Color(h); return `vec3(${q.r.toFixed(4)},${q.g.toFixed(4)},${q.b.toFixed(4)})`; };
      s.fragmentShader = `varying vec3 gp; ${NOISE}\n` + s.fragmentShader.replace('#include <color_fragment>', `float gq=fb(gp.xz*${scale.toFixed(4)}); float gr=n1(gp.xz*vec2(7.,9.))*.5+n1(gp.xz*vec2(23.,19.))*.5; diffuseColor.rgb=mix(${c(a)},${c(b)},smoothstep(.3,.7,gq))*(.72+.56*mix(.5,gr,smoothstep(260.,20.,length(vViewPosition))));`); };
    const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), m); g.rotation.x = -Math.PI / 2; g.position.y = y; g.receiveShadow = true; S.add(g); return g; };

  // open water, moving slowly
  st.sea = (y = 0, color = 0x16303f) => { const m = mat(color, .28, .1); m.onBeforeCompile = s => { s.uniforms.time = time; s.vertexShader = 'varying vec3 gp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n gp=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = `varying vec3 gp; uniform float time; ${NOISE} float wv(vec2 p){ return fb(p*.045+time*.05)+.5*fb(p*.13-time*.07)+.2*fb(p*.42+time*.1); }\n` + s.fragmentShader.replace('#include <normal_fragment_maps>', `vec2 wq=gp.xz; float w0=wv(wq); vec3 wn=normalize(vec3(-(wv(wq+vec2(.8,0.))-w0)*3.2,1.,-(wv(wq+vec2(0.,.8))-w0)*3.2)); wn=mix(vec3(0.,1.,0.),wn,smoothstep(900.,60.,length(vViewPosition))); normal=normalize((viewMatrix*vec4(wn,0.)).xyz);`); };
    const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), m); g.rotation.x = -Math.PI / 2; g.position.y = y; g.receiveShadow = true; S.add(g); return g; };

  // fire or smoke: n sprites born at base(i) = [x, y, z, second it starts, size]
  st.flames = ({ n = 400, base, rise = 6, size = 3, rate = .9, wind = [0, 0, 0], smoke = false, power = 1, seed = 3, dark = [.02, .022, .026], lit = [.5, .16, .04] }) => {
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; const r = rng(seed), A = new Float32Array(n * 4), B = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const [x, y, z, t0 = -99, s = 1] = base(i, r); A.set([x, y, z, t0], i * 4); B.set([r(), s], i * 2); }
    g.setAttribute('a', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(B, 2)); g.instanceCount = n;
    const u = { time, k: { value: 1 }, off: { value: V() }, wind: { value: V(...wind) } };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, ...(smoke ? {} : { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }),
      vertexShader: `attribute vec4 a; attribute vec2 b; uniform float time,k; uniform vec3 wind,off; varying vec2 vu; varying float ag,sd,on; void main(){ float c=time*${rate.toFixed(3)}*(.75+.5*b.x)+b.x*17.; ag=fract(c); sd=b.x*91.+floor(c)*7.3; float born=time-ag/${rate.toFixed(3)}; on=smoothstep(a.w-.05,a.w+.35,born)*k;
        vec3 p=a.xyz+off+vec3(0.,${rise.toFixed(3)}*ag*(${smoke ? '1.' : '.6+.4*ag'}),0.)+wind*ag*ag+.12*${rise.toFixed(3)}*ag*vec3(sin(sd*3.1+ag*5.),0.,cos(sd*2.3+ag*4.)); float s=b.y*${size.toFixed(3)}*(${smoke ? '.5+1.9*ag' : '.55+.8*sin(3.1416*min(1.,ag*1.15+.18))'}); if(on<.01) s=0.;
        vec4 e=modelViewMatrix*vec4(p,1.); float r=${smoke ? 'sd+ag*.8' : 'sin(sd)*.35'}; vec2 q=mat2(cos(r),-sin(r),sin(r),cos(r))*position.xy*vec2(1.,${smoke ? '1.' : '1.5'}); e.xy+=q*s; vu=uv; gl_Position=projectionMatrix*e; }`,
      fragmentShader: `varying vec2 vu; varying float ag,sd,on; uniform float time; ${NOISE} void main(){ vec2 p=vu*2.-1.; float d=fb(vu*vec2(2.6,2.)+vec2(sd,sd*1.7-time*${smoke ? '.12' : '1.3'})); float r=length(p*vec2(1.,${smoke ? '1.' : '.85'})+(d-.5)*.55); float m=smoothstep(1.,.15,r);
        ${smoke ? `float x=smoothstep(.12,.7,m*(.35+d*1.3))*(1.-smoothstep(.45,1.,ag))*smoothstep(0.,.12,ag); vec3 c=mix(vec3(${lit}),vec3(${dark}),smoothstep(0.,.3,ag+.12*d))*(.6+.9*d); gl_FragColor=vec4(c,x*on*.62*${power.toFixed(2)});`
        : `float x=m*(.45+1.25*d)-ag*.72; float f=smoothstep(.05,.42,x); vec3 c=mix(vec3(.42,.045,.006),vec3(1.05,.3,.045),smoothstep(.08,.4,x)); c=mix(c,vec3(1.9,1.02,.34),smoothstep(.42,.95,x)); f*=on; gl_FragColor=vec4(c*f*${power.toFixed(3)},f*.5);`} }` }));
    m.frustumCulled = false; m.renderOrder = smoke ? 8 : 9; m.u = u; S.add(m); return m; };

  // an electric spark from a to b, redrawn many times a second; k 0..1
  st.spark = (w = .03, color = [3.4, 2.7, 1.9], seg = 16) => { const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), glow(0xffffff, 1), seg * 3), q = new THREE.Quaternion(), M = new THREE.Matrix4(), up = V(0, 1, 0); m.material.color.setRGB(...color); m.frustumCulled = false; S.add(m); m.castShadow = false;
    m.set = (a, b, t, k, amp = .16) => { m.visible = k > .02; const L = a.distanceTo(b); let j = 0; for (let s = 0; s < 3; s++) { const r = rng(1 + Math.floor(t * 18) * 131 + s * 977); r(); r(); let p = a.clone(); const end = s ? .35 + .5 * r() : 1, dev = V((r() - .5), 0, (r() - .5)).multiplyScalar(s ? L * .5 : 0);
      for (let i = 1; i <= seg; i++) { const f = i / seg * end, n = a.clone().lerp(b, f).add(dev.clone().multiplyScalar(f)); if (i < seg || s) n.add(V(r() - .5, (r() - .5) * .5, r() - .5).multiplyScalar(L * amp)); const d = n.clone().sub(p), l = d.length(), W = w * k * (s ? .35 : 1); q.setFromUnitVectors(up, d.normalize()); M.compose(p.clone().add(n).multiplyScalar(.5), q, V(W, l, W)); m.setMatrixAt(j++, M); p = n; } } m.instanceMatrix.needsUpdate = true; }; return m; };
  st.rope = (r = .06, m = mat(0xd8cfbb, .9)) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.frustumCulled = false; S.add(o); o.set = pts => { o.geometry.dispose(); o.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r, 6); }; return o; };

  // text: only the asset's labels may appear, because the fact-check reads those
  const items = [], svg = document.getElementById('s'), ns = 'http://www.w3.org/2000/svg', el = (n, a) => { const e = document.createElementNS(ns, n); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); return e; };
  // {x, y} in pixels (left edge, or centre / right with align), or at = 3D point (or t => point) + dx, dy; line draws a pointer to the point
  st.label = (text, o) => { if (short) o = { ...o, ...(o.at || o.short ? {} : { x: W / 2, y: 330, align: 'center' }), size: Math.min(84, Math.max(48, o.size ?? 44)), ...o.short }; if (!allowed.includes(text)) throw new Error(`"${text}" is not in this asset's labels`); const e = document.createElement('div'); e.className = 'l'; e.textContent = text; Object.assign(e.style, { fontSize: (o.size ?? 44) + 'px', color: o.color ?? PALE, fontWeight: (o.size ?? 44) > 70 ? 850 : (o.size ?? 44) < 30 ? 600 : 750, ...(o.plate || (!o.at && (o.size ?? 44) < 32) ? { background: 'rgba(11,14,20,.62)', padding: '7px 11px', margin: '-7px -11px' } : {}) }); document.getElementById('t').append(e); if (short && e.offsetWidth > W - 120) e.style.fontSize = (o.size = Math.floor(o.size * (W - 120) / e.offsetWidth)) + 'px';
    const it = { in: 0, out: 1e9, dx: 0, dy: 0, align: 'left', ...o, e }; if (o.line) { it.p = el('path', { fill: 'none', stroke: o.color ?? PALE, 'stroke-width': 2.5 }); it.c = el('circle', { r: 6, fill: o.color ?? PALE }); } items.push(it); return it; };
  // a painted sign on a wall: its words must be in the labels too; draw(g, w, h) adds the picture
  st.sign = (text, x, y, z, w, h, draw, size = .2) => { if (!allowed.includes(text)) throw new Error(`"${text}" is not in this asset's labels`); const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w); const g = c.getContext('2d'), W = c.width, H = c.height; g.fillStyle = '#e9e2d0'; g.fillRect(0, 0, W, H); g.strokeStyle = g.fillStyle = '#1b222b'; g.lineWidth = 18; g.strokeRect(28, 28, W - 56, H - 56); g.textAlign = 'center'; g.font = `800 ${Math.round(H * size)}px Archivo, sans-serif`; g.fillText(text, W / 2, H * .87); draw(g, W, H);
    const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8; const o = st.mesh(new THREE.BoxGeometry(w, h, .03), new THREE.MeshStandardMaterial({ map: m, roughness: .45, emissive: 0xffffff, emissiveMap: m, emissiveIntensity: 0 }), x, y, z); return o; };
  st.note = (o = {}) => st.label('DIAGRAM: DETAILS SIMPLIFIED', { x: 110, y: 1010, size: 22, color: DIM, in: .2, ...o, ...(short ? { x: 900, y: 1368, align: 'right', size: 24, short: { size: 24 } } : {}) });
  st.project = v => { const q = v.clone().project(cam); return [(q.x + 1) * W / 2, (1 - q.y) * H / 2, q.z]; };
  // a measuring line between two 3D points
  st.measure = (a, b, o = {}) => { const it = { m: [a, b], in: 0, out: 1e9, ...o, p: el('path', { fill: 'none', stroke: o.color ?? PALE, 'stroke-width': 3 }) }; items.push(it); return it; };
  st.look = (pos, aim, fov) => { if (short) { pos = pos.clone().sub(aim).multiplyScalar(st.tall.back).add(aim); fov = (fov ?? 30) * st.tall.fov; } cam.position.copy(pos); if (fov && fov !== cam.fov) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.lookAt(aim); cam.updateMatrixWorld(); };
  st.focus = (point, aper = 0, max = 9) => { if (!post) st.post(); post.dof.focus = Math.max(.1, cam.position.distanceTo(point)); post.dof.aper = aper; post.dof.maxCoc = aper ? max : 0; };
  // keys: [second, position, aim, fov?]; eased from one to the next
  st.path = (t, keys) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1] ?? a, x = clamp((t - a[0]) / Math.max(.001, b[0] - a[0])), k = x * x * (3 - 2 * x); st.look(a[1].clone().lerp(b[1], k), a[2].clone().lerp(b[2], k), lerp(a[3] ?? 30, b[3] ?? 30, k)); };
  let sh; const N = 8, halton = (i, b) => { let f = 1, r = 0; for (i++; i; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r - .5; };
  st.render = (t, draw) => { const set = x => { time.value = x; draw(x); R.toneMappingExposure = st.exposure; }; if (!post) { set(t); st.post(); } sh ??= makeShutter(R, post, W, H, N); const y0 = short ? 260 : 0;
    sh.shoot(i => { set(Math.max(0, t + (TEST.blur ? ((i + .5) / N - .5) / 60 : 0))); cam.setViewOffset(W, H, halton(i, 2), y0 + halton(i, 3), W, H); }); set(t); cam.setViewOffset(W, H, 0, y0, W, H); cam.updateMatrixWorld();
    for (const it of items) { let k = ease(t, it.in, .4) * (1 - ease(t, it.out - .3, .3)) * (it.k ? it.k(t) : 1);
      if (it.m) { const [A, B] = it.m.map(f => st.project(typeof f === 'function' ? f(t) : f)), dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * 16, ny = dx / L * 16, g = ease(t, it.in, .8), X = A[0] + dx * g, Y = A[1] + dy * g; it.p.setAttribute('d', `M${A[0] - nx} ${A[1] - ny}L${A[0] + nx} ${A[1] + ny}M${A[0]} ${A[1]}L${X} ${Y}M${X - nx} ${Y - ny}L${X + nx} ${Y + ny}`); it.p.style.opacity = k; continue; }
      let x = it.x, y = it.y; if (it.at) { const [px, py] = st.project(typeof it.at === 'function' ? it.at(t) : it.at), h = it.size ?? 44; const f = v => typeof v === 'function' ? v(t) : v; x = px + f(it.dx); y = py + f(it.dy); if (short) { if (px < 0 || px > W) k = 0; const w = it.e.offsetWidth, l = it.align === 'center' ? w / 2 : it.align === 'right' ? w : 0; x = Math.max(60 + l, Math.min(W - 60 - w + l, x)); y = Math.max(300, Math.min(960 - h, y)); }
        if (it.line) { const gap = it.align === 'right' ? 18 : -18, mid = y + h * .52; it.p.setAttribute('d', it.align === 'center' ? `M${px} ${py}L${px} ${y > py ? y - 14 : y + h + 10}` : `M${px} ${py}L${px} ${mid}L${x + gap} ${mid}`); it.c.setAttribute('cx', px); it.c.setAttribute('cy', py); it.p.style.opacity = it.c.style.opacity = k; } }
      it.e.style.opacity = k; it.e.style.left = x + 'px'; it.e.style.top = y + 'px'; it.e.style.transform = `translate(${it.align === 'center' ? '-50%' : it.align === 'right' ? '-100%' : '0'},${it.at ? 0 : 14 * (1 - k)}px)`; } };
  return st;
}

/** Someone 1.75 m tall in 1930s clothes, no face. pose(p): legs and arms in radians, forward is +x. */
// poses: mix two of them, and bend both knees by a while the feet stay under the hips
export const blend = (p, q, k) => Object.fromEntries([...new Set([...Object.keys(p), ...Object.keys(q)])].map(j => [j, lerp(p[j] ?? 0, q[j] ?? 0, k)]));
export const crouch = a => ({ lh: a, rh: a, lk: 2 * a, rk: 2 * a, up: -.82 * (1 - Math.cos(a)) });
export function person({ coat = 0x2a2f38, legs = 0x22262d, skin = 0xb08d72, skirt = false, hat = '', height = 1.75 } = {}) {
  const g = new THREE.Group(), C = mat(coat, .85), L = mat(legs, .85), F = mat(skin, .7), H = mat(hat === 'cap' ? 0xd8d8d2 : 0x1d2026, .8), cap = (r, l, m, p, y, z = 0) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 14), m); o.position.set(0, y, z); o.castShadow = true; p.add(o); return o; };
  const joint = (p, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); p.add(j); return j; };
  const hip = joint(g, 0, .9, 0), chest = joint(hip, 0, .04, 0);
  const torso = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.155, 0], [.15, .1], [.145, .2], [.17, .34], [.19, .46], [.165, .54], [.07, .58], [0, .58]].map(([x, y]) => new THREE.Vector2(x, y)), 24), C); torso.scale.set(.72, 1, 1.08); torso.castShadow = true; chest.add(torso);
  if (skirt) { const s = new THREE.Mesh(new THREE.LatheGeometry([[.14, .12], [.17, 0], [.2, -.25], [.25, -.55], [.23, -.56]].map(([x, y]) => new THREE.Vector2(x, y)), 24), C); s.castShadow = true; hip.add(s); } else { const s = new THREE.Mesh(new THREE.LatheGeometry([[.15, .1], [.17, 0], [.175, -.12], [.16, -.13]].map(([x, y]) => new THREE.Vector2(x, y)), 24), C); s.scale.set(.75, 1, 1.05); hip.add(s); }
  cap(.05, .06, F, chest, .62); const head = joint(chest, .012, .75, 0), sk = new THREE.Mesh(new THREE.SphereGeometry(.105, 24, 18), F); sk.scale.set(.95, 1.18, .82); sk.castShadow = true; head.add(sk); const hair = new THREE.Mesh(new THREE.SphereGeometry(.11, 24, 14, 0, 6.3, 0, 1.45), mat(0x2b2119, .9)); hair.scale.set(1, 1.18, .88); hair.rotation.z = .28; head.add(hair);
  if (hat) { const c = new THREE.Mesh(new THREE.CylinderGeometry(hat === 'cap' ? .135 : .098, .108, hat === 'cap' ? .06 : .1, 24), H), b = new THREE.Mesh(new THREE.CylinderGeometry(hat === 'cap' ? .1 : .17, hat === 'cap' ? .12 : .17, .014, 24), H); c.position.y = .13; b.position.set(hat === 'cap' ? .05 : 0, .085, 0); c.castShadow = b.castShadow = true; head.add(c, b); }
  const limb = (p, x, y, z, r, a, b, m1, m2, foot) => { const j = joint(p, x, y, z); cap(r, a, m1, j, -a / 2 - r * .4); const k = joint(j, 0, -a - r, 0); cap(r * .78, b, m2, k, -b / 2 - r * .4); const e = new THREE.Mesh(foot ? new THREE.CapsuleGeometry(.042, .15, 4, 10) : new THREE.SphereGeometry(.043, 12, 10), foot ? mat(0x15161a, .5) : F); if (foot) { e.rotation.z = Math.PI / 2; e.position.set(.055, -b - r * 1.35, 0); } else e.position.y = -b - r * 1.5; e.castShadow = true; k.add(e); return [j, k]; };
  const [lh, lk] = limb(hip, 0, -.03, .085, .072, .32, .33, L, L, true), [rh, rk] = limb(hip, 0, -.03, -.085, .072, .32, .33, L, L, true), [ls, le] = limb(chest, 0, .5, .215, .05, .22, .2, C, C), [rs, re] = limb(chest, 0, .5, -.215, .05, .22, .2, C, C);
  g.pose = (p = {}) => { const s = (j, v = 0) => { j.rotation.z = v; }; s(lh, p.lh); s(rh, p.rh); s(lk, -(p.lk ?? 0)); s(rk, -(p.rk ?? 0)); s(ls, p.ls); s(rs, p.rs); s(le, p.le ?? .15); s(re, p.re ?? .15); s(chest, -(p.lean ?? 0)); s(head, p.head ?? 0); ls.rotation.x = -(p.out ?? .07); rs.rotation.x = p.out ?? .07; hip.position.y = .9 + (p.up ?? 0); hip.rotation.z = -(p.tilt ?? 0); };
  g.running = c => { const s = Math.sin(c), k = Math.cos(c); return { lh: .15 + .85 * s, rh: .15 - .85 * s, lk: .35 + .95 * Math.max(0, k), rk: .35 + .95 * Math.max(0, -k), ls: -.9 * s, rs: .9 * s, le: 1.5, re: 1.5, lean: .22, up: -.03 + .05 * Math.abs(k) }; };
  g.run = c => g.pose(g.running(c)); g.hand = re.children.at(-1);
  g.pose(); g.scale.setScalar(height / 1.75); return g;
}
