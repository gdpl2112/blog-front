/* ============================================================================
 * 一树微光 · WebGL 场景引擎（Three.js r158，本地 vendor/three.min.js）
 * ----------------------------------------------------------------------------
 * 对外接口与旧 Canvas 2D 的 Scene 完全一致：
 *   init / start / stop / pause / resume / resize / dragRotate / setDragging / fling /
 *   pulse / isSettled / setSnowLevel / getSnowLevel / state
 *
 * 设计要点：
 *   - 真正的 3D 场景：PerspectiveCamera + 3D 几何体 + 光照 + 环境反射；
 *     树整体绕自身 Y 轴旋转（拖拽 + 惯性 + 自动慢转），相机俯仰通过真实抬升视角实现。
 *   - 每种造型独立建模：实体常青树用「松枝贴图卡 + 实例化 + 3D 装饰」做出细密针叶；
 *     赛博树为全息锥体 + 发光环线 + 数据方块；水晶树是实时着色棱面 3D 几何。
 *   - 共享系统：飘雪（相机空间粒子，覆盖全屏）、地面积雪（会增厚的 3D 雪堆）、
 *     树顶星辉、点击特效。所有特效均在 3D 空间中随树旋转。
 *   - 生长揭示：裁剪平面自下而上抬起，树木从地面向上长出；树顶星在 11.8s 绽放。
 * ========================================================================== */
(function () {
  'use strict';
  const T = window.THREE;
  if (!T) { window.XmasGL = null; return; }

  const TAU = Math.PI * 2;
  const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TREE_H = 3.0;
  const T0 = { star: 0.9, flare: 11.8, snow: 11.9, snowDur: 5.0 };
  const PULSE_BASE = { cooldown: 2.4, dur: 2.0 };
  const SNOW_LEVELS = {
    1: { frac: 0.42, size: 0.8, speed: 0.85, pile: 0.55 },
    2: { frac: 1.0, size: 1.0, speed: 1.0, pile: 1.0 },
    3: { frac: 1.75, size: 1.2, speed: 1.16, pile: 1.65 }
  };
  const SNOW_PILE_FULL = 1 / 52;
  const SNOW_STORE_KEY = 'xmas.snow.level';
  const FOV = 32;

  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const easeOutCubic = function (p) { return 1 - Math.pow(1 - p, 3); };
  const easeOutBack = function (p) { const c1 = 1.70158; const c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
  const smoothstep = function (p) { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rgbArr(hex) {
    const n = parseInt(String(hex || '#e9b872').replace('#', ''), 16) || 0xe9b872;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbaCss(rgb, a) { return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')'; }

  const BACKDROPS = {
    light: 'radial-gradient(ellipse 74% 66% at 24% 46%, #14453a 0%, #0a211c 48%, #030c0a 100%)',
    cyber: 'radial-gradient(ellipse 80% 72% at 24% 42%, #13285f 0%, #08132e 48%, #01020a 100%)',
    evergreen: 'radial-gradient(ellipse 74% 66% at 24% 46%, #17412f 0%, #081c15 52%, #020b08 100%)',
    balloon: 'radial-gradient(ellipse 76% 68% at 24% 46%, #4a1a38 0%, #26102a 52%, #09040c 100%)',
    snow: 'radial-gradient(ellipse 76% 68% at 24% 46%, #123a5e 0%, #071c34 52%, #020810 100%)',
    gold: 'radial-gradient(ellipse 76% 68% at 24% 46%, #1d4a22 0%, #0b2112 52%, #030a05 100%)',
    elegant: 'radial-gradient(ellipse 74% 66% at 24% 46%, #0d4433 0%, #061d17 52%, #020a07 100%)',
    cute: 'radial-gradient(ellipse 74% 66% at 24% 46%, #51233f 0%, #241024 52%, #08040c 100%)',
    crystal: 'radial-gradient(ellipse 80% 70% at 24% 44%, #23246e 0%, #0c0d2e 48%, #02030e 100%)',
    lantern: 'radial-gradient(ellipse 76% 68% at 24% 46%, #541c14 0%, #230d0a 52%, #080302 100%)'
  };

  /* -------------------------------------------------------------------------- */
  /* 运行时状态                                                                  */
  /* -------------------------------------------------------------------------- */
  const S = {
    W: 0, H: 0, compact: false, dpr: 1,
    mode: 'idle', t: 0, clock: 0, running: false, hidden: false, raf: 0, last: 0,
    preset: null, seed: 1, style: 'light', theme: '',
    V: { spin: 0.24, halo: 0.18, snowMul: 1, slim: 1 },
    P: { cooldown: 2.4, dur: 2.0 },
    accent: '#e9b872', accentColor: new T.Color('#e9b872'), accentRgb: [233, 184, 114],
    userSpin: 0, spinVel: 0, pitch: 0.16, dragging: false,
    pulse: null, lastPulseT: -999,
    snowLevel: 2, snowFrac: 0, snowTarget: 0, snowSizeK: 1, snowSpeedK: 1, snowPile: 0, showPile: false,
    camTargetY: 1.48, camDist: 8, visH: 4, visW: 6, treeOffsetX: 0
  };

  let renderer = null, scene = null, camera = null, canvas = null;
  let stage = null, worldLayer = null, root = null, lightLayer = null;
  let clipPlane = null;
  let shared = null;
  let active = null;
  let snow = null;
  let snowPileMesh = null;
  let idleHalo = null;
  let initialized = false;
  let failed = false;
  let lastFrameTime = 0;

  /* ==========================================================================
   * 工具：Canvas 贴图生成
   * ======================================================================== */
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function canvasTexture(canvas, opts) {
    opts = opts || {};
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = opts.linear ? T.NoColorSpace : T.SRGBColorSpace;
    tex.anisotropy = opts.anisotropy || 4;
    tex.wrapS = opts.wrapS || T.ClampToEdgeWrapping;
    tex.wrapT = opts.wrapT || T.ClampToEdgeWrapping;
    if (opts.repeat) { tex.wrapS = T.RepeatWrapping; tex.wrapT = T.RepeatWrapping; tex.repeat.set(opts.repeat[0], opts.repeat[1]); }
    tex.needsUpdate = true;
    return tex;
  }

  /** 径向柔光贴图（光晕、星芒、光斑通用） */
  function makeGlowCanvas(size, inner, mid, outer) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, 'rgba(255,255,255,' + (inner == null ? 1 : inner) + ')');
    grd.addColorStop(0.22, 'rgba(255,255,255,' + (mid == null ? 0.55 : mid) + ')');
    if (outer != null) grd.addColorStop(0.56, 'rgba(255,255,255,' + outer + ')');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function makeRingCanvas(size) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = size / 2;
    const grd = g.createRadialGradient(r, r, r * 0.62, r, r, r * 0.94);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.9)');
    grd.addColorStop(0.78, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function makeShadowCanvas(size) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, 'rgba(0,0,0,0.78)');
    grd.addColorStop(0.52, 'rgba(0,0,0,0.42)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function makeSnowflakeCanvas(size) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = size * 0.42;
    g.translate(size / 2, size / 2);
    g.strokeStyle = 'rgba(248,252,255,0.96)';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(200,232,255,0.75)';
    g.shadowBlur = size * 0.06;
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6);
      g.lineWidth = size * 0.055;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); g.stroke();
      g.lineWidth = size * 0.04;
      g.beginPath(); g.moveTo(0, -r * 0.58); g.lineTo(r * 0.25, -r * 0.82); g.stroke();
      g.beginPath(); g.moveTo(0, -r * 0.58); g.lineTo(-r * 0.25, -r * 0.82); g.stroke();
      g.lineWidth = size * 0.028;
      g.beginPath(); g.moveTo(0, -r * 0.84); g.lineTo(r * 0.16, -r * 0.98); g.stroke();
      g.beginPath(); g.moveTo(0, -r * 0.84); g.lineTo(-r * 0.16, -r * 0.98); g.stroke();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  }

  /** 树皮贴图（竖向木纹 + 高光） */
  function makeBarkCanvas(colors) {
    const w = 128, h = 256;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const lg = g.createLinearGradient(0, 0, w, 0);
    lg.addColorStop(0, colors[0]);
    lg.addColorStop(0.42, colors[1]);
    lg.addColorStop(0.72, colors[2]);
    lg.addColorStop(1, colors[0]);
    g.fillStyle = lg;
    g.fillRect(0, 0, w, h);
    const rng = mulberry32(9917);
    for (let i = 0; i < 68; i++) {
      const x0 = rng() * w;
      const y0 = rng() * h;
      const len = 20 + rng() * 70;
      g.strokeStyle = rng() < 0.55 ? 'rgba(14,8,4,0.38)' : 'rgba(236,196,144,0.16)';
      g.lineWidth = 0.8 + rng() * 1.9;
      g.beginPath();
      g.moveTo(x0, y0);
      g.bezierCurveTo(x0 + (rng() - 0.5) * 8, y0 + len * 0.35, x0 + (rng() - 0.5) * 8, y0 + len * 0.7, x0 + (rng() - 0.5) * 6, y0 + len);
      g.stroke();
    }
    return canvasTexture(c, { repeat: [1, 1] });
  }

  /**
   * 精细松枝贴图：一根主枝从左侧伸到右侧，沿枝两侧密布细长针叶（多层深浅、附高光），
   * 可选积雪（snowy）或粉彩绒毛（pastel）。
   */
  function makeBranchCanvas(pal, variant) {
    const W = 512, H = 256;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rng = mulberry32(0xB4A0 + variant * 977 + pal[0].length * 31);
    const needles = pal;
    const stemY = H * 0.5;
    // 主枝曲线
    const stemAt = function (t) {
      const x = 6 + t * (W - 18);
      const y = stemY + Math.sin(t * 2.6 + variant * 0.6) * 6 - t * 4;
      return { x: x, y: y };
    };
    // 枝干（先画几段叠出粗细变化）
    for (let i = 0; i < 12; i++) {
      const t0 = i / 12, t1 = (i + 1.5) / 12;
      const a = stemAt(Math.min(1, t0)), b = stemAt(Math.min(1, t1));
      g.strokeStyle = 'rgba(40,28,14,' + (0.9 - i * 0.03) + ')';
      g.lineWidth = lerp(7.5, 1.6, i / 12);
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    // 侧生小枝
    for (let b = 0; b < 7; b++) {
      const t = 0.12 + rng() * 0.72;
      const p0 = stemAt(t);
      const dir = rng() < 0.5 ? -1 : 1;
      const len = (0.26 + rng() * 0.2) * W * (1 - t * 0.35);
      const ang = dir * (0.55 + rng() * 0.35);
      const ex = p0.x + Math.cos(ang) * len;
      const ey = p0.y + Math.sin(ang) * len;
      g.strokeStyle = 'rgba(48,34,16,0.75)';
      g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(p0.x, p0.y); g.quadraticCurveTo((p0.x + ex) / 2, (p0.y + ey) / 2 - 5 * dir, ex, ey); g.stroke();
    }
    // 针叶：沿主枝 + 小枝大量排布，先暗后亮
    function drawNeedle(x, y, ang, len, width, color, alpha) {
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const px = -dy, py = dx;
      g.fillStyle = color;
      g.globalAlpha = alpha;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + dx * len * 0.5 + px * len * 0.06, y + dy * len * 0.5 + py * len * 0.06, x + dx * len, y + dy * len);
      g.quadraticCurveTo(x + dx * len * 0.5 - px * width, y + dy * len * 0.5 - py * width, x, y);
      g.closePath();
      g.fill();
    }
    const soft = !!pal.pastel;
    const total = 520;
    for (let pass = 0; pass < 2; pass++) {
      // pass 0 暗底色（更密），pass 1 亮色（稍少）
      const count = pass === 0 ? total : Math.floor(total * 0.68);
      for (let i = 0; i < count; i++) {
        const t = Math.pow(rng(), 0.82);
        const p = stemAt(t);
        const side = rng() < 0.5 ? -1 : 1;
        const taper = 1 - t * 0.35;
        const ang = (side * (0.62 + rng() * 0.5)) - 0.04; // 与枝条方向夹角 35~65°
        const len = (24 + rng() * 34) * taper;
        const colIdx = pass === 0
          ? Math.floor(rng() * Math.min(3, needles.length - 1))
          : Math.min(needles.length - 1, 2 + Math.floor(rng() * (needles.length - 2)));
        const col = needles[colIdx];
        const wig = (rng() - 0.5) * 0.16;
        drawNeedle(
          p.x + side * (rng() * 2), p.y - rng() * 2,
          ang + wig, len, soft ? 0.055 : 0.034, col,
          pass === 0 ? (soft ? 0.92 : 0.86) : 0.9
        );
      }
    }
    // 枝梢向前的小簇针叶
    for (let i = 0; i < 46; i++) {
      const t = 0.82 + rng() * 0.18;
      const p = stemAt(Math.min(1, t));
      const ang = -0.5 + rng() * 1.0;
      drawNeedle(p.x, p.y, ang + (rng() - 0.5) * 0.5, 20 + rng() * 22, soft ? 0.05 : 0.032, needles[needles.length - 1 - Math.floor(rng() * 2)], 0.9);
    }
    g.globalAlpha = 1;
    // 粉彩圆点绒感
    if (soft) {
      for (let i = 0; i < 130; i++) {
        const p = stemAt(rng());
        const ang = rng() * TAU;
        const d = rng() * 26;
        g.fillStyle = 'rgba(255,240,246,0.55)';
        g.beginPath();
        g.arc(p.x + Math.cos(ang) * d, p.y + Math.sin(ang) * d * 0.8, 1.2 + rng() * 1.8, 0, TAU);
        g.fill();
      }
    }
    // 积雪：在朝上的一侧铺雪团与雪线
    if (pal.snowy) {
      const srng = mulberry32(0x5A0F + variant * 13);
      for (let i = 0; i < 90; i++) {
        const t = 0.08 + srng() * 0.86;
        const p = stemAt(t);
        const off = 4 + srng() * 22;
        const w = 3 + srng() * 7;
        const x = p.x + (srng() - 0.5) * 16;
        const y = p.y - off - (1 - t) * 4;
        g.fillStyle = 'rgba(232,247,255,' + (0.55 + srng() * 0.4) + ')';
        g.beginPath();
        g.ellipse(x, y, w * 1.4, w * 0.7, (srng() - 0.5) * 0.6, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath();
        g.ellipse(x - w * 0.2, y - w * 0.2, w * 0.7, w * 0.32, -0.3, 0, TAU);
        g.fill();
      }
      // 顶部雪脊
      g.strokeStyle = 'rgba(236,249,255,0.8)';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const p = stemAt(t);
        const y = p.y - 20 - Math.sin(t * 15) * 3;
        if (i === 0) g.moveTo(p.x, y); else g.lineTo(p.x, y);
      }
      g.stroke();
    }
    return canvasTexture(c, { anisotropy: renderer ? renderer.capabilities.getMaxAnisotropy() : 4 });
  }

  /** 雪点贴图（软圆 + 轻微十字高光） */
  function makeSnowSprCanvas() {
    const SZ = 64;
    const c = makeCanvas(SZ, SZ);
    const g = c.getContext('2d');
    const r = SZ / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.34, 'rgba(246,251,255,0.92)');
    grd.addColorStop(0.72, 'rgba(224,240,248,0.34)');
    grd.addColorStop(1, 'rgba(220,240,250,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, SZ, SZ);
    return canvasTexture(c, { anisotropy: 1 });
  }

  function makeStarTexture() {
    const SZ = 256;
    const c = makeCanvas(SZ, SZ);
    const g = c.getContext('2d');
    const r = SZ / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.16, 'rgba(255,244,214,0.9)');
    grd.addColorStop(0.42, 'rgba(255,220,150,0.28)');
    grd.addColorStop(1, 'rgba(255,210,120,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, SZ, SZ);
    // 十字星芒
    g.save();
    g.translate(r, r);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      g.rotate(Math.PI / 2 * i);
      const lg = g.createLinearGradient(0, -r, 0, r);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,248,226,0.95)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(0, -r * 0.96);
      g.quadraticCurveTo(r * 0.055, 0, 0, r * 0.96);
      g.quadraticCurveTo(-r * 0.055, 0, 0, -r * 0.96);
      g.fill();
    }
    g.restore();
    return canvasTexture(c, { anisotropy: 2 });
  }

  /** 环境反射贴图：一张等距柱状图，经 PMREM 变成立体环境光，让金属 / 釉面有真实反光 */
  function makeEnvironment() {
    const W = 512, H = 256;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a1a28');
    bg.addColorStop(0.45, '#0c2a26');
    bg.addColorStop(1, '#040806');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const blobs = [
      [0.18, 0.3, 0.24, 'rgba(255,224,178,0.95)'],
      [0.42, 0.24, 0.2, 'rgba(255,190,150,0.55)'],
      [0.68, 0.34, 0.22, 'rgba(140,215,225,0.65)'],
      [0.86, 0.28, 0.16, 'rgba(255,240,214,0.8)'],
      [0.55, 0.72, 0.32, 'rgba(40,90,86,0.5)'],
      [0.1, 0.62, 0.25, 'rgba(30,70,64,0.6)']
    ];
    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      const x = b[0] * W, y = b[1] * H, r = b[2] * W;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, b[3]);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }
    const tex = new T.CanvasTexture(c);
    tex.mapping = T.EquirectangularReflectionMapping;
    tex.colorSpace = T.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * 精细松枝贴图 v2：先铺一层羽状暗色叶团，再叠小枝干与上千根针叶，
   * 让 3D 枝卡看起来是浓密柔软的冷杉枝，而不是稀疏的几根线条。
   */
  function makeLushBranchCanvas(pal, variant) {
    const W = 512, H = 256;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const needles = pal.needles;
    const rng = mulberry32(0xB4A0 + variant * 977 + needles[0].length * 31);
    const stemY = H * 0.5;
    const soft = !!pal.pastel;
    function stem(t) {
      return { x: 6 + t * (W - 16), y: stemY + Math.sin(t * 2.5 + variant * 0.7) * 5 - t * 3 };
    }
    // 0) 羽状暗色底团（保证叶子密实、不透底）
    const halfAt = function (t) {
      return 12 + 88 * Math.pow(1 - t, 0.72) * (0.86 + 0.14 * Math.abs(Math.sin(t * 17 + variant)));
    };
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, p = stem(t), hh = halfAt(t) * (0.9 + 0.1 * Math.sin(t * 31 + 1.3));
      if (i === 0) g.moveTo(p.x, p.y - hh); else g.lineTo(p.x, p.y - hh);
    }
    for (let i = 40; i >= 0; i--) {
      const t = i / 40, p = stem(t), hh = halfAt(t) * (0.88 + 0.12 * Math.sin(t * 27 + 3.1));
      g.lineTo(p.x, p.y + hh);
    }
    g.closePath();
    const bodyGrad = g.createLinearGradient(0, 0, 0, H);
    bodyGrad.addColorStop(0, needles[1]);
    bodyGrad.addColorStop(0.3, needles[2]);
    bodyGrad.addColorStop(0.52, needles[1]);
    bodyGrad.addColorStop(0.72, needles[2]);
    bodyGrad.addColorStop(1, needles[2]);
    g.fillStyle = bodyGrad;
    g.globalAlpha = 0.96;
    g.fill();

    function needle(x, y, ang, len, w, color, alpha) {
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const nx = -dy, ny = dx;
      g.fillStyle = color;
      g.globalAlpha = alpha;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + dx * len * 0.5 + nx * len * w, y + dy * len * 0.5 + ny * len * w, x + dx * len, y + dy * len);
      g.quadraticCurveTo(x + dx * len * 0.5 - nx * len * w * 0.3, y + dy * len * 0.5 - ny * len * w * 0.3, x, y);
      g.closePath();
      g.fill();
    }

    // 1) 侧生小枝（带自己的针叶，增强层次）
    const twigs = [];
    for (let k = 0; k < 9; k++) {
      const t = 0.1 + k * 0.088 + rng() * 0.03;
      const p = stem(t);
      const side = k % 2 === 0 ? -1 : 1;
      const len = (105 - k * 5) * (0.85 + rng() * 0.3);
      const ang = side < 0 ? -(0.62 + rng() * 0.16) : (0.62 + rng() * 0.16);
      twigs.push({ x: p.x, y: p.y, ang: ang, len: len, side: side });
    }
    // 小枝干
    for (let i = 0; i < twigs.length; i++) {
      const tw = twigs[i];
      const ex = tw.x + Math.cos(tw.ang) * tw.len;
      const ey = tw.y + Math.sin(tw.ang) * tw.len;
      const mx = (tw.x + ex) / 2, my = (tw.y + ey) / 2 - 7 * tw.side;
      g.strokeStyle = 'rgba(44, 32, 15, 0.85)';
      g.lineCap = 'round';
      g.lineWidth = 4.2;
      g.beginPath(); g.moveTo(tw.x, tw.y); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      // 小枝上的针叶
      for (let n = 0; n < 46; n++) {
        const u = 0.08 + rng() * 0.92;
        const bx = (1 - u) * (1 - u) * tw.x + 2 * (1 - u) * u * mx + u * u * ex;
        const by = (1 - u) * (1 - u) * tw.y + 2 * (1 - u) * u * my + u * u * ey;
        const s2 = rng() < 0.5 ? -1 : 1;
        const a2 = tw.ang + s2 * (0.55 + rng() * 0.6);
        const l2 = (18 + rng() * 26) * (1 - u * 0.35);
        const col = needles[Math.min(needles.length - 1, (rng() < 0.45 ? 1 : 3) + Math.floor(rng() * 3))];
        needle(bx, by, a2, l2, soft ? 0.075 : 0.052, col, 0.82 + rng() * 0.12);
      }
    }
    // 2) 主枝干
    for (let i = 0; i < 12; i++) {
      const a = stem(i / 12), b = stem(Math.min(1, (i + 1.5) / 12));
      g.strokeStyle = 'rgba(46, 33, 16, 0.9)';
      g.lineWidth = lerp(8, 2, i / 12);
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    // 3) 主枝两侧密集针叶（暗层 + 亮层）
    const passCounts = soft ? [520, 420] : [680, 500];
    for (let pass = 0; pass < 2; pass++) {
      const cnt = passCounts[pass];
      for (let i = 0; i < cnt; i++) {
        const t = Math.pow(rng(), 0.78);
        const p = stem(t);
        const side = rng() < 0.5 ? -1 : 1;
        const ang = side * (0.5 + rng() * 0.72) - 0.05 + (rng() - 0.5) * 0.12;
        const taper = 1 - t * 0.3;
        const len = (30 + rng() * 40) * taper;
        let col;
        if (pass === 0) col = needles[Math.floor(rng() * Math.min(3, needles.length - 1))];
        else col = needles[Math.min(needles.length - 1, 3 + Math.floor(rng() * (needles.length - 3)))];
        needle(p.x + (rng() - 0.5) * 5, p.y + (rng() - 0.5) * 6, ang, len, soft ? 0.068 : 0.05, col, pass === 0 ? 0.86 : 0.9);
      }
    }
    // 4) 枝梢向前的小簇
    for (let i = 0; i < 64; i++) {
      const p = stem(0.86 + rng() * 0.14);
      const ang = (rng() - 0.5) * 1.1;
      needle(p.x, p.y, ang, 20 + rng() * 26, soft ? 0.06 : 0.045, needles[needles.length - 1 - Math.floor(rng() * 2)], 0.88);
    }
    // 5) 粉彩主题加一点奶油色小绒点
    if (soft) {
      for (let i = 0; i < 160; i++) {
        const p = stem(rng());
        const side = rng() < 0.5 ? -1 : 1;
        const d = rng() * 78;
        g.fillStyle = rng() < 0.6 ? 'rgba(255,244,249,0.62)' : 'rgba(255,220,232,0.5)';
        g.beginPath();
        g.arc(p.x + (rng() - 0.5) * 14, p.y + side * d, 1.8 + rng() * 2.8, 0, TAU);
        g.fill();
      }
    }
    // 6) 积雪主题：沿枝梢上侧铺厚雪团与雪脊
    if (pal.snowy) {
      const srng = mulberry32(0x5A0F + variant * 131);
      // 上侧雪带
      g.fillStyle = 'rgba(236,249,255,0.92)';
      g.beginPath();
      for (let i = 0; i <= 32; i++) {
        const t = i / 32 * 0.94 + 0.03;
        const p = stem(t);
        const topY = p.y - halfAt(t) * (0.42 + 0.16 * Math.sin(t * 29 + 1.2));
        if (i === 0) g.moveTo(p.x, topY); else g.lineTo(p.x, topY);
      }
      for (let i = 32; i >= 0; i--) {
        const t = i / 32 * 0.94 + 0.03;
        const p = stem(t);
        const topY = p.y - halfAt(t) * (0.1 + 0.12 * Math.sin(t * 23 + 2.1));
        g.lineTo(p.x, topY);
      }
      g.closePath();
      g.fill();
      for (let i = 0; i < 120; i++) {
        const t = 0.04 + srng() * 0.9;
        const p = stem(t);
        const hh = halfAt(t);
        const x = p.x + (srng() - 0.5) * 18;
        const y = p.y - hh * (0.1 + srng() * 0.42);
        const r = 5 + srng() * 12;
        g.fillStyle = 'rgba(236,249,255,' + (0.55 + srng() * 0.4) + ')';
        g.beginPath(); g.ellipse(x, y, r * 1.4, r * 0.75, (srng() - 0.5) * 0.5, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.beginPath(); g.ellipse(x - r * 0.2, y - r * 0.2, r * 0.7, r * 0.35, -0.3, 0, TAU); g.fill();
      }
    }
    g.globalAlpha = 1;
    return canvasTexture(c, { anisotropy: renderer ? renderer.capabilities.getMaxAnisotropy() : 4 });
  }

  /** 生成松枝贴图缓存（每种主题两张：A/B 细微差异） */
  const branchTexCache = {};
  function getBranchTexture(key, variant) {
    const k = key + ':' + variant;
    if (!branchTexCache[k]) {
      const palBase = FIR_PALETTES[key] || FIR_PALETTES.balloon;
      branchTexCache[k] = makeLushBranchCanvas({ needles: palBase.needles, palette: palBase }, variant);
      branchTexCache[k].userData.keep = true;
    }
    return branchTexCache[k];
  }

  /* 松枝色板（从暗到亮） */
  const FIR_PALETTES = {
    balloon: { needles: ['#0a2f1c', '#104226', '#165832', '#1f6e3f', '#2c864c', '#49a35f', '#86c979'] },
    snow: { needles: ['#0b2f2c', '#10423c', '#17584f', '#206f63', '#2e8878', '#52aa96', '#a9d9cf'], snowy: true },
    gold: { needles: ['#0a2f1c', '#124426', '#1a5c32', '#24763f', '#348f4d', '#58aa62', '#a6cc78'] },
    elegant: { needles: ['#07261d', '#0b3628', '#114a37', '#196248', '#257c5c', '#45977b', '#8cc8ae'] },
    cute: { needles: ['#e27fa1', '#ef97b6', '#f8acc7', '#ffc2d6', '#ffd5e3', '#ffe5ee', '#fff2f7'], pastel: true },
    lantern: { needles: ['#08291a', '#0d3a24', '#144e2f', '#1c653c', '#287f4c', '#409d63', '#84c486'] }
  };

  /* ==========================================================================
   * 共享资源
   * ======================================================================== */
  function buildShared() {
    const glowTex = canvasTexture(makeGlowCanvas(128, 1, 0.48, 0.12));
    glowTex.userData.keep = true;
    const ringTex = canvasTexture(makeRingCanvas(256));
    ringTex.userData.keep = true;
    const shadowTex = canvasTexture(makeShadowCanvas(256));
    shadowTex.userData.keep = true;
    const groundGlowTex = canvasTexture(makeGlowCanvas(256, 0.85, 0.36, 0.08));
    groundGlowTex.userData.keep = true;
    const snowTex = makeSnowSprCanvas(); snowTex.userData.keep = true;
    const snowflakeTex = canvasTexture(makeSnowflakeCanvas(128)); snowflakeTex.userData.keep = true;
    const starTex = makeStarTexture(); starTex.userData.keep = true;

    // 枝卡几何：沿 +X 的单位长松枝，XY 与 XZ 两个垂直面交叉
    const bw = 0.235;
    const pos = new Float32Array([
      0, -bw, 0, 1, -bw, 0, 1, bw, 0, 0, bw, 0,
      0, 0, -bw, 1, 0, -bw, 1, 0, bw, 0, 0, bw
    ]);
    const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]);
    const idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
    const branchGeo = new T.BufferGeometry();
    branchGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
    branchGeo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    branchGeo.setIndex(idx);
    branchGeo.computeVertexNormals();
    branchGeo.userData.keep = true;

    // 五角星轮廓（Extrude 用）
    const starShape = new T.Shape();
    const pts = 5;
    for (let i = 0; i < pts * 2; i++) {
      const rr = i % 2 === 0 ? 1 : 0.46;
      const a = -Math.PI / 2 + (i / (pts * 2)) * TAU;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) starShape.moveTo(x, y); else starShape.lineTo(x, y);
    }
    starShape.closePath();
    const starGeo = new T.ExtrudeGeometry(starShape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2, curveSegments: 4 });
    starGeo.center();
    starGeo.userData.keep = true;

    // 心形几何
    const heartShape = new T.Shape();
    heartShape.moveTo(0, -0.55);
    heartShape.bezierCurveTo(-0.95, 0.02, -0.72, 0.82, 0, 0.34);
    heartShape.bezierCurveTo(0.72, 0.82, 0.95, 0.02, 0, -0.55);
    const heartGeo = new T.ExtrudeGeometry(heartShape, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.08, bevelSegments: 2, curveSegments: 8 });
    heartGeo.center();
    heartGeo.userData.keep = true;

    // 环境贴图
    const envSrc = makeEnvironment();
    const pmrem = new T.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(envSrc);
    envSrc.dispose();
    pmrem.dispose();
    scene.environment = envRT.texture;

    shared = {
      tex: { glow: glowTex, ring: ringTex, shadow: shadowTex, groundGlow: groundGlowTex, snow: snowTex, snowflake: snowflakeTex, star: starTex },
      geo: { branch: branchGeo, star: starGeo, heart: heartGeo },
      envRT: envRT
    };
  }

  /* ==========================================================================
   * 飘雪系统（挂在相机下的粒子，覆盖全屏）
   * ======================================================================== */
  function buildSnow() {
    const base = S.compact ? 82 : 150;
    const maxN = Math.ceil(base * SNOW_LEVELS[3].frac) + 6;
    const norm = new Float32Array(maxN * 3);   // nx, ny, nz(-1..1)
    const pos = new Float32Array(maxN * 3);
    const size = new Float32Array(maxN);
    const phase = new Float32Array(maxN);
    const alpha = new Float32Array(maxN);
    const data = [];
    const rng = mulberry32(0x5A0F11);
    for (let i = 0; i < maxN; i++) {
      const p = {
        nx: rng() * 2.2 - 1.1,
        ny: rng() * 2.3 - 1.15,
        nz: rng() * 2 - 1,
        speed: 0.14 + rng() * 0.24,           // 每秒落过的高度比例一半
        sway: 0.018 + rng() * 0.045,
        sw: 0.5 + rng() * 1.2,
        ph: rng() * TAU,
        sz: 0.011 + rng() * 0.022,
        base: 0.55 + rng() * 0.45
      };
      data.push(p);
      size[i] = p.sz;
      phase[i] = p.ph;
      alpha[i] = 0;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new T.BufferAttribute(phase, 1));
    geo.setAttribute('aAlpha', new T.BufferAttribute(alpha, 1));
    const mat = new T.ShaderMaterial({
      uniforms: {
        uMap: { value: shared.tex.snow },
        uTime: { value: 0 },
        uPxH: { value: 800 },
        uOpacity: { value: 1 }
      },
      vertexShader: [
        'attribute float aSize; attribute float aPhase; attribute float aAlpha;',
        'uniform float uTime; uniform float uPxH; varying float vA;',
        'void main(){',
        '  vec4 mv = modelViewMatrix * vec4(position,1.0);',
        '  vA = aAlpha * (0.72 + 0.28 * sin(uTime * 1.7 + aPhase));',
        '  float s = aSize * 1359.0;',   // 以基准高度换算，实际用 uPxH 修正
        '  gl_PointSize = aSize * uPxH / max(0.2, -mv.z);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap; uniform float uOpacity; varying float vA;',
        'void main(){',
        '  vec4 t = texture2D(uMap, gl_PointCoord);',
        '  float a = t.a * vA * uOpacity;',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(vec3(0.94, 0.975, 1.0), a);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: T.NormalBlending
    });
    const points = new T.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 50;
    points.userData.keep = false;
    camera.add(points);
    snow = { points: points, geo: geo, mat: mat, data: data, maxN: maxN, pos: pos, alpha: alpha, size: size, base: base };
    applySnowCounts(true);
  }

  function snowCountForLevel(lv) {
    return Math.max(8, Math.round(snow.base * SNOW_LEVELS[lv].frac));
  }

  function applySnowCounts(instant) {
    if (!snow) return;
    S.snowTarget = snowCountForLevel(S.snowLevel);
    if (instant) S.snowFrac = S.snowTarget;
    const lvl = SNOW_LEVELS[S.snowLevel];
    if (instant) { S.snowSizeK = lvl.size; S.snowSpeedK = lvl.speed; }
  }

  function updateSnow(dt, ease) {
    if (!snow) return;
    const items = snow.data, n = snow.maxN;
    const ev = ease == null ? 1 : ease;
    const cam = camera;
    const hh = Math.tan(FOV * Math.PI / 360) * 6.0;      // 相机局部深度 6 处的可视半高
    const hw = hh * (cam ? cam.aspect : 1.7);
    const D = 6.0;
    const op = snow.mat.uniforms;
    op.uTime.value = S.clock;
    op.uOpacity.value = ev;
    op.uPxH.value = S.H * S.dpr * 0.5 / Math.tan(FOV * Math.PI / 360) * 2;
    const speedK = S.snowSpeedK;
    const sizeK = S.snowSizeK;
    for (let i = 0; i < n; i++) {
      const p = items[i];
      const want = i < S.snowTarget ? 1 : 0; // 用平滑开启
      // 每片雪花独立的开关平滑，用 alpha 缓冲
      const cur = snow.alpha[i] || 0;
      const next = cur + (want - cur) * Math.min(1, dt * 4.2);
      snow.alpha[i] = next;
      p.ny -= p.speed * speedK * dt * 0.62;
      if (p.ny < -1.16) { p.ny = 1.16; p.nx = Math.random() * 2.2 - 1.1; }
      p.nx += Math.sin(S.clock * p.sw * 0.5 + p.ph) * 0.0006 * dt * 60;
      const x = p.nx * hw + Math.sin(S.clock * p.sw + p.ph) * p.sway * hw;
      const y = p.ny * hh;
      const z = -D + p.nz * 1.25;
      snow.pos[i * 3] = x;
      snow.pos[i * 3 + 1] = y;
      snow.pos[i * 3 + 2] = z;
      snow.size[i] = p.sz * sizeK * (0.8 + 0.4 * (p.nz * 0.5 + 0.5));
      snow.alpha[i] = next * p.base;
    }
    snow.geo.attributes.position.needsUpdate = true;
    snow.geo.attributes.aSize.needsUpdate = true;
    snow.geo.attributes.aAlpha.needsUpdate = true;
  }

  /* ==========================================================================
   * 地面积雪（3D 雪堆，随积雪进度增厚，封顶）
   * ======================================================================== */
  function buildSnowPile() {
    // 不规则雪丘：顶半球 + 顶点扰动，避免看起来像一块白色圆盘；分段加密、扰动收小，俯视时轮廓更圆润
    const geo = new T.SphereGeometry(1, 64, 32, 0, TAU, 0, Math.PI * 0.5);
    const p = geo.attributes.position;
    const rng = mulberry32(0x5A0B1E);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const ang = Math.atan2(z, x);
      const wob = 1 + 0.05 * Math.sin(ang * 3 + 0.7) + 0.03 * Math.sin(ang * 7 + 1.9);
      const hgt = 0.93 + 0.07 * Math.sin(ang * 2 + 0.4) + 0.04 * Math.sin(ang * 5 + 2.3);
      p.setXYZ(i, x * wob, y * hgt, z * wob);
    }
    geo.computeVertexNormals();
    const mat = new T.MeshStandardMaterial({
      color: 0xeaf5fb, roughness: 0.92, metalness: 0.0,
      emissive: 0x6f93ad, emissiveIntensity: 0.62, envMapIntensity: 0.3
    });
    snowPileMesh = new T.Mesh(geo, mat);
    snowPileMesh.position.set(0, -0.025, 0.02);
    snowPileMesh.scale.set(0.94, 0.0001, 0.68);
    snowPileMesh.visible = false;
    snowPileMesh.frustumCulled = false;
    stage.add(snowPileMesh);
  }

  function updateSnowPile() {
    if (!snowPileMesh) return;
    const amt = S.snowPile;
    const vis = S.showPile && S.mode === 'show' && amt > 0.004;
    snowPileMesh.visible = vis;
    if (!vis) return;
    const grow = Math.min(1, amt * 2.4);
    const spread = 0.34 + 0.66 * (1 - (1 - grow) * (1 - grow));
    const h = 0.27 * Math.pow(amt, 1.18);
    snowPileMesh.scale.set(0.82 * spread, Math.max(0.002, h), 0.62 * spread);
  }

  /* ==========================================================================
   * 通用场景辅助
   * ======================================================================== */
  function clipped(mat) {
    mat.clippingPlanes = [clipPlane];
    mat.clipShadows = false;
    return mat;
  }
  function clippedAll(mats) { for (let i = 0; i < mats.length; i++) clipped(mats[i]); return mats; }

  /** 发光点云材质（灯串、节点、星尘等）：柔和圆点 + 独立大小/颜色/闪烁 */
  function makeGlowPointsMaterial(opts) {
    opts = opts || {};
    return new T.ShaderMaterial({
      uniforms: {
        uScale: { value: 1100 },
        uTime: { value: 0 },
        uOpacity: { value: opts.opacity == null ? 1 : opts.opacity },
        uBoost: { value: 1 },
        uMaxY: { value: 99 },
        uTwinkle: { value: opts.twinkle == null ? 0.4 : opts.twinkle }
      },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aPhase; attribute float aSpeed;',
        'uniform float uScale, uTime, uBoost, uMaxY, uTwinkle;',
        'varying vec3 vColor; varying float vTw; varying float vY;',
        'void main(){',
        '  vY = position.y;',
        '  float tw = (1.0 - uTwinkle) + uTwinkle * (0.5 + 0.5 * sin(uTime * aSpeed + aPhase));',
        '  vTw = tw;',
        '  vColor = aColor * uBoost;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = aSize * uScale * (0.72 + 0.5 * tw) / max(0.2, -mv.z);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uOpacity, uMaxY;',
        'varying vec3 vColor; varying float vTw; varying float vY;',
        'void main(){',
        '  if (vY > uMaxY) discard;',
        '  vec2 p = gl_PointCoord - 0.5;',
        '  float d = length(p) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float core = pow(1.0 - d, 2.4);',
        '  float halo = pow(1.0 - d, 1.2) * 0.35;',
        '  float a = (core + halo) * vTw * uOpacity;',
        '  gl_FragColor = vec4(vColor * (0.85 + 0.75 * core), a);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
  }

  /**
   * 构建发光点云 Points。
   * items: [{ x,y,z, color:[r,g,b], size, phase, speed }]
   */
  function makeGlowPoints(items, opts) {
    const n = items.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const size = new Float32Array(n), phase = new Float32Array(n), speed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const it = items[i];
      pos[i * 3] = it.x; pos[i * 3 + 1] = it.y; pos[i * 3 + 2] = it.z;
      col[i * 3] = it.color[0]; col[i * 3 + 1] = it.color[1]; col[i * 3 + 2] = it.color[2];
      size[i] = it.size; phase[i] = it.phase == null ? 0 : it.phase; speed[i] = it.speed == null ? 1.6 : it.speed;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new T.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new T.BufferAttribute(phase, 1));
    geo.setAttribute('aSpeed', new T.BufferAttribute(speed, 1));
    const mat = makeGlowPointsMaterial(opts);
    const pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  function addGroundAndShadow(world, cfg) {
    cfg = cfg || {};
    const shadow = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ map: shared.tex.shadow, transparent: true, opacity: cfg.shadow == null ? 0.75 : cfg.shadow, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.004, 0);
    shadow.scale.set(cfg.shadowSize || 3.0, cfg.shadowWidth || 1.8, 1);
    world.add(shadow);
    const glow = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ map: shared.tex.groundGlow, transparent: true, opacity: cfg.glow == null ? 0.5 : cfg.glow, blending: T.AdditiveBlending, depthWrite: false, color: new T.Color(cfg.glowColor || 0xffcf9a) })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.012, 0.05);
    glow.scale.set(cfg.glowSize || 4.2, cfg.glowDepth || 2.1, 1);
    world.add(glow);
    return glow;
  }

  /** 星形光晕精灵 */
  function makeStarGlow(color, size) {
    const sp = new T.Sprite(new T.SpriteMaterial({
      map: shared.tex.glow, color: color, transparent: true, opacity: 0.9,
      blending: T.AdditiveBlending, depthWrite: false, depthTest: false
    }));
    sp.scale.set(size, size, 1);
    sp.renderOrder = 20;
    return sp;
  }
  function makeCrossStar(color, size) {
    const sp = new T.Sprite(new T.SpriteMaterial({
      map: shared.tex.star, color: color, transparent: true, opacity: 0.95,
      blending: T.AdditiveBlending, depthWrite: false, depthTest: false
    }));
    sp.scale.set(size, size, 1);
    sp.renderOrder = 21;
    return sp;
  }

  /** 圆形扩散冲击环（朝向相机的精灵，用于树顶绽放与点击光波） */
  function makeRingSprite(color, size, opacity) {
    const sp = new T.Sprite(new T.SpriteMaterial({
      map: shared.tex.ring, color: color, transparent: true, opacity: opacity == null ? 0.8 : opacity,
      blending: T.AdditiveBlending, depthWrite: false, depthTest: false
    }));
    sp.scale.set(size, size, 1);
    sp.renderOrder = 22;
    return sp;
  }

  /** 星形实体顶星 */
  function makeTopperStar(color, scale, emissive) {
    const mat = new T.MeshStandardMaterial({
      color: color, metalness: 0.75, roughness: 0.22,
      emissive: emissive == null ? color : emissive, emissiveIntensity: 0.55, envMapIntensity: 1.6
    });
    const mesh = new T.Mesh(shared.geo.star, mat);
    mesh.scale.setScalar(scale);
    return mesh;
  }

  /** 通用釉面彩球 */
  function makeBauble(color, radius, opts) {
    opts = opts || {};
    const mat = new T.MeshPhysicalMaterial({
      color: color, roughness: opts.rough == null ? 0.16 : opts.rough,
      metalness: opts.metal == null ? 0.25 : opts.metal,
      clearcoat: opts.clearcoat == null ? 1 : opts.clearcoat,
      clearcoatRoughness: 0.12, envMapIntensity: opts.env == null ? 1.25 : opts.env,
      emissive: new T.Color(color).multiplyScalar(opts.emissive == null ? 0.12 : opts.emissive),
      emissiveIntensity: 1
    });
    const mesh = new T.Mesh(new T.SphereGeometry(1, 22, 16), clipped(mat));
    mesh.scale.setScalar(radius);
    return mesh;
  }

  /** 圆柱形吊帽（彩球顶部小金属件） */
  function makeCap(color, r, h) {
    const mat = clipped(new T.MeshStandardMaterial({ color: color, metalness: 0.85, roughness: 0.3, envMapIntensity: 1.3 }));
    return new T.Mesh(new T.CylinderGeometry(r, r, h, 8), mat);
  }

  /* ==========================================================================
   * 尺寸 / 相机
   * ======================================================================== */
  function computeLayout() {
    const aspect = S.W / Math.max(1, S.H);
    const halfTan = Math.tan(FOV * Math.PI / 360);
    const frac = S.compact ? 0.77 : 0.74;
    const visH = TREE_H / frac;
    const dist = (visH / 2) / halfTan;
    S.visH = visH;
    S.camDist = dist;
    S.visW = visH * aspect;
    S.treeOffsetX = -(0.5 - 0.232) * S.visW;
    if (stage) stage.position.x = S.treeOffsetX;
    if (camera) {
      camera.aspect = aspect;
      camera.fov = FOV;
      camera.near = 0.1;
      camera.far = dist * 4;
      camera.updateProjectionMatrix();
    }
  }

  function updateCameraPose() {
    if (!camera) return;
    // 允许从树底仰视（负仰角）到高空俯视（大仰角），最低/最高处留一点余量避免相机与地面/中轴重合
    const elev = clamp(S.pitch + 0.03, -0.52, 1.18);
    const ty = S.camTargetY;
    camera.position.set(0, ty + Math.sin(elev) * S.camDist, Math.cos(elev) * S.camDist);
    camera.lookAt(0, ty - 0.015, 0);
    camera.updateMatrixWorld();
  }

  function updateScaleUniforms() {
    if (!renderer) return;
    const px = S.H * S.dpr * 0.5 / Math.tan(FOV * Math.PI / 360);
    if (active && active.setScale) active.setScale(px);
    if (active && active.walk) active.walk(function (o, mat) {
      if (mat && mat.uniforms && mat.uniforms.uScale) mat.uniforms.uScale.value = px;
    });
  }

  function resize() {
    if (!renderer) return;
    const W = Math.max(1, window.innerWidth);
    const H = Math.max(1, window.innerHeight);
    S.W = W; S.H = H;
    S.compact = H <= 520;
    // 像素密度：手机常见 3 倍屏，上限 3，总像素预算 10M 兜底
    const rawDpr = window.devicePixelRatio || 1;
    let dpr = Math.min(rawDpr, 3);
    const MAX_PIXELS = 10e6;
    if (W * H * dpr * dpr > MAX_PIXELS) dpr = Math.sqrt(MAX_PIXELS / (W * H));
    S.dpr = Math.max(1, dpr);
    renderer.setPixelRatio(S.dpr);
    renderer.setSize(W, H, false);
    computeLayout();
    updateCameraPose();
    updateScaleUniforms();
    if (S.mode !== 'show') renderFrame(0);
  }

  /* ==========================================================================
   * 生命周期
   * ======================================================================== */
  function setBackdrop() {
    if (!canvas) return;
    const key = S.mode === 'show' ? (S.style === 'evergreen' ? S.theme : S.style) : 'idle';
    canvas.style.background = BACKDROPS[key] || BACKDROPS.light;
  }

  function loadSnowLevel() {
    try {
      const saved = parseInt(window.localStorage.getItem(SNOW_STORE_KEY), 10);
      if (saved === 1 || saved === 2 || saved === 3) return saved;
    } catch (err) { /* noop */ }
    return 2;
  }

  function disposeChildren(group) {
    if (!group) return;
    for (let i = group.children.length - 1; i >= 0; i--) {
      const c = group.children[i];
      group.remove(c);
      c.traverse(function (o) {
        if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (let k = 0; k < mats.length; k++) {
            const m = mats[k];
            if (m && !m.userData.keep) {
              for (const key in m) {
                const v = m[key];
                if (v && v.isTexture && !v.userData.keep) v.dispose();
              }
              m.dispose();
            }
          }
        }
      });
    }
  }

  function clearStyle() {
    if (active) {
      try { if (active.dispose) active.dispose(); } catch (err) { /* noop */ }
      active = null;
    }
    disposeChildren(worldLayer);
    disposeChildren(root);
    disposeChildren(lightLayer);
    root.rotation.set(0, 0, 0);
    root.position.set(0, 0, 0);
    if (scene) {
      scene.fog = null;
      scene.background = null;
    }
  }

  function start(preset, seed) {
    if (failed || !initialized) return;
    S.preset = preset;
    S.seed = seed >>> 0;
    S.style = preset.style || 'light';
    S.theme = preset.theme || '';
    S.V = { spin: 0.24, halo: 0.18, snowMul: 1, slim: 1 };
    const fx = preset.fx || {};
    if (fx.spin != null) S.V.spin = fx.spin;
    if (fx.halo != null) S.V.halo = fx.halo;
    if (fx.snowMul != null) S.V.snowMul = fx.snowMul;
    if (fx.slim != null) S.V.slim = fx.slim;
    S.P = Object.assign({}, PULSE_BASE, fx.pulse || {});
    S.accent = preset.accent || '#e9b872';
    S.accentColor = new T.Color(S.accent);
    S.accentRgb = rgbArr(S.accent);
    S.mode = 'show';
    S.t = 0;
    S.snowPile = 0;
    S.userSpin = 0;
    S.spinVel = 0;
    S.pitch = 0.16;
    S.dragging = false;
    S.pulse = null;
    S.lastPulseT = -999;
    S.showPile = !(S.style === 'cyber' || S.style === 'crystal');
    if (idleHalo) idleHalo.visible = false;
    // 每次重置雪量
    S.snowFrac = 0;
    S.snowSizeK = SNOW_LEVELS[S.snowLevel].size;
    S.snowSpeedK = SNOW_LEVELS[S.snowLevel].speed;
    S.snowTarget = snowCountForLevel(S.snowLevel);
    for (let i = 0; i < snow.maxN; i++) { snow.alpha[i] = 0; }

    clearStyle();
    setBackdrop();
    try {
      active = buildActiveStyle();
    } catch (err) {
      console.error('[一树微光] WebGL 造型构建失败：', err);
      active = null;
    }
    updateScaleUniforms();
    renderFrame(0);
    if (REDUCE) {
      S.t = 16;
      S.snowPile = 0.62;
      S.snowFrac = S.snowTarget;
      for (let i = 0; i < snow.maxN; i++) if (i < S.snowTarget) snow.alpha[i] = snow.data[i].base;
      if (active && active.update) active.update({ t: 16, clock: 0, dt: 0, grow: 1, pulse: null, snowEase: 1, staticFrame: true });
      renderFrame(0);
    } else if (!S.running) {
      startLoop();
    }
  }

  function stop() {
    if (!initialized) return;
    S.mode = 'idle';
    S.preset = null;
    S.t = 0;
    S.snowPile = 0;
    S.pulse = null;
    S.userSpin = 0;
    S.spinVel = 0;
    S.pitch = 0.16;
    S.dragging = false;
    S.showPile = false;
    clearStyle();
    if (snowPileMesh) snowPileMesh.visible = false;
    if (idleHalo) idleHalo.visible = true;
    setBackdrop();
    renderFrame(0);
  }

  function pause() {
    S.hidden = true;
    stopLoop();
    if (snowPileMesh) snowPileMesh.visible = snowPileMesh.visible; // keep
  }
  function resume() {
    S.hidden = false;
    if (!initialized || REDUCE) { if (REDUCE) renderFrame(0); return; }
    if (!S.running) startLoop();
  }

  /* ==========================================================================
   * 交互
   * ======================================================================== */
  function dragRotate(dx, dy) {
    if (failed || S.mode !== 'show') return;
    S.userSpin += dx * 0.0062;
    // 垂直拖动：向下拖升高视角（俯视树顶），向上拖降低视角（从树底仰望）
    S.pitch = clamp(S.pitch + dy * 0.0036, -0.55, 1.15);
  }
  function setDragging(flag) { S.dragging = !!flag; }
  function fling(vel) {
    if (failed) return;
    S.spinVel = clamp(Number(vel) || 0, -5.5, 5.5);
  }

  function screenToStagePlane(sx, sy) {
    const ndc = new T.Vector2((sx / S.W) * 2 - 1, -(sy / S.H) * 2 + 1);
    const rc = new T.Raycaster();
    rc.setFromCamera(ndc, camera);
    const plane = new T.Plane(new T.Vector3(0, 0, 1), 0);
    const hit = new T.Vector3();
    if (!rc.ray.intersectPlane(plane, hit)) hit.set(0, 1.5, 0);
    hit.x -= stage.position.x;
    return hit;
  }

  function pulse(x, y) {
    if (failed || REDUCE || S.mode !== 'show' || !S.preset) return { ok: false, cool: 0 };
    const wait = S.lastPulseT + (S.P.cooldown || PULSE_BASE.cooldown) - S.t;
    if (wait > 0) return { ok: false, cool: wait };
    S.lastPulseT = S.t;
    const pt = screenToStagePlane(x, y);
    const p = {
      x: x, y: y, age: 0, world: pt,
      style: S.style, theme: S.theme,
      seed: (S.t * 977 + 31) | 0,
      dur: S.P.dur || PULSE_BASE.dur
    };
    S.pulse = p;
    if (active && active.triggerTap) {
      try { active.triggerTap(p); } catch (err) { console.warn('[一树微光] 点击特效异常：', err); }
    }
    return { ok: true, cool: S.P.cooldown || PULSE_BASE.cooldown };
  }

  function isSettled() {
    return S.mode === 'show' && S.t >= T0.flare + 1.7;
  }

  function setSnowLevel(level) {
    const lv = clamp(Math.round(Number(level) || 2), 1, 3);
    if (S.snowLevel === lv) return S.snowLevel;
    S.snowLevel = lv;
    try { window.localStorage.setItem(SNOW_STORE_KEY, String(lv)); } catch (err) { /* noop */ }
    applySnowCounts(false);
    return S.snowLevel;
  }
  function getSnowLevel() { return S.snowLevel; }

  function state() {
    return {
      engine: 'webgl',
      t: Number(S.t.toFixed(2)),
      running: S.running,
      style: S.style,
      theme: S.theme,
      snowPile: Number(S.snowPile.toFixed(4)),
      snowLevel: S.snowLevel,
      snowVisible: Math.round(S.snowFrac),
      snowTotal: snow ? snow.maxN : 0,
      spin: Number(S.userSpin.toFixed(3)),
      pitch: Number(S.pitch.toFixed(3)),
      pulseAge: S.pulse ? Number(S.pulse.age.toFixed(2)) : -1
    };
  }

  /* ==========================================================================
   * 帧循环与渲染
   * ======================================================================== */
  function renderFrame(dt) {
    if (!renderer) return;
    const t = S.t;
    const clock = S.clock;
    const showing = S.mode === 'show' && S.preset && active;
    // 树体运动学：匀速慢转 + 拖拽偏移 + 松手惯性
    if (showing) {
      const spin = S.V.spin != null ? S.V.spin : 0.24;
      root.rotation.y = 0.62 + t * spin + S.userSpin;
      // 轻微钟摆摆动（只作用在树体，不带动地面）
      const sway = Math.sin(t * 0.5) * 0.012 + Math.sin(t * 0.23 + 1.1) * 0.006;
      root.rotation.z = sway;
      // 点击瞬间整棵树轻轻一颤
      let shake = 0;
      if (S.pulse) shake = Math.sin(S.pulse.age * 26) * Math.exp(-S.pulse.age * 4.2) * 0.014;
      root.rotation.x = shake;
    }
    updateCameraPose();

    // 生长裁剪：自下而上抬起
    const grow = showing ? easeOutCubic(clamp((t - 0.45) / 9.1, 0, 1)) : 0;
    clipPlane.constant = -0.1 + (TREE_H + 0.3) * grow;

    const snowEase = showing ? smoothstep(clamp((t - T0.snow) / T0.snowDur, 0, 1)) : 0;
    const lvl = SNOW_LEVELS[S.snowLevel];
    const kSnow = Math.min(1, Math.max(0, dt) * 3.4);
    S.snowFrac += (S.snowTarget - S.snowFrac) * kSnow;
    S.snowSizeK += (lvl.size - S.snowSizeK) * kSnow;
    S.snowSpeedK += (lvl.speed - S.snowSpeedK) * kSnow;

    updateSnow(dt, snowEase);
    updateSnowPile();

    if (idleHalo) {
      idleHalo.visible = !showing;
      if (!showing) {
        const p = 0.32 + 0.06 * Math.sin(clock * 0.8);
        idleHalo.material.opacity = p;
        idleHalo.scale.setScalar(4.6 + 0.25 * Math.sin(clock * 0.5));
      }
    }

    if (showing && S.pulse) {
      if (S.pulse.age > (S.pulse.dur || S.P.dur || 2)) {
        S.pulse = null;
        if (active && active.endTap) { try { active.endTap(); } catch (err) { /* noop */ } }
      }
    }

    if (showing && active && active.update) {
      active.update({ t: t, clock: clock, dt: dt, grow: grow, pulse: S.pulse, snowEase: snowEase });
    }
    renderer.render(scene, camera);
  }

  function frame(now) {
    if (!S.running) return;
    if (!S.last) S.last = now;
    let dt = (now - S.last) / 1000;
    S.last = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    S.clock += dt;
    if (S.mode === 'show') {
      S.t += dt;
      if (!S.dragging && S.spinVel !== 0) {
        S.userSpin += S.spinVel * dt;
        S.spinVel *= Math.exp(-dt * 2.3);
        if (Math.abs(S.spinVel) < 0.012) S.spinVel = 0;
      }
      if (S.pulse) S.pulse.age += dt;
      if (S.snowPile < 1 && S.t > T0.snow) {
        const ss = clamp((S.t - T0.snow) / T0.snowDur, 0, 1);
        const ease = ss * ss * (3 - 2 * ss);
        S.snowPile = Math.min(1, S.snowPile + dt * SNOW_PILE_FULL * SNOW_LEVELS[S.snowLevel].pile * ease);
      }
    }
    renderFrame(dt);
    S.raf = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (S.running || !initialized) return;
    S.running = true;
    S.last = 0;
    S.raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    S.running = false;
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
    S.last = 0;
  }

  /* ==========================================================================
   * 初始化
   * ======================================================================== */
  function init() {
    try {
      if (initialized) return true;
      canvas = document.getElementById('gl');
      if (!canvas) return false;
      renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance', stencil: false });
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.localClippingEnabled = true;
      renderer.setPixelRatio(1);

      scene = new T.Scene();
      camera = new T.PerspectiveCamera(FOV, 1.6, 0.1, 60);
      scene.add(camera);
      stage = new T.Group();
      scene.add(stage);
      worldLayer = new T.Group();
      root = new T.Group();
      lightLayer = new T.Group();
      stage.add(worldLayer, root, lightLayer);
      clipPlane = new T.Plane(new T.Vector3(0, -1, 0), 0);

      S.snowLevel = loadSnowLevel();
      buildShared();
      buildSnow();
      buildSnowPile();

      // 待机：钥匙页背后一团极淡的暖光
      idleHalo = new T.Sprite(new T.SpriteMaterial({
        map: shared.tex.glow, color: 0xffd6a0, transparent: true, opacity: 0.32,
        blending: T.AdditiveBlending, depthWrite: false, depthTest: false
      }));
      idleHalo.position.set(0, 1.55, -0.6);
      idleHalo.scale.setScalar(4.6);
      stage.add(idleHalo);
      setBackdrop();

      resize();
      document.body.classList.add('gl-on');
      initialized = true;
      // 待机时也渲染一帧；帧循环由 resume() 开启
      renderFrame(0);
      return true;
    } catch (err) {
      failed = true;
      if (window.console && console.error) console.error('[一树微光] WebGL 初始化失败，将回退到 Canvas 2D：', err);
      return false;
    }
  }

  /* ==========================================================================
   * 造型建模公共件
   * ======================================================================== */
  function addLights(cfg) {
    cfg = cfg || {};
    const hemi = new T.HemisphereLight(cfg.sky != null ? cfg.sky : 0xb4e0d4, cfg.ground != null ? cfg.ground : 0x081510, cfg.hemi != null ? cfg.hemi : 1.15);
    const key = new T.DirectionalLight(cfg.keyColor != null ? cfg.keyColor : 0xfff2df, cfg.key != null ? cfg.key : 2.6);
    key.position.set(2.8, 4.6, 4.2);
    key.target.position.set(0, 1.35, 0);
    const fill = new T.DirectionalLight(cfg.fillColor != null ? cfg.fillColor : 0x86d8d0, cfg.fill != null ? cfg.fill : 0.85);
    fill.position.set(-3.4, 2.4, -2.6);
    fill.target.position.set(0, 1.4, 0);
    const rim = new T.PointLight(cfg.rimColor != null ? cfg.rimColor : 0xffc98a, cfg.rim != null ? cfg.rim : 16, 9, 2);
    rim.position.set(-1.3, 2.4, -1.5);
    const top = new T.PointLight(cfg.topColor != null ? cfg.topColor : 0xfff0d0, cfg.top != null ? cfg.top : 10, 7, 2);
    top.position.set(0.25, 3.1, 0.8);
    const all = [hemi, key, fill, rim, top];
    for (let i = 0; i < all.length; i++) lightLayer.add(all[i]);
    lightLayer.add(key.target, fill.target);
    return { hemi: hemi, key: key, fill: fill, rim: rim, top: top };
  }

  /** 松枝造型的世界半径（f：0 树冠底 → 1 树顶） */
  function firRadiusAt(cfg, f) {
    const maxR = cfg.maxR == null ? 1.0 : cfg.maxR;
    return maxR * Math.pow(Math.max(0.018, 1 - f * 0.96), 0.86) + 0.022;
  }
  function firPos(cfg, rng, fMin, fMax, radialFactor, yOff) {
    const f = lerp(fMin, fMax, rng());
    const y = lerp(cfg.yBase, cfg.yTop, f) + (yOff || 0);
    const r = firRadiusAt(cfg, f) * radialFactor;
    const az = rng() * TAU;
    return { x: Math.cos(az) * r, y: y, z: Math.sin(az) * r, f: f, az: az, r: r };
  }
  function firSurfaceAz(cfg, az, f, factor) {
    const r = firRadiusAt(cfg, f) * (factor == null ? 1 : factor);
    return { x: Math.cos(az) * r, y: lerp(cfg.yBase, cfg.yTop, f), z: Math.sin(az) * r, az: az, f: f };
  }

  /**
   * 精细实体松树骨架：树干（树皮贴图）+ 内芯暗锥 + 实例化松枝卡（两张贴图交替、颜色微差）
   * + 可选积雪团。返回包含 group、cfg、branches 数的对象。
   */
  function buildFirBase(cfg) {
    const g = new T.Group();
    const rng = mulberry32((S.seed ^ (cfg.salt || 0x1F1F1F)) >>> 0);
    const trunkH = cfg.trunkH == null ? 0.54 : cfg.trunkH;
    const bark = makeBarkCanvas(cfg.bark || ['#2c1a0d', '#5a3a20', '#7a5230']);
    const trunkMat = clipped(new T.MeshStandardMaterial({ map: bark, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.5 }));
    const trunk = new T.Mesh(new T.CylinderGeometry(0.04, 0.072, trunkH, 14, 3), trunkMat);
    trunk.position.y = trunkH / 2 - 0.01;
    g.add(trunk);
    const baseMat = clipped(new T.MeshStandardMaterial({ color: cfg.trunkBase || 0x4a301d, roughness: 0.95, envMapIntensity: 0.4 }));
    const rootFlare = new T.Mesh(new T.CylinderGeometry(0.075, 0.13, 0.095, 16, 2), baseMat);
    rootFlare.position.y = 0.047;
    g.add(rootFlare);
    // 内芯暗色锥体，填补枝卡缝隙
    const coreH = cfg.coreH == null ? 2.42 : cfg.coreH;
    const coreMat = clipped(new T.MeshStandardMaterial({ color: cfg.coreColor || 0x082419, roughness: 1.0, metalness: 0, envMapIntensity: 0.15 }));
    const core = new T.Mesh(new T.ConeGeometry(cfg.coreR == null ? 0.55 : cfg.coreR, coreH, 16, 2), coreMat);
    core.position.y = 0.46 + coreH / 2;
    g.add(core);

    const texA = getBranchTexture(cfg.paletteKey, 0);
    const texB = getBranchTexture(cfg.paletteKey, 1);
    const matA = clipped(new T.MeshStandardMaterial({
      map: texA, alphaTest: 0.22, side: T.DoubleSide, roughness: 0.78, metalness: 0.0,
      emissive: new T.Color(cfg.branchEmissive || 0x05150d), emissiveIntensity: 1.0, envMapIntensity: 0.35
    }));
    const matB = clipped(new T.MeshStandardMaterial({
      map: texB, alphaTest: 0.22, side: T.DoubleSide, roughness: 0.78, metalness: 0.0,
      emissive: new T.Color(cfg.branchEmissive || 0x05150d), emissiveIntensity: 1.0, envMapIntensity: 0.35
    }));
    const geo = shared.geo.branch;
    const yBase = cfg.yBase, yTop = cfg.yTop;
    const maxR = cfg.maxR == null ? 1.0 : cfg.maxR;
    const listA = [], listB = [];
    const clumps = [];
    const up = new T.Vector3(0, 1, 0);
    const rotZ = new T.Vector3(0, 0, 1);
    const rotX = new T.Vector3(1, 0, 0);
    // 松枝层数 / 每层枝数：在基础配置上再加密一档，让针叶层层叠叠盖住内芯
    const layers = (cfg.layers || 10) + 2;
    const branchBaseCfg = (cfg.branchBase || 13) + 4;
    for (let s = 0; s < layers; s++) {
      const f = s / (layers - 1);
      const y = lerp(yBase, yTop, f);
      const maxAt = firRadiusAt(cfg, f);
      const n = Math.max(5, Math.round(lerp(branchBaseCfg, 5, f)));
      const off = s * 2.399963 + 0.35;
      for (let k = 0; k < n; k++) {
        const az = off + (k / n) * TAU + (rng() - 0.5) * 0.3;
        const len = maxAt * (0.96 + rng() * 0.18);
        const droop = lerp(cfg.droop == null ? 0.44 : cfg.droop, cfg.droopTop == null ? 0.18 : cfg.droopTop, f) * (0.72 + rng() * 0.55);
        const roll = (rng() - 0.5) * 1.0;
        const yJit = y + (rng() - 0.5) * 0.045;
        const attach = new T.Vector3(Math.cos(az) * 0.035, yJit, Math.sin(az) * 0.035);
        const q = new T.Quaternion().setFromAxisAngle(up, -az)
          .multiply(new T.Quaternion().setFromAxisAngle(rotZ, -droop))
          .multiply(new T.Quaternion().setFromAxisAngle(rotX, roll));
        const m = new T.Matrix4().compose(attach, q, new T.Vector3(len, len * 1.06, len * 1.06));
        const tint = 0.8 + rng() * 0.28;
        const col = new T.Color(tint, tint * (0.96 + rng() * 0.05), tint * (0.94 + rng() * 0.07));
        if ((s + k) % 2 === 0) listA.push({ m: m, col: col });
        else listB.push({ m: m, col: col });

        // 积雪团：落在枝干上表面的小蓬松雪堆
        if (cfg.snowClumps && rng() < 0.7) {
          const dir = new T.Vector3(1, 0, 0).applyQuaternion(q);
          const c = 0.35 + rng() * 0.6;
          const cx = attach.x + dir.x * len * c;
          const cy = attach.y + dir.y * len * c + 0.03;
          const cz = attach.z + dir.z * len * c;
          clumps.push({
            x: cx, y: cy, z: cz,
            sx: len * (0.12 + rng() * 0.1), sy: len * (0.035 + rng() * 0.03), sz: len * (0.08 + rng() * 0.07),
            ry: rng() * TAU
          });
        }
      }
    }
    function makeInst(mat, list) {
      if (!list.length) return null;
      const im = new T.InstancedMesh(geo, mat, list.length);
      im.frustumCulled = false;
      for (let i = 0; i < list.length; i++) {
        im.setMatrixAt(i, list[i].m);
        im.setColorAt(i, list[i].col);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      return im;
    }
    const imA = makeInst(matA, listA);
    const imB = makeInst(matB, listB);
    if (imA) g.add(imA);
    if (imB) g.add(imB);

    if (clumps.length) {
      const cGeo = new T.SphereGeometry(1, 8, 6);
      const cMat = clipped(new T.MeshStandardMaterial({ color: 0xf0f8ff, roughness: 0.86, metalness: 0.02, emissive: 0x22394a, emissiveIntensity: 0.4, envMapIntensity: 0.6 }));
      const im = new T.InstancedMesh(cGeo, cMat, clumps.length);
      im.frustumCulled = false;
      const dummy = new T.Object3D();
      for (let i = 0; i < clumps.length; i++) {
        const c = clumps[i];
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.ry, 0);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      g.add(im);
    }
    return { group: g, cfg: cfg };
  }

  /** 沿螺旋给松树布置小灯，返回 makeGlowPoints 的 items */
  function buildFirLightItems(cfg, colorsHex, count, rng, opts) {
    opts = opts || {};
    const n = S.compact ? Math.round(count * (opts.compactFactor || 0.62)) : count;
    const items = [];
    const cols = colorsHex.map(function (h) { return new T.Color(h); });
    const turns = opts.turns == null ? 8.2 : opts.turns;
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1);
      const f = 0.03 + p * 0.94;
      const y = lerp(cfg.yBase, cfg.yTop, f);
      const r = firRadiusAt(cfg, f) * (opts.radial == null ? 0.94 : opts.radial);
      const az = p * turns * TAU + 0.5 + (rng() - 0.5) * 0.3;
      const c = cols[Math.floor(rng() * cols.length)];
      items.push({
        x: Math.cos(az) * r,
        y: y + (rng() - 0.5) * 0.05,
        z: Math.sin(az) * r,
        color: [c.r, c.g, c.b],
        size: (opts.size == null ? 0.065 : opts.size) * (0.72 + rng() * 0.6),
        phase: rng() * TAU,
        speed: 1.1 + rng() * 1.9
      });
    }
    return items;
  }

  /** 树顶星组：交叉双面实体星（任意朝向都是完整五角星）+ 柔光 + 十字星芒 + 绽放环 */
  function attachTopper(group, cfg) {
    const starColor = cfg.color == null ? 0xffd36e : cfg.color;
    const glowColor = cfg.glowColor == null ? 0xffd590 : cfg.glowColor;
    const ringColor = cfg.ringColor == null ? 0xffe0b0 : cfg.ringColor;
    const y = cfg.y == null ? 2.96 : cfg.y;
    const scale0 = cfg.scale == null ? 0.155 : cfg.scale;
    const starMat = new T.MeshStandardMaterial({
      color: starColor, metalness: 0.72, roughness: 0.24,
      emissive: cfg.emissive == null ? starColor : cfg.emissive, emissiveIntensity: 0.3, envMapIntensity: 1.45
    });
    const star = new T.Group();
    star.position.set(0, y, 0);
    for (let k = 0; k < 2; k++) {
      const mesh = new T.Mesh(shared.geo.star, starMat);
      mesh.scale.setScalar(scale0);
      mesh.rotation.y = k * Math.PI / 2;
      star.add(mesh);
    }
    group.add(star);
    const glow = makeStarGlow(glowColor, cfg.glowSize == null ? 1.25 : cfg.glowSize);
    glow.position.set(0, y, 0.06);
    group.add(glow);
    const cross = makeCrossStar(cfg.crossColor == null ? 0xfff2d8 : cfg.crossColor, cfg.crossSize == null ? 1.6 : cfg.crossSize);
    cross.position.set(0, y, 0.07);
    group.add(cross);
    const ring = makeRingSprite(ringColor, 0.6, 0);
    ring.position.set(0, y, 0.08);
    ring.material.opacity = 0;
    group.add(ring);
    return {
      star: star, glow: glow, cross: cross, ring: ring, y: y,
      baseScale: 1,
      glowBase: cfg.glowSize == null ? 1.25 : cfg.glowSize,
      crossBase: cfg.crossSize == null ? 1.6 : cfg.crossSize
    };
  }

  function updateTopper(tp, t, clock, pulse) {
    const ft = t - T0.flare;
    const flare = ft > 0 ? Math.exp(-ft * 1.9) : 0;
    const on = clamp((t - 0.8) / 1.0, 0, 1);
    const breathe = 0.9 + 0.1 * Math.sin(clock * 1.25);
    const pulseK = pulse ? Math.exp(-pulse.age * 4.4) : 0;
    tp.star.scale.setScalar(Math.max(0.0001, on * (1 + 0.12 * flare + 0.16 * pulseK)));
    tp.star.rotation.y = clock * 0.32;
    // 树顶亮度整体压低一档：柔光与十字星芒更克制，避免顶部一团死白
    tp.glow.material.opacity = Math.min(1, on * (0.32 + 0.22 * flare) * breathe + pulseK * 0.26);
    tp.glow.scale.setScalar(tp.glowBase * Math.max(0.001, on * (0.78 + 0.34 * flare + 0.2 * pulseK) * breathe));
    tp.cross.material.opacity = Math.min(1, on * (0.38 + 0.28 * flare) + pulseK * 0.24);
    tp.cross.scale.setScalar(tp.crossBase * Math.max(0.001, on * (0.74 + 0.4 * flare + 0.16 * pulseK)));
    tp.cross.material.rotation = clock * 0.05;
    if (ft > 0 && ft < 1.6) {
      const q = ft / 1.6;
      tp.ring.material.opacity = Math.pow(1 - q, 2) * 0.58;
      const sc = 0.5 + easeOutCubic(q) * 4.2;
      tp.ring.scale.set(sc, sc, 1);
    } else {
      tp.ring.material.opacity = 0;
    }
  }

  /** 立体礼盒组（放在不随树旋转的 world 层，随生长出现） */
  function addGifts(world, list) {
    const group = new T.Group();
    const ribbonMatCache = {};
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const gb = new T.Group();
      gb.position.set(it.x, 0, it.z);
      gb.rotation.y = it.rot || 0;
      const boxMat = new T.MeshStandardMaterial({ color: it.color, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.8 });
      const box = new T.Mesh(new T.BoxGeometry(it.w, it.h, it.d), boxMat);
      box.position.y = it.h / 2 + 0.005;
      gb.add(box);
      if (!ribbonMatCache[it.ribbon]) {
        ribbonMatCache[it.ribbon] = new T.MeshStandardMaterial({ color: it.ribbon, roughness: 0.4, metalness: 0.25, envMapIntensity: 1.0 });
      }
      const rMat = ribbonMatCache[it.ribbon];
      const rw = Math.min(it.w, it.d) * 0.15;
      const b1 = new T.Mesh(new T.BoxGeometry(it.w * 1.015, it.h * 1.015, rw), rMat);
      b1.position.y = it.h / 2 + 0.006;
      gb.add(b1);
      const b2 = new T.Mesh(new T.BoxGeometry(rw, it.h * 1.015, it.d * 1.015), rMat);
      b2.position.y = it.h / 2 + 0.006;
      gb.add(b2);
      // 蝴蝶结：两片扁球 + 中心结
      const bowL = new T.Mesh(new T.SphereGeometry(1, 12, 8), rMat);
      bowL.scale.set(it.w * 0.2, it.h * 0.13, it.d * 0.13);
      bowL.position.set(-it.w * 0.16, it.h + 0.045, 0);
      bowL.rotation.z = 0.35;
      gb.add(bowL);
      const bowR = new T.Mesh(new T.SphereGeometry(1, 12, 8), rMat);
      bowR.scale.set(it.w * 0.2, it.h * 0.13, it.d * 0.13);
      bowR.position.set(it.w * 0.16, it.h + 0.045, 0);
      bowR.rotation.z = -0.35;
      gb.add(bowR);
      const knot = new T.Mesh(new T.SphereGeometry(1, 10, 8), rMat);
      knot.scale.setScalar(Math.min(it.w, it.d) * 0.1);
      knot.position.set(0, it.h + 0.07, 0);
      gb.add(knot);
      group.add(gb);
    }
    group.visible = false;
    world.add(group);
    return group;
  }

  /** 立体缎带蝴蝶结（用于礼服树 / 粉彩树） */
  function makeBow(color, scale, darkColor) {
    const g = new T.Group();
    const mat = clipped(new T.MeshPhysicalMaterial({
      color: color, roughness: 0.36, metalness: 0.08, clearcoat: 0.35,
      clearcoatRoughness: 0.4, envMapIntensity: 0.9, sheen: 0.4, sheenColor: new T.Color(0xffffff)
    }));
    const dark = darkColor == null ? color : darkColor;
    const matKnot = clipped(new T.MeshPhysicalMaterial({ color: dark, roughness: 0.4, clearcoat: 0.3, envMapIntensity: 0.8 }));
    function loop(sign) {
      const m = new T.Mesh(new T.SphereGeometry(1, 16, 10), mat);
      m.scale.set(0.62, 0.34, 0.12);
      m.position.set(sign * 0.46, 0.16, 0);
      m.rotation.z = sign * 0.28;
      g.add(m);
      const inner = new T.Mesh(new T.SphereGeometry(1, 12, 8), matKnot);
      inner.scale.set(0.26, 0.14, 0.13);
      inner.position.set(sign * 0.4, 0.14, 0.01);
      g.add(inner);
    }
    loop(-1); loop(1);
    const knot = new T.Mesh(new T.SphereGeometry(1, 12, 10), matKnot);
    knot.scale.set(0.17, 0.2, 0.16);
    g.add(knot);
    // 飘带尾巴
    for (let s = -1; s <= 1; s += 2) {
      const tail = new T.Mesh(new T.BoxGeometry(0.16, 0.72, 0.03), mat);
      tail.position.set(s * 0.22, -0.34, -0.02);
      tail.rotation.z = s * 0.28;
      tail.rotation.x = 0.12;
      g.add(tail);
    }
    g.scale.setScalar(scale);
    return g;
  }

  /** 棒棒糖糖面贴图（奶白底 + 粉色螺旋） */
  function makeLollipopTexture(c1, c2) {
    const sz = 128;
    const c = makeCanvas(sz, sz);
    const g = c.getContext('2d');
    const r = sz / 2;
    g.fillStyle = c1;
    g.fillRect(0, 0, sz, sz);
    g.translate(r, r);
    g.fillStyle = c2;
    g.beginPath();
    for (let a = 0; a < Math.PI * 8; a += 0.08) {
      const rr = (a / (Math.PI * 8)) * r * 0.94;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    for (let a = Math.PI * 8; a > 0; a -= 0.08) {
      const rr = (a / (Math.PI * 8)) * r * 0.94 + r * 0.16;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    // 边缘柔化
    const grd = g.createRadialGradient(r, r, r * 0.72, r, r, r);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(1, 'rgba(255,255,255,0.55)');
    g.fillStyle = grd;
    g.fillRect(0, 0, sz, sz);
    return canvasTexture(c, { anisotropy: 4 });
  }

  /** 灯笼贴图：红纱底色 + 金骨线 + 金字「福」+ 高光 */
  function makeLanternTexture() {
    const W = 256, H = 128;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, '#8f1410');
    lg.addColorStop(0.28, '#e0361e');
    lg.addColorStop(0.5, '#ff6a3a');
    lg.addColorStop(0.72, '#d92e1a');
    lg.addColorStop(1, '#7e110d');
    g.fillStyle = lg;
    g.fillRect(0, 0, W, H);
    // 竖向灯骨
    g.strokeStyle = 'rgba(255,198,96,0.45)';
    g.lineWidth = 2;
    for (let i = 1; i < 8; i++) {
      const x = (i / 8) * W;
      g.beginPath();
      g.moveTo(x, 0);
      g.quadraticCurveTo(x + (x < W / 2 ? -6 : 6), H / 2, x, H);
      g.stroke();
    }
    // 金字福（正反各一处，旋转时都能看到）
    g.fillStyle = '#ffd77a';
    g.font = '700 46px "Noto Serif SC","Source Han Serif SC","Songti SC",SimSun,serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(255,200,90,0.8)';
    g.shadowBlur = 6;
    g.fillText('福', W * 0.25, H * 0.52);
    g.fillText('福', W * 0.75, H * 0.52);
    g.shadowBlur = 0;
    return canvasTexture(c, { wrapS: T.RepeatWrapping, anisotropy: 4 });
  }

  /* ==========================================================================
   * 动态点粒子池（用于雪花、金粉、烟花等世界空间粒子）
   * ======================================================================== */
  function createPointPool(max, opts) {
    opts = opts || {};
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new T.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new T.BufferAttribute(alpha, 1));
    geo.setDrawRange(0, 0);
    const mat = new T.ShaderMaterial({
      uniforms: { uMap: { value: opts.map || shared.tex.glow }, uScale: { value: 1100 } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aAlpha;',
        'uniform float uScale; varying vec3 vColor; varying float vAlpha;',
        'void main(){',
        '  vColor = aColor; vAlpha = aAlpha;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = aSize * uScale / max(0.25, -mv.z);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap; varying vec3 vColor; varying float vAlpha;',
        'void main(){',
        '  vec4 t = texture2D(uMap, gl_PointCoord);',
        '  float a = t.a * vAlpha;',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(vColor, a);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      depthTest: opts.depthTest !== false,
      blending: opts.additive === false ? T.NormalBlending : T.AdditiveBlending
    });
    const points = new T.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = opts.renderOrder || 26;
    if (opts.parent) opts.parent.add(points);
    return {
      points: points, geo: geo, mat: mat, pos: pos, col: col, size: size, alpha: alpha, max: max, count: 0,
      begin: function () { this.count = 0; },
      add: function (x, y, z, r, g, b, s, a) {
        if (this.count >= this.max) return;
        const i = this.count++;
        this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
        this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
        this.size[i] = s; this.alpha[i] = a;
      },
      flush: function () {
        this.geo.setDrawRange(0, this.count);
        this.geo.attributes.position.needsUpdate = true;
        this.geo.attributes.aColor.needsUpdate = true;
        this.geo.attributes.aSize.needsUpdate = true;
        this.geo.attributes.aAlpha.needsUpdate = true;
      }
    };
  }

  /**
   * 通用「飘落物」实例化系统：纸屑 / 金星 / 金币等。
   * cfg: { parent, geometry, material, count, colors:[hex], salt, kind }
   * 触发区域以点击世界坐标为中心、树冠范围内；粒子带延迟与寿命，过期后隐藏。
   */
  function createBitRain(world, cfg) {
    const im = new T.InstancedMesh(cfg.geometry, cfg.material, cfg.count);
    im.frustumCulled = false;
    im.visible = false;
    im.instanceMatrix.setUsage(T.DynamicDrawUsage);
    world.add(im);
    const dummy = new T.Object3D();
    const colors = cfg.colors.map(function (h) { return new T.Color(h); });
    let parts = [];
    let maxLife = 0;
    const zero = new T.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
    function trigger(p) {
      const rng = mulberry32((p.seed ^ (cfg.salt || 0x91A7)) >>> 0);
      const c = new T.Color();
      parts = [];
      maxLife = 0;
      for (let i = 0; i < cfg.count; i++) {
        const ang = rng() * TAU;
        const rad = Math.sqrt(rng()) * 0.82;
        const wx = clamp(p.world.x + Math.cos(ang) * rad, -0.95, 0.95);
        const wy = clamp(p.world.y + Math.sin(ang) * rad * 0.8, 0.5, 2.78);
        const wz = (rng() - 0.5) * 1.0;
        const sp = cfg.spread || 0.45;
        const part = {
          x: wx, y: wy, z: wz,
          vx: (rng() - 0.5) * sp, vy: (cfg.rise ? (0.25 + rng() * 0.45) : (0.16 + rng() * 0.34)),
          vz: (rng() - 0.5) * sp,
          g: cfg.gravity == null ? 0.42 : cfg.gravity,
          delay: rng() * (cfg.maxDelay == null ? 0.45 : cfg.maxDelay),
          life: (cfg.lifeMin || 1.1) + rng() * ((cfg.lifeMax || 2.2) - (cfg.lifeMin || 1.1)),
          size: (cfg.sizeMin || 0.035) + rng() * ((cfg.sizeMax || 0.07) - (cfg.sizeMin || 0.035)),
          rot: rng() * TAU, rotAxis: new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(),
          spin: (rng() - 0.5) * (cfg.spin == null ? 5 : cfg.spin),
          sway: 0.05 + rng() * 0.12, sw: 1.5 + rng() * 2.2, ph: rng() * TAU
        };
        if (part.life + part.delay > maxLife) maxLife = part.life + part.delay;
        parts.push(part);
        const col = colors[Math.floor(rng() * colors.length)];
        c.copy(col);
        if (cfg.flatColor) c.set(cfg.flatColor);
        im.setColorAt(i, c);
      }
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      for (let i = 0; i < cfg.count; i++) im.setMatrixAt(i, zero);
      im.instanceMatrix.needsUpdate = true;
      im.visible = true;
    }
    function update(age) {
      if (!parts.length) return;
      let any = false;
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i];
        const a = age - q.delay;
        if (a < 0) { im.setMatrixAt(i, zero); continue; }
        if (a >= q.life) { im.setMatrixAt(i, zero); continue; }
        any = true;
        const t = a;
        const x = q.x + q.vx * t + Math.sin(t * q.sw + q.ph) * q.sway;
        const y = cfg.rise ? q.y + q.vy * t + 0.5 * q.g * 0.25 * t * t : q.y - q.vy * t - 0.5 * q.g * t * t;
        const z = q.z + q.vz * t;
        const lifeK = Math.pow(1 - a / q.life, 0.55);
        dummy.position.set(x, Math.max(0.01, y), z);
        dummy.quaternion.setFromAxisAngle(q.rotAxis, q.rot + a * q.spin);
        const s = q.size * (cfg.shapeScale ? 1 : 1);
        if (cfg.shapeScale) dummy.scale.set(s * cfg.shapeScale[0], s * cfg.shapeScale[1], s * cfg.shapeScale[2]);
        else dummy.scale.setScalar(s);
        dummy.scale.multiplyScalar(lifeK);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      if (!any && age > maxLife) { parts = []; im.visible = false; }
    }
    function end() { parts = []; im.visible = false; }
    function reset() { end(); }
    return { trigger: trigger, update: update, end: end };
  }

  /** 雪落点击特效（世界空间雪花粒子 + 可选纸屑），供常青树主题复用 */
  function createSnowTap(world, opts) {
    opts = opts || {};
    const pool = createPointPool(opts.max || (S.compact ? 60 : 96), {
      map: shared.tex.snowflake, additive: false, depthTest: true, renderOrder: 15, parent: world
    });
    const sprinkles = createPointPool(opts.sprinkleMax || 48, {
      map: shared.tex.snow, additive: false, depthTest: true, renderOrder: 16, parent: world
    });
    const flash = makeStarGlow(opts.flashColor == null ? 0xdff2ff : opts.flashColor, 0.4);
    flash.material.opacity = 0;
    flash.position.set(0, 1.6, 0.3);
    world.add(flash);
    let flakes = [];
    let ageNow = -1;
    let burstAge = -1;
    function trigger(p) {
      const rng = mulberry32((p.seed ^ 0x5A0F11) >>> 0);
      flakes = [];
      const n = opts.count || (S.compact ? 64 : 96);
      for (let i = 0; i < n; i++) {
        const ang = rng() * TAU;
        const rad = Math.sqrt(rng()) * 0.82;
        const wx = clamp(p.world.x + Math.cos(ang) * rad, -0.95, 0.95);
        const wy = clamp(p.world.y + Math.sin(ang) * rad * 0.85, 0.45, 2.82);
        const wz = (rng() - 0.5) * 1.0;
        flakes.push({
          x: wx, y: wy, z: wz,
          vx: (rng() - 0.5) * 0.28, vy: 0.2 + rng() * 0.42, vz: (rng() - 0.5) * 0.28,
          delay: rng() * 0.3, life: 1.6 + rng() * 1.15,
          size: 0.017 + rng() * 0.032, ph: rng() * TAU, sw: 1.2 + rng() * 1.8,
          g: 0.1 + rng() * 0.22, flake: rng() < 0.55, rot: rng() * TAU, spin: (rng() - 0.5) * 2.6
        });
      }
      burstAge = 0;
      flash.position.set(clamp(p.world.x, -1.0, 1.0), clamp(p.world.y, 0.7, 2.5), 0.4);
    }
    function update(env) {
      const age = env.pulse ? env.pulse.age : -1;
      let nFlake = 0, nDot = 0;
      pool.begin(); sprinkles.begin();
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const a = age - f.delay;
        if (a <= 0 || a >= f.life) continue;
        const q = a / f.life;
        const x = f.x + f.vx * a + Math.sin(a * f.sw + f.ph) * 0.06;
        const y = f.y - f.vy * a - 0.5 * f.g * a * a;
        const z = f.z + f.vz * a;
        if (y < 0.02) continue;
        const alpha = Math.pow(1 - q, 0.7) * 0.95;
        if (f.flake) {
          if (nFlake < pool.max) { pool.add(x, y, z, 0.93, 0.975, 1.0, f.size * 1.55, alpha); nFlake++; }
        } else {
          if (nDot < sprinkles.max) { sprinkles.add(x, y, z, 0.94, 0.98, 1.0, f.size * 0.95, alpha * 0.9); nDot++; }
        }
      }
      pool.flush(); sprinkles.flush();
      if (age >= 0 && age < 0.45) {
        const q = age / 0.45;
        flash.material.opacity = (1 - q) * (1 - q) * 0.65;
        const sc = 0.5 + easeOutCubic(q) * 1.6;
        flash.scale.set(sc, sc, 1);
        flash.material.rotation += 0.02;
      } else {
        flash.material.opacity = 0;
      }
    }
    function end() { flakes = []; pool.begin(); pool.flush(); sprinkles.begin(); sprinkles.flush(); flash.material.opacity = 0; }
    return { trigger: trigger, update: update, end: end, setScale: function (px) { pool.mat.uniforms.uScale.value = px; sprinkles.mat.uniforms.uScale.value = px; } };
  }

  /* ==========================================================================
   * 发光螺旋粒子树 · 公共引擎
   * 参考 christmas-tree 的螺旋发光点云思路：多条螺旋丝带 + 层叠光环 + 锥内填充，
   * 全部由 GPU 点精灵绘制（双层辉光 shader，加色混合），再叠加 3D 挂饰与点击粒子。
   * ======================================================================== */
  const iconTexCache = {};
  /** 点击粒子图标贴图（白色剪影 + 柔光，颜色由粒子顶点色决定） */
  function makeIconCanvas(kind) {
    const SZ = 128;
    const c = makeCanvas(SZ, SZ);
    const g = c.getContext('2d');
    const r = SZ / 2;
    g.translate(r, r);
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#ffffff';
    g.shadowColor = 'rgba(255,255,255,0.85)';
    g.shadowBlur = SZ * 0.12;
    if (kind === 'heart') {
      g.beginPath();
      g.moveTo(0, 34);
      g.bezierCurveTo(-54, -6, -38, -48, 0, -18);
      g.bezierCurveTo(38, -48, 54, -6, 0, 34);
      g.closePath();
      g.fill();
      const grd = g.createRadialGradient(-9, -10, 0, -9, -10, 26);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(-9, -10, 26, 0, TAU); g.fill();
    } else if (kind === 'star') {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? r * 0.84 : r * 0.36;
        const a = -Math.PI / 2 + (i / 10) * TAU;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.52);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(0, 0, r * 0.52, 0, TAU); g.fill();
    } else if (kind === 'coin') {
      g.beginPath(); g.arc(0, 0, r * 0.8, 0, TAU); g.fill();
      g.shadowBlur = 0;
      g.globalCompositeOperation = 'destination-out';
      g.lineWidth = r * 0.085;
      g.beginPath(); g.arc(0, 0, r * 0.54, 0, TAU); g.stroke();
      const q = r * 0.2;
      g.fillRect(-q, -q, q * 2, q * 2);
      g.globalCompositeOperation = 'source-over';
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    return canvasTexture(c, { anisotropy: 2 });
  }
  function getIconTexture(kind) {
    if (!iconTexCache[kind]) {
      iconTexCache[kind] = makeIconCanvas(kind);
      iconTexCache[kind].userData.keep = true;
    }
    return iconTexCache[kind];
  }

  /** 树后柔光晕（不随树旋转，位于 world 层） */
  function addBackHalo(world, color, size, opacity) {
    const sp = new T.Sprite(new T.SpriteMaterial({
      map: shared.tex.glow, color: color, transparent: true, opacity: opacity == null ? 0.36 : opacity,
      blending: T.AdditiveBlending, depthWrite: false, depthTest: false
    }));
    sp.position.set(0, 1.62, -0.75);
    sp.scale.set(size || 4.6, size || 4.6, 1);
    sp.renderOrder = 1;
    world.add(sp);
    return sp;
  }

  /** 底部同心光环：细碎发光粒子围成数圈，缓慢反向旋转 */
  function addGroundRings(world, cfg) {
    cfg = cfg || {};
    const group = new T.Group();
    group.position.y = 0.032;
    const rings = [];
    const radii = [1.18, 1.46, 1.78];
    const colors = cfg.colors || [0xffe0b0, 0xffb890, 0xa8e0ff];
    const rng = mulberry32(0x9A7D + (cfg.salt || 0));
    const count = S.compact ? 240 : 400;
    for (let ri = 0; ri < radii.length; ri++) {
      const pos = new Float32Array(count * 3);
      const rad = radii[ri];
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + (rng() - 0.5) * 0.06;
        const rr = rad + (rng() - 0.5) * 0.13;
        pos[i * 3] = Math.cos(a) * rr;
        pos[i * 3 + 1] = (rng() - 0.5) * 0.025;
        pos[i * 3 + 2] = Math.sin(a) * rr;
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      const mat = new T.PointsMaterial({
        color: colors[ri % colors.length], size: 0.055, map: shared.tex.glow,
        transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true
      });
      const pts = new T.Points(geo, mat);
      pts.frustumCulled = false;
      pts.userData.speed = (ri % 2 === 0 ? 1 : -1) * (0.05 + ri * 0.022);
      group.add(pts);
      rings.push(pts);
    }
    world.add(group);
    return {
      group: group,
      update: function (env) {
        const vis = clamp((env.t - 1.1) / 2.4, 0, 1);
        const boost = env.pulse ? 1 + Math.exp(-env.pulse.age * 3.2) * 0.8 : 1;
        for (let i = 0; i < rings.length; i++) {
          const r = rings[i];
          r.rotation.y = env.clock * r.userData.speed;
          r.material.opacity = 0.46 * vis * (0.78 + 0.22 * Math.sin(env.clock * 1.2 + i * 1.7)) * boost;
        }
      }
    };
  }

  /** 点击涟漪：2~3 圈扩散光环 + 点击点爆闪 */
  function createTapRipple(world, opts) {
    opts = opts || {};
    const colors = opts.colors || [0xffe2b0, 0xffffff];
    const rings = [];
    for (let i = 0; i < colors.length; i++) {
      const sp = makeRingSprite(colors[i], 0.4, 0);
      sp.position.set(0, 1.5, 0.3 - i * 0.03);
      world.add(sp);
      rings.push(sp);
    }
    const flash = makeStarGlow(opts.flashColor == null ? 0xfff0c8 : opts.flashColor, 0.4);
    flash.material.opacity = 0;
    flash.position.set(0, 1.5, 0.42);
    world.add(flash);
    function trigger(p) {
      const cx = clamp(p.world.x, -0.95, 0.95), cy = clamp(p.world.y, 0.55, 2.6);
      for (let i = 0; i < rings.length; i++) rings[i].position.set(cx, cy, 0.32 - i * 0.03);
      flash.position.set(cx, cy, 0.42);
    }
    function end() {
      for (let i = 0; i < rings.length; i++) rings[i].material.opacity = 0;
      flash.material.opacity = 0;
    }
    function update(age) {
      if (age < 0) { end(); return; }
      for (let i = 0; i < rings.length; i++) {
        const d = i * (opts.stagger == null ? 0.09 : opts.stagger);
        const dur = (opts.dur == null ? 1.05 : opts.dur) + i * 0.12;
        const q = (age - d) / dur;
        if (q <= 0 || q >= 1) { rings[i].material.opacity = 0; continue; }
        const e = easeOutCubic(q);
        rings[i].material.opacity = Math.pow(1 - q, 2) * (opts.alpha == null ? 0.5 : opts.alpha) * (1 - i * 0.16);
        const sc = 0.35 + e * (opts.size == null ? 2.6 : opts.size) + i * 0.32;
        rings[i].scale.set(sc, sc, 1);
      }
      if (age < 0.5) {
        const q = age / 0.5;
        flash.material.opacity = (1 - q) * (1 - q) * (opts.flash == null ? 0.55 : opts.flash);
        const sc = 0.5 + easeOutCubic(q) * (opts.flashSize == null ? 2.0 : opts.flashSize);
        flash.scale.set(sc, sc, 1);
      } else {
        flash.material.opacity = 0;
      }
    }
    return { trigger: trigger, end: end, update: update };
  }

  /** 通用点击粒子爆发（可用任意图标/光点贴图；gravity 为负即上浮） */
  function createSparkBurst(world, opts) {
    opts = opts || {};
    const max = opts.max || 96;
    const pool = createPointPool(max, {
      additive: opts.additive !== false, map: opts.map || shared.tex.glow,
      parent: world, renderOrder: opts.renderOrder || 28
    });
    let list = [];
    function trigger(cx, cy, n, cList, cfg) {
      cfg = cfg || {};
      const rr = cfg.rng || Math.random;
      list = [];
      const spMin = cfg.spMin == null ? 0.2 : cfg.spMin;
      const spMax = cfg.spMax == null ? 0.8 : cfg.spMax;
      const lMin = cfg.lifeMin == null ? 0.7 : cfg.lifeMin;
      const lMax = cfg.lifeMax == null ? 1.4 : cfg.lifeMax;
      const sMin = cfg.sizeMin == null ? 0.04 : cfg.sizeMin;
      const sMax = cfg.sizeMax == null ? 0.085 : cfg.sizeMax;
      for (let i = 0; i < n; i++) {
        const ang = rr() * TAU;
        const sp = spMin + rr() * (spMax - spMin);
        const c = cList[Math.floor(rr() * cList.length)];
        list.push({
          x: cx + (rr() - 0.5) * (cfg.jitterX || 0),
          y: cy + (rr() - 0.5) * (cfg.jitterY || 0),
          z: (cfg.z == null ? 0.26 : cfg.z) + (rr() - 0.5) * 0.3,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp * (cfg.vMul == null ? 0.85 : cfg.vMul) + (cfg.up == null ? 0.12 : cfg.up),
          vz: (rr() - 0.5) * 0.4,
          delay: rr() * (cfg.maxDelay == null ? 0.1 : cfg.maxDelay),
          life: lMin + rr() * (lMax - lMin),
          size: sMin + rr() * (sMax - sMin),
          c: c,
          g: cfg.gravity == null ? 0.26 : cfg.gravity,
          sway: cfg.sway || 0,
          ph: rr() * TAU
        });
      }
    }
    function update(age) {
      pool.begin();
      if (list.length && age >= 0) {
        for (let i = 0; i < list.length; i++) {
          const q = list[i];
          const a = age - q.delay;
          if (a <= 0 || a >= q.life) continue;
          const k = a / q.life;
          const x = q.x + q.vx * a + Math.sin(a * 2.4 + q.ph) * q.sway * a;
          const y = q.y + q.vy * a - q.g * a * a;
          if (y < 0.03) continue;
          const z = q.z + q.vz * a;
          const fade = Math.pow(1 - k, 1.3);
          const s = q.size * (1 - k * 0.3);
          pool.add(x, y, z, q.c[0], q.c[1], q.c[2], s * 1.9, fade * 0.3);
          pool.add(x, y, z, q.c[0], q.c[1], q.c[2], s, fade);
        }
      }
      pool.flush();
    }
    function end() { list = []; pool.begin(); pool.flush(); }
    return { trigger: trigger, update: update, end: end, pool: pool };
  }

  /**
   * 构建螺旋粒子树主体。
   * cfg:
   *   salt        随机种子盐
   *   stops       [[t, '#hex'], ...] 由树脚(0)到树顶(1)的颜色渐变
   *   accent2     第二点缀色
   *   strands     螺旋丝带条数；turns 螺旋圈数；rings 层叠光环层数
   *   counts      { compact, desktop } 粒子总数
   *   pointSize   基础点尺寸（世界单位）
   *   maxR        底部半径
   *   twinkleRate 大亮点比例
   */
  function buildSpiralTreeBase(cfg, rng) {
    const g = new T.Group();
    const slim = S.V.slim || 1;
    const yBase = cfg.yBase == null ? 0.46 : cfg.yBase;
    const yTop = cfg.yTop == null ? 2.86 : cfg.yTop;
    const H = yTop - yBase;
    const maxR = (cfg.maxR == null ? 0.98 : cfg.maxR) * slim * (S.compact ? 0.97 : 1);
    function coneR(f) { return maxR * Math.pow(Math.max(0.002, 1 - clamp(f, 0, 1)), 0.88); }
    function yAt(f) { return yBase + clamp(f, 0, 1) * H; }

    const stops = cfg.stops.map(function (s) { return { t: s[0], c: new T.Color(s[1]) }; });
    const cTmp = new T.Color();
    function grad(f) {
      let i = 0;
      while (i < stops.length - 2 && f > stops[i + 1].t) i++;
      const a = stops[i], b = stops[i + 1];
      const k = clamp((f - a.t) / Math.max(1e-5, b.t - a.t), 0, 1);
      cTmp.copy(a.c).lerp(b.c, k);
      return cTmp;
    }
    const accent = S.accentColor.clone();
    const accent2 = new T.Color(cfg.accent2 || '#ffffff');
    const counts = cfg.counts || {};
    const total = S.compact ? (counts.compact || 8600) : (counts.desktop || 15000);
    const nSpiral = Math.round(total * (cfg.spiralFrac == null ? 0.62 : cfg.spiralFrac));
    const nRings = Math.round(total * (cfg.ringFrac == null ? 0.24 : cfg.ringFrac));
    const nFill = Math.max(0, total - nSpiral - nRings);

    const pos = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const size = new Float32Array(total);
    const phase = new Float32Array(total);
    let w = 0;
    const tmp = new T.Color();
    const baseSize = (cfg.pointSize == null ? 0.026 : cfg.pointSize) * (S.compact ? 1.1 : 1);
    const twRate = cfg.twinkleRate == null ? 0.03 : cfg.twinkleRate;
    function put(x, y, z, c, s, ph) {
      if (w >= total) return;
      pos[w * 3] = x; pos[w * 3 + 1] = y; pos[w * 3 + 2] = z;
      col[w * 3] = c.r; col[w * 3 + 1] = c.g; col[w * 3 + 2] = c.b;
      size[w] = s; phase[w] = ph;
      w++;
    }

    // 1) 螺旋丝带：多条螺旋从树脚绕到树顶，构成主要轮廓
    const strands = cfg.strands || 6;
    const turns = cfg.turns || 7.5;
    const strandOff = cfg.strandPhase == null ? 0.65 : cfg.strandPhase;
    for (let i = 0; i < nSpiral; i++) {
      const st = i % strands;
      const f = Math.pow(rng(), 0.88) * 0.992 + 0.004;
      const az = f * turns * TAU + (st / strands) * TAU + strandOff + (rng() - 0.5) * 0.16;
      const radial = 0.93 + rng() * 0.1;
      const r = coneR(f) * radial;
      tmp.copy(grad(f));
      const roll = rng();
      if (roll < 0.035) tmp.copy(accent);
      else if (roll < 0.055) tmp.copy(accent2);
      tmp.offsetHSL((rng() - 0.5) * 0.018, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.06);
      tmp.multiplyScalar(0.86 + rng() * 0.34);
      const big = rng() < twRate;
      const sz = big ? baseSize * (2.0 + rng() * 1.6) : baseSize * (0.62 + rng() * 0.8);
      put(Math.cos(az) * r, yAt(f) + (rng() - 0.5) * 0.028, Math.sin(az) * r, tmp, sz, rng() * TAU);
    }

    // 2) 层叠光环：若干离散高度的水平环，边缘略带波动
    const layers = cfg.rings || 13;
    for (let i = 0; i < nRings; i++) {
      const li = Math.floor(rng() * layers);
      const f = clamp((li + 0.5 + (rng() - 0.5) * 0.55) / layers, 0, 1);
      const az = rng() * TAU;
      const r = coneR(f) * (0.95 + rng() * 0.09);
      tmp.copy(grad(f));
      if (rng() < 0.04) tmp.copy(accent);
      tmp.offsetHSL((rng() - 0.5) * 0.02, (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.05);
      tmp.multiplyScalar(0.9 + rng() * 0.35);
      const big = rng() < twRate;
      const sz = big ? baseSize * (2.1 + rng() * 1.7) : baseSize * (0.66 + rng() * 0.78);
      const y = yAt(f) + Math.sin(az * 5 + li * 1.7) * 0.012 + (rng() - 0.5) * 0.02;
      put(Math.cos(az) * r, y, Math.sin(az) * r, tmp, sz, rng() * TAU);
    }

    // 3) 锥内填充：颜色压暗，赋予树体体积感与通透层次
    for (let i = 0; i < nFill; i++) {
      const f = Math.pow(rng(), 0.82) * 0.97 + 0.01;
      const az = rng() * TAU;
      const r = coneR(f) * Math.sqrt(rng()) * 0.95;
      tmp.copy(grad(f)).multiplyScalar(0.52 + rng() * 0.3);
      const big = rng() < 0.012;
      const sz = big ? baseSize * 1.7 : baseSize * (0.5 + rng() * 0.6);
      put(Math.cos(az) * r, yAt(f), Math.sin(az) * r, tmp, sz, rng() * TAU);
    }

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new T.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new T.BufferAttribute(phase, 1));

    const uniforms = {
      uScale: { value: 1000 }, uTime: { value: 0 }, uMaxY: { value: 99 },
      uBoost: { value: 1 }, uFade: { value: 1 }, uAmp: { value: cfg.floatAmp == null ? 0.006 : cfg.floatAmp }
    };
    const mat = new T.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aPhase;',
        'uniform float uScale, uTime, uMaxY, uBoost, uFade, uAmp;',
        'varying vec3 vColor; varying float vAlpha; varying float vY;',
        'void main(){',
        '  vec3 p = position;',
        '  float w = uAmp * (0.35 + 0.65 * abs(sin(aPhase * 2.7 + 1.3)));',
        '  p.x += sin(uTime * 0.62 + aPhase * 2.0) * w;',
        '  p.y += cos(uTime * 0.5 + aPhase * 3.1) * w * 0.7;',
        '  p.z += cos(uTime * 0.58 + aPhase * 2.3) * w;',
        '  vY = p.y;',
        '  float tw = 0.5 + 0.5 * sin(uTime * (1.1 + 1.5 * fract(aPhase * 3.7)) + aPhase * 5.0);',
        '  vAlpha = uFade * (0.62 + 0.38 * tw);',
        '  vColor = aColor * (0.92 + 0.22 * tw) * (0.85 + 0.55 * (uBoost - 1.0));',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = aSize * uScale * (0.78 + 0.4 * tw) * (1.0 + 0.35 * (uBoost - 1.0)) / max(0.35, -mv.z);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uMaxY;',
        'varying vec3 vColor; varying float vAlpha; varying float vY;',
        'void main(){',
        '  if (vY > uMaxY) discard;',
        '  vec2 uv = gl_PointCoord - 0.5;',
        '  float d = length(uv) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float core = smoothstep(0.42, 0.0, d);',
        '  float halo = pow(max(0.0, 1.0 - d), 1.75);',
        '  float a = (core * 0.95 + halo * 0.5) * vAlpha;',
        '  vec3 c = mix(vColor, vec3(1.0), core * 0.35);',
        '  gl_FragColor = vec4(c, a);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    const points = new T.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 3;
    g.add(points);

    return {
      group: g, points: points, mat: mat, uniforms: uniforms,
      yBase: yBase, yTop: yTop, H: H, maxR: maxR, coneR: coneR, yAt: yAt,
      grad: grad, baseSize: baseSize
    };
  }

  /** 心形树顶（粉彩树用）：实体双面心 + 柔光 + 十字星芒 + 绽放环 */
  function attachHeartTopper(group, cfg) {
    cfg = cfg || {};
    const y = cfg.y == null ? 2.98 : cfg.y;
    const color = cfg.color == null ? 0xff88b0 : cfg.color;
    const mat = new T.MeshPhysicalMaterial({
      color: color, roughness: 0.18, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1,
      emissive: color, emissiveIntensity: 0.3, envMapIntensity: 1.3
    });
    const rootG = new T.Group();
    rootG.position.set(0, y, 0);
    const inner = new T.Group();
    const sz = cfg.scale == null ? 0.19 : cfg.scale;
    for (let k = 0; k < 2; k++) {
      const m = new T.Mesh(shared.geo.heart, mat);
      m.scale.setScalar(sz);
      m.rotation.y = k * Math.PI / 2;
      inner.add(m);
    }
    rootG.add(inner);
    group.add(rootG);
    const glow = makeStarGlow(cfg.glowColor == null ? 0xff9cc0 : cfg.glowColor, cfg.glowSize == null ? 1.3 : cfg.glowSize);
    glow.position.set(0, y, 0.06);
    group.add(glow);
    const cross = makeCrossStar(cfg.crossColor == null ? 0xffe6f0 : cfg.crossColor, cfg.crossSize == null ? 1.6 : cfg.crossSize);
    cross.position.set(0, y, 0.07);
    group.add(cross);
    const ring = makeRingSprite(cfg.ringColor == null ? 0xffd0e0 : cfg.ringColor, 0.6, 0);
    ring.position.set(0, y, 0.08);
    group.add(ring);
    return {
      star: rootG, glow: glow, cross: cross, ring: ring, y: y,
      glowBase: cfg.glowSize == null ? 1.3 : cfg.glowSize,
      crossBase: cfg.crossSize == null ? 1.6 : cfg.crossSize
    };
  }

  /** 「福」字贴图（红灯笼用） */
  function makeFuTexture() {
    const sz = 128;
    const c = makeCanvas(sz, sz);
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,214,120,0.96)';
    g.font = '700 74px "Noto Serif SC","Source Han Serif SC","Songti SC",SimSun,serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(255,196,90,0.85)';
    g.shadowBlur = 8;
    g.fillText('福', sz / 2, sz / 2 + 4);
    return canvasTexture(c, { anisotropy: 4 });
  }

  /* ==========================================================================
   * 树下小物 · 每棵树专属的 3D 小物件（替代原先统一的礼盒）
   * 所有造型均由 Three.js 基础几何体 + 程序化贴图拼装，无外部模型/图片。
   * 约定：每个 make* 返回的 Group 以「底部中心」为原点（y=0 贴地），默认面向 +z。
   * ======================================================================== */
  const itemTexCache = {};
  function getItemTex(key, factory) {
    if (!itemTexCache[key]) {
      const t = factory();
      t.userData.keep = true;
      itemTexCache[key] = t;
    }
    return itemTexCache[key];
  }

  /** 键盘贴图：深色底板 + 多行小键帽 */
  function makeKeyboardTexture() {
    const W = 256, H = 96;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    g.fillStyle = '#16232b';
    g.fillRect(0, 0, W, H);
    const rng = mulberry32(0x4B3B0A);
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const y = 8 + r * 21;
      const cols = r === rows - 1 ? 10 : 12;
      for (let k = 0; k < cols; k++) {
        const w = r === rows - 1 && k === 4 ? 56 : 15;
        const x = 8 + k * (W - 16) / cols + (k > 4 && r === rows - 1 ? 41 : 0);
        if (x + w > W - 6) continue;
        const shade = 48 + Math.floor(rng() * 18);
        g.fillStyle = 'rgb(' + shade + ',' + (shade + 22) + ',' + (shade + 30) + ')';
        g.beginPath();
        g.roundRect ? g.roundRect(x, y, w, 15, 3) : g.rect(x, y, w, 15);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.07)';
        g.fillRect(x + 2, y + 2, w - 4, 2);
      }
    }
    return canvasTexture(c, { anisotropy: 4 });
  }

  /** 代码屏幕贴图：深色底 + 缩进彩色代码条 + 顶部窗口点与一颗小星 */
  function makeCodeScreenTexture() {
    const W = 256, H = 160;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#071a22');
    bg.addColorStop(1, '#0b2a30');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // 顶部窗口栏
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(0, 0, W, 20);
    const dots = ['#ff7a7a', '#ffd166', '#7fe0b4'];
    for (let i = 0; i < 3; i++) {
      g.fillStyle = dots[i];
      g.beginPath(); g.arc(12 + i * 12, 10, 3.5, 0, TAU); g.fill();
    }
    // 代码行
    const cols = ['#8fe0b4', '#ffd58a', '#8fd8ff', '#ffb3c8', '#e8f0e8', '#c9b6ff'];
    const rng = mulberry32(0xC0DE55);
    for (let line = 0; line < 9; line++) {
      let x = 14 + (line % 4 === 0 ? 0 : 10 + (line % 3) * 8);
      const y = 34 + line * 13;
      if (line === 4) x += 12;
      if (line === 7) x += 18;
      const segs = 1 + Math.floor(rng() * 3);
      for (let s = 0; s < segs; s++) {
        const w = 16 + rng() * 46;
        g.fillStyle = cols[Math.floor(rng() * cols.length)];
        g.globalAlpha = 0.88;
        g.beginPath();
        if (g.roundRect) g.roundRect(x, y, w, 5, 2.5); else g.rect(x, y, w, 5);
        g.fill();
        x += w + 7;
        if (x > W - 20) break;
      }
    }
    g.globalAlpha = 1;
    // 右下角一颗发光小星
    g.fillStyle = '#ffe6a0';
    g.shadowColor = 'rgba(255,220,140,0.9)';
    g.shadowBlur = 8;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? 9 : 4;
      const a = -Math.PI / 2 + (i / 10) * TAU;
      const x = W - 30 + Math.cos(a) * rr, y = H - 26 + Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
    return canvasTexture(c, { anisotropy: 4 });
  }

  /** 竖条纹贴图（爆米花桶等） */
  function makeStripeTexture(c1, c2, n) {
    const W = 256, H = 128;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    g.fillStyle = c1;
    g.fillRect(0, 0, W, H);
    g.fillStyle = c2;
    const sw = W / n;
    for (let i = 0; i < n; i += 2) {
      g.fillRect(i * sw, 0, sw, H);
    }
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(0, 0, W, 10);
    g.fillRect(0, H - 10, W, 10);
    return canvasTexture(c, { wrapS: T.RepeatWrapping, anisotropy: 4 });
  }

  /** 零食袋贴纸（圆角矩形 + 斜纹 + 薯片 + 字样），透明边角露出袋体本色 */
  function makeSnackLabelTexture(c1, c2, accent) {
    const SZ = 192;
    const c = makeCanvas(SZ, SZ);
    const g = c.getContext('2d');
    const r = 26;
    g.save();
    g.beginPath();
    if (g.roundRect) g.roundRect(10, 10, SZ - 20, SZ - 20, r);
    else { g.moveTo(10 + r, 10); g.arcTo(SZ - 10, 10, SZ - 10, SZ - 10, r); g.arcTo(SZ - 10, SZ - 10, 10, SZ - 10, r); g.arcTo(10, SZ - 10, 10, 10, r); g.arcTo(10, 10, SZ - 10, 10, r); g.closePath(); }
    g.clip();
    const lg = g.createLinearGradient(0, 0, SZ, SZ);
    lg.addColorStop(0, c1);
    lg.addColorStop(1, c2);
    g.fillStyle = lg;
    g.fillRect(0, 0, SZ, SZ);
    // 斜向浅色条纹
    g.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = -6; i < 10; i++) {
      g.save();
      g.translate(i * 30, 0);
      g.rotate(0.5);
      g.fillRect(0, -60, 12, 320);
      g.restore();
    }
    // 三片薯片
    for (let i = 0; i < 3; i++) {
      const cx = 96 + (i - 1) * 34, cy = 88 - Math.abs(i - 1) * 12;
      g.save();
      g.translate(cx, cy);
      g.rotate((i - 1) * 0.35);
      g.fillStyle = '#ffd27a';
      g.strokeStyle = '#e0a64a';
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(0, 0, 28, 19, 0, 0, TAU);
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath();
      g.ellipse(-7, -5, 11, 5, -0.3, 0, TAU);
      g.fill();
      g.restore();
    }
    // 顶部小星与底部字样
    g.fillStyle = accent;
    g.font = '900 34px "Arial Black",Arial,"Microsoft YaHei",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(60,26,10,0.55)';
    g.strokeText('YUM!', SZ / 2, 152);
    g.fillText('YUM!', SZ / 2, 152);
    g.restore();
    // 白色描边
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 5;
    g.beginPath();
    if (g.roundRect) g.roundRect(12, 12, SZ - 24, SZ - 24, r - 2);
    g.stroke();
    return canvasTexture(c, { anisotropy: 4 });
  }

  /** 把物件放到 world 层：隐藏，随生长在 62% 之后缩放出现 */
  function addItems(world, list) {
    const group = new T.Group();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const obj = it.make();
      // 统一略向外、向前摆一点并放大，避免被积雪埋住、让镜头里看得清
      obj.position.set(it.x * 1.2, it.y == null ? 0 : it.y, it.z * 1.14);
      obj.rotation.y = it.rot || 0;
      obj.scale.multiplyScalar(it.s == null ? 1.28 : it.s);
      group.add(obj);
    }
    group.visible = false;
    world.add(group);
    return group;
  }

  /** 玩具小熊（坐姿）：圆头圆耳、奶油肚皮、蝴蝶结，约 0.35 高 */
  function makeTeddy(fur, bow, scale) {
    const g = new T.Group();
    const s = scale == null ? 0.95 : scale;
    const furMat = new T.MeshStandardMaterial({ color: fur, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.5 });
    const creamMat = new T.MeshStandardMaterial({ color: 0xfbeed8, roughness: 0.9, envMapIntensity: 0.45 });
    const darkMat = new T.MeshStandardMaterial({ color: 0x241a16, roughness: 0.32, metalness: 0.1 });
    const bowMat = new T.MeshStandardMaterial({ color: bow, roughness: 0.45, metalness: 0.08, envMapIntensity: 0.8 });
    const inner = new T.Group();
    function ball(mat, r, x, y, z, sx, sy, sz, rx, rz) {
      const m = new T.Mesh(new T.SphereGeometry(r, 18, 14), mat);
      m.position.set(x, y, z);
      if (sx != null) m.scale.set(sx, sy, sz);
      if (rx) m.rotation.x = rx;
      if (rz) m.rotation.z = rz;
      inner.add(m);
      return m;
    }
    // 身体与肚皮
    ball(furMat, 0.098, 0, 0.102, 0, 1, 1.06, 0.92);
    ball(creamMat, 0.07, 0, 0.095, 0.05, 1, 1.05, 0.52);
    // 头与耳朵
    ball(furMat, 0.092, 0, 0.252, 0.012);
    ball(furMat, 0.036, -0.07, 0.322, 0.0, 1, 1, 0.62);
    ball(furMat, 0.036, 0.07, 0.322, 0.0, 1, 1, 0.62);
    ball(creamMat, 0.021, -0.07, 0.322, 0.017, 1, 1, 0.5);
    ball(creamMat, 0.021, 0.07, 0.322, 0.017, 1, 1, 0.5);
    // 口鼻与眼睛
    ball(creamMat, 0.041, 0, 0.232, 0.078, 1, 0.82, 0.76);
    ball(darkMat, 0.013, 0, 0.242, 0.113, 1.15, 0.9, 0.8);
    ball(darkMat, 0.0105, -0.034, 0.268, 0.084);
    ball(darkMat, 0.0105, 0.034, 0.268, 0.084);
    ball(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }), 0.004, -0.037, 0.272, 0.092);
    ball(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }), 0.004, 0.031, 0.272, 0.092);
    // 手脚
    ball(furMat, 0.04, -0.098, 0.162, 0.022, 0.82, 1.25, 0.85, 0, -0.42);
    ball(furMat, 0.04, 0.098, 0.162, 0.022, 0.82, 1.25, 0.85, 0, 0.42);
    ball(furMat, 0.048, -0.058, 0.042, 0.055, 0.95, 0.78, 1.2);
    ball(furMat, 0.048, 0.058, 0.042, 0.055, 0.95, 0.78, 1.2);
    ball(creamMat, 0.024, -0.058, 0.048, 0.1, 1, 0.72, 0.42);
    ball(creamMat, 0.024, 0.058, 0.048, 0.1, 1, 0.72, 0.42);
    // 蝴蝶结
    const bL = ball(bowMat, 0.03, -0.036, 0.188, 0.066, 1.05, 0.62, 0.42, 0, -0.35);
    ball(bowMat, 0.03, 0.036, 0.188, 0.066, 1.05, 0.62, 0.42, 0, 0.35);
    ball(bowMat, 0.016, 0, 0.188, 0.076, 0.85, 0.85, 0.75);
    g.add(inner);
    g.scale.setScalar(s);
    return g;
  }

  /** 游戏手柄（竖立微后仰，正面朝相机）：双握把 + 十字键 + 彩色 ABXY + 双摇杆 */
  function makeGamepad(bodyColor, accentColor, scale) {
    const g = new T.Group();
    const inner = new T.Group();
    const bodyMat = new T.MeshStandardMaterial({ color: bodyColor, roughness: 0.42, metalness: 0.12, envMapIntensity: 0.9 });
    const darkMat = new T.MeshStandardMaterial({ color: 0x1c2530, roughness: 0.45, metalness: 0.2, envMapIntensity: 0.7 });
    const accMat = new T.MeshStandardMaterial({ color: accentColor, roughness: 0.38, metalness: 0.22, envMapIntensity: 0.9 });
    const greyMat = new T.MeshStandardMaterial({ color: 0x8a97a6, roughness: 0.5, metalness: 0.2 });
    // 主面板与左右握把
    const pad = new T.Mesh(new T.SphereGeometry(1, 22, 16), bodyMat);
    pad.scale.set(0.152, 0.082, 0.032);
    pad.position.set(0, 0.19, 0);
    inner.add(pad);
    for (let s = -1; s <= 1; s += 2) {
      const grip = new T.Mesh(new T.CapsuleGeometry(0.043, 0.08, 4, 12), bodyMat);
      grip.scale.z = 0.8;
      grip.position.set(s * 0.106, 0.128, 0);
      grip.rotation.z = s * 0.42;
      inner.add(grip);
    }
    // 肩键
    for (let s = -1; s <= 1; s += 2) {
      const sh = new T.Mesh(new T.BoxGeometry(0.062, 0.022, 0.034), accMat);
      sh.position.set(s * 0.076, 0.252, -0.004);
      sh.rotation.z = -s * 0.14;
      inner.add(sh);
    }
    // 十字键
    const dpV = new T.Mesh(new T.BoxGeometry(0.013, 0.044, 0.012), darkMat);
    dpV.position.set(-0.07, 0.2, 0.031);
    const dpH = new T.Mesh(new T.BoxGeometry(0.044, 0.013, 0.012), darkMat);
    dpH.position.set(-0.07, 0.2, 0.031);
    inner.add(dpV, dpH);
    // ABXY 彩色按键
    const btnDefs = [[0.068, 0.228, 0x57d68f], [0.09, 0.2, 0xff6f6b], [0.068, 0.172, 0x63b8ff], [0.046, 0.2, 0xffd166]];
    for (let i = 0; i < btnDefs.length; i++) {
      const bd = btnDefs[i];
      const m = new T.MeshStandardMaterial({ color: bd[2], roughness: 0.35, metalness: 0.1, emissive: bd[2], emissiveIntensity: 0.22 });
      const btn = new T.Mesh(new T.CylinderGeometry(0.0115, 0.0115, 0.012, 12), m);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(bd[0], bd[1], 0.031);
      inner.add(btn);
    }
    // 双摇杆
    for (let s = -1; s <= 1; s += 2) {
      const stem = new T.Mesh(new T.CylinderGeometry(0.012, 0.014, 0.016, 12), darkMat);
      stem.rotation.x = Math.PI / 2;
      stem.position.set(s * 0.026, 0.174, 0.034);
      inner.add(stem);
      const cap = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.008, 14), accMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(s * 0.026, 0.174, 0.043);
      inner.add(cap);
    }
    // 中间小键
    for (let s = -1; s <= 1; s += 2) {
      const mb = new T.Mesh(new T.CylinderGeometry(0.0065, 0.0065, 0.01, 10), greyMat);
      mb.rotation.x = Math.PI / 2;
      mb.position.set(s * 0.011, 0.232, 0.031);
      inner.add(mb);
    }
    inner.position.y = 0.045;
    g.add(inner);
    g.rotation.x = -0.26;      // 微微后仰，把玩面朝向镜头
    g.scale.setScalar(scale == null ? 0.98 : scale);
    return g;
  }

  /** 热饮马克杯（带杯碟）：咖啡 / 热可可，可选棉花糖 */
  function makeMug(cupColor, drinkColor, opts) {
    opts = opts || {};
    const g = new T.Group();
    const cupMat = new T.MeshStandardMaterial({ color: cupColor, roughness: 0.28, metalness: 0.04, envMapIntensity: 0.9 });
    const drinkMat = new T.MeshStandardMaterial({
      color: drinkColor, roughness: 0.35, metalness: 0.0,
      emissive: drinkColor, emissiveIntensity: 0.12, envMapIntensity: 0.6
    });
    const trimMat = new T.MeshStandardMaterial({ color: opts.trim == null ? 0xf2dcb8 : opts.trim, roughness: 0.4, metalness: 0.15 });
    // 杯碟
    const saucer = new T.Mesh(new T.CylinderGeometry(0.105, 0.085, 0.012, 24), cupMat);
    saucer.position.y = 0.006;
    g.add(saucer);
    // 杯身
    const body = new T.Mesh(new T.CylinderGeometry(0.072, 0.055, 0.148, 24), cupMat);
    body.position.y = 0.086;
    g.add(body);
    // 杯口与饮品
    const rim = new T.Mesh(new T.TorusGeometry(0.071, 0.007, 8, 24), cupMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.16;
    g.add(rim);
    const liquid = new T.Mesh(new T.CylinderGeometry(0.065, 0.065, 0.006, 24), drinkMat);
    liquid.position.y = 0.158;
    g.add(liquid);
    // 杯把
    const handle = new T.Mesh(new T.TorusGeometry(0.042, 0.011, 8, 18), cupMat);
    handle.position.set(0.086, 0.09, 0);
    g.add(handle);
    // 杯身装饰带
    const band = new T.Mesh(new T.CylinderGeometry(0.068, 0.062, 0.022, 24, 1, true), trimMat);
    band.position.y = 0.115;
    g.add(band);
    // 棉花糖或奶泡小点
    if (opts.marshmallow) {
      const mmMat = new T.MeshStandardMaterial({ color: 0xfff4e4, roughness: 0.8, emissive: 0x332211, emissiveIntensity: 0.15 });
      const poss = [[-0.022, 0.166, 0.012], [0.018, 0.166, -0.012], [0.004, 0.166, 0.024]];
      for (let i = 0; i < poss.length; i++) {
        const m = new T.Mesh(new T.SphereGeometry(0.017, 10, 8), mmMat);
        m.scale.y = 0.75;
        m.position.set(poss[i][0], poss[i][1], poss[i][2]);
        g.add(m);
      }
    } else {
      const foam = new T.Mesh(new T.TorusGeometry(0.05, 0.006, 6, 20), new T.MeshStandardMaterial({ color: 0xf2d8b0, roughness: 0.6 }));
      foam.rotation.x = Math.PI / 2;
      foam.position.y = 0.162;
      g.add(foam);
    }
    return g;
  }

  /** 打开的笔记本电脑：银色机身 + 发光代码屏 + 键盘贴图 */
  function makeLaptop(scale) {
    const g = new T.Group();
    const alu = new T.MeshStandardMaterial({ color: 0xd8e2e6, roughness: 0.34, metalness: 0.72, envMapIntensity: 1.15 });
    const dark = new T.MeshStandardMaterial({ color: 0x1d2a32, roughness: 0.55, metalness: 0.15 });
    const base = new T.Mesh(new T.BoxGeometry(0.35, 0.018, 0.235), alu);
    base.position.set(0, 0.009, 0);
    g.add(base);
    // 键盘
    const kbd = new T.Mesh(new T.PlaneGeometry(0.3, 0.108), new T.MeshBasicMaterial({ map: getItemTex('kbd', makeKeyboardTexture) }));
    kbd.rotation.x = -Math.PI / 2;
    kbd.position.set(0, 0.0192, -0.028);
    g.add(kbd);
    // 触控板
    const tp = new T.Mesh(new T.PlaneGeometry(0.085, 0.045), new T.MeshStandardMaterial({ color: 0xbfccd2, roughness: 0.22, metalness: 0.65 }));
    tp.rotation.x = -Math.PI / 2;
    tp.position.set(0, 0.0188, 0.072);
    g.add(tp);
    // 屏幕（铰链在后沿，向后仰）
    const lid = new T.Group();
    lid.position.set(0, 0.017, -0.112);
    const lidBack = new T.Mesh(new T.BoxGeometry(0.35, 0.218, 0.012), alu);
    lidBack.position.set(0, 0.109, 0);
    lid.add(lidBack);
    const bezel = new T.Mesh(new T.PlaneGeometry(0.335, 0.203), new T.MeshBasicMaterial({ color: 0x09171d }));
    bezel.position.set(0, 0.109, 0.0066);
    lid.add(bezel);
    const screen = new T.Mesh(new T.PlaneGeometry(0.305, 0.18), new T.MeshBasicMaterial({ map: getItemTex('code', makeCodeScreenTexture), toneMapped: false }));
    screen.position.set(0, 0.109, 0.0072);
    lid.add(screen);
    lid.rotation.x = -0.3;
    g.add(lid);
    g.scale.setScalar(scale == null ? 0.95 : scale);
    return g;
  }

  /** 两本叠放的精装书（书脊 + 米色书页 + 书签带） */
  function makeBooks() {
    const g = new T.Group();
    function book(w, h, d, coverColor, bandColor, x, z, ry, yBase) {
      const grp = new T.Group();
      const coverMat = new T.MeshStandardMaterial({ color: coverColor, roughness: 0.58, metalness: 0.05, envMapIntensity: 0.6 });
      const pageMat = new T.MeshStandardMaterial({ color: 0xf7f0dc, roughness: 0.88 });
      const bandMat = new T.MeshStandardMaterial({ color: bandColor, roughness: 0.45, metalness: 0.25 });
      // 上下封皮与书脊
      const topC = new T.Mesh(new T.BoxGeometry(w, h * 0.16, d), coverMat);
      topC.position.y = h * 0.92;
      const botC = new T.Mesh(new T.BoxGeometry(w, h * 0.16, d), coverMat);
      botC.position.y = h * 0.08;
      const spine = new T.Mesh(new T.BoxGeometry(w * 0.09, h, d), coverMat);
      spine.position.set(-w * 0.455, h * 0.5, 0);
      const pages = new T.Mesh(new T.BoxGeometry(w * 0.9, h * 0.72, d * 0.94), pageMat);
      pages.position.set(w * 0.04, h * 0.5, 0);
      const band = new T.Mesh(new T.BoxGeometry(w * 0.075, h * 1.012, d * 1.012), bandMat);
      band.position.set(-w * 0.28, h * 0.5, 0);
      grp.add(topC, botC, spine, pages, band);
      grp.position.set(x, yBase, z);
      grp.rotation.y = ry || 0;
      return grp;
    }
    g.add(book(0.23, 0.046, 0.155, 0x1d6f52, 0xffd36e, -0.012, 0.0, -0.18, 0));
    g.add(book(0.2, 0.04, 0.14, 0xf2e4c4, 0xc84a3c, 0.02, 0.012, 0.22, 0.046));
    // 书签带
    const mark = new T.Mesh(new T.BoxGeometry(0.014, 0.006, 0.075), new T.MeshStandardMaterial({ color: 0xff6f5a, roughness: 0.5 }));
    mark.position.set(0.075, 0.088, 0.072);
    g.add(mark);
    return g;
  }

  /** 珍珠奶茶：奶茶色杯身 + 杯套 + 珍珠 + 奶盖 + 透明半球盖 + 吸管 */
  function makeBoba(teaColor, accentColor, topColor) {
    const g = new T.Group();
    const tea = new T.MeshStandardMaterial({ color: teaColor, roughness: 0.36, metalness: 0.0, envMapIntensity: 0.65 });
    const sleeve = new T.MeshStandardMaterial({ color: accentColor, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.6 });
    const pearl = new T.MeshStandardMaterial({ color: 0x33201a, roughness: 0.25, metalness: 0.08, envMapIntensity: 0.9 });
    const foam = new T.MeshStandardMaterial({ color: topColor, roughness: 0.55, envMapIntensity: 0.5 });
    const plastic = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.26, clearcoat: 1, depthWrite: false });
    const straw = new T.MeshStandardMaterial({ color: accentColor, roughness: 0.35, metalness: 0.05 });
    // 杯身（上宽下窄）
    const cup = new T.Mesh(new T.CylinderGeometry(0.066, 0.05, 0.2, 26), tea);
    cup.position.y = 0.1;
    g.add(cup);
    // 底部珍珠（贴在杯壁外侧一圈，正面可见）
    const rng = mulberry32(0xB0BA11);
    for (let i = 0; i < 12; i++) {
      const a = -1.35 + (i / 11) * 2.7 + (rng() - 0.5) * 0.12;
      const y = 0.022 + rng() * 0.06 + (Math.abs(a) < 0.6 ? 0.05 : 0.0);
      const rr = 0.047 + (y - 0.022) * 0.09;
      const p = new T.Mesh(new T.SphereGeometry(0.0135, 10, 8), pearl);
      p.position.set(Math.sin(a) * rr, y, Math.cos(a) * rr);
      g.add(p);
    }
    // 杯套
    const sl = new T.Mesh(new T.CylinderGeometry(0.0635, 0.0565, 0.072, 26, 1, true), sleeve);
    sl.position.y = 0.105;
    g.add(sl);
    // 奶盖
    const cap = new T.Mesh(new T.CylinderGeometry(0.067, 0.067, 0.018, 26), foam);
    cap.position.y = 0.205;
    g.add(cap);
    // 透明半球盖
    const dome = new T.Mesh(new T.SphereGeometry(0.066, 20, 10, 0, TAU, 0, Math.PI / 2), plastic);
    dome.position.y = 0.213;
    dome.renderOrder = 3;
    g.add(dome);
    // 吸管
    const st = new T.Mesh(new T.CylinderGeometry(0.0115, 0.0115, 0.17, 12), straw);
    st.position.set(0.022, 0.305, 0.005);
    st.rotation.z = -0.2;
    st.rotation.x = 0.08;
    g.add(st);
    return g;
  }

  /** 薯片零食袋：鼓起的袋体 + 上下封口 + 正面贴纸 */
  function makeSnackBag(bagColor, labelC1, labelC2, accent) {
    const g = new T.Group();
    const bagMat = new T.MeshStandardMaterial({ color: bagColor, roughness: 0.52, metalness: 0.18, envMapIntensity: 0.75 });
    const sealMat = new T.MeshStandardMaterial({ color: bagColor, roughness: 0.4, metalness: 0.3, envMapIntensity: 0.8 });
    const body = new T.Mesh(new T.SphereGeometry(1, 22, 18), bagMat);
    body.scale.set(0.094, 0.126, 0.044);
    body.position.y = 0.152;
    g.add(body);
    const sealT = new T.Mesh(new T.BoxGeometry(0.126, 0.018, 0.016), sealMat);
    sealT.position.y = 0.283;
    g.add(sealT);
    const sealB = new T.Mesh(new T.BoxGeometry(0.126, 0.016, 0.016), sealMat);
    sealB.position.y = 0.021;
    g.add(sealB);
    // 袋口压纹
    for (let i = 0; i < 5; i++) {
      const ridge = new T.Mesh(new T.BoxGeometry(0.108, 0.004, 0.02), sealMat);
      ridge.position.set(0, 0.292 + (i % 2) * 0.006 - 0.002, 0);
      g.add(ridge);
    }
    const label = new T.Mesh(
      new T.PlaneGeometry(0.155, 0.155),
      new T.MeshBasicMaterial({
        map: getItemTex('snack-' + labelC1 + '-' + labelC2, function () { return makeSnackLabelTexture(labelC1, labelC2, accent); }),
        transparent: true, alphaTest: 0.02
      })
    );
    label.position.set(0, 0.156, 0.0425);
    g.add(label);
    return g;
  }

  /** 汽水易拉罐：金属罐身 + 上下卷边 + 拉环 + 标签带 */
  function makeCan(bodyColor, bandColor, scale) {
    const g = new T.Group();
    const metal = new T.MeshStandardMaterial({ color: 0xc9d4da, roughness: 0.22, metalness: 0.9, envMapIntensity: 1.3 });
    const bodyMat = new T.MeshStandardMaterial({ color: bodyColor, roughness: 0.28, metalness: 0.55, envMapIntensity: 1.15 });
    const bandMat = new T.MeshStandardMaterial({ color: bandColor, roughness: 0.32, metalness: 0.35, envMapIntensity: 1.0 });
    const body = new T.Mesh(new T.CylinderGeometry(0.041, 0.041, 0.15, 24), bodyMat);
    body.position.y = 0.078;
    g.add(body);
    const band = new T.Mesh(new T.CylinderGeometry(0.0422, 0.0422, 0.06, 24, 1, true), bandMat);
    band.position.y = 0.082;
    g.add(band);
    const rimB = new T.Mesh(new T.CylinderGeometry(0.043, 0.041, 0.012, 24), metal);
    rimB.position.y = 0.006;
    g.add(rimB);
    const rimT = new T.Mesh(new T.CylinderGeometry(0.042, 0.043, 0.014, 24), metal);
    rimT.position.y = 0.156;
    g.add(rimT);
    const lid = new T.Mesh(new T.CylinderGeometry(0.036, 0.036, 0.004, 24), metal);
    lid.position.y = 0.163;
    g.add(lid);
    const tab = new T.Mesh(new T.BoxGeometry(0.02, 0.004, 0.01), metal);
    tab.position.set(0.002, 0.168, 0.004);
    tab.rotation.y = 0.4;
    g.add(tab);
    g.scale.setScalar(scale == null ? 1.12 : scale);
    return g;
  }

  /** 小雪人摆件：两层雪球 + 礼帽 + 胡萝卜鼻 + 红围巾 + 树枝手 */
  function makeSnowman(scale) {
    const g = new T.Group();
    const snow = new T.MeshStandardMaterial({ color: 0xf2f9ff, roughness: 0.78, metalness: 0.0, emissive: 0x24384a, emissiveIntensity: 0.35, envMapIntensity: 0.6 });
    const coal = new T.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.35, metalness: 0.1 });
    const hatMat = new T.MeshStandardMaterial({ color: 0x232b36, roughness: 0.55, metalness: 0.1 });
    const red = new T.MeshStandardMaterial({ color: 0xe8403a, roughness: 0.55, metalness: 0.04 });
    const carrot = new T.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.5 });
    const twig = new T.MeshStandardMaterial({ color: 0x6b4728, roughness: 0.85 });
    const b1 = new T.Mesh(new T.SphereGeometry(0.074, 20, 16), snow);
    b1.position.y = 0.072;
    b1.scale.y = 0.94;
    g.add(b1);
    const b2 = new T.Mesh(new T.SphereGeometry(0.055, 18, 14), snow);
    b2.position.y = 0.17;
    g.add(b2);
    const b3 = new T.Mesh(new T.SphereGeometry(0.042, 18, 14), snow);
    b3.position.y = 0.248;
    g.add(b3);
    // 眼睛、嘴与纽扣
    for (let s = -1; s <= 1; s += 2) {
      const eye = new T.Mesh(new T.SphereGeometry(0.006, 8, 6), coal);
      eye.position.set(s * 0.016, 0.262, 0.037);
      g.add(eye);
    }
    for (let s = -1; s <= 1; s += 2) {
      const btn = new T.Mesh(new T.SphereGeometry(0.0062, 8, 6), coal);
      btn.position.set(0, 0.19 + s * 0.026, 0.052);
      g.add(btn);
    }
    const btn3 = new T.Mesh(new T.SphereGeometry(0.007, 8, 6), coal);
    btn3.position.set(0, 0.092, 0.07);
    g.add(btn3);
    // 胡萝卜鼻
    const nose = new T.Mesh(new T.ConeGeometry(0.011, 0.05, 10), carrot);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.25, 0.064);
    g.add(nose);
    // 红围巾
    const scarf = new T.Mesh(new T.TorusGeometry(0.041, 0.013, 8, 20), red);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.217;
    g.add(scarf);
    const tail = new T.Mesh(new T.BoxGeometry(0.02, 0.07, 0.012), red);
    tail.position.set(0.03, 0.18, 0.045);
    tail.rotation.z = -0.22;
    tail.rotation.x = 0.15;
    g.add(tail);
    // 礼帽
    const brim = new T.Mesh(new T.CylinderGeometry(0.052, 0.052, 0.009, 20), hatMat);
    brim.position.y = 0.282;
    brim.rotation.z = 0.06;
    g.add(brim);
    const crown = new T.Mesh(new T.CylinderGeometry(0.033, 0.035, 0.058, 20), hatMat);
    crown.position.set(-0.003, 0.313, 0);
    crown.rotation.z = 0.06;
    g.add(crown);
    const band = new T.Mesh(new T.CylinderGeometry(0.0355, 0.0365, 0.012, 20), red);
    band.position.set(-0.001, 0.292, 0);
    band.rotation.z = 0.06;
    g.add(band);
    // 树枝手臂
    for (let s = -1; s <= 1; s += 2) {
      const arm = new T.Mesh(new T.CylinderGeometry(0.005, 0.007, 0.095, 6), twig);
      arm.position.set(s * 0.072, 0.182, 0);
      arm.rotation.z = s * -1.05;
      g.add(arm);
    }
    g.scale.setScalar(scale == null ? 0.95 : scale);
    return g;
  }

  /** 爆米花桶：红白竖条纹纸桶 + 冒尖的奶油爆米花 */
  function makePopcorn() {
    const g = new T.Group();
    const stripe = getItemTex('popcorn', function () { return makeStripeTexture('#f7efe0', '#d83a32', 14); });
    const bucketMat = new T.MeshStandardMaterial({ map: stripe, roughness: 0.62, metalness: 0.02, envMapIntensity: 0.55, side: T.DoubleSide });
    const bucket = new T.Mesh(new T.CylinderGeometry(0.086, 0.058, 0.2, 26, 1, true), bucketMat);
    bucket.position.y = 0.1;
    g.add(bucket);
    const bottom = new T.Mesh(new T.CylinderGeometry(0.058, 0.058, 0.008, 22), new T.MeshStandardMaterial({ color: 0xd83a32, roughness: 0.6 }));
    bottom.position.y = 0.004;
    g.add(bottom);
    const rim = new T.Mesh(new T.TorusGeometry(0.086, 0.006, 6, 26), new T.MeshStandardMaterial({ color: 0xfff4e2, roughness: 0.6 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.2;
    g.add(rim);
    // 爆米花堆
    const popA = new T.MeshStandardMaterial({ color: 0xfff0c0, roughness: 0.85, envMapIntensity: 0.4 });
    const popB = new T.MeshStandardMaterial({ color: 0xffe29a, roughness: 0.88, envMapIntensity: 0.4 });
    const rng = mulberry32(0x90C0A);
    for (let i = 0; i < 20; i++) {
      const a = rng() * TAU;
      const rr = Math.sqrt(rng()) * 0.064;
      const h = 0.198 + rng() * 0.052 * (1 - rr / 0.09);
      const m = new T.Mesh(new T.SphereGeometry(0.016 + rng() * 0.01, 10, 8), i % 3 === 0 ? popB : popA);
      m.position.set(Math.cos(a) * rr, h, Math.sin(a) * rr);
      m.scale.set(1, 0.82 + rng() * 0.5, 1);
      m.rotation.set(rng() * 2, rng() * 2, 0);
      g.add(m);
    }
    return g;
  }

  /** 草莓奶油小蛋糕：蛋糕胚 + 粉色奶油 + 裱花 + 草莓 */
  function makeCake() {
    const g = new T.Group();
    const plateMat = new T.MeshStandardMaterial({ color: 0xfff6ee, roughness: 0.25, metalness: 0.05, envMapIntensity: 0.9 });
    const sponge = new T.MeshStandardMaterial({ color: 0xf6dcc0, roughness: 0.8, envMapIntensity: 0.4 });
    const cream = new T.MeshStandardMaterial({ color: 0xfff3f4, roughness: 0.45, envMapIntensity: 0.6 });
    const pink = new T.MeshStandardMaterial({ color: 0xffb6cc, roughness: 0.45, envMapIntensity: 0.6 });
    const berry = new T.MeshStandardMaterial({ color: 0xf0405c, roughness: 0.26, metalness: 0.02, emissive: 0x4a0812, emissiveIntensity: 0.25, envMapIntensity: 0.9 });
    const leaf = new T.MeshStandardMaterial({ color: 0x3f9a5c, roughness: 0.6 });
    const plate = new T.Mesh(new T.CylinderGeometry(0.112, 0.098, 0.012, 26), plateMat);
    plate.position.y = 0.006;
    g.add(plate);
    const base = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 0.078, 26), sponge);
    base.position.y = 0.051;
    g.add(base);
    const topCream = new T.Mesh(new T.CylinderGeometry(0.082, 0.082, 0.03, 26), pink);
    topCream.position.y = 0.104;
    g.add(topCream);
    const drip = new T.Mesh(new T.TorusGeometry(0.082, 0.012, 8, 26), cream);
    drip.rotation.x = Math.PI / 2;
    drip.position.y = 0.092;
    g.add(drip);
    // 顶部一圈裱花
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const ro = new T.Mesh(new T.SphereGeometry(0.016, 10, 8), cream);
      ro.position.set(Math.cos(a) * 0.062, 0.128, Math.sin(a) * 0.062);
      ro.scale.y = 0.9;
      g.add(ro);
    }
    const mid = new T.Mesh(new T.SphereGeometry(0.024, 12, 10), cream);
    mid.position.y = 0.126;
    mid.scale.y = 0.7;
    g.add(mid);
    // 草莓
    const st = new T.Mesh(new T.SphereGeometry(0.023, 14, 12), berry);
    st.position.y = 0.152;
    st.scale.set(1, 1.18, 1);
    g.add(st);
    const cap = new T.Mesh(new T.ConeGeometry(0.016, 0.012, 8), leaf);
    cap.position.y = 0.18;
    cap.scale.y = 0.6;
    g.add(cap);
    return g;
  }

  /** 包装糖果：亮面糖球 + 两端拧起的糖纸 */
  function makeCandy(colorA, colorB, scale) {
    const g = new T.Group();
    const candyMat = new T.MeshPhysicalMaterial({ color: colorA, roughness: 0.16, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2, emissive: colorA, emissiveIntensity: 0.12 });
    const wrapMat = new T.MeshStandardMaterial({ color: colorB, roughness: 0.35, metalness: 0.12, envMapIntensity: 0.8, flatShading: true });
    const body = new T.Mesh(new T.SphereGeometry(0.046, 18, 14), candyMat);
    body.scale.set(1.12, 0.88, 0.88);
    body.position.y = 0.046;
    g.add(body);
    // 糖果高光条纹（细环）
    const stripe = new T.Mesh(new T.TorusGeometry(0.045, 0.007, 6, 20), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, transparent: true, opacity: 0.65 }));
    stripe.position.y = 0.046;
    stripe.rotation.y = Math.PI / 2;
    stripe.rotation.x = 0.5;
    g.add(stripe);
    for (let s = -1; s <= 1; s += 2) {
      const wrap = new T.Mesh(new T.ConeGeometry(0.05, 0.062, 10, 3), wrapMat);
      wrap.scale.z = 0.72;
      wrap.position.set(s * 0.088, 0.046, 0);
      wrap.rotation.z = s * Math.PI / 2;
      g.add(wrap);
      const knot = new T.Mesh(new T.TorusGeometry(0.017, 0.006, 6, 12), wrapMat);
      knot.position.set(s * 0.062, 0.046, 0);
      knot.rotation.y = Math.PI / 2;
      g.add(knot);
    }
    g.scale.setScalar(scale == null ? 1 : scale);
    return g;
  }

  /** 糖葫芦：竹签串四颗亮红糖球 */
  function makeTanghulu() {
    const g = new T.Group();
    const stickMat = new T.MeshStandardMaterial({ color: 0xc9a26a, roughness: 0.85 });
    const sugarMat = new T.MeshPhysicalMaterial({ color: 0xe8322a, roughness: 0.1, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.35, emissive: 0x5a0a08, emissiveIntensity: 0.22 });
    const stick = new T.Mesh(new T.CylinderGeometry(0.0065, 0.0055, 0.38, 8), stickMat);
    stick.position.y = 0.19;
    g.add(stick);
    const ys = [0.085, 0.162, 0.239, 0.316];
    for (let i = 0; i < ys.length; i++) {
      const ball = new T.Mesh(new T.SphereGeometry(0.0355, 16, 12), sugarMat);
      ball.position.y = ys[i];
      g.add(ball);
      const shine = new T.Mesh(new T.SphereGeometry(0.012, 8, 6), new T.MeshBasicMaterial({ color: 0xffd8c0, transparent: true, opacity: 0.55 }));
      shine.position.set(-0.015, ys[i] + 0.017, 0.027);
      g.add(shine);
    }
    g.rotation.z = 0.12;
    g.rotation.x = -0.06;
    return g;
  }

  /** 两个带叶橘子（传统年味） */
  function makeMandarins() {
    const g = new T.Group();
    const peel = new T.MeshStandardMaterial({ color: 0xff9a2e, roughness: 0.55, metalness: 0.0, envMapIntensity: 0.7, emissive: 0x3a1a00, emissiveIntensity: 0.25 });
    const leafMat = new T.MeshStandardMaterial({ color: 0x3f9e5c, roughness: 0.5, envMapIntensity: 0.6 });
    const stemMat = new T.MeshStandardMaterial({ color: 0x6b4a26, roughness: 0.8 });
    function one(x, z, r, ry) {
      const grp = new T.Group();
      const body = new T.Mesh(new T.SphereGeometry(r, 20, 16), peel);
      body.scale.y = 0.88;
      body.position.y = r * 0.86;
      grp.add(body);
      const st = new T.Mesh(new T.CylinderGeometry(r * 0.045, r * 0.06, r * 0.18, 6), stemMat);
      st.position.y = r * 1.72;
      grp.add(st);
      const lf = new T.Mesh(new T.SphereGeometry(r * 0.42, 10, 6), leafMat);
      lf.scale.set(1.5, 0.16, 0.62);
      lf.position.set(r * 0.32, r * 1.68, 0);
      lf.rotation.z = 0.35;
      lf.rotation.y = 0.4;
      grp.add(lf);
      const lf2 = new T.Mesh(new T.SphereGeometry(r * 0.32, 10, 6), leafMat);
      lf2.scale.set(1.4, 0.16, 0.58);
      lf2.position.set(-r * 0.24, r * 1.66, r * 0.06);
      lf2.rotation.z = -0.4;
      lf2.rotation.y = 0.2;
      grp.add(lf2);
      grp.position.set(x, 0, z);
      grp.rotation.y = ry || 0;
      return grp;
    }
    g.add(one(-0.025, 0.0, 0.062, 0.2));
    g.add(one(0.075, 0.035, 0.048, -0.5));
    return g;
  }


  /* ==========================================================================
   * 造型一：娜 —— 珊瑚暖金螺旋粒子树 + 气球 / 彩球 / 雪花挂饰
   * ======================================================================== */
  function buildBalloonFir() {
    const rng = mulberry32((S.seed ^ 0xBA1100) >>> 0);
    const world = new T.Group();
    worldLayer.add(world);
    const base = buildSpiralTreeBase({
      salt: 0xBA1100,
      stops: [[0, '#a82c62'], [0.26, '#ff5f7a'], [0.5, '#ff9d76'], [0.74, '#ffd58a'], [1, '#fff6e6']],
      accent2: '#7fe8d2',
      strands: 6, turns: 7.5, rings: 13,
      counts: { compact: 8400, desktop: 14500 },
      pointSize: 0.026, maxR: 0.98, twinkleRate: 0.03
    }, rng);
    const g = base.group;
    root.add(g);
    addLights({ sky: 0xffe6e0, ground: 0x1e0810, hemi: 1.05, key: 2.2, keyColor: 0xfff0e2, fill: 0.75, fillColor: 0xffb090, rimColor: 0xffb090, topColor: 0xffe0b0 });
    addGroundAndShadow(world, { glowColor: 0xff9c80, glow: 0.52, shadowSize: 3.0, shadow: 0.55 });
    addBackHalo(world, 0xff8f7a, 4.6, clamp((S.V.halo || 0.18) * 2.4, 0.2, 0.55));

    function surfacePos(f, az, out) {
      const r = base.coneR(f) * (out == null ? 1 : out);
      return { x: Math.cos(az) * r, y: base.yAt(f), z: Math.sin(az) * r, az: az, f: f };
    }

    // 釉面彩球
    const ballCols = [0xff5f7a, 0xffd166, 0x4fd6c0, 0x5fb8ff, 0xfff2e0, 0xff8a5c];
    const nb = S.compact ? 11 : 16;
    for (let i = 0; i < nb; i++) {
      const f = 0.1 + Math.pow(rng(), 0.85) * 0.74;
      const az = rng() * TAU;
      const r = lerp(0.05, 0.078, rng()) * (S.compact ? 0.92 : 1);
      const p = surfacePos(f, az, 0.98 + rng() * 0.05);
      const y = p.y - r * 0.6;
      const mesh = makeBauble(ballCols[i % ballCols.length], r, { rough: 0.16, metal: 0.3, env: 1.35 });
      mesh.position.set(p.x, y, p.z);
      g.add(mesh);
      const cap = makeCap(0xffe2a8, r * 0.26, r * 0.34);
      cap.position.set(p.x, y + r * 0.96, p.z);
      g.add(cap);
    }

    // 雪花挂饰
    const flakeMat = clipped(new T.MeshBasicMaterial({ map: shared.tex.snowflake, transparent: true, alphaTest: 0.1, side: T.DoubleSide, depthWrite: false, color: 0xf4fbff }));
    const flakeGeo = new T.PlaneGeometry(1, 1);
    const nF = S.compact ? 6 : 9;
    for (let i = 0; i < nF; i++) {
      const f = 0.16 + rng() * 0.68;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.0);
      const sz = (S.compact ? 0.13 : 0.155) * (0.8 + rng() * 0.45);
      const m = new T.Mesh(flakeGeo, flakeMat);
      m.scale.set(sz, sz, 1);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = Math.PI / 2 - az;
      m.rotation.z = rng() * TAU;
      g.add(m);
    }

    // 彩色气球（带细绳，点击时轻轻颤动）
    const balloonCols = [0xff6f86, 0xffd167, 0x6fe0bd, 0x62b8ff, 0xb99cff, 0xff9fc9];
    const balloons = [];
    const nBal = S.compact ? 5 : 7;
    for (let i = 0; i < nBal; i++) {
      const f = 0.16 + ((i + 0.4) / nBal) * 0.58;
      const az = (i / nBal) * TAU + rng() * 0.6 + 0.3;
      const p = surfacePos(f, az, 0.96);
      const col = balloonCols[i % balloonCols.length];
      const br = (0.068 + rng() * 0.024) * (S.compact ? 0.94 : 1);
      const grp = new T.Group();
      grp.position.set(p.x, p.y, p.z);
      const body = new T.Mesh(
        new T.SphereGeometry(br, 20, 14),
        clipped(new T.MeshPhysicalMaterial({ color: col, roughness: 0.22, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.25, sheen: 0.3 }))
      );
      body.scale.set(1, 1.16, 1);
      grp.add(body);
      const knot = new T.Mesh(
        new T.ConeGeometry(br * 0.18, br * 0.28, 8),
        clipped(new T.MeshStandardMaterial({ color: col, roughness: 0.45 }))
      );
      knot.position.y = -br * 1.24;
      knot.rotation.x = Math.PI;
      grp.add(knot);
      const pts = [];
      const len = 0.2 + rng() * 0.16;
      for (let k = 0; k <= 5; k++) {
        const q = k / 5;
        pts.push(new T.Vector3(Math.sin(q * 3 + i) * 0.028 * q, -br * 1.36 - len * q, Math.sin(q * 2 + i * 0.8) * 0.024 * q));
      }
      const lineMat = clipped(new T.LineBasicMaterial({ color: 0xffe8d0, transparent: true, opacity: 0.42 }));
      grp.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), lineMat));
      g.add(grp);
      balloons.push({ grp: grp, baseY: p.y, phase: rng() * TAU, amp: 0.012 + rng() * 0.016 });
    }

    // 树根礼盒
    // 树下小物（娜）：珍珠奶茶 + 薯片 + 糖果
    const gifts = addItems(world, [
      { x: -0.46, z: 0.42, rot: 0.2, make: function () { return makeBoba(0xd2a06a, 0xff7f6e, 0xfff0dc); } },
      { x: 0.48, z: 0.36, rot: -0.2, make: function () { return makeSnackBag(0xff7a5c, '#ffb347', '#ff5f6d', '#fff6e6'); } },
      { x: 0.0, z: 0.62, rot: 0.14, make: function () { return makeCandy(0xff6f86, 0xffe1a8, 1.18); } }
    ]);
    const rings = addGroundRings(world, { colors: [0xffc09a, 0xff8fa8, 0xffe2b0], salt: 0xBA1100 });
    const tp = attachTopper(g, { y: 2.99, color: 0xffd36e, glowColor: 0xffc890, ringColor: 0xffe2b8, scale: 0.155, glowSize: 1.35, crossSize: 1.8 });

    // 点击：暖色涟漪 + 雪花 + 彩纸 + 珊瑚色火花
    const ripple = createTapRipple(world, { colors: [0xffb89a, 0xffe2b0], flashColor: 0xfff0d8, size: 2.8 });
    const snowTap = createSnowTap(world, { count: S.compact ? 54 : 84, flashColor: 0xffe8d8 });
    const confetti = createBitRain(world, {
      geometry: new T.PlaneGeometry(1, 1),
      material: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.08, side: T.DoubleSide, envMapIntensity: 0.6 }),
      colors: [0xff6f86, 0xffd167, 0x6fe0bd, 0x62b8ff, 0xb99cff, 0xfff0d8],
      count: S.compact ? 26 : 36, sizeMin: 0.038, sizeMax: 0.062, shapeScale: [1, 0.62, 1],
      gravity: 0.28, spread: 0.5, lifeMin: 1.2, lifeMax: 2.4, salt: 0xC0FFEE, maxDelay: 0.4
    });
    const spark = createSparkBurst(world, { max: 72 });
    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0xBA11) >>> 0);
      const cx = clamp(p.world.x, -0.92, 0.92), cy = clamp(p.world.y, 0.6, 2.5);
      ripple.trigger(p);
      snowTap.trigger(p);
      confetti.trigger(p);
      spark.trigger(cx, cy, 32, [[1.0, 0.52, 0.5], [1.0, 0.84, 0.52], [0.52, 0.94, 0.84], [1.0, 0.96, 0.9]], {
        rng: rr, spMin: 0.22, spMax: 0.78, vMul: 0.85, up: 0.16, gravity: 0.32, sizeMin: 0.035, sizeMax: 0.075, lifeMin: 0.7, lifeMax: 1.5, z: 0.26
      });
    }
    function endTap() { spark.end(); snowTap.end(); confetti.end(); ripple.end(); }
    return {
      setScale: function (px) { base.uniforms.uScale.value = px; spark.pool.mat.uniforms.uScale.value = px; snowTap.setScale(px); },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        const clock = env.clock;
        base.uniforms.uTime.value = clock;
        base.uniforms.uMaxY.value = clipPlane.constant;
        base.uniforms.uBoost.value = env.pulse ? 1 + Math.exp(-env.pulse.age * 3.6) * 0.9 : 1;
        base.uniforms.uFade.value = clamp((env.t - 0.4) / 1.4, 0, 1);
        updateTopper(tp, env.t, clock, env.pulse);
        rings.update(env);
        const age = env.pulse ? env.pulse.age : -1;
        for (let i = 0; i < balloons.length; i++) {
          const b = balloons[i];
          b.grp.position.y = b.baseY + Math.sin(clock * 1.12 + b.phase) * b.amp;
          let bounce = 0;
          if (env.pulse) bounce = Math.sin(env.pulse.age * 15 + b.phase) * Math.exp(-env.pulse.age * 3.0) * 0.06;
          b.grp.scale.setScalar(1 + bounce);
          b.grp.rotation.z = Math.sin(clock * 0.9 + b.phase) * 0.05 + bounce * 0.6;
        }
        const ga = easeOutCubic(clamp((env.grow - 0.62) / 0.28, 0, 1));
        gifts.visible = ga > 0.01;
        if (gifts.visible) gifts.scale.setScalar(Math.max(0.001, ga));
        ripple.update(age);
        snowTap.update(env);
        confetti.update(age < 0 ? 0 : age);
        spark.update(age);
      }
    };
  }

  /* ==========================================================================
   * 造型二：昶 —— 冰蓝雪夜螺旋粒子树 + 冰晶球 / 雪花 / 冰凌
   * ======================================================================== */
  function buildSnowPine() {
    const rng = mulberry32((S.seed ^ 0x5A0E00) >>> 0);
    const world = new T.Group();
    worldLayer.add(world);
    const base = buildSpiralTreeBase({
      salt: 0x5A0E00,
      stops: [[0, '#2556c8'], [0.24, '#4aa4ff'], [0.48, '#8fd8ff'], [0.7, '#cfe8ff'], [0.86, '#ffffff'], [1, '#eef8ff']],
      accent2: '#bfd4ff',
      strands: 7, turns: 8.4, rings: 14,
      counts: { compact: 9000, desktop: 15500 },
      pointSize: 0.026, maxR: 1.0, twinkleRate: 0.034
    }, rng);
    const g = base.group;
    root.add(g);
    addLights({ sky: 0xdcefff, ground: 0x081524, hemi: 1.1, key: 2.3, keyColor: 0xf4faff, fill: 0.9, fillColor: 0x86c8ff, rimColor: 0x9fd8ff, topColor: 0xd8f0ff });
    addGroundAndShadow(world, { glowColor: 0x8fc8ff, glow: 0.45, shadowSize: 3.0, shadow: 0.5 });
    addBackHalo(world, 0x7fc4ff, 4.8, clamp((S.V.halo || 0.18) * 2.5, 0.22, 0.58));

    function surfacePos(f, az, out) {
      const r = base.coneR(f) * (out == null ? 1 : out);
      return { x: Math.cos(az) * r, y: base.yAt(f), z: Math.sin(az) * r, az: az, f: f };
    }

    // 冰蓝 / 银白亮面球
    const ballCols = [0xe4f0ff, 0x9fd4ff, 0xffffff, 0xc6ccff, 0x8fe0f0];
    const nb = S.compact ? 10 : 14;
    for (let i = 0; i < nb; i++) {
      const f = 0.09 + Math.pow(rng(), 0.85) * 0.76;
      const az = rng() * TAU;
      const r = lerp(0.05, 0.078, rng()) * (S.compact ? 0.92 : 1);
      const p = surfacePos(f, az, 0.98 + rng() * 0.05);
      const y = p.y - r * 0.58;
      const mesh = makeBauble(ballCols[i % ballCols.length], r, { rough: 0.1, metal: 0.35, env: 1.4 });
      mesh.position.set(p.x, y, p.z);
      g.add(mesh);
      const cap = makeCap(0xdfeaff, r * 0.26, r * 0.34);
      cap.position.set(p.x, y + r * 0.96, p.z);
      g.add(cap);
    }

    // 雪花挂饰
    const flakeMat = clipped(new T.MeshBasicMaterial({ map: shared.tex.snowflake, transparent: true, alphaTest: 0.1, side: T.DoubleSide, depthWrite: false, color: 0xeaf7ff }));
    const flakeGeo = new T.PlaneGeometry(1, 1);
    const nF = S.compact ? 7 : 10;
    for (let i = 0; i < nF; i++) {
      const f = 0.14 + rng() * 0.7;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.0);
      const sz = (S.compact ? 0.14 : 0.165) * (0.8 + rng() * 0.42);
      const m = new T.Mesh(flakeGeo, flakeMat);
      m.scale.set(sz, sz, 1);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = Math.PI / 2 - az;
      m.rotation.z = rng() * TAU;
      g.add(m);
    }

    // 垂挂冰凌
    const iceGeo = new T.ConeGeometry(0.03, 0.22, 6);
    iceGeo.translate(0, -0.11, 0);
    const iceMat = clipped(new T.MeshPhysicalMaterial({
      color: 0xd4efff, roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06,
      transparent: true, opacity: 0.82, emissive: 0x2f5f8a, emissiveIntensity: 0.4, envMapIntensity: 1.5
    }));
    const nIce = S.compact ? 16 : 24;
    for (let i = 0; i < nIce; i++) {
      const f = 0.08 + Math.pow(rng(), 0.8) * 0.68;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.03);
      const m = new T.Mesh(iceGeo, iceMat);
      m.scale.set(0.75 + rng() * 0.45, 0.6 + rng() * 0.85, 0.75 + rng() * 0.45);
      m.position.set(p.x, p.y, p.z);
      g.add(m);
    }

    // 冰蓝 / 银白礼盒
    // 树下小物（昶）：游戏手柄 + 热可可 + 小雪人摆件
    const gifts = addItems(world, [
      { x: -0.44, z: 0.4, rot: 0.22, make: function () { return makeGamepad(0x2f5d8c, 0x8fe0ff, 0.94); } },
      { x: 0.5, z: 0.35, rot: -0.24, make: function () { return makeMug(0xe6f2fa, 0x7a4a2e, { trim: 0x9fd8ff, marshmallow: true }); } },
      { x: 0.0, z: 0.62, rot: 0.08, make: function () { return makeSnowman(0.92); } }
    ]);
    const rings = addGroundRings(world, { colors: [0xbfe8ff, 0xffffff, 0x9fd0ff], salt: 0x5A0E00 });
    const tp = attachTopper(g, { y: 2.99, color: 0xe8f6ff, glowColor: 0xa8dcff, ringColor: 0xd8f0ff, scale: 0.155, glowSize: 1.45, crossSize: 1.9, emissive: 0x7fc8ff });

    // 点击：雪花 + 雪团 + 冰蓝火花
    const ripple = createTapRipple(world, { colors: [0xbfe4ff, 0xffffff], flashColor: 0xe6f6ff, size: 2.9 });
    const snowTap = createSnowTap(world, { count: S.compact ? 78 : 118, max: S.compact ? 84 : 128, sprinkleMax: S.compact ? 46 : 64, flashColor: 0xdff2ff });
    const clumps = createBitRain(world, {
      geometry: new T.SphereGeometry(1, 8, 6),
      material: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.0, emissive: 0x2a4a68, emissiveIntensity: 0.42, envMapIntensity: 0.5 }),
      colors: [0xffffff, 0xe6f4ff, 0xbfe4ff], count: S.compact ? 14 : 22,
      sizeMin: 0.03, sizeMax: 0.058, gravity: 0.52, spread: 0.42, lifeMin: 1.4, lifeMax: 2.5, salt: 0x5A0E01, maxDelay: 0.35
    });
    const spark = createSparkBurst(world, { max: 84 });
    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0x5A0F) >>> 0);
      const cx = clamp(p.world.x, -0.92, 0.92), cy = clamp(p.world.y, 0.6, 2.5);
      ripple.trigger(p);
      snowTap.trigger(p);
      clumps.trigger(p);
      spark.trigger(cx, cy, 34, [[0.82, 0.94, 1.0], [1, 1, 1], [0.72, 0.86, 1.0]], {
        rng: rr, spMin: 0.18, spMax: 0.6, vMul: 0.75, up: 0.12, gravity: 0.6, sizeMin: 0.03, sizeMax: 0.06, lifeMin: 0.8, lifeMax: 1.7, z: 0.28
      });
    }
    function endTap() { spark.end(); snowTap.end(); clumps.end(); ripple.end(); }
    return {
      setScale: function (px) { base.uniforms.uScale.value = px; spark.pool.mat.uniforms.uScale.value = px; snowTap.setScale(px); },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        const clock = env.clock;
        base.uniforms.uTime.value = clock;
        base.uniforms.uMaxY.value = clipPlane.constant;
        base.uniforms.uBoost.value = env.pulse ? 1 + Math.exp(-env.pulse.age * 3.6) * 0.9 : 1;
        base.uniforms.uFade.value = clamp((env.t - 0.4) / 1.4, 0, 1);
        updateTopper(tp, env.t, clock, env.pulse);
        rings.update(env);
        const age = env.pulse ? env.pulse.age : -1;
        const ga = easeOutCubic(clamp((env.grow - 0.62) / 0.28, 0, 1));
        gifts.visible = ga > 0.01;
        if (gifts.visible) gifts.scale.setScalar(Math.max(0.001, ga));
        ripple.update(age);
        snowTap.update(env);
        clumps.update(age < 0 ? 0 : age);
        spark.update(age);
      }
    };
  }

  /* ==========================================================================
   * 造型三：佰 —— 松绿缀金螺旋粒子树 + 金星 / 金币 / 红金球
   * ======================================================================== */
  function buildGoldFir() {
    const rng = mulberry32((S.seed ^ 0x601D00) >>> 0);
    const world = new T.Group();
    worldLayer.add(world);
    const base = buildSpiralTreeBase({
      salt: 0x601D00,
      stops: [[0, '#0c5a34'], [0.28, '#1f9a54'], [0.52, '#7fc45e'], [0.74, '#e6cf6a'], [0.9, '#ffe29a'], [1, '#fff6d2']],
      accent2: '#ff6b5a',
      strands: 6, turns: 7.5, rings: 13,
      counts: { compact: 8400, desktop: 14600 },
      pointSize: 0.026, maxR: 0.98, twinkleRate: 0.034
    }, rng);
    const g = base.group;
    root.add(g);
    addLights({ sky: 0xfff0d8, ground: 0x0a1608, hemi: 1.05, key: 2.3, keyColor: 0xfff4dc, fill: 0.8, fillColor: 0xa8d890, rimColor: 0xffd070, topColor: 0xffe0a0 });
    addGroundAndShadow(world, { glowColor: 0xffd070, glow: 0.55, shadowSize: 3.0, shadow: 0.55 });
    addBackHalo(world, 0xffd27a, 4.6, clamp((S.V.halo || 0.18) * 2.4, 0.2, 0.56));

    function surfacePos(f, az, out) {
      const r = base.coneR(f) * (out == null ? 1 : out);
      return { x: Math.cos(az) * r, y: base.yAt(f), z: Math.sin(az) * r, az: az, f: f };
    }

    // 金色五角星
    const goldStarMat = clipped(new T.MeshStandardMaterial({ color: 0xffd36e, metalness: 0.86, roughness: 0.22, emissive: 0x6e4a10, emissiveIntensity: 0.5, envMapIntensity: 1.5 }));
    const nStar = S.compact ? 7 : 10;
    for (let i = 0; i < nStar; i++) {
      const f = 0.12 + Math.pow(rng(), 0.9) * 0.72;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.02);
      const m = new T.Mesh(shared.geo.star, goldStarMat);
      m.scale.setScalar((S.compact ? 0.06 : 0.074) * (0.75 + rng() * 0.5));
      m.position.set(p.x, p.y, p.z);
      m.rotation.set((rng() - 0.5) * 0.6, Math.PI / 2 - az + (rng() - 0.5) * 0.4, (rng() - 0.5) * 0.6);
      g.add(m);
    }

    // 金币
    const coinGeo = new T.CylinderGeometry(0.052, 0.052, 0.012, 20);
    const coinMat = clipped(new T.MeshStandardMaterial({ color: 0xffce5c, metalness: 0.9, roughness: 0.2, emissive: 0x6e4a10, emissiveIntensity: 0.46, envMapIntensity: 1.5 }));
    const nCoin = S.compact ? 7 : 10;
    for (let i = 0; i < nCoin; i++) {
      const f = 0.14 + rng() * 0.68;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.02);
      const m = new T.Mesh(coinGeo, coinMat);
      m.position.set(p.x, p.y, p.z);
      m.rotation.set(rng() * TAU, rng() * TAU, rng() * TAU);
      g.add(m);
    }

    // 红金 / 奶白亮面球
    const ballCols = [0xffd36e, 0xff6b5e, 0xfff2d8, 0xd9483f, 0xffe6a8, 0x2f9a5c];
    const nb = S.compact ? 10 : 14;
    for (let i = 0; i < nb; i++) {
      const f = 0.1 + Math.pow(rng(), 0.86) * 0.74;
      const az = rng() * TAU;
      const r = lerp(0.05, 0.078, rng()) * (S.compact ? 0.92 : 1);
      const p = surfacePos(f, az, 0.98 + rng() * 0.05);
      const y = p.y - r * 0.58;
      const mesh = makeBauble(ballCols[i % ballCols.length], r, { rough: 0.13, metal: 0.45, env: 1.42 });
      mesh.position.set(p.x, y, p.z);
      g.add(mesh);
      const cap = makeCap(0xffe2a8, r * 0.26, r * 0.34);
      cap.position.set(p.x, y + r * 0.96, p.z);
      g.add(cap);
    }

    // 金箔雪花
    const flakeMat = clipped(new T.MeshBasicMaterial({ map: shared.tex.snowflake, transparent: true, alphaTest: 0.1, side: T.DoubleSide, depthWrite: false, color: 0xffd98c }));
    const flakeGeo = new T.PlaneGeometry(1, 1);
    const nF = S.compact ? 4 : 7;
    for (let i = 0; i < nF; i++) {
      const f = 0.12 + rng() * 0.7;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.0);
      const sz = (S.compact ? 0.12 : 0.145) * (0.8 + rng() * 0.4);
      const m = new T.Mesh(flakeGeo, flakeMat);
      m.scale.set(sz, sz, 1);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = Math.PI / 2 - az;
      m.rotation.z = rng() * TAU;
      g.add(m);
    }

    // 树下小物（佰）：游戏手柄 + 零食袋 + 汽水罐
    const gifts = addItems(world, [
      { x: -0.44, z: 0.4, rot: 0.26, make: function () { return makeGamepad(0xf0e4c8, 0xffc65a, 0.94); } },
      { x: 0.5, z: 0.36, rot: -0.2, make: function () { return makeSnackBag(0x2f7a4c, '#ffd36e', '#ff9a3c', '#5a2a08'); } },
      { x: 0.0, z: 0.62, rot: 0.1, s: 1.12, make: function () { return makeCan(0xc93a32, 0xffd36e, 1.12); } }
    ]);
    const rings = addGroundRings(world, { colors: [0xffd36e, 0xfff0b8, 0xff8a5c], salt: 0x601D00 });
    const tp = attachTopper(g, { y: 2.99, color: 0xffd56e, glowColor: 0xffc06e, ringColor: 0xffdca0, scale: 0.17, glowSize: 1.5, crossSize: 2.0 });

    // 点击：金星 + 金币雨 + 金色涟漪
    const ripple = createTapRipple(world, { colors: [0xffd36e, 0xfff0b8], flashColor: 0xfff0c0, size: 2.9 });
    const starRain = createBitRain(world, {
      geometry: shared.geo.star,
      material: new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.22, emissive: 0x4a300a, emissiveIntensity: 0.5, envMapIntensity: 1.4 }),
      colors: [0xffd36e, 0xffe6a0, 0xfff2c8], count: S.compact ? 12 : 16,
      sizeMin: 0.036, sizeMax: 0.062, gravity: 0.28, spread: 0.42, lifeMin: 1.2, lifeMax: 2.1, salt: 0x60D0, maxDelay: 0.3
    });
    const coinRain = createBitRain(world, {
      geometry: new T.CylinderGeometry(1, 1, 0.18, 20),
      material: new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.88, roughness: 0.22, emissive: 0x3a2606, emissiveIntensity: 0.4, envMapIntensity: 1.4 }),
      colors: [0xffd36e, 0xffe6a0, 0xffc04a], count: S.compact ? 12 : 18,
      sizeMin: 0.034, sizeMax: 0.056, gravity: 0.4, spread: 0.46, lifeMin: 1.1, lifeMax: 2.0, salt: 0x60D1, maxDelay: 0.3
    });
    const spark = createSparkBurst(world, { max: 90 });
    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0x60D0) >>> 0);
      const cx = clamp(p.world.x, -0.9, 0.9), cy = clamp(p.world.y, 0.6, 2.5);
      ripple.trigger(p);
      starRain.trigger(p);
      coinRain.trigger(p);
      spark.trigger(cx, cy, 34, [[1.0, 0.84, 0.46], [1.0, 0.93, 0.7], [1.0, 0.72, 0.4], [1.0, 0.98, 0.86]], {
        rng: rr, spMin: 0.18, spMax: 0.66, vMul: 0.8, up: 0.18, gravity: 0.34, sizeMin: 0.03, sizeMax: 0.065, lifeMin: 0.8, lifeMax: 1.6, z: 0.28
      });
    }
    function endTap() { spark.end(); starRain.end(); coinRain.end(); ripple.end(); }
    return {
      setScale: function (px) { base.uniforms.uScale.value = px; spark.pool.mat.uniforms.uScale.value = px; },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        const clock = env.clock;
        base.uniforms.uTime.value = clock;
        base.uniforms.uMaxY.value = clipPlane.constant;
        base.uniforms.uBoost.value = env.pulse ? 1 + Math.exp(-env.pulse.age * 3.6) * 0.9 : 1;
        base.uniforms.uFade.value = clamp((env.t - 0.4) / 1.4, 0, 1);
        updateTopper(tp, env.t, clock, env.pulse);
        rings.update(env);
        const age = env.pulse ? env.pulse.age : -1;
        const ga = easeOutCubic(clamp((env.grow - 0.62) / 0.28, 0, 1));
        gifts.visible = ga > 0.01;
        if (gifts.visible) gifts.scale.setScalar(Math.max(0.001, ga));
        ripple.update(age);
        starRain.update(age < 0 ? 0 : age);
        coinRain.update(age < 0 ? 0 : age);
        spark.update(age);
      }
    };
  }

  /* ==========================================================================
   * 造型四：通 —— 翡翠香槟螺旋粒子树 + 珍珠垂链 / 金缎带 / 蝴蝶结
   * ======================================================================== */
  function buildElegantFir() {
    const rng = mulberry32((S.seed ^ 0xE1E6A0) >>> 0);
    const world = new T.Group();
    worldLayer.add(world);
    const base = buildSpiralTreeBase({
      salt: 0xE1E6A0,
      stops: [[0, '#0f7058'], [0.26, '#28a87e'], [0.5, '#6fd6ac'], [0.68, '#dcd2a2'], [0.84, '#ffe6b0'], [1, '#fff8e8']],
      accent2: '#fff4d8',
      strands: 5, turns: 6.4, rings: 11,
      counts: { compact: 8400, desktop: 14400 },
      pointSize: 0.028, maxR: 0.92, twinkleRate: 0.036
    }, rng);
    const g = base.group;
    root.add(g);
    addLights({ sky: 0xe6f2e6, ground: 0x08160f, hemi: 1.0, key: 2.2, keyColor: 0xfff4e2, fill: 0.75, fillColor: 0x9fe0c8, rimColor: 0xffe0a8, topColor: 0xffecc8 });
    addGroundAndShadow(world, { glowColor: 0xffdca8, glow: 0.5, shadowSize: 2.9, shadow: 0.55 });
    addBackHalo(world, 0xffdd9a, 4.6, clamp((S.V.halo || 0.18) * 2.4, 0.2, 0.56));

    function surfacePos(f, az, out) {
      const r = base.coneR(f) * (out == null ? 1 : out);
      return { x: Math.cos(az) * r, y: base.yAt(f), z: Math.sin(az) * r, az: az, f: f };
    }

    // 珍珠垂链：绕树三到四段弧形珍珠串
    const pearlGeo = new T.SphereGeometry(1, 14, 10);
    const pearlMat = clipped(new T.MeshPhysicalMaterial({
      color: 0xfff0d2, roughness: 0.16, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.1,
      envMapIntensity: 1.35, emissive: 0x3e3016, emissiveIntensity: 0.28
    }));
    const swagCount = S.compact ? 3 : 4;
    const pearlsPer = S.compact ? 24 : 32;
    const pearls = new T.InstancedMesh(pearlGeo, pearlMat, swagCount * pearlsPer);
    pearls.frustumCulled = false;
    const dummy = new T.Object3D();
    let pi = 0;
    for (let sIdx = 0; sIdx < swagCount; sIdx++) {
      const az0 = (sIdx / swagCount) * TAU + 0.4;
      const span = Math.PI * 0.72;
      const fA = 0.5 + (sIdx % 2) * 0.13;
      const drop = 0.2 + (sIdx % 2) * 0.05;
      for (let k = 0; k < pearlsPer; k++) {
        const u = (k + 0.5) / pearlsPer;
        const az = az0 + (u - 0.5) * span;
        const f = fA - (drop / base.H) * Math.sin(Math.PI * u);
        const r = base.coneR(f) * 1.035 + 0.022;
        const pr = 0.0125 + 0.0065 * Math.abs(Math.sin(u * Math.PI * 3 + sIdx));
        dummy.position.set(Math.cos(az) * r, base.yAt(f), Math.sin(az) * r);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(pr);
        dummy.updateMatrix();
        pearls.setMatrixAt(pi++, dummy.matrix);
      }
    }
    pearls.instanceMatrix.needsUpdate = true;
    g.add(pearls);

    // 香槟金螺旋缎带（发光点链）
    const goldItems = [];
    const nGold = S.compact ? 150 : 230;
    for (let i = 0; i < nGold; i++) {
      const f = 0.05 + (i / (nGold - 1)) * 0.87;
      const az = f * 6.0 * TAU + 1.0;
      const r = base.coneR(f) * 1.06 + 0.016;
      const c = i % 3 === 0 ? new T.Color(0xfff6e0) : new T.Color(0xffd992);
      goldItems.push({
        x: Math.cos(az) * r, y: base.yAt(f), z: Math.sin(az) * r,
        color: [c.r, c.g, c.b], size: 0.034 + (i % 6 === 0 ? 0.022 : 0),
        phase: rng() * TAU, speed: 0.9 + rng() * 1.2
      });
    }
    const goldPts = makeGlowPoints(goldItems, { twinkle: 0.5, opacity: 0.95 });
    g.add(goldPts);
    const goldMat = goldPts.material;

    // 珠光 / 香槟 / 翡翠亮面球
    const ballCols = [0xfff2d8, 0xf0d29a, 0x8fe0c0, 0xd9b46a, 0xffffff, 0x2f8f6e];
    const nb = S.compact ? 9 : 13;
    for (let i = 0; i < nb; i++) {
      const f = 0.1 + Math.pow(rng(), 0.86) * 0.74;
      const az = rng() * TAU;
      const r = lerp(0.05, 0.078, rng()) * (S.compact ? 0.92 : 1);
      const p = surfacePos(f, az, 0.98 + rng() * 0.05);
      const y = p.y - r * 0.58;
      const mesh = makeBauble(ballCols[i % ballCols.length], r, { rough: 0.15, metal: 0.42, env: 1.4 });
      mesh.position.set(p.x, y, p.z);
      g.add(mesh);
      const cap = makeCap(0xf0d9a0, r * 0.26, r * 0.34);
      cap.position.set(p.x, y + r * 0.96, p.z);
      g.add(cap);
    }

    // 香槟缎带蝴蝶结
    const bowA = makeBow(0xd9b678, 0.18, 0xb8914e);
    const bowPosA = surfacePos(0.17, 0.15, 0.98);
    bowA.position.set(bowPosA.x, bowPosA.y, bowPosA.z);
    bowA.rotation.y = Math.PI / 2 - 0.15;
    g.add(bowA);
    const bowB = makeBow(0xe2c288, 0.12, 0xc09a58);
    const bowPosB = surfacePos(0.55, -0.9, 0.98);
    bowB.position.set(bowPosB.x, bowPosB.y, bowPosB.z);
    bowB.rotation.y = Math.PI / 2 + 0.9;
    g.add(bowB);

    // 树下小物（通）：爆米花 + 奶茶 + 奶油小熊
    const gifts = addItems(world, [
      { x: -0.46, z: 0.42, rot: 0.18, make: function () { return makePopcorn(); } },
      { x: 0.5, z: 0.36, rot: -0.22, make: function () { return makeBoba(0xe0c39a, 0xe8c88a, 0xfff6ea); } },
      { x: 0.0, z: 0.62, rot: 0.06, make: function () { return makeTeddy(0xf0d9b2, 0xe8c88a, 0.92); } }
    ]);
    const rings = addGroundRings(world, { colors: [0xffe6b0, 0xd8f0dc, 0xfff3d8], salt: 0xE1E6A0 });
    const tp = attachTopper(g, { y: 2.99, color: 0xffe6ac, glowColor: 0xffe0a0, ringColor: 0xfff0cc, scale: 0.16, glowSize: 1.4, crossSize: 1.85 });

    // 点击：暖金涟漪 + 珍珠金粉缓缓上浮
    const ripple = createTapRipple(world, { colors: [0xffe6b0, 0xfff2d8], flashColor: 0xfff2d0, size: 2.8, alpha: 0.5 });
    const dust = createSparkBurst(world, { max: 130 });
    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0xE1E7) >>> 0);
      const cx = clamp(p.world.x, -0.88, 0.88), cy = clamp(p.world.y, 0.65, 2.5);
      ripple.trigger(p);
      dust.trigger(cx, cy, 48, [[1.0, 0.96, 0.86], [1.0, 0.86, 0.58], [1.0, 0.92, 0.72], [1.0, 1.0, 0.96]], {
        rng: rr, spMin: 0.08, spMax: 0.42, vMul: 0.55, up: 0.16, gravity: -0.045,
        sizeMin: 0.035, sizeMax: 0.08, lifeMin: 1.2, lifeMax: 2.2, z: 0.28,
        jitterX: 0.18, jitterY: 0.12, sway: 0.12
      });
    }
    function endTap() { dust.end(); ripple.end(); }
    return {
      setScale: function (px) {
        base.uniforms.uScale.value = px;
        goldMat.uniforms.uScale.value = px;
        dust.pool.mat.uniforms.uScale.value = px;
      },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        const clock = env.clock;
        base.uniforms.uTime.value = clock;
        base.uniforms.uMaxY.value = clipPlane.constant;
        base.uniforms.uBoost.value = env.pulse ? 1 + Math.exp(-env.pulse.age * 3.6) * 0.9 : 1;
        base.uniforms.uFade.value = clamp((env.t - 0.4) / 1.4, 0, 1);
        goldMat.uniforms.uTime.value = clock;
        goldMat.uniforms.uMaxY.value = clipPlane.constant;
        goldMat.uniforms.uBoost.value = base.uniforms.uBoost.value;
        updateTopper(tp, env.t, clock, env.pulse);
        rings.update(env);
        const age = env.pulse ? env.pulse.age : -1;
        const bounce = env.pulse ? Math.exp(-env.pulse.age * 4.0) * 0.06 : 0;
        bowA.scale.setScalar(0.18 * (1 + bounce));
        bowB.scale.setScalar(0.12 * (1 + bounce));
        const ga = easeOutCubic(clamp((env.grow - 0.62) / 0.28, 0, 1));
        gifts.visible = ga > 0.01;
        if (gifts.visible) gifts.scale.setScalar(Math.max(0.001, ga));
        ripple.update(age);
        dust.update(age);
      }
    };
  }

  /* ==========================================================================
   * 造型五：冉 —— 粉彩童话螺旋粒子树 + 爱心 / 星星 / 蝴蝶结 / 棒棒糖
   * ======================================================================== */
  function buildCuteFir() {
    const rng = mulberry32((S.seed ^ 0xC0FE76) >>> 0);
    const world = new T.Group();
    worldLayer.add(world);
    const base = buildSpiralTreeBase({
      salt: 0xC0FE76,
      stops: [[0, '#c94f86'], [0.26, '#ff86b0'], [0.5, '#ffa8c8'], [0.72, '#ffd0e0'], [0.88, '#fff0e6'], [1, '#fffaf2']],
      accent2: '#c9b6ff',
      strands: 6, turns: 8.0, rings: 15,
      counts: { compact: 8600, desktop: 14800 },
      pointSize: 0.026, maxR: 0.95, twinkleRate: 0.034
    }, rng);
    const g = base.group;
    root.add(g);
    addLights({ sky: 0xffe6f0, ground: 0x1c0a14, hemi: 1.05, key: 2.2, keyColor: 0xfff2f6, fill: 0.8, fillColor: 0xffb8d8, rimColor: 0xffb0d0, topColor: 0xffe4f0 });
    addGroundAndShadow(world, { glowColor: 0xff9cc4, glow: 0.5, shadowSize: 2.9, shadow: 0.5 });
    addBackHalo(world, 0xff9cc4, 4.5, clamp((S.V.halo || 0.18) * 2.4, 0.2, 0.56));

    function surfacePos(f, az, out) {
      const r = base.coneR(f) * (out == null ? 1 : out);
      return { x: Math.cos(az) * r, y: base.yAt(f), z: Math.sin(az) * r, az: az, f: f };
    }

    // 立体爱心
    const heartCols = [0xf25a8e, 0xff7fa8, 0xff9ec0, 0xffc2d8, 0xb99cff, 0xff8a7a];
    const hearts = [];
    const nh = S.compact ? 7 : 10;
    for (let i = 0; i < nh; i++) {
      const f = 0.1 + ((i + 0.3 + rng() * 0.5) / nh) * 0.76;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.0);
      const col = heartCols[i % heartCols.length];
      const mat = clipped(new T.MeshPhysicalMaterial({
        color: col, roughness: 0.22, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.15,
        emissive: col, emissiveIntensity: 0.16, envMapIntensity: 1.1
      }));
      const m = new T.Mesh(shared.geo.heart, mat);
      const s = (S.compact ? 0.075 : 0.09) * (0.8 + rng() * 0.45);
      m.scale.setScalar(s);
      m.position.set(p.x, p.y - 0.03, p.z);
      m.rotation.y = Math.PI / 2 - az;
      m.rotation.z = (rng() - 0.5) * 0.4;
      g.add(m);
      hearts.push({ mesh: m, baseY: m.position.y, phase: rng() * TAU, amp: 0.01 + rng() * 0.015, baseRot: m.rotation.z });
    }

    // 奶油小星
    const starCols = [0xffe6a0, 0xfff4d0, 0xffc8d8, 0xd8c8ff];
    const nStar = S.compact ? 4 : 6;
    for (let i = 0; i < nStar; i++) {
      const f = 0.16 + rng() * 0.68;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.02);
      const col = starCols[i % starCols.length];
      const mat = clipped(new T.MeshPhysicalMaterial({
        color: col, roughness: 0.3, metalness: 0.35, clearcoat: 0.6,
        emissive: col, emissiveIntensity: 0.18, envMapIntensity: 1.1
      }));
      const m = new T.Mesh(shared.geo.star, mat);
      m.scale.setScalar((S.compact ? 0.06 : 0.072) * (0.8 + rng() * 0.4));
      m.position.set(p.x, p.y, p.z);
      m.rotation.set((rng() - 0.5) * 0.4, Math.PI / 2 - az, (rng() - 0.5) * 0.5);
      g.add(m);
    }

    // 蝴蝶结
    const bowCols = [0xf07aa8, 0xffb0cc, 0xf6d8b0];
    for (let i = 0; i < 3; i++) {
      const f = [0.24, 0.5, 0.74][i];
      const az = [0.4, 2.6, 4.4][i];
      const p = surfacePos(f, az, 1.03);
      const b = makeBow(bowCols[i], (S.compact ? 0.17 : 0.2) * (1 - i * 0.14), 0xd85c8e);
      b.position.set(p.x, p.y, p.z);
      b.rotation.y = Math.PI / 2 - az;
      g.add(b);
    }

    // 棒棒糖
    const lolliTexA = makeLollipopTexture('#ffd6e4', '#ff6f9e');
    const lolliTexB = makeLollipopTexture('#fff0c8', '#ffb04a');
    const lolliGeo = new T.CircleGeometry(0.085, 24);
    function addLollipop(f, az, tex) {
      const p = surfacePos(f, az, 1.02);
      const grp = new T.Group();
      grp.position.set(p.x, p.y, p.z);
      const candy = new T.Mesh(lolliGeo, clipped(new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide })));
      candy.position.set(0, 0.04, 0);
      grp.add(candy);
      const stick = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.2, 8), clipped(new T.MeshStandardMaterial({ color: 0xfff6ee, roughness: 0.5 })));
      stick.position.set(0, -0.13, 0);
      grp.add(stick);
      grp.rotation.y = Math.PI / 2 - az;
      g.add(grp);
    }
    addLollipop(0.28, 0.3, lolliTexA);
    addLollipop(0.46, 2.6, lolliTexB);

    // 马卡龙色亮面球
    const ballCols = [0xff8fb5, 0xffd1e0, 0xfff0c8, 0xc9b6ff, 0xa8e6d8, 0xfff6ee];
    const nb = S.compact ? 11 : 15;
    for (let i = 0; i < nb; i++) {
      const f = 0.1 + Math.pow(rng(), 0.86) * 0.74;
      const az = rng() * TAU;
      const r = lerp(0.05, 0.078, rng()) * (S.compact ? 0.92 : 1);
      const p = surfacePos(f, az, 0.98 + rng() * 0.05);
      const y = p.y - r * 0.58;
      const mesh = makeBauble(ballCols[i % ballCols.length], r, { rough: 0.16, metal: 0.18, env: 1.35 });
      mesh.position.set(p.x, y, p.z);
      g.add(mesh);
      const cap = makeCap(0xffe6ee, r * 0.26, r * 0.34);
      cap.position.set(p.x, y + r * 0.96, p.z);
      g.add(cap);
    }

    // 树下小物（冉）：草莓奶油蛋糕 + 粉嫩小熊 + 糖果
    const gifts = addItems(world, [
      { x: -0.5, z: 0.5, rot: 0.2, s: 1.62, make: function () { return makeCake(); } },
      { x: 0.48, z: 0.36, rot: -0.2, make: function () { return makeTeddy(0xffb6cf, 0xf07aa8, 0.94); } },
      { x: 0.0, z: 0.62, rot: 0.16, make: function () { return makeCandy(0xff9ec0, 0xc9b6ff, 1.15); } }
    ]);
    const rings = addGroundRings(world, { colors: [0xffb8d0, 0xffe0ec, 0xc9b6ff], salt: 0xC0FE76 });
    const tp = attachHeartTopper(g, { y: 2.98, color: 0xff8ab4, glowColor: 0xff9cc8, ringColor: 0xffd6e6, crossColor: 0xffe8f2, scale: 0.175, glowSize: 1.4, crossSize: 1.7 });

    // 点击：粉彩涟漪 + 爱心上浮 + 星星彩纸飘落
    const ripple = createTapRipple(world, { colors: [0xffb8d0, 0xfff0d8, 0xe0d0ff], flashColor: 0xffe6f0, size: 2.7 });
    const heartBurst = createSparkBurst(world, { max: 140, map: getIconTexture('heart') });
    const starBurst = createSparkBurst(world, { max: 100, map: getIconTexture('star') });
    const confetti = createBitRain(world, {
      geometry: new T.PlaneGeometry(1, 1),
      material: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.05, side: T.DoubleSide, envMapIntensity: 0.5 }),
      colors: [0xff9ec0, 0xffd1e0, 0xffe6a0, 0xc9b6ff, 0xa8e6d8, 0xfff4e8],
      count: S.compact ? 22 : 30, sizeMin: 0.036, sizeMax: 0.058, shapeScale: [1, 0.72, 1],
      gravity: 0.24, spread: 0.44, lifeMin: 1.2, lifeMax: 2.2, salt: 0xC0FE77, maxDelay: 0.35
    });
    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0xC0FE) >>> 0);
      const cx = clamp(p.world.x, -0.9, 0.9), cy = clamp(p.world.y, 0.6, 2.45);
      ripple.trigger(p);
      heartBurst.trigger(cx, cy - 0.1, 26, [[1.0, 0.52, 0.68], [1.0, 0.68, 0.8], [1.0, 0.84, 0.88], [1.0, 0.95, 0.88], [0.82, 0.74, 1.0]], {
        rng: rr, spMin: 0.1, spMax: 0.42, vMul: 0.6, up: 0.2, gravity: -0.05,
        sizeMin: 0.075, sizeMax: 0.13, lifeMin: 1.3, lifeMax: 2.1, z: 0.3,
        jitterX: 0.35, jitterY: 0.25, sway: 0.16, maxDelay: 0.25
      });
      starBurst.trigger(cx, cy, 34, [[1.0, 0.92, 0.68], [1.0, 0.98, 0.86], [1.0, 0.78, 0.88], [0.82, 0.76, 1.0], [0.72, 0.92, 0.88]], {
        rng: rr, spMin: 0.2, spMax: 0.7, vMul: 0.8, up: 0.14, gravity: 0.3,
        sizeMin: 0.05, sizeMax: 0.09, lifeMin: 0.9, lifeMax: 1.8, z: 0.28, maxDelay: 0.2
      });
      confetti.trigger(p);
    }
    function endTap() { heartBurst.end(); starBurst.end(); confetti.end(); ripple.end(); }
    return {
      setScale: function (px) {
        base.uniforms.uScale.value = px;
        heartBurst.pool.mat.uniforms.uScale.value = px;
        starBurst.pool.mat.uniforms.uScale.value = px;
      },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        const clock = env.clock;
        base.uniforms.uTime.value = clock;
        base.uniforms.uMaxY.value = clipPlane.constant;
        base.uniforms.uBoost.value = env.pulse ? 1 + Math.exp(-env.pulse.age * 3.6) * 0.9 : 1;
        base.uniforms.uFade.value = clamp((env.t - 0.4) / 1.4, 0, 1);
        updateTopper(tp, env.t, clock, env.pulse);
        rings.update(env);
        const age = env.pulse ? env.pulse.age : -1;
        for (let i = 0; i < hearts.length; i++) {
          const h = hearts[i];
          h.mesh.position.y = h.baseY + Math.sin(clock * 1.3 + h.phase) * h.amp;
          let pop = 0;
          if (env.pulse) pop = Math.sin(env.pulse.age * 14 + h.phase) * Math.exp(-env.pulse.age * 3.2) * 0.1;
          h.mesh.rotation.z = h.baseRot + Math.sin(clock * 0.9 + h.phase) * 0.08 + pop;
        }
        const ga = easeOutCubic(clamp((env.grow - 0.62) / 0.28, 0, 1));
        gifts.visible = ga > 0.01;
        if (gifts.visible) gifts.scale.setScalar(Math.max(0.001, ga));
        ripple.update(age);
        heartBurst.update(age);
        starBurst.update(age);
        confetti.update(age < 0 ? 0 : age);
      }
    };
  }

  /* ==========================================================================
   * 造型六：辞 —— 红金烟火螺旋粒子树 + 红纱灯笼 / 金币 / 金箔
   * ======================================================================== */
  function buildLanternFir() {
    const rng = mulberry32((S.seed ^ 0x1A57E8) >>> 0);
    const world = new T.Group();
    worldLayer.add(world);
    const base = buildSpiralTreeBase({
      salt: 0x1A57E8,
      stops: [[0, '#c2251c'], [0.26, '#ff5a36'], [0.5, '#ff9848'], [0.72, '#ffd270'], [0.9, '#ffecb8'], [1, '#fff9e8']],
      accent2: '#ffd36e',
      strands: 7, turns: 7.2, rings: 12,
      counts: { compact: 8800, desktop: 15000 },
      pointSize: 0.028, maxR: 0.99, twinkleRate: 0.034
    }, rng);
    const g = base.group;
    root.add(g);
    addLights({ sky: 0xffe6cc, ground: 0x1a0a06, hemi: 1.05, key: 2.3, keyColor: 0xffe9d2, fill: 0.8, fillColor: 0xffb488, rimColor: 0xff9a5a, topColor: 0xffc98a });
    addGroundAndShadow(world, { glowColor: 0xffa25e, glow: 0.55, shadowSize: 3.0, shadow: 0.55 });
    addBackHalo(world, 0xff8f5a, 4.6, clamp((S.V.halo || 0.18) * 2.4, 0.2, 0.56));

    function surfacePos(f, az, out) {
      const r = base.coneR(f) * (out == null ? 1 : out);
      return { x: Math.cos(az) * r, y: base.yAt(f), z: Math.sin(az) * r, az: az, f: f };
    }

    // 红纱灯笼
    const unitSphere = new T.SphereGeometry(1, 22, 14);
    unitSphere.userData.keep = true;
    const goldMat = clipped(new T.MeshStandardMaterial({ color: 0xf2c66b, metalness: 0.82, roughness: 0.28, emissive: 0x5a3c0e, emissiveIntensity: 0.45, envMapIntensity: 1.35 }));
    const fuTex = makeFuTexture();
    const fuMat = clipped(new T.MeshBasicMaterial({ map: fuTex, transparent: true, depthWrite: false, side: T.DoubleSide }));
    const lanTex = makeLanternTexture();
    const lanBodyMat = clipped(new T.MeshStandardMaterial({
      map: lanTex, roughness: 0.46, metalness: 0.04,
      emissive: 0xffffff, emissiveMap: lanTex, emissiveIntensity: 0.3, envMapIntensity: 0.55
    }));
    const lanterns = [];
    function makeLantern(r) {
      const grp = new T.Group();
      const body = new T.Mesh(unitSphere, lanBodyMat);
      body.scale.set(r, r * 0.86, r);
      grp.add(body);
      const topCap = new T.Mesh(new T.CylinderGeometry(r * 0.4, r * 0.47, r * 0.24, 12), goldMat);
      topCap.position.y = r * 0.82;
      grp.add(topCap);
      const botCap = new T.Mesh(new T.CylinderGeometry(r * 0.47, r * 0.4, r * 0.24, 12), goldMat);
      botCap.position.y = -r * 0.82;
      grp.add(botCap);
      const ring = new T.Mesh(new T.TorusGeometry(r * 0.17, r * 0.035, 6, 14), goldMat);
      ring.position.y = r * 1.0;
      ring.rotation.x = Math.PI / 2;
      grp.add(ring);
      const tassel = new T.Mesh(new T.CylinderGeometry(r * 0.05, r * 0.11, r * 0.82, 8), goldMat);
      tassel.position.y = -r * 1.32;
      grp.add(tassel);
      const bead = new T.Mesh(new T.SphereGeometry(r * 0.09, 8, 6), goldMat);
      bead.position.y = -r * 0.98;
      grp.add(bead);
      const fuGeo = new T.PlaneGeometry(r * 1.32, r * 1.32);
      const fuA = new T.Mesh(fuGeo, fuMat);
      fuA.position.z = r * 0.87;
      grp.add(fuA);
      const fuB = new T.Mesh(fuGeo, fuMat);
      fuB.position.z = -r * 0.87;
      fuB.rotation.y = Math.PI;
      grp.add(fuB);
      const lineMat = clipped(new T.LineBasicMaterial({ color: 0xffd892, transparent: true, opacity: 0.5 }));
      const line = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, r * 1.12, 0), new T.Vector3(0, r * 1.5, 0)]), lineMat);
      grp.add(line);
      return grp;
    }
    const nLan = S.compact ? 9 : 13;
    for (let i = 0; i < nLan; i++) {
      const f = 0.1 + ((i + 0.3 + rng() * 0.4) / nLan) * 0.72;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.0);
      const r = (0.072 + rng() * 0.038) * (S.compact ? 0.9 : 1);
      const grp = makeLantern(r);
      const by = p.y - 0.07;
      grp.position.set(p.x, by, p.z);
      grp.rotation.y = Math.PI / 2 - az + (rng() - 0.5) * 0.5;
      g.add(grp);
      lanterns.push({ grp: grp, baseY: by, phase: rng() * TAU, baseRot: grp.rotation.y });
    }

    // 红金亮面球
    const ballCols = [0xffd36e, 0xff6b5e, 0xffe9a8, 0xd9483f, 0xffc95c];
    const nb = S.compact ? 8 : 12;
    for (let i = 0; i < nb; i++) {
      const f = 0.1 + Math.pow(rng(), 0.86) * 0.74;
      const az = rng() * TAU;
      const r = lerp(0.05, 0.078, rng()) * (S.compact ? 0.92 : 1);
      const p = surfacePos(f, az, 0.98 + rng() * 0.05);
      const y = p.y - r * 0.58;
      const mesh = makeBauble(ballCols[i % ballCols.length], r, { rough: 0.13, metal: 0.5, env: 1.42 });
      mesh.position.set(p.x, y, p.z);
      g.add(mesh);
      const cap = makeCap(0xd9a441, r * 0.26, r * 0.32);
      cap.position.set(p.x, y + r * 0.96, p.z);
      g.add(cap);
    }

    // 金币
    const coinGeo = new T.CylinderGeometry(0.052, 0.052, 0.012, 20);
    const coinMat = clipped(new T.MeshStandardMaterial({ color: 0xffce5c, metalness: 0.9, roughness: 0.22, emissive: 0x6e4a10, emissiveIntensity: 0.45, envMapIntensity: 1.5 }));
    const nCoin = S.compact ? 5 : 8;
    for (let i = 0; i < nCoin; i++) {
      const f = 0.14 + rng() * 0.68;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.02);
      const m = new T.Mesh(coinGeo, coinMat);
      m.position.set(p.x, p.y, p.z);
      m.rotation.set(rng() * TAU, rng() * TAU, rng() * TAU);
      g.add(m);
    }

    // 金箔雪花
    const flakeMat = clipped(new T.MeshBasicMaterial({ map: shared.tex.snowflake, transparent: true, alphaTest: 0.1, side: T.DoubleSide, depthWrite: false, color: 0xffd98c }));
    const flakeGeo = new T.PlaneGeometry(1, 1);
    const nF = S.compact ? 4 : 6;
    for (let i = 0; i < nF; i++) {
      const f = 0.12 + rng() * 0.7;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.0);
      const sz = (S.compact ? 0.12 : 0.145) * (0.8 + rng() * 0.4);
      const m = new T.Mesh(flakeGeo, flakeMat);
      m.scale.set(sz, sz, 1);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = Math.PI / 2 - az;
      m.rotation.z = rng() * TAU;
      g.add(m);
    }

    // 树下小物（辞）：糖葫芦 + 橘子 + 糖果
    const gifts = addItems(world, [
      { x: -0.45, z: 0.42, rot: 0.18, s: 1.14, make: function () { return makeTanghulu(); } },
      { x: 0.5, z: 0.38, rot: -0.24, s: 1.22, make: function () { return makeMandarins(); } },
      { x: 0.0, z: 0.62, rot: 0.12, make: function () { return makeCandy(0xffd36e, 0xe8403a, 1.16); } }
    ]);
    const groundRings = addGroundRings(world, { colors: [0xffd36e, 0xff7a5c, 0xffe6a8], salt: 0x1A57E8 });
    const tp = attachTopper(g, { y: 2.99, color: 0xffd56e, glowColor: 0xffc06e, ringColor: 0xffdca0, scale: 0.16, glowSize: 1.4, crossSize: 1.85 });

    // 点击：三朵小烟花 + 金红纸屑
    const fwPool = createPointPool(200, { additive: true, parent: world, renderOrder: 29 });
    const flashes = [];
    const fwRings = [];
    for (let i = 0; i < 3; i++) {
      const f = makeStarGlow(i === 1 ? 0xffb07a : 0xffe2a0, 0.5);
      f.material.opacity = 0;
      world.add(f);
      flashes.push(f);
      const rg = makeRingSprite(i === 1 ? 0xff9d7a : 0xffe6b0, 0.4, 0);
      world.add(rg);
      fwRings.push(rg);
    }
    const bits = createBitRain(world, {
      geometry: new T.PlaneGeometry(1, 1),
      material: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.2, side: T.DoubleSide, envMapIntensity: 0.6 }),
      colors: [0xffd36e, 0xff5f4a, 0xffe6a8, 0xd9483f, 0xfff2cc],
      count: S.compact ? 24 : 32, sizeMin: 0.034, sizeMax: 0.062, shapeScale: [1, 0.62, 1],
      gravity: 0.3, spread: 0.5, lifeMin: 1.2, lifeMax: 2.4, salt: 0xF1A7E, maxDelay: 0.4
    });
    let bursts = [];
    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0xF1A7E) >>> 0);
      const cx = clamp(p.world.x, -0.85, 0.85), cy = clamp(p.world.y, 0.75, 2.45), cz = 0.3;
      const specs = [
        { ox: 0, oy: 0, delay: 0, rgb: [1.0, 0.84, 0.46], rgb2: [1.0, 0.72, 0.36] },
        { ox: -0.58, oy: -0.36, delay: 0.2, rgb: [1.0, 0.48, 0.34], rgb2: [1.0, 0.7, 0.55] },
        { ox: 0.6, oy: -0.14, delay: 0.38, rgb: [1.0, 0.9, 0.66], rgb2: [0.9, 0.96, 1.0] }
      ];
      bursts = [];
      for (let b = 0; b < 3; b++) {
        const sp = specs[b];
        const m = S.compact ? 14 : 20;
        const sparks = [];
        for (let i = 0; i < m; i++) {
          sparks.push({
            ang: (i / m) * TAU + rr() * 0.35,
            sp: 0.45 + rr() * 0.55,
            size: 0.05 + rr() * 0.035,
            curvy: (rr() - 0.5) * 0.5,
            mx: rr() * 0.3 - 0.15, mz: rr() * 0.3 - 0.15
          });
        }
        const bx = clamp(cx + sp.ox, -1.1, 1.1), by = clamp(cy + sp.oy, 0.6, 2.75);
        bursts.push({ bx: bx, by: by, bz: cz + rr() * 0.2, delay: sp.delay, rgb: sp.rgb, rgb2: sp.rgb2, sparks: sparks });
        flashes[b].position.set(bx, by, cz + 0.25);
        fwRings[b].position.set(bx, by, cz + 0.2);
      }
      bits.trigger(p);
    }
    function endTap() {
      bursts = [];
      bits.end();
      fwPool.begin(); fwPool.flush();
      for (let i = 0; i < 3; i++) { flashes[i].material.opacity = 0; fwRings[i].material.opacity = 0; }
    }
    return {
      setScale: function (px) {
        base.uniforms.uScale.value = px;
        fwPool.mat.uniforms.uScale.value = px;
      },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        const clock = env.clock;
        base.uniforms.uTime.value = clock;
        base.uniforms.uMaxY.value = clipPlane.constant;
        base.uniforms.uBoost.value = env.pulse ? 1 + Math.exp(-env.pulse.age * 3.6) * 0.9 : 1;
        base.uniforms.uFade.value = clamp((env.t - 0.4) / 1.4, 0, 1);
        updateTopper(tp, env.t, clock, env.pulse);
        groundRings.update(env);
        const age = env.pulse ? env.pulse.age : -1;
        for (let i = 0; i < lanterns.length; i++) {
          const l = lanterns[i];
          const sway = Math.sin(clock * 1.15 + l.phase) * 0.05;
          let kick = 0;
          if (env.pulse) kick = Math.sin(env.pulse.age * 15 + l.phase) * Math.exp(-env.pulse.age * 3.1) * 0.3;
          l.grp.rotation.z = sway + kick;
          l.grp.rotation.x = Math.cos(clock * 0.9 + l.phase) * 0.035 + kick * 0.5;
          l.grp.rotation.y = l.baseRot;
        }
        const ga = easeOutCubic(clamp((env.grow - 0.62) / 0.28, 0, 1));
        gifts.visible = ga > 0.01;
        if (gifts.visible) gifts.scale.setScalar(Math.max(0.001, ga));
        // 烟花
        fwPool.begin();
        for (let b = 0; b < bursts.length; b++) {
          const bu = bursts[b];
          const a = age - bu.delay;
          if (a <= 0) continue;
          const dur = 1.05;
          if (a < dur) {
            const q = a / dur;
            const e = easeOutCubic(q);
            const fade = Math.pow(1 - q, 1.45);
            for (let i = 0; i < bu.sparks.length; i++) {
              const s = bu.sparks[i];
              const d = e * s.sp;
              const ang = s.ang + s.curvy * q;
              const x = bu.bx + Math.cos(ang) * d + s.mx * q;
              const y = bu.by + Math.sin(ang) * d - 0.16 * q * q + s.mz * q;
              const z = bu.bz + Math.sin(ang * 1.7) * 0.12;
              const big = s.size * (1.0 - q * 0.35) * (1 + 0.2 * fade);
              fwPool.add(x, y, z, bu.rgb[0], bu.rgb[1], bu.rgb[2], big * 1.8, fade * 0.32);
              fwPool.add(x, y, z, bu.rgb2[0], bu.rgb2[1], bu.rgb2[2], big, fade);
            }
            flashes[b].material.opacity = Math.pow(1 - q, 3) * 0.8;
            const fs = 0.5 + e * 1.8;
            flashes[b].scale.set(fs, fs, 1);
            fwRings[b].material.opacity = Math.pow(1 - q, 2) * 0.55;
            const rs = 0.4 + e * 2.4;
            fwRings[b].scale.set(rs, rs, 1);
          } else {
            flashes[b].material.opacity = 0;
            fwRings[b].material.opacity = 0;
          }
        }
        fwPool.flush();
        if (!bursts.length) {
          for (let i = 0; i < 3; i++) { flashes[i].material.opacity = 0; fwRings[i].material.opacity = 0; }
        }
        bits.update(age < 0 ? 0 : age);
      }
    };
  }

  /* ==========================================================================
   * 造型七（原「生」）—— 松绿暖金螺旋粒子树 + 萤火 / 彩球 / 雪花
   * ======================================================================== */
  function buildLightTree() {
    const variant = (S.preset && S.preset.variant) || 'verdant';
    const palMap = {
      verdant: { stops: [[0, '#0a5134'], [0.26, '#1b8f56'], [0.5, '#57c983'], [0.72, '#bfe39a'], [0.88, '#ffe3a4'], [1, '#fff8e8']], accent2: '#ffd58a' },
      bloom: { stops: [[0, '#4a2242'], [0.26, '#9a4a78'], [0.5, '#e089a8'], [0.74, '#ffc8d8'], [1, '#fff4ea']], accent2: '#ffe0a8' },
      frost: { stops: [[0, '#1c4a66'], [0.28, '#2f88aa'], [0.52, '#7fd0e0'], [0.76, '#c8f0f4'], [1, '#ffffff']], accent2: '#ffd9a0' },
      ember: { stops: [[0, '#5a2314'], [0.28, '#c04a20'], [0.52, '#ff8a3e'], [0.74, '#ffc468'], [1, '#fff2d2']], accent2: '#ffe6b0' },
      starlight: { stops: [[0, '#1c2a6a'], [0.28, '#4a5cc0'], [0.52, '#9a8ee8'], [0.74, '#d8c8ff'], [1, '#fff6ff']], accent2: '#ffe0b0' }
    };
    const pal = palMap[variant] || palMap.verdant;
    const accent = S.accentColor.clone();
    const rng = mulberry32((S.seed ^ 0x11F7AB) >>> 0);
    const world = new T.Group();
    worldLayer.add(world);
    const base = buildSpiralTreeBase({
      salt: 0x11F7AB, stops: pal.stops, accent2: pal.accent2,
      strands: 6, turns: 7.5, rings: 13,
      counts: { compact: 8800, desktop: 15000 },
      pointSize: 0.026, maxR: 0.99, twinkleRate: 0.034
    }, rng);
    const g = base.group;
    root.add(g);
    addLights({ sky: 0xb8e8d4, ground: 0x07160f, hemi: 1.0, key: 2.1, keyColor: 0xfff4e2, fill: 0.8, fillColor: 0x8fe8b8, rimColor: 0xffd08a, topColor: 0xffe8c0 });
    addGroundAndShadow(world, { glowColor: 0xffd58a, glow: 0.5, shadowSize: 3.0, shadow: 0.55 });
    addBackHalo(world, 0x8fe0b4, 4.7, clamp((S.V.halo || 0.18) * 2.4, 0.2, 0.56));

    function surfacePos(f, az, out) {
      const r = base.coneR(f) * (out == null ? 1 : out);
      return { x: Math.cos(az) * r, y: base.yAt(f), z: Math.sin(az) * r, az: az, f: f };
    }

    // 金 / 红 / 奶白亮面球
    const ballCols = [0xffd36e, 0xff6f5a, 0xfff2d8, 0x8fe0b4, 0xffe6a8];
    const nb = S.compact ? 9 : 13;
    for (let i = 0; i < nb; i++) {
      const f = 0.1 + Math.pow(rng(), 0.86) * 0.74;
      const az = rng() * TAU;
      const r = lerp(0.05, 0.078, rng()) * (S.compact ? 0.92 : 1);
      const p = surfacePos(f, az, 0.98 + rng() * 0.05);
      const y = p.y - r * 0.6;
      const mesh = makeBauble(ballCols[i % ballCols.length], r, { rough: 0.13, metal: 0.4, env: 1.4 });
      mesh.position.set(p.x, y, p.z);
      g.add(mesh);
      const cap = makeCap(0xffe2a8, r * 0.26, r * 0.34);
      cap.position.set(p.x, y + r * 0.96, p.z);
      g.add(cap);
    }

    // 雪花挂饰
    const flakeMat = clipped(new T.MeshBasicMaterial({ map: shared.tex.snowflake, transparent: true, alphaTest: 0.1, side: T.DoubleSide, depthWrite: false, color: 0xf4fbff }));
    const flakeGeo = new T.PlaneGeometry(1, 1);
    const nF = S.compact ? 5 : 8;
    for (let i = 0; i < nF; i++) {
      const f = 0.14 + rng() * 0.68;
      const az = rng() * TAU;
      const p = surfacePos(f, az, 1.0);
      const sz = (S.compact ? 0.13 : 0.155) * (0.8 + rng() * 0.42);
      const m = new T.Mesh(flakeGeo, flakeMat);
      m.scale.set(sz, sz, 1);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = Math.PI / 2 - az;
      m.rotation.z = rng() * TAU;
      g.add(m);
    }

    // 礼盒
    // 树下小物（生）：笔记本电脑 + 热咖啡 + 两本书
    const gifts = addItems(world, [
      { x: -0.47, z: 0.42, rot: 0.24, make: function () { return makeLaptop(0.98); } },
      { x: 0.5, z: 0.36, rot: -0.22, make: function () { return makeMug(0xf3ead6, 0x5c3a22, { trim: 0xffd36e }); } },
      { x: 0.0, z: 0.62, rot: 0.08, s: 1.32, make: function () { return makeBooks(); } }
    ]);
    const rings = addGroundRings(world, { colors: [0x8fe0b4, 0xffe0a8, 0xd8fff0], salt: 0x11F7AB });
    const tp = attachTopper(g, { y: 2.99, color: 0xffd76e, glowColor: 0xffd590, ringColor: 0xffe6b8, scale: 0.16, glowSize: 1.42, crossSize: 1.9 });

    // 环绕萤火
    const nFly = S.compact ? 26 : 44;
    const flyData = [];
    const flyItems = [];
    for (let i = 0; i < nFly; i++) {
      flyData.push({
        radius: base.maxR * (1.08 + rng() * 0.55), y: 0.55 + rng() * 2.15,
        speed: (0.28 + rng() * 0.5) * (rng() < 0.18 ? -1 : 1), phase: rng() * TAU,
        bob: 0.06 + rng() * 0.16, bobSpeed: 0.6 + rng() * 1.1,
        color: rng() < 0.62 ? [accent.r, accent.g, accent.b] : [1.0, 0.86, 0.56],
        size: 0.045 + rng() * 0.05
      });
      flyItems.push({ x: 0, y: 1.5, z: 1.2, color: flyData[i].color, size: flyData[i].size, phase: rng() * TAU, speed: 1.2 + rng() * 1.6 });
    }
    const flyPts = makeGlowPoints(flyItems, { twinkle: 0.6, opacity: 0.95 });
    g.add(flyPts);
    const flyMat = flyPts.material;

    // 点击：青绿暖金火花 + 双环
    const ripple = createTapRipple(world, { colors: [0x8fe0b4, 0xffe2b0], flashColor: 0xfff0c8, size: 2.8 });
    const spark = createSparkBurst(world, { max: 96 });
    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0x11F7) >>> 0);
      const cx = clamp(p.world.x, -0.95, 0.95), cy = clamp(p.world.y, 0.55, 2.6);
      ripple.trigger(p);
      spark.trigger(cx, cy, 44, [[0.56, 0.88, 0.7], [1.0, 0.82, 0.5], [0.82, 1.0, 0.88], [1.0, 0.96, 0.86]], {
        rng: rr, spMin: 0.2, spMax: 0.78, vMul: 0.9, up: 0.1, gravity: 0.32, sizeMin: 0.035, sizeMax: 0.075, lifeMin: 0.65, lifeMax: 1.35, z: 0.26
      });
    }
    function endTap() { spark.end(); ripple.end(); }
    return {
      setScale: function (px) {
        base.uniforms.uScale.value = px;
        flyMat.uniforms.uScale.value = px;
        spark.pool.mat.uniforms.uScale.value = px;
      },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        const clock = env.clock, t = env.t;
        base.uniforms.uTime.value = clock;
        base.uniforms.uMaxY.value = clipPlane.constant;
        base.uniforms.uBoost.value = env.pulse ? 1 + Math.exp(-env.pulse.age * 3.6) * 0.9 : 1;
        base.uniforms.uFade.value = clamp((t - 0.4) / 1.4, 0, 1);
        updateTopper(tp, t, clock, env.pulse);
        rings.update(env);
        flyMat.uniforms.uTime.value = clock;
        flyMat.uniforms.uMaxY.value = 99;
        flyMat.uniforms.uOpacity.value = clamp((t - 1.1) / 2.4, 0, 1);
        const fpos = flyPts.geometry.attributes.position.array;
        for (let i = 0; i < nFly; i++) {
          const fb = flyData[i];
          const ang = fb.phase + clock * fb.speed;
          fpos[i * 3] = Math.cos(ang) * fb.radius;
          fpos[i * 3 + 1] = fb.y + Math.sin(clock * fb.bobSpeed + fb.phase) * fb.bob;
          fpos[i * 3 + 2] = Math.sin(ang) * fb.radius;
        }
        flyPts.geometry.attributes.position.needsUpdate = true;
        const age = env.pulse ? env.pulse.age : -1;
        const ga = easeOutCubic(clamp((env.grow - 0.62) / 0.28, 0, 1));
        gifts.visible = ga > 0.01;
        if (gifts.visible) gifts.scale.setScalar(Math.max(0.001, ga));
        ripple.update(age);
        spark.update(age);
      }
    };
  }

  /* ==========================================================================
   * 造型七：豫 —— 深靛水晶棱面树（实时 3D 三角面 + 环绕水晶碎片）
   * ======================================================================== */
  function buildCrystalGeometry() {
    const rng = mulberry32((S.seed ^ 0xC0DE57) >>> 0);
    const L = 8, M = 9;
    const yTop = 2.86, yBot = 0.34;
    const maxR = 0.96;
    function ringPoint(t, j, off) {
      const theta = (j / M) * TAU + off;
      const rr = maxR * Math.pow(Math.max(0.01, t), 0.9) * 0.98 + 0.012;
      return {
        x: Math.cos(theta) * rr,
        y: lerp(yTop, yBot, t),
        z: Math.sin(theta) * rr
      };
    }
    const pos = [], col = [];
    const palDeep = [26, 32, 116], palMid = [74, 68, 204], palLite = [150, 164, 255], palHot = [220, 228, 255];
    function colorAt(t, tone) {
      const light = clamp(0.12 + (1 - t) * 0.5 + tone * 0.38, 0, 1);
      let r, g, b;
      if (light < 0.5) {
        const k = light / 0.5;
        r = lerp(palDeep[0], palMid[0], k); g = lerp(palDeep[1], palMid[1], k); b = lerp(palDeep[2], palMid[2], k);
      } else if (light < 0.82) {
        const k = (light - 0.5) / 0.32;
        r = lerp(palMid[0], palLite[0], k); g = lerp(palMid[1], palLite[1], k); b = lerp(palMid[2], palLite[2], k);
      } else {
        const k = (light - 0.82) / 0.18;
        r = lerp(palLite[0], palHot[0], k); g = lerp(palLite[1], palHot[1], k); b = lerp(palLite[2], palHot[2], k);
      }
      return [r / 255, g / 255, b / 255];
    }
    function pushTri(a, b, c, t, tone) {
      const cc = colorAt(t, tone);
      [a, b, c].forEach(function (p) { pos.push(p.x, p.y, p.z); col.push(cc[0], cc[1], cc[2]); });
    }
    for (let i = 0; i < L; i++) {
      const t0 = i / L, t1 = (i + 1) / L;
      const off0 = (i % 2) * (Math.PI / M), off1 = ((i + 1) % 2) * (Math.PI / M);
      for (let j = 0; j < M; j++) {
        const a = ringPoint(t0, j, off0);
        const b = ringPoint(t0, j + 1, off0);
        const c = ringPoint(t1, j, off1);
        const d = ringPoint(t1, j + 1, off1);
        const tone1 = rng();
        const tone2 = rng();
        const tm = (t0 + t1) * 0.5;
        if ((i + j) % 2 === 0) {
          pushTri(a, b, d, tm, tone1);
          pushTri(a, d, c, tm, tone2);
        } else {
          pushTri(a, b, c, tm, tone1);
          pushTri(b, d, c, tm, tone2);
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  }

  function buildCrystal() {
    const g = new T.Group();
    const world = new T.Group();
    root.add(g); worldLayer.add(world);
    const accentColor = S.accentColor.clone();
    addLights({ sky: 0x9aa2ff, ground: 0x050616, hemi: 0.72, key: 2.3, keyColor: 0xdfe6ff, fill: 0.95, fillColor: 0x7f8cff, rimColor: 0x93a0ff, rim: 22, top: 14, topColor: 0xcfd8ff });
    const rng = mulberry32((S.seed ^ 0xC0DE57) >>> 0);

    const cGeo = buildCrystalGeometry();
    const cMat = clipped(new T.MeshPhysicalMaterial({
      vertexColors: true, flatShading: true, roughness: 0.13, metalness: 0.24,
      clearcoat: 1, clearcoatRoughness: 0.08, transparent: true, opacity: 0.95,
      envMapIntensity: 1.45, emissive: 0x1b2080, emissiveIntensity: 0.42
    }));
    const crystal = new T.Mesh(cGeo, cMat);
    crystal.frustumCulled = false;
    g.add(crystal);
    const eMat = new T.LineBasicMaterial({ color: accentColor, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false });
    eMat.clippingPlanes = [clipPlane];
    const edges = new T.LineSegments(new T.EdgesGeometry(cGeo, 9), eMat);
    edges.frustumCulled = false;
    g.add(edges);

    // 内芯光晕
    const innerGlow = makeStarGlow(0x8f9cff, 2.2);
    innerGlow.material.opacity = 0.26;
    innerGlow.position.set(0, 1.55, 0);
    g.add(innerGlow);

    // 水晶底座
    const rockMat = clipped(new T.MeshPhysicalMaterial({ color: 0x23286e, roughness: 0.16, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.2, flatShading: true }));
    const rockGeo = new T.OctahedronGeometry(1, 0);
    const baseGeo = new T.CylinderGeometry(0.46, 0.56, 0.16, 6);
    const baseMesh = new T.Mesh(baseGeo, rockMat);
    baseMesh.position.y = 0.08;
    g.add(baseMesh);
    for (let i = 0; i < 7; i++) {
      const az = (i / 7) * TAU + rng() * 0.4;
      const rad = 0.34 + rng() * 0.26;
      const rock = new T.Mesh(rockGeo, rockMat);
      const sc = 0.12 + rng() * 0.08;
      rock.scale.set(sc, sc * (1.6 + rng() * 1.1), sc);
      rock.position.set(Math.cos(az) * rad, 0.13 + rng() * 0.08, Math.sin(az) * rad);
      rock.rotation.set((rng() - 0.5) * 0.7, rng() * TAU, (rng() - 0.5) * 0.7);
      g.add(rock);
    }
    // 底座发光环
    const baseRingMat = new T.MeshBasicMaterial({ color: 0x8f9cff, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false });
    const baseRing = new T.Mesh(new T.TorusGeometry(0.78, 0.012, 6, 64), baseRingMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.03;
    g.add(baseRing);

    // 环绕水晶碎片
    const shardMats = [
      clipped(new T.MeshPhysicalMaterial({ color: 0xd6ddff, roughness: 0.1, metalness: 0.25, clearcoat: 1, envMapIntensity: 1.55, emissive: 0x3a43a8, emissiveIntensity: 0.5, flatShading: true })),
      clipped(new T.MeshPhysicalMaterial({ color: 0x93a0ff, roughness: 0.12, metalness: 0.3, clearcoat: 1, envMapIntensity: 1.5, emissive: 0x2a2f90, emissiveIntensity: 0.5, flatShading: true })),
      clipped(new T.MeshPhysicalMaterial({ color: 0x9fe8ff, roughness: 0.12, metalness: 0.25, clearcoat: 1, envMapIntensity: 1.5, emissive: 0x2a7a9a, emissiveIntensity: 0.45, flatShading: true }))
    ];
    const shards = [];
    const shardGeo = new T.OctahedronGeometry(1, 0);
    for (let i = 0; i < (S.compact ? 8 : 13); i++) {
      const m = new T.Mesh(shardGeo, shardMats[i % 3]);
      const s = 0.04 + rng() * 0.045;
      m.scale.set(s * 0.72, s * 1.55, s * 0.72);
      g.add(m);
      shards.push({
        mesh: m, radius: 1.06 + rng() * 0.34, y: 0.55 + rng() * 2.05,
        speed: (0.22 + rng() * 0.35) * (rng() < 0.5 ? -1 : 1) * 0.45,
        phase: rng() * TAU, bob: 0.05 + rng() * 0.08, spin: 0.4 + rng() * 0.8
      });
    }

    // 背景星尘（不随树转）
    const starItems = [];
    const starRng = mulberry32((S.seed ^ 0x51A7C0) >>> 0);
    for (let i = 0; i < 76; i++) {
      const c = starRng() < 0.4 ? [0.72, 0.78, 1.0] : (starRng() < 0.5 ? [0.95, 0.95, 1.0] : [0.66, 0.82, 1.0]);
      starItems.push({
        x: (starRng() - 0.5) * 10, y: 0.2 + starRng() * 4.4, z: -2.6 + starRng() * 3.4,
        color: c, size: 0.016 + starRng() * 0.034, phase: starRng() * TAU, speed: 0.8 + starRng() * 1.6
      });
    }
    const starPts = makeGlowPoints(starItems, { twinkle: 0.6, opacity: 0.8 });
    world.add(starPts);
    const starMat = starPts.material;
    starMat.uniforms.uMaxY.value = 99;
    addGroundAndShadow(world, { glowColor: 0x7f8cff, glow: 0.42, shadowSize: 2.8 });

    // 顶部菱形水晶星
    const topGrp = new T.Group();
    topGrp.position.set(0, 3.0, 0);
    const topMat = new T.MeshPhysicalMaterial({ color: 0xe8eeff, roughness: 0.08, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.6, emissive: 0x8fa2ff, emissiveIntensity: 1.1, flatShading: true });
    const topCrystal = new T.Mesh(new T.OctahedronGeometry(1, 0), topMat);
    topCrystal.scale.set(0.115, 0.26, 0.115);
    topGrp.add(topCrystal);
    const topGlow = makeStarGlow(0x9aa8ff, 1.4);
    topGrp.add(topGlow);
    const topCross = makeCrossStar(0xd6e0ff, 1.8);
    topGrp.add(topCross);
    const topRing = makeRingSprite(0xb8c4ff, 0.5, 0);
    topRing.material.opacity = 0;
    topGrp.add(topRing);
    g.add(topGrp);
    const topper = { star: topCrystal, glow: topGlow, cross: topCross, ring: topRing, y: 3.0, baseScale: 0.115, glowBase: 1.4, crossBase: 1.8, isCrystal: true };

    // —— 点击：菱形光环 + 水晶碎片飞溅 + 星闪
    const flash = makeStarGlow(0xc8d2ff, 0.5); flash.material.opacity = 0; world.add(flash);
    const ringMat = new T.LineBasicMaterial({ color: 0xc8d2ff, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false });
    const sqGeo = new T.BufferGeometry().setFromPoints([
      new T.Vector3(-1, -1, 0), new T.Vector3(1, -1, 0), new T.Vector3(1, 1, 0), new T.Vector3(-1, 1, 0)
    ]);
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const loop = new T.LineLoop(sqGeo, ringMat.clone());
      loop.material.opacity = 0; loop.visible = false; loop.frustumCulled = false;
      world.add(loop); rings.push(loop);
    }
    const shardFlyMat = clipped(new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.22, clearcoat: 1, envMapIntensity: 1.5, emissive: 0x2a30a0, emissiveIntensity: 0.55, flatShading: true }));
    const shardFly = new T.InstancedMesh(new T.TetrahedronGeometry(1, 0), shardFlyMat, 24);
    shardFly.frustumCulled = false; shardFly.visible = false; shardFly.instanceMatrix.setUsage(T.DynamicDrawUsage);
    world.add(shardFly);
    const glintPool = createPointPool(56, { additive: true, parent: world, renderOrder: 28 });
    const zeroM = new T.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
    let flyParts = [];
    let glints = [];
    const flyCols = [0xdfe6ff, 0x93a0ff, 0xb8c4ff, 0x9fe8ff, 0xffffff].map(function (c) { return new T.Color(c); });
    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0xC0DE) >>> 0);
      const cx = clamp(p.world.x, -0.9, 0.9), cy = clamp(p.world.y, 0.65, 2.6), cz = 0.28;
      flyParts = [];
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * TAU + rr() * 0.5;
        const up = (rr() - 0.5) * 0.9;
        const sp = 0.55 + rr() * 0.95;
        flyParts.push({
          x: cx, y: cy, z: cz,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.8 + up * 0.55, vz: (rr() - 0.5) * 0.8,
          delay: rr() * 0.08, life: 0.65 + rr() * 0.55, size: 0.035 + rr() * 0.055,
          rotAxis: new T.Vector3(rr() - 0.5, rr() - 0.5, rr() - 0.5).normalize(), spin: 5 + rr() * 9, ang0: rr() * TAU
        });
        shardFly.setColorAt(i, flyCols[Math.floor(rr() * flyCols.length)]);
      }
      if (shardFly.instanceColor) shardFly.instanceColor.needsUpdate = true;
      for (let i = 0; i < 24; i++) shardFly.setMatrixAt(i, zeroM);
      shardFly.visible = true;
      for (let i = 0; i < 3; i++) { rings[i].position.set(cx, cy, cz + 0.05); rings[i].visible = true; }
      flash.position.set(cx, cy, cz + 0.2);
      glints = [];
      for (let i = 0; i < 34; i++) {
        const ang = rr() * TAU, rad = Math.sqrt(rr()) * 0.95;
        glints.push({
          x: clamp(cx + Math.cos(ang) * rad, -1.05, 1.05), y: clamp(cy + Math.sin(ang) * rad * 0.9, 0.45, 2.85), z: cz + (rr() - 0.5) * 0.6,
          vy: (rr() - 0.35) * 0.45, vx: (rr() - 0.5) * 0.35, delay: rr() * 0.22, life: 0.45 + rr() * 0.5, size: 0.02 + rr() * 0.028
        });
      }
    }
    function endTap() {
      flyParts = []; glints = []; shardFly.visible = false;
      glintPool.begin(); glintPool.flush();
      flash.material.opacity = 0;
      for (let i = 0; i < 3; i++) { rings[i].visible = false; rings[i].material.opacity = 0; }
    }
    const dum = new T.Object3D();
    return {
      setScale: function (px) { starMat.uniforms.uScale.value = px; glintPool.mat.uniforms.uScale.value = px; },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        // 顶星（菱形水晶）
        const ft = env.t - T0.flare;
        const flare = ft > 0 ? Math.exp(-ft * 1.9) : 0;
        const on = clamp((env.t - 0.75) / 1.0, 0, 1);
        const pk = env.pulse ? Math.exp(-env.pulse.age * 4.4) : 0;
        topper.star.scale.set(0.115 * Math.max(0.0001, on * (1 + 0.15 * flare + 0.2 * pk)), 0.26 * Math.max(0.0001, on * (1 + 0.15 * flare + 0.2 * pk)), 0.115 * Math.max(0.0001, on * (1 + 0.15 * flare + 0.2 * pk)));
        topper.star.rotation.y = env.clock * 0.5;
        topper.glow.material.opacity = Math.min(1, on * (0.34 + 0.24 * flare) + pk * 0.26);
        topper.glow.scale.setScalar(1.4 * Math.max(0.001, on * (0.8 + 0.36 * flare + 0.2 * pk)));
        topper.cross.material.opacity = Math.min(1, on * (0.4 + 0.3 * flare) + pk * 0.22);
        topper.cross.scale.setScalar(1.8 * Math.max(0.001, on * (0.76 + 0.44 * flare)));
        if (ft > 0 && ft < 1.6) {
          const q = ft / 1.6;
          topper.ring.material.opacity = Math.pow(1 - q, 2) * 0.58;
          const sc = 0.5 + easeOutCubic(q) * 4.4;
          topper.ring.scale.set(sc, sc, 1);
        } else topper.ring.material.opacity = 0;

        // 棱面明暗呼吸 & 棱线微闪
        cMat.emissiveIntensity = 0.4 + 0.08 * Math.sin(env.clock * 0.9) + pk * 0.5;
        eMat.opacity = 0.48 + 0.12 * Math.sin(env.clock * 1.4) + pk * 0.3;
        innerGlow.material.opacity = 0.22 + 0.05 * Math.sin(env.clock * 1.1) + pk * 0.25;
        baseRingMat.opacity = 0.42 + 0.16 * Math.sin(env.clock * 1.3) + pk * 0.4;
        starMat.uniforms.uTime.value = env.clock;
        // 环绕碎片
        for (let i = 0; i < shards.length; i++) {
          const sh = shards[i];
          const ang = sh.phase + env.clock * sh.speed;
          sh.mesh.position.set(Math.cos(ang) * sh.radius, sh.y + Math.sin(env.clock * 0.8 + sh.phase) * sh.bob, Math.sin(ang) * sh.radius);
          sh.mesh.rotation.y = env.clock * sh.spin;
          sh.mesh.rotation.x = env.clock * sh.spin * 0.6;
        }
        // 点击
        const age = env.pulse ? env.pulse.age : -1;
        if (flyParts.length) {
          for (let i = 0; i < flyParts.length; i++) {
            const q = flyParts[i];
            const a = age - q.delay;
            if (a <= 0 || a >= q.life) { shardFly.setMatrixAt(i, zeroM); continue; }
            const k = a / q.life;
            const t = a;
            dum.position.set(q.x + q.vx * t, q.y + q.vy * t - 0.35 * t * t, q.z + q.vz * t);
            dum.quaternion.setFromAxisAngle(q.rotAxis, q.ang0 + q.spin * t);
            dum.scale.setScalar(q.size * (1 - k * 0.4));
            dum.updateMatrix();
            shardFly.setMatrixAt(i, dum.matrix);
          }
          shardFly.instanceMatrix.needsUpdate = true;
          if (age > 1.35) { flyParts = []; shardFly.visible = false; }
        }
        for (let i = 0; i < 3; i++) {
          const rg = rings[i];
          if (!rg.visible) continue;
          const q = (age - i * 0.07) / 0.9;
          if (q <= 0 || q >= 1) { rg.material.opacity = 0; if (q >= 1) rg.visible = false; continue; }
          rg.quaternion.copy(camera.quaternion);
          rg.rotateZ(Math.PI / 4 + q * (i % 2 ? 0.9 : -0.9) + i * 0.5);
          const sc = 0.18 + easeOutCubic(q) * (1.15 + i * 0.3);
          rg.scale.set(sc, sc, 1);
          rg.material.opacity = Math.pow(1 - q, 2) * (0.85 - i * 0.16);
        }
        if (age >= 0 && age < 0.5) {
          const q = age / 0.5;
          flash.material.opacity = (1 - q) * (1 - q) * 0.75;
          const sc = 0.5 + easeOutCubic(q) * 2.1;
          flash.scale.set(sc, sc, 1);
        } else flash.material.opacity = 0;
        glintPool.begin();
        if (glints.length && age >= 0) {
          for (let i = 0; i < glints.length; i++) {
            const d = glints[i];
            const a = age - d.delay;
            if (a <= 0 || a >= d.life) continue;
            const k = a / d.life;
            glintPool.add(d.x + d.vx * a, d.y + d.vy * a, d.z, 0.78, 0.84, 1.0, d.size * (1 - k * 0.4), Math.sin(Math.PI * k) * 0.9);
          }
        }
        glintPool.flush();
      }
    };
  }

  /* ==========================================================================
   * 造型八：默 —— 赛博科技树（全息锥体 + 霓虹环线 + 数据方块 + 网格地台）
   * ======================================================================== */
  function buildCyber() {
    const g = new T.Group();
    const world = new T.Group();
    root.add(g); worldLayer.add(world);
    scene.fog = new T.FogExp2(0x040a1c, 0.045);
    const accent = S.accentColor.clone();
    const magenta = new T.Color(0xff5fd2);
    const accentRgb = [accent.r, accent.g, accent.b];
    const magentaRgb = [1.0, 0.37, 0.82];
    const rng = mulberry32((S.seed ^ 0xC7B3) >>> 0);
    addLights({ sky: 0x5068cc, ground: 0x02030c, hemi: 0.55, key: 1.25, keyColor: 0xa8e4ff, fill: 0.5, fillColor: 0xff5fd2, rim: 12, rimColor: 0x3fd8ff, top: 10, topColor: 0x9fe8ff });

    // —— 全息锥体（自定义 Shader：Fresnel 边缘光 + 扫描线 + 流动光带 + 经纬网格）
    const SEG = 56, RINGS = 20;
    const pos = [], idx = [];
    function coneRadius(p) { return 0.98 * Math.pow(Math.max(0, 1 - p), 0.9) + 0.018; }
    for (let j = 0; j <= RINGS; j++) {
      const p = j / RINGS;
      const y = 0.34 + 2.54 * p;
      const r = coneRadius(p);
      for (let i = 0; i <= SEG; i++) {
        const th = (i / SEG) * TAU;
        pos.push(Math.cos(th) * r, y, Math.sin(th) * r);
      }
    }
    for (let j = 0; j < RINGS; j++) {
      for (let i = 0; i < SEG; i++) {
        const a = j * (SEG + 1) + i, b = a + 1, c = a + (SEG + 1), d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const holoGeo = new T.BufferGeometry();
    holoGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    holoGeo.setIndex(idx);
    holoGeo.computeVertexNormals();
    const holoMat = new T.ShaderMaterial({
      uniforms: {
        uAccent: { value: accent }, uMagenta: { value: magenta },
        uTime: { value: 0 }, uMaxY: { value: 99 }, uPulse: { value: 0 }
      },
      vertexShader: [
        'varying vec3 vPos; varying vec3 vNormal; varying vec3 vView;',
        'void main(){',
        '  vPos = position;',
        '  vNormal = normalize(normalMatrix * normal);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vView = -mv.xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uAccent; uniform vec3 uMagenta; uniform float uTime, uMaxY, uPulse;',
        'varying vec3 vPos; varying vec3 vNormal; varying vec3 vView;',
        'void main(){',
        '  if (vPos.y > uMaxY) discard;',
        '  vec3 n = normalize(vNormal); vec3 v = normalize(vView);',
        '  float fres = pow(1.0 - abs(dot(n, v)), 2.2);',
        '  float scan = 0.5 + 0.5 * sin(vPos.y * 118.0 - uTime * 3.2);',
        '  float sweep = smoothstep(0.8, 1.0, sin((vPos.y - uTime * 0.5) * 3.0) * 0.5 + 0.5);',
        '  float ang = atan(vPos.z, vPos.x);',
        '  float mer = smoothstep(0.93, 1.0, abs(sin(ang * 9.0)));',
        '  float ring = smoothstep(0.9, 1.0, abs(sin((vPos.y - 0.34) * 12.5)));',
        '  float a = 0.04 + fres * 0.58 + scan * 0.045 + sweep * 0.15 + mer * 0.05 + ring * 0.06;',
        '  a += uPulse * 0.22 * (0.5 + 0.5 * sin(vPos.y * 46.0 - uTime * 20.0));',
        '  vec3 col = mix(uAccent, uMagenta, clamp(fres * 0.55 + mer * 0.22 + ring * 0.12, 0.0, 1.0));',
        '  gl_FragColor = vec4(col * (0.45 + fres * 1.35 + uPulse * 0.8), a);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending
    });
    const holo = new T.Mesh(holoGeo, holoMat);
    holo.frustumCulled = false;
    g.add(holo);

    // —— 霓虹环线
    function lineMat(color, opacity) {
      const m = new T.LineBasicMaterial({ color: color, transparent: true, opacity: opacity, blending: T.AdditiveBlending, depthWrite: false });
      m.clippingPlanes = [clipPlane];
      return m;
    }
    const ringMatCyan = lineMat(accent, 0.82);
    const ringMatMag = lineMat(magenta, 0.55);
    for (let k = 0; k < 8; k++) {
      const p = 0.06 + (k / 7) * 0.9;
      const y = 0.34 + 2.54 * p;
      const rr = coneRadius(p) * 1.03;
      const pts = [];
      const N = 72;
      for (let i = 0; i < N; i++) {
        const th = (i / N) * TAU;
        pts.push(new T.Vector3(Math.cos(th) * rr, y, Math.sin(th) * rr));
      }
      const loop = new T.LineLoop(new T.BufferGeometry().setFromPoints(pts), k % 2 === 0 ? ringMatCyan : ringMatMag);
      g.add(loop);
    }
    // 经线
    const merMat = lineMat(accent, 0.32);
    for (let m = 0; m < 12; m++) {
      const th = (m / 12) * TAU;
      const pts = [];
      for (let i = 0; i <= 18; i++) {
        const p = 0.02 + (i / 18) * 0.97;
        const rr = coneRadius(p) * 1.028;
        pts.push(new T.Vector3(Math.cos(th) * rr, 0.34 + 2.54 * p, Math.sin(th) * rr));
      }
      g.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), merMat));
    }
    // 螺旋数据线
    const helixMatA = lineMat(accent, 0.34);
    const helixMatB = lineMat(magenta, 0.3);
    for (let h = 0; h < 3; h++) {
      const pts = [];
      for (let i = 0; i <= 64; i++) {
        const p = 0.04 + (i / 64) * 0.94;
        const th = p * 5.2 * TAU + (h / 3) * TAU;
        const rr = coneRadius(p) * 1.035;
        pts.push(new T.Vector3(Math.cos(th) * rr, 0.34 + 2.54 * p, Math.sin(th) * rr));
      }
      g.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), h % 2 === 0 ? helixMatA : helixMatB));
    }
    // 环上发光节点
    const nodeItems = [];
    for (let k = 0; k < 8; k++) {
      const p = 0.06 + (k / 7) * 0.9;
      const y = 0.34 + 2.54 * p;
      const rr = coneRadius(p) * 1.035;
      const count = S.compact ? 6 : 10;
      for (let j = 0; j < count; j++) {
        const th = (j / count) * TAU + k * 0.41;
        const c = (k + j) % 4 === 0 ? magentaRgb : (j % 3 === 0 ? [1, 1, 1] : accentRgb);
        nodeItems.push({
          x: Math.cos(th) * rr, y: y + (rng() - 0.5) * 0.015, z: Math.sin(th) * rr,
          color: c, size: 0.05 + rng() * 0.04, phase: rng() * TAU, speed: 1.4 + rng() * 2.0
        });
      }
    }
    const nodePts = makeGlowPoints(nodeItems, { twinkle: 0.62 });
    g.add(nodePts);
    const nodeMat = nodePts.material;

    // —— 漂浮数据方块
    const cubeData = [];
    const cubeCount = S.compact ? 24 : 40;
    const cubeGeo = new T.BoxGeometry(0.036, 0.036, 0.036);
    const cubeMat = clipped(new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const cubes = new T.InstancedMesh(cubeGeo, cubeMat, cubeCount);
    cubes.frustumCulled = false; cubes.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const dummy = new T.Object3D();
    for (let i = 0; i < cubeCount; i++) {
      cubeData.push({
        p: 0.1 + rng() * 0.84, mul: 1.06 + rng() * 0.5, th: rng() * TAU,
        orb: (0.2 + rng() * 0.55) * (rng() < 0.2 ? -1 : 1), rise: (rng() - 0.5) * 0.07,
        scale: 0.6 + rng() * 1.1, phase: rng() * TAU, spin: (rng() - 0.5) * 2.4,
        c: rng() < 0.36 ? magenta.clone() : accent.clone()
      });
      cubes.setColorAt(i, cubeData[i].c);
    }
    if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;
    g.add(cubes);

    // —— 科技底座
    const baseGroup = new T.Group();
    g.add(baseGroup);
    const torusGeo = new T.TorusGeometry(1, 0.014, 6, 64);
    torusGeo.rotateX(Math.PI / 2);
    const baseRings = [];
    for (let i = 0; i < 3; i++) {
      const mat = clipped(new T.MeshBasicMaterial({ color: i === 1 ? magenta : accent, transparent: true, opacity: 0.7, blending: T.AdditiveBlending, depthWrite: false }));
      const mesh = new T.Mesh(torusGeo, mat);
      mesh.scale.set(0.36 + i * 0.26, 1, 0.36 + i * 0.26);
      mesh.position.y = 0.016 + i * 0.006;
      baseGroup.add(mesh);
      baseRings.push({ mesh: mesh, mat: mat, base: 0.36 + i * 0.26, phase: i * 0.33 });
    }
    // 线框基座
    const pedPts = [];
    for (let i = 0; i < 6; i++) {
      const th = (i / 6) * TAU;
      pedPts.push(new T.Vector3(Math.cos(th) * 0.3, 0, Math.sin(th) * 0.3), new T.Vector3(Math.cos(th) * 0.3, 0.34, Math.sin(th) * 0.3));
    }
    for (let k = 0; k < 2; k++) {
      const yy = k === 0 ? 0.01 : 0.335;
      const rr = k === 0 ? 0.34 : 0.3;
      for (let i = 0; i < 24; i++) {
        const a0 = (i / 24) * TAU, a1 = ((i + 1) / 24) * TAU;
        pedPts.push(new T.Vector3(Math.cos(a0) * rr, yy, Math.sin(a0) * rr), new T.Vector3(Math.cos(a1) * rr, yy, Math.sin(a1) * rr));
      }
    }
    const pedMat = lineMat(accent, 0.6);
    g.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(pedPts), pedMat));

    // —— 透视网格地面（世界层，不随树旋转）
    const gridPts = [];
    for (let x = -8; x <= 8.01; x += 0.5) {
      gridPts.push(new T.Vector3(x, 0.004, -3), new T.Vector3(x, 0.004, 8));
    }
    for (let z = -3; z <= 8.01; z += 0.5) {
      gridPts.push(new T.Vector3(-8, 0.004, z), new T.Vector3(8, 0.004, z));
    }
    const gridMat = new T.LineBasicMaterial({ color: 0x1d6fa5, transparent: true, opacity: 0.34, blending: T.AdditiveBlending, depthWrite: false, fog: true });
    world.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(gridPts), gridMat));
    addGroundAndShadow(world, { glowColor: 0x3fa8ff, glow: 0.36, shadow: 0.5, shadowSize: 2.6, glowSize: 4.6, glowDepth: 2.2 });

    // —— 背景星点
    const starItems = [];
    const sRng = mulberry32((S.seed ^ 0x51A7) >>> 0);
    for (let i = 0; i < 64; i++) {
      starItems.push({
        x: (sRng() - 0.5) * 11, y: 0.3 + sRng() * 4.6, z: -2.6 + sRng() * 3.2,
        color: sRng() < 0.5 ? accentRgb : [0.8, 0.86, 1.0],
        size: 0.015 + sRng() * 0.032, phase: sRng() * TAU, speed: 0.8 + sRng() * 1.6
      });
    }
    const bgStars = makeGlowPoints(starItems, { twinkle: 0.6, opacity: 0.75 });
    bgStars.material.uniforms.uMaxY.value = 99;
    world.add(bgStars);

    // —— 赛博顶星
    const topGrp = new T.Group();
    topGrp.position.set(0, 3.0, 0);
    const topMat = new T.MeshBasicMaterial({ color: 0xd8fbff, toneMapped: false });
    const topMesh = new T.Mesh(new T.OctahedronGeometry(1, 0), topMat);
    topMesh.scale.set(0.11, 0.27, 0.11);
    topGrp.add(topMesh);
    const topGlow = makeStarGlow(accent, 1.45);
    topGrp.add(topGlow);
    const topCross = makeCrossStar(0xdaf8ff, 1.9);
    topGrp.add(topCross);
    const topRing = makeRingSprite(accent, 0.5, 0);
    topRing.material.opacity = 0;
    topGrp.add(topRing);
    // 旋转菱形线框
    const diaGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(0, -0.36, 0), new T.Vector3(0.24, 0, 0), new T.Vector3(0, 0.36, 0), new T.Vector3(-0.24, 0, 0)]);
    const dia = new T.LineLoop(diaGeo, new T.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false }));
    topGrp.add(dia);
    g.add(topGrp);

    // —— 点击：方框光环 + 像素碎块 + 扫描环 + 故障横条
    const flash = makeStarGlow(0x9fe8ff, 0.5); flash.material.opacity = 0; world.add(flash);
    const sqGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(-1, -1, 0), new T.Vector3(1, -1, 0), new T.Vector3(1, 1, 0), new T.Vector3(-1, 1, 0)]);
    const tapRings = [];
    for (let i = 0; i < 3; i++) {
      const mat = new T.LineBasicMaterial({ color: i === 1 ? 0xff5fd2 : 0x9fe8ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
      const loop = new T.LineLoop(sqGeo, mat);
      loop.visible = false; loop.frustumCulled = false;
      world.add(loop); tapRings.push(loop);
    }
    const pxGeo = new T.BoxGeometry(0.05, 0.05, 0.05);
    const pxMat = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const pxCount = 46;
    const pxFly = new T.InstancedMesh(pxGeo, pxMat, pxCount);
    pxFly.frustumCulled = false; pxFly.visible = false; pxFly.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < pxCount; i++) pxFly.setColorAt(i, i % 3 === 0 ? magenta.clone() : accent.clone());
    if (pxFly.instanceColor) pxFly.instanceColor.needsUpdate = true;
    world.add(pxFly);
    // 扫描环
    const scanGeo = new T.TorusGeometry(1, 0.016, 6, 64);
    scanGeo.rotateX(Math.PI / 2);
    const scanMat = new T.MeshBasicMaterial({ color: 0xb8f4ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
    const scanRing = new T.Mesh(scanGeo, scanMat);
    scanRing.visible = false;
    world.add(scanRing);
    // 故障横条
    const barGeo = new T.PlaneGeometry(1, 1);
    const bars = [];
    for (let i = 0; i < 5; i++) {
      const mat = new T.MeshBasicMaterial({ color: i % 2 ? 0xff5fd2 : 0x9fe8ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false });
      const m = new T.Mesh(barGeo, mat);
      m.visible = false;
      world.add(m);
      bars.push(m);
    }
    const zeroM = new T.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
    let pxParts = [], barState = [], scanStart = 0;

    function triggerTap(p) {
      const rr = mulberry32((p.seed ^ 0xC7B3) >>> 0);
      const cx = clamp(p.world.x, -1.0, 1.0), cy = clamp(p.world.y, 0.55, 2.6), cz = 0.26;
      pxParts = [];
      for (let i = 0; i < pxCount; i++) {
        const ang = (i / pxCount) * TAU + rr() * 0.45;
        const sp = 0.5 + rr() * 0.95;
        const up = (rr() - 0.5) * 1.1;
        pxParts.push({
          x: cx, y: cy, z: cz,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.85 + up * 0.5, vz: (rr() - 0.5) * 0.9,
          delay: rr() * 0.14, life: 0.55 + rr() * 0.5, size: 0.6 + rr() * 1.4,
          rot: rr() * TAU, spin: (rr() - 0.5) * 7, ang0: rr() * TAU
        });
      }
      for (let i = 0; i < pxCount; i++) pxFly.setMatrixAt(i, zeroM);
      pxFly.visible = true;
      for (let i = 0; i < 3; i++) { tapRings[i].position.set(cx, cy, cz + 0.05); tapRings[i].visible = true; }
      flash.position.set(cx, cy, cz + 0.2);
      scanStart = cx > -0.4 ? cx : 0; // 扫描环以树轴为中心
      scanStart = 0; // 树体局部 x=0
      scanRing.visible = true;
      barState = [];
      for (let i = 0; i < 5; i++) {
        barState.push({
          x: (rr() - 0.5) * 1.5, y: 0.5 + rr() * 2.2, w: 0.4 + rr() * 1.1, h: 0.018 + rr() * 0.02, delay: rr() * 0.12
        });
      }
    }
    function endTap() {
      pxParts = []; pxFly.visible = false; flash.material.opacity = 0; scanRing.visible = false;
      for (let i = 0; i < 3; i++) { tapRings[i].visible = false; tapRings[i].material.opacity = 0; }
      for (let i = 0; i < 5; i++) { bars[i].visible = false; bars[i].material.opacity = 0; }
    }

    return {
      setScale: function (px) {
        nodeMat.uniforms.uScale.value = px; bgStars.material.uniforms.uScale.value = px;
      },
      triggerTap: triggerTap,
      endTap: endTap,
      update: function (env) {
        const t = env.t, clock = env.clock;
        const ft = t - T0.flare;
        const flare = ft > 0 ? Math.exp(-ft * 1.9) : 0;
        const on = clamp((t - 0.65) / 1.0, 0, 1);
        const pk = env.pulse ? Math.exp(-env.pulse.age * 4.4) : 0;
        const age = env.pulse ? env.pulse.age : -1;
        // 着色器与节点
        holoMat.uniforms.uTime.value = clock;
        holoMat.uniforms.uMaxY.value = clipPlane.constant;
        holoMat.uniforms.uPulse.value = pk;
        nodeMat.uniforms.uTime.value = clock;
        nodeMat.uniforms.uMaxY.value = clipPlane.constant;
        nodeMat.uniforms.uBoost.value = 1 + pk * 0.9;
        bgStars.material.uniforms.uTime.value = clock;
        // 顶星
        topMesh.scale.set(0.11 * on * (1 + 0.2 * flare), 0.27 * on * (1 + 0.2 * flare), 0.11 * on * (1 + 0.2 * flare));
        topMesh.rotation.y = clock * 0.6;
        topGlow.material.opacity = Math.min(1, on * (0.34 + 0.24 * flare) + pk * 0.26);
        topGlow.scale.setScalar(1.45 * Math.max(0.001, on * (0.8 + 0.36 * flare + 0.2 * pk)));
        topCross.material.opacity = Math.min(1, on * (0.42 + 0.3 * flare) + pk * 0.22);
        topCross.scale.setScalar(1.9 * Math.max(0.001, on * (0.76 + 0.4 * flare)));
        dia.rotation.y = clock * 0.9;
        dia.visible = on > 0.1;
        if (ft > 0 && ft < 1.6) {
          const q = ft / 1.6;
          topRing.material.opacity = Math.pow(1 - q, 2) * 0.58;
          const sc = 0.5 + easeOutCubic(q) * 4.4;
          topRing.scale.set(sc, sc, 1);
        } else topRing.material.opacity = 0;
        // 数据方块
        for (let i = 0; i < cubeCount; i++) {
          const c = cubeData[i];
          const pp = clamp(c.p + Math.sin(clock * 0.5 + c.phase) * 0.02 + c.rise * Math.sin(clock * 0.3 + c.phase), 0.04, 0.98);
          const rr = coneRadius(pp) * c.mul;
          const th = c.th + clock * c.orb;
          dummy.position.set(Math.cos(th) * rr, 0.34 + 2.54 * pp + Math.sin(clock * 0.9 + c.phase) * 0.06, Math.sin(th) * rr);
          dummy.rotation.set(clock * c.spin, clock * c.spin * 0.7 + c.phase, clock * 0.3);
          const sc = c.scale * (0.75 + 0.35 * Math.abs(Math.sin(clock * 1.4 + c.phase))) * (1 + pk * 0.5);
          dummy.scale.setScalar(Math.max(0.0001, sc));
          dummy.updateMatrix();
          cubes.setMatrixAt(i, dummy.matrix);
        }
        cubes.instanceMatrix.needsUpdate = true;
        // 底座光环
        for (let i = 0; i < baseRings.length; i++) {
          const br = baseRings[i];
          const q = ((clock * 0.24) + br.phase) % 1;
          br.mesh.scale.set(br.base * (0.96 + 0.07 * Math.sin(clock * 1.3 + i)), 1, br.base * (0.96 + 0.07 * Math.sin(clock * 1.3 + i)));
          br.mat.opacity = 0.45 + 0.28 * Math.sin(clock * 1.8 + i * 1.2) + pk * 0.4;
        }
        // 点击特效
        if (pxParts.length) {
          for (let i = 0; i < pxParts.length; i++) {
            const q = pxParts[i];
            const a = age - q.delay;
            if (a <= 0 || a >= q.life) { pxFly.setMatrixAt(i, zeroM); continue; }
            const k = a / q.life;
            const t2 = a;
            dummy.position.set(q.x + q.vx * t2, q.y + q.vy * t2 - 0.25 * t2 * t2, q.z + q.vz * t2);
            dummy.rotation.set(q.ang0 + q.spin * t2, q.rot + q.spin * 0.7 * t2, q.ang0 * 0.5);
            dummy.scale.setScalar(Math.max(0.0001, q.size * (1 - k * 0.7)));
            dummy.updateMatrix();
            pxFly.setMatrixAt(i, dummy.matrix);
          }
          pxFly.instanceMatrix.needsUpdate = true;
          if (age > 1.3) { pxParts = []; pxFly.visible = false; }
        }
        for (let i = 0; i < 3; i++) {
          const rg = tapRings[i];
          if (!rg.visible) continue;
          const q = (age - i * 0.06) / 0.9;
          if (q <= 0 || q >= 1) { rg.material.opacity = 0; if (q >= 1) rg.visible = false; continue; }
          rg.quaternion.copy(camera.quaternion);
          rg.rotateZ(Math.PI / 4 + q * (i % 2 ? -0.8 : 0.8) + i * 0.4);
          const sc = 0.16 + easeOutCubic(q) * (1.15 + i * 0.3);
          rg.scale.set(sc, sc, 1);
          rg.material.opacity = Math.pow(1 - q, 2) * (0.85 - i * 0.2);
        }
        if (age >= 0 && age < 0.55) {
          const q = clamp(age / 0.55, 0, 1);
          const y = 0.36 + 2.52 * easeOutCubic(q);
          const pp = clamp((y - 0.34) / 2.54, 0, 1);
          const rr = coneRadius(pp) * 1.06;
          scanRing.position.set(0, y, 0);
          scanRing.scale.set(Math.max(0.05, rr), 1, Math.max(0.05, rr));
          scanMat.opacity = (1 - q * 0.5) * 0.8;
          scanRing.visible = true;
        } else if (scanRing.visible) {
          scanRing.visible = false; scanMat.opacity = 0;
        }
        for (let i = 0; i < 5; i++) {
          const m = bars[i];
          const bs = barState[i];
          if (!bs) continue;
          const a = age - bs.delay;
          if (age >= 0 && a >= 0 && a < 0.3) {
            m.visible = true;
            m.position.set(bs.x, bs.y, 0.42);
            m.scale.set(bs.w, bs.h, 1);
            m.material.opacity = (1 - a / 0.3) * 0.55;
          } else if (m.visible) {
            m.visible = false; m.material.opacity = 0;
          }
        }
        if (age >= 0 && age < 0.5) {
          const q = age / 0.5;
          flash.material.opacity = (1 - q) * (1 - q) * 0.7;
          const sc = 0.5 + easeOutCubic(q) * 2.2;
          flash.scale.set(sc, sc, 1);
        } else flash.material.opacity = 0;
      }
    };
  }


  function buildActiveStyle() {
    if (S.style === 'evergreen') {
      if (S.theme === 'snow') return buildSnowPine();
      if (S.theme === 'gold') return buildGoldFir();
      return buildBalloonFir();
    }
    if (S.style === 'elegant') return buildElegantFir();
    if (S.style === 'cute') return buildCuteFir();
    if (S.style === 'lantern') return buildLanternFir();
    if (S.style === 'crystal') return buildCrystal();
    if (S.style === 'cyber') return buildCyber();
    return buildLightTree();
  }

  window.XmasGL = {
    init: init, start: start, stop: stop, pause: pause, resume: resume, resize: resize,
    dragRotate: dragRotate, setDragging: setDragging, fling: fling, pulse: pulse,
    isSettled: isSettled, setSnowLevel: setSnowLevel, getSnowLevel: getSnowLevel, state: state
  };
})();
