// A forensic body chart: plain outlines drawn in warm ink on the dark table, like the printed front/back charts a pathologist
// marks by hand. No face, no blood, no photograph; for wounds, organs or where something struck. Flat on purpose: a drawn
// chart reads as evidence, where a 3D mannequin in close-up reads as a game. The outline is schematic: say so with st.note().
//   const b = chart(st, [{ x: -.55 }, { x: .55, back: true }]);   // figures 1.8 m tall, feet at y 0
//   b.mark(b.at(0, 'forehead'), tIn, { ring: tRing });            // an amber dot that lands on a word; a ring circles it later
// Parts (metres, x on the figure's own left as seen from the front): forehead, neck, heart, chest, back, headBack, lungs.
import { THREE, V, ease, glow, AMBER } from './stage.js';

// half the outline, x ≥ 0, from the neck down the arm, back up the side and down the leg to the crotch (y up, feet at 0)
const HALF = [[.05, 1.575], [.055, 1.53], [.12, 1.49], [.2, 1.465], [.237, 1.42], [.252, 1.32], [.266, 1.15], [.285, .98], [.292, .86], [.297, .8], [.287, .745],
  [.258, .735], [.247, .79], [.236, .9], [.216, 1.08], [.196, 1.25], [.176, 1.3], [.168, 1.18], [.155, 1.04], [.168, .92], [.18, .84], [.172, .62], [.152, .4],
  [.127, .15], [.122, .06], [.132, .02], [.12, 0], [.046, 0], [.046, .05], [.052, .2], [.046, .45], [.032, .7], [0, .79]];
const PARTS = { forehead: [0, 1.735, 1], neck: [.025, 1.55, 1], heart: [.07, 1.33, 1], chest: [.075, 1.33, 1], back: [.03, 1.27, -1], headBack: [0, 1.7, -1] };
const PX = 900; // canvas pixels per metre

export function chart(st, figures, { lungs = false } = {}) {
  const x0 = Math.min(...figures.map(f => f.x)) - .45, x1 = Math.max(...figures.map(f => f.x)) + .45, y0 = -.08, y1 = 1.92;
  const c = document.createElement('canvas'); c.width = Math.round((x1 - x0) * PX); c.height = Math.round((y1 - y0) * PX);
  const g = c.getContext('2d'), P = (x, y) => [(x - x0) * PX, (y1 - y) * PX];
  g.lineJoin = g.lineCap = 'round';
  for (const f of figures) {
    // the whole outline: the right half, then the left mirrored, smoothed through the midpoints
    const pts = [...HALF.map(([x, y]) => [f.x + x, y]), ...HALF.slice().reverse().map(([x, y]) => [f.x - x, y])].map(([x, y]) => P(x, y));
    g.beginPath(); g.moveTo(...pts[0]);
    for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i], [p, q] = pts[(i + 1) % pts.length]; g.quadraticCurveTo(a, b, (a + p) / 2, (b + q) / 2); }
    g.closePath(); g.fillStyle = 'rgba(236,230,216,0.07)'; g.fill(); g.strokeStyle = 'rgba(236,230,216,0.9)'; g.lineWidth = 7; g.stroke();
    const [hx, hy] = P(f.x, 1.69); g.beginPath(); g.ellipse(hx, hy, .095 * PX, .118 * PX, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    // a chart's only hints of which side faces us: the collar line in front, the spine behind
    g.lineWidth = 4; g.strokeStyle = 'rgba(236,230,216,0.35)'; g.beginPath();
    if (f.back) { g.moveTo(...P(f.x, 1.5)); g.lineTo(...P(f.x, .95)); } else { g.moveTo(...P(f.x - .1, 1.47)); g.quadraticCurveTo(...P(f.x, 1.4), ...P(f.x + .1, 1.47)); }
    g.stroke();
    if (lungs && !f.back) for (const s of [-1, 1]) { // two lobes, schematic
      g.beginPath(); g.moveTo(...P(f.x + s * .03, 1.45)); g.bezierCurveTo(...P(f.x + s * .15, 1.47), ...P(f.x + s * .16, 1.2), ...P(f.x + s * .14, 1.12)); g.bezierCurveTo(...P(f.x + s * .09, 1.1), ...P(f.x + s * .03, 1.15), ...P(f.x + s * .03, 1.45));
      g.strokeStyle = 'rgba(236,230,216,0.5)'; g.lineWidth = 4; g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  st.mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }), (x0 + x1) / 2, (y0 + y1) / 2, 0);
  st.S.background = new THREE.Color(0x0b0e14);
  const marks = [];
  const b = {
    box: { x0, x1, y0, y1 },
    // a part of figure i; a front part seen on a back figure is mirrored, as on a real chart
    at: (i, part) => { const [x, y] = PARTS[part], f = figures[i]; return V(f.x + (f.back ? -x : x), y, .01); },
    // lungs on a front figure light up in amber at tin
    lungs: tin => { if (!lungs) throw new Error('chart(…, { lungs: true }) draws the lungs'); const f = figures.find(f => !f.back), m = [];
      for (const s of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(s * .03, 1.45); sh.bezierCurveTo(s * .15, 1.47, s * .16, 1.2, s * .14, 1.12); sh.bezierCurveTo(s * .09, 1.1, s * .03, 1.15, s * .03, 1.45);
        const o = st.mesh(new THREE.ShapeGeometry(sh, 24), glow(AMBER, 1, { transparent: true, opacity: 0, side: THREE.DoubleSide }), f.x, 0, .005); o.tin = tin; m.push(o); }
      marks.push(...m.map(o => ({ o, tin, lobe: true }))); return m; },
    mark: (p, tin, { ring, color = AMBER, r = .03 } = {}) => {
      const d = st.mesh(new THREE.CircleGeometry(r, 32), glow(color, 1.15, { transparent: true }), p.x, p.y, .02);
      const o = st.mesh(new THREE.RingGeometry(r * 2.2, r * 2.6, 48), glow(color, 1.1, { transparent: true, opacity: 0 }), p.x, p.y, .02);
      marks.push({ d, o, tin, ring }); return d; },
    // call every frame
    update: t => { for (const m of marks) {
      if (m.lobe) { m.o.material.opacity = .55 * ease(t, m.tin, .5); continue; }
      const k = ease(t, m.tin - .1, .25); m.d.visible = k > 0; m.d.scale.setScalar(.2 + .8 * k + .5 * Math.max(0, 1 - Math.abs(t - m.tin - .2) * 4) * k);
      // the landing pulse, then the ring that stays (if asked)
      const p = Math.max(0, Math.min(1, (t - m.tin) / .7)), stay = m.ring !== undefined ? ease(t, m.ring, .4) : 0;
      m.o.scale.setScalar(stay ? 1.4 : 1 + p * 1.6); m.o.material.opacity = Math.max(t > m.tin ? (1 - p) * .8 : 0, stay); } },
  };
  return b;
}

/** the camera for a chart: the box (or part of it, a box {x0,x1,y0,y1}) fills the frame, in 9:16 above the captions */
export const frame = (st, box, push = 0) => {
  st.tall = { back: 1, fov: 1 };
  const w = box.x1 - box.x0, h = box.y1 - box.y0, aim = V((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, 0), fov = 20, tan = Math.tan(fov * Math.PI / 360);
  // in a Short the aim lands at y 700 of 1920; the chart's middle goes to y 780 so its feet stay above the captions (y 1160)
  const vis = (st.short ? Math.max(h / .36, (w / .86) * 1920 / 1080) : Math.max(h / .78, (w / .8) * 1080 / 1920)) * (1 - push);
  if (st.short) aim.y += vis * 80 / 1920;
  st.look(aim.clone().add(V(0, 0, vis / (2 * tan))), aim, fov); st.focus(aim, 0);
};
