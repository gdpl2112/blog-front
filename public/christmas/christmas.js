/* ============================================================================
 * 一树微光 · 圣诞树单页交互
 * ----------------------------------------------------------------------------
 * 模块划分：
 *   1. 配置区        钥匙指纹表（指纹 → 预设 id，预设内容不在本文件）、文案时间线
 *   2. 工具函数      归一化、双通道哈希、缓动、种子随机、颜色换算
 *   3. Presets       关键字预设的按需异步加载（presets/<id>.js，输入命中后才请求）
 *   4. Gate          钥匙页：输入、校验、抖动报错、「正在回看记忆中…」加载态、圆形揭幕离场
 *   5. Copy          文案层：DOM 生成 + CSS transition-delay 驱动的独立时间轴
 *   6. Bgm           背景音乐：本地音频文件 audio/bgm.mp3 循环播放，可静音
 *   7. Scene         画布层：3D 点云圣诞树（含树干）、螺旋灯串、飘雪与变体特效
 *   8. App           状态机：加载 → 揭幕 → 重来、手机竖屏拦截、暂停恢复，以及开场落定后的
 *                    3D 互动（拖拽旋转、松手惯性、点击点亮带冷却）与提示语控制
 *
 * 关键约束：
 *   - 每把钥匙的文字与特效参数都放在独立的 presets/<id>.js 中，首屏不加载；
 *     只有输入命中指纹后才动态插入 <script> 按需加载（file:// 直开也可用）。
 *   - Scene 与 Copy 只共享「解锁时刻」，之后互不读取对方状态，任一方延迟或
 *     失败都不会阻塞另一方（画布没有 getContext 时文案与钥匙流程照常工作）。
 *   - 文案的逐字显影完全由 CSS transition-delay 推进，不占用 JS 定时器。
 *   - 所有视觉资源由代码生成，无外链字体、无第三方库。
 * ========================================================================== */
(() => {
  'use strict';

  /* ==========================================================================
   * 1. 配置区
   * ======================================================================== */

  /**
   * 文案时间线（毫秒，均以「解锁时刻」为 0）。
   * 标题、正文、落款的实际开始时刻会在 Copy.render 中按字数和上一段结束时刻
   * 顺延，换文案后不需要手工重排。
   */
  const COPY_TIMELINE = {
    kicker: 2200,
    kickerStagger: 48,
    kickerTail: 220,
    title: 2800,
    titleStagger: 140,
    titleRowGap: 240,
    bodyStart: 4000,
    bodyLineGap: 1250,
    bodyStagger: 36,
    bodyLead: 560,
    sign: 9000,
    signStagger: 60,
    signGap: 700,
    sealGap: 850,
    glyph: 3000
  };

  /**
   * 钥匙指纹 → 预设 id（源码里不出现明文关键字，也不内嵌任何文案 / 特效参数）。
   * 预设内容在同目录的 presets/<id>.js 中，只有输入命中后才会异步加载。
   *
   * 新增一把钥匙：
   *   1. 复制 presets/sheng.js 为 presets/<新id>.js，修改 define 的 id、文案、强调色、
   *      变体与可选的 fx 覆写（字段说明见该文件顶部注释）；
   *   2. 在页面控制台执行 XmasKeys.hash('你的关键字')，得到 16 位指纹；
   *   3. 把「'指纹': '新id'」加到下面的表里即可，主文件其余部分无需改动。
   */
  const KEY_HASHES = {
    '97596d7f728f8f04': 'sheng',
    '3cc5e153af06cc4c': 'mo',
    'f4aafadfc3c69197': 'na',
    'bd7a9b535a21c8a3': 'chang',
    '441f6c6d25f7cbe5': 'chang',
    '0524e84b2b479b15': 'tong',
    'e354d2f0dce70cfe': 'ran',
    '5c9e02b8e3a5d8d7': 'yu',
    'a997270c1f51f2fb': 'bai',
    'cfb416caa2456c7a': 'ci'
  };

  /* ==========================================================================
   * 2. 工具函数
   * ======================================================================== */
  const TAU = Math.PI * 2;
  const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
  const easeOutBack = (p) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  };

  /** 关键词归一化：全角转半角、去首尾空白、英文转小写、压缩连续空白 */
  function normalizeKey(raw) {
    return String(raw == null ? '' : raw)
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  /**
   * 双通道 32 位指纹（FNV-1a + Murmur 混合，带固定盐）。
   * 仅用于避免明文关键字出现在源码里，不具备密码学强度，也无法阻止穷举。
   * @param {string} raw 用户输入
   * @returns {string} 16 位十六进制指纹
   */
  function hashKey(raw) {
    const bytes = new TextEncoder().encode('xmas26::' + normalizeKey(raw));
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      h1 ^= b;
      h1 = Math.imul(h1, 0x01000193);
      h2 = Math.imul(h2 ^ b, 0x85ebca6b);
      h2 ^= h2 >>> 13;
    }
    h1 = (h1 ^ (h1 >>> 16)) >>> 0;
    h2 = (h2 ^ (h2 >>> 16)) >>> 0;
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  // 暴露给页面控制台，方便日后自助新增钥匙指纹
  window.XmasKeys = { hash: hashKey, normalize: normalizeKey };

  /** 32 位种子随机数发生器，保证同一把钥匙每次生成的树形与灯点分布一致 */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** '#8fe0b4' → '143,224,180' */
  function hexToRgb(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    if (!isFinite(n)) return '233,184,114';
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }

  /** 混色：a、b 为 'r,g,b' 字符串，t 为 b 的占比 */
  function mixRgb(a, b, t) {
    const pa = String(a).split(',').map(Number);
    const pb = String(b).split(',').map(Number);
    return [0, 1, 2]
      .map((i) => Math.round(pa[i] + (pb[i] - pa[i]) * t))
      .join(',');
  }

  /* ==========================================================================
   * 3. Presets · 关键字预设的按需异步加载
   * --------------------------------------------------------------------------
   * 每把钥匙的文字与特效参数都放在独立的 presets/<id>.js 中：
   *   - 首屏只加载本文件，不请求任何预设；
   *   - 只有当访客输入的钥匙命中 KEY_HASHES 后，才动态插入 <script> 拉取对应文件；
   *   - 预设文件执行时调用 XmasPresets.define(id, preset) 注册自己；
   *   - 采用 <script> 而不是 fetch / import()：file:// 直接打开也能加载，不依赖构建工具；
   *   - 已加载的预设缓存在内存，重来后再次输入同一把钥匙无需重新下载；
   *   - 失败 / 超时会清除挂起记录并移除标签，允许用户再次提交重试。
   * ======================================================================== */
  const Presets = (() => {
    const BASE = './presets/';
    const TIMEOUT = 8000;                      // 单个预设的最长等待（毫秒）
    const store = Object.create(null);         // id → 预设对象
    const pending = Object.create(null);       // id → 进行中的 Promise

    /**
     * 预设文件调用：注册某个 id 的预设内容（同一 id 仅首次注册生效）。
     * @param {string} id
     * @param {object} preset 见 presets/sheng.js 顶部字段说明
     */
    function define(id, preset) {
      if (typeof id !== 'string' || !id || !preset || typeof preset !== 'object') return;
      if (store[id]) return;
      store[id] = preset;
    }

    /**
     * 按需加载预设：已缓存直接返回；并发调用共享同一个 Promise。
     * @param {string} id KEY_HASHES 中的预设 id
     * @returns {Promise<object>} 预设对象
     */
    function load(id) {
      if (store[id]) return Promise.resolve(store[id]);
      if (pending[id]) return pending[id];

      pending[id] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        let settled = false;
        let timer = 0;

        const cleanup = () => {
          window.clearTimeout(timer);
          s.onload = null;
          s.onerror = null;
          if (s.parentNode) s.parentNode.removeChild(s);
        };
        const fail = (why) => {
          if (settled) return;
          settled = true;
          cleanup();
          delete pending[id];                  // 失败后允许重试
          reject(new Error(why + ':' + id));
        };

        s.async = true;
        s.src = BASE + id + '.js';
        s.onload = () => {
          if (settled) return;
          if (!store[id]) { fail('not_registered'); return; }
          settled = true;
          cleanup();
          resolve(store[id]);
        };
        s.onerror = () => fail('network');
        timer = window.setTimeout(() => fail('timeout'), TIMEOUT);
        document.head.appendChild(s);
      });
      return pending[id];
    }

    // 暴露给预设文件（presets/*.js 执行时直接调用 XmasPresets.define）
    window.XmasPresets = { define: define };

    return { define: define, load: load, has: (id) => !!store[id] };
  })();

  /* ==========================================================================
   * 时间锁 · 平安夜 / 圣诞节（北京时间）
   * 仅在 12 月 24 日与 12 月 25 日两天开放。开放前仍会校验关键词的命中与否，
   * 但不会加载预设、不会请求任何预设文件：关键词错误照常提示「关键字错误」，
   * 关键词正确则提示日期未到。钥匙页显示倒计时提示，跨过 24 日零点后无需刷新即可解锁。
   * ======================================================================== */
  const XMAS_WINDOW = { month: 12, fromDay: 24, toDay: 25 };

  /**
   * 计算某一时刻是否处于开放窗口（按 UTC+8 北京时间换算）。
   * @param {number} ms 毫秒时间戳
   * @returns {{open: boolean, target: number}} open 为是否开放；target 为下一次开启的毫秒时间戳（已开放时为 0）
   */
  function xmasWindowAt(ms) {
    const bj = new Date(ms + 8 * 3600 * 1000);
    const year = bj.getUTCFullYear();
    const month = bj.getUTCMonth() + 1;
    const day = bj.getUTCDate();
    const open = month === XMAS_WINDOW.month && day >= XMAS_WINDOW.fromDay && day <= XMAS_WINDOW.toDay;
    let target = 0;
    if (!open) {
      let ty = year;
      if (month === XMAS_WINDOW.month && day > XMAS_WINDOW.toDay) ty = year + 1;
      // 北京时间 12-24 00:00 == UTC 12-23 16:00
      target = Date.UTC(ty, 11, 23, 16, 0, 0);
      if (target <= ms) target = Date.UTC(ty + 1, 11, 23, 16, 0, 0);
    }
    return { open: open, target: target };
  }

  /** 未到时间时的倒计时文案（如「平安夜尚未到来 · 距开启还有 8 小时 53 分钟」） */
  function xmasLockText() {
    const info = xmasWindowAt(Date.now());
    if (info.open) return '';
    const totalMin = Math.max(1, Math.ceil((info.target - Date.now()) / 60000));
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    let left;
    if (days > 0) left = days + ' 天 ' + hours + ' 小时';
    else if (hours > 0) left = hours + ' 小时' + (mins > 0 ? ' ' + mins + ' 分钟' : '');
    else left = mins + ' 分钟';
    return '平安夜尚未到来 · 距开启还有 ' + left;
  }

  /* ---------- 支付宝口令红包 ---------- */
  /**
   * 统一祝福页里的口令红包配置（北京时间）：
   *   from 生效起点 2026-12-23 23:59；to 失效时刻 = 生效起 24 小时（2026-12-24 23:59）。
   *   未到 from 或超过 to 时只调整文案与可复制状态，不改变页面其它效果。
   */
  const RED_PACKET = {
    code: '10986圣诞快乐',
    from: Date.UTC(2026, 11, 23, 15, 59, 0),   // UTC 15:59 == 北京时间 23:59
    to: Date.UTC(2026, 11, 24, 15, 59, 0),
    pendingText: '12 月 23 日 23:59 起生效 · 24 小时内有效',
    activeText: '已生效 · 12 月 24 日 23:59 前有效',
    expiredText: '口令红包已结束 · 感谢这份心意'
  };

  /* ==========================================================================
   * 4. Gate · 钥匙页
   * ======================================================================== */
  const Gate = {
    el: document.getElementById('gate'),
    form: document.getElementById('gate-form'),
    field: document.getElementById('gate-field'),
    input: document.getElementById('key-input'),
    error: document.getElementById('gate-error'),
    loadingEl: document.getElementById('gate-loading'),
    lockEl: document.getElementById('gate-when'),
    ready: false,
    composing: false,
    loading: false,        // 正在「回看记忆」（异步加载预设）时为真，期间拒绝重复提交
    shakeTimer: 0,
    winTimer: 0,

    init() {
      if (this.ready) return;
      this.ready = true;
      // 时间锁提示：每分钟刷新倒计时；跨过开放时间后自动收起提示
      this.syncWindow();
      this.winTimer = window.setInterval(() => this.syncWindow(), 30000);
      // 中文输入法组字期间不提交，避免候选词上屏时误触发
      this.input.addEventListener('compositionstart', () => { this.composing = true; });
      this.input.addEventListener('compositionend', () => { this.composing = false; });

      this.input.addEventListener('input', () => {
        if (this.el.classList.contains('has-error')) this.clearError();
      });

      this.input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.isComposing || this.composing)) e.preventDefault();
      });

      this.form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (this.composing) return;
        this.submit();
      });
    },

    /**
     * 校验输入（先判断关键词正确与否，再判断时间锁）：
     *   1) 空值给出引导；
     *   2) 未命中指纹提示「关键字错误 · 未发现对应记忆」——即使未到平安夜也会如实报错；
     *   3) 命中指纹但未到开放窗口，提示关键词正确、日期未到，且不发起任何预设请求；
     *   4) 命中且已开放，交给 App 进入「正在回看记忆中…」并异步加载对应预设文件。
     */
    submit() {
      if (this.loading) return;
      const norm = normalizeKey(this.input.value);
      if (!norm) {
        this.fail('先键入那把钥匙');
        return;
      }
      const hash = hashKey(norm);
      const id = KEY_HASHES[hash];
      if (!id) {
        this.fail('关键字错误 · 未发现对应记忆');
        return;
      }
      // 关键词已命中，再看时间锁：未到平安夜 / 圣诞节只提示日期，不加载预设
      if (!this.syncWindow()) {
        this.fail('钥匙正确 · 还未到平安夜，12 月 24 日 00:00 后再来开启');
        return;
      }
      this.clearError();
      App.beginUnlock(id, hash);
    },

    /**
     * 同步时间锁状态：未到开放窗口时在钥匙页显示倒计时徽标并给 .gate 加 is-waiting；
     * 开放后隐藏徽标，并清掉此前「平安夜尚未到来」之类的日期错误提示。
     * @returns {boolean} 当前是否已到开放窗口
     */
    syncWindow() {
      const open = xmasWindowAt(Date.now()).open;
      this.el.classList.toggle('is-waiting', !open);
      if (this.lockEl) {
        if (open) {
          this.lockEl.hidden = true;
          this.lockEl.textContent = '';
        } else {
          this.lockEl.hidden = false;
          this.lockEl.textContent = xmasLockText();
        }
      }
      if (open && this.error && this.error.textContent.indexOf('平安夜') >= 0) this.clearError();
      return open;
    },

    /**
     * 切换「回看记忆」加载态：隐藏输入区，显示旋转光环与「正在回看记忆中…」。
     * 加载失败时用 setLoading(false) 退回输入区，错误信息由 fail() 给出。
     * @param {boolean} flag
     */
    setLoading(flag) {
      this.loading = !!flag;
      this.el.classList.toggle('is-loading', this.loading);
      this.el.setAttribute('aria-busy', this.loading ? 'true' : 'false');
      if (this.loadingEl) this.loadingEl.setAttribute('aria-hidden', this.loading ? 'false' : 'true');
      if (this.loading) {
        this.clearError();
        try { this.input.blur(); } catch (err) { /* noop */ }
      }
    },

    fail(msg) {
      this.error.textContent = msg;
      this.input.setAttribute('aria-invalid', 'true');
      // 先移除再强制回流，保证连续点错时抖动动画每次都能重播
      this.el.classList.remove('is-shaking');
      void this.field.offsetWidth;
      this.el.classList.add('has-error', 'is-shaking');

      window.clearTimeout(this.shakeTimer);
      this.shakeTimer = window.setTimeout(() => {
        this.el.classList.remove('is-shaking');
      }, 540);

      try {
        this.input.focus({ preventScroll: true });
        this.input.select();
      } catch (err) { /* 忽略：部分环境不允许选中 */ }
    },

    clearError() {
      this.el.classList.remove('has-error', 'is-shaking');
      this.input.removeAttribute('aria-invalid');
      this.error.textContent = '';
    },

    /** 以输入区中心为圆心，把整张钥匙页沿圆形 clip-path 收成一点 */
    leave() {
      const r = this.field.getBoundingClientRect();
      const ox = (((r.left + r.width / 2) / window.innerWidth) * 100).toFixed(2) + '%';
      const oy = (((r.top + r.height / 2) / window.innerHeight) * 100).toFixed(2) + '%';
      this.el.style.setProperty('--ox', ox);
      this.el.style.setProperty('--oy', oy);
      this.el.classList.add('is-leaving');
    },

    hide() {
      this.el.hidden = true;
      // 揭幕完成后清掉加载态，下次（重来后）显示的是完整的输入区
      this.loading = false;
      this.el.classList.remove('is-loading');
      this.el.setAttribute('aria-busy', 'false');
      if (this.loadingEl) this.loadingEl.setAttribute('aria-hidden', 'true');
    },

    /** 重来后重新显示：先以闭合态出现，再反向展开成完整的钥匙页 */
    show() {
      this.setLoading(false);
      this.el.hidden = false;
      this.el.classList.add('is-leaving');
      void this.el.offsetWidth;
      this.el.classList.remove('is-leaving');
      this.clearError();
      this.syncWindow();
      this.focusInput();
    },

    /** 仅桌面精细指针自动聚焦，避免手机一进入就弹起软键盘 */
    focusInput() {
      if (App.blocked || !window.matchMedia('(pointer: fine)').matches) return;
      window.setTimeout(() => {
        if (App.phase === 'locked' && !App.blocked && !App.gateLoading) {
          try { this.input.focus({ preventScroll: true }); } catch (err) { /* noop */ }
        }
      }, 90);
    }
  };

  /* ==========================================================================
   * 5. Copy · 文案层（独立时间轴）
   * --------------------------------------------------------------------------
   * 这里只负责把文案拆成 <span class="ch">，并把每个字的绝对显影时刻写进
   * 行内变量 --d（毫秒）。真正的动画由 CSS 的 transition-delay 完成，所以
   * 文案时间轴不依赖任何 JS 定时器，也不会被画布的帧率影响。
   * ======================================================================== */
  const Copy = {
    el: document.getElementById('copy'),

    /**
     * 生成一层文案并触发显影。
     * @param {object} preset presets/<id>.js 注册的预设对象
     */
    render(preset) {
      const el = this.el;
      const TL = COPY_TIMELINE;
      const safe = (s) => String(s == null ? '' : s);

      el.innerHTML = '';
      el.classList.remove('is-lit');

      const main = document.createElement('div');
      main.className = 'copy__main';
      main.setAttribute('aria-hidden', 'true');

      // —— 小标
      const kicker = document.createElement('p');
      kicker.className = 'copy__kicker';
      let cursor = TL.kicker;
      cursor = this.fill(kicker, safe(preset.kicker), cursor, TL.kickerStagger) + TL.kickerTail;

      // —— 主标题（每行一个 block，避免折行破坏节奏）
      const title = document.createElement('h2');
      title.className = 'copy__title';
      const titleLines = Array.isArray(preset.title) ? preset.title : [preset.title];
      let tc = Math.max(TL.title, cursor);
      for (let i = 0; i < titleLines.length; i++) {
        const row = document.createElement('span');
        row.className = 'copy__row';
        tc = this.fill(row, safe(titleLines[i]), tc, TL.titleStagger) + TL.titleRowGap;
        title.appendChild(row);
      }

      // —— 正文：行首按固定间隔错开，行内逐字递进
      const bodyWrap = document.createElement('div');
      bodyWrap.className = 'copy__body';
      const bodyLines = Array.isArray(preset.body) ? preset.body : [preset.body];
      const bodyStart = Math.max(TL.bodyStart, tc - TL.titleRowGap + TL.bodyLead);
      let lastEnd = bodyStart;
      for (let i = 0; i < bodyLines.length; i++) {
        const line = document.createElement('p');
        line.className = 'copy__line';
        const end = this.fill(line, safe(bodyLines[i]), bodyStart + i * TL.bodyLineGap, TL.bodyStagger);
        if (end > lastEnd) lastEnd = end;
        bodyWrap.appendChild(line);
      }

      // —— 落款 + 印章：等正文最后一字显影后再登场
      const signStart = Math.max(TL.sign, lastEnd + TL.signGap);
      const sign = document.createElement('div');
      sign.className = 'copy__sign';
      const signText = document.createElement('span');
      signText.className = 'copy__sign-text';
      this.fill(signText, safe(preset.sign), signStart, TL.signStagger);
      const seal = document.createElement('span');
      seal.className = 'copy__seal';
      seal.textContent = safe(preset.char);
      seal.style.transitionDelay = (signStart + TL.sealGap) + 'ms';
      sign.appendChild(signText);
      sign.appendChild(seal);

      main.appendChild(kicker);
      main.appendChild(title);
      main.appendChild(bodyWrap);
      main.appendChild(sign);
      el.appendChild(main);

      // —— 水印大字
      const glyph = document.createElement('div');
      glyph.className = 'copy__glyph';
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = safe(preset.char);
      el.appendChild(glyph);
      el.style.setProperty('--t-glyph', TL.glyph + 'ms');

      // —— 读屏播报：用整段可读文本代替被拆散的单字
      const label = [titleLines.join(''), bodyLines.join(' '), safe(preset.sign)]
        .filter((s) => s.length)
        .join(' ');
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', label);

      // 双 rAF：等一帧让初始态（隐藏）生效，再切成显影态，过渡才会真正播放
      requestAnimationFrame(() => {
        requestAnimationFrame(() => { el.classList.add('is-lit'); });
      });
    },

    /**
     * 把一段文本拆成单字 span，并写入每个字的显影时刻。
     * @returns {number} 最后一个字之后的游标（毫秒）
     */
    fill(node, text, startMs, staggerMs) {
      let cursor = startMs;
      const chars = Array.from(text);
      for (let i = 0; i < chars.length; i++) {
        const c = chars[i];
        const s = document.createElement('span');
        s.className = 'ch';
        s.textContent = c === ' ' ? '\u00A0' : c;
        s.style.setProperty('--d', Math.round(cursor));
        node.appendChild(s);
        cursor += staggerMs;
      }
      return cursor;
    },

    clear() {
      this.el.classList.remove('is-lit');
      this.el.innerHTML = '';
      this.el.removeAttribute('aria-label');
      this.el.removeAttribute('role');
      this.el.style.removeProperty('--t-glyph');
    }
  };

  /* ==========================================================================
   * 6. Bgm · 轻氛围背景音乐（本地音频文件 audio/bgm.mp3，循环播放）
   * --------------------------------------------------------------------------
   * - 使用 HTMLAudioElement 播放单曲并循环，不占用 Web Audio 合成算力，
   *   也便于替换素材：替换 public/christmas/audio/bgm.mp3 即可生效。
   * - 自动播放策略：play() 只在解锁（点击 / 回车等用户手势）后调用；若被浏览器
   *   拒绝（NotAllowedError），等待任意一次 pointerdown / keydown 再尝试（kick）。
   * - 重来淡出并回到开头；静音淡出、暂停并回到开头；切后台 / 竖屏拦截暂停并保留
   *   进度，恢复后从原位置继续。静音偏好保存在 localStorage。
   * ======================================================================== */
  const Bgm = (() => {
    const SRC = './audio/bgm.mp3';
    const STORE_KEY = 'xmas.sound.muted';
    const BUS_GAIN = 0.82;        // 目标音量（素材已做母带处理，留一点余量避免削波）
    const FADE_IN_MS = 2600;
    const FADE_OUT_MS = 520;
    const SUPPORTED = typeof window.Audio !== 'undefined';

    let audio = null;
    let armed = false;
    let envPaused = false;
    let muted = false;
    let failed = false;
    let playing = false;
    let playPending = false;
    let fadeTimer = 0;
    let volume = 0;

    function loadMuted() {
      try { return window.localStorage.getItem(STORE_KEY) === '1'; } catch (e) { return false; }
    }

    function saveMuted() {
      try {
        if (muted) window.localStorage.setItem(STORE_KEY, '1');
        else window.localStorage.removeItem(STORE_KEY);
      } catch (e) { /* 隐私模式下忽略 */ }
    }

    /** 懒创建唯一的音频元素；加载失败时标记 failed 并隐藏开关 */
    function ensureAudio() {
      if (audio || failed || !SUPPORTED) return audio;
      try {
        audio = new window.Audio();
        audio.src = SRC;
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = 0;
        audio.setAttribute('playsinline', '');
        audio.addEventListener('playing', function () { playing = true; updateUi(); });
        audio.addEventListener('pause', function () { playing = false; updateUi(); });
        audio.addEventListener('error', function () { failed = true; playing = false; updateUi(); });
        // loop 兜底：个别内嵌浏览器循环失效时手动回到开头续播
        audio.addEventListener('ended', function () {
          try { audio.currentTime = 0; } catch (e) { /* noop */ }
          if (armed && !muted && !envPaused) safePlay();
        });
      } catch (e) {
        failed = true;
        audio = null;
      }
      return audio;
    }

    function clearFade() {
      if (fadeTimer) { window.clearInterval(fadeTimer); fadeTimer = 0; }
    }

    /** 音量渐变；done 仅在完整走完后调用（中途被下一次渐变打断则不会调用） */
    function fadeTo(target, ms, done) {
      clearFade();
      const a = audio;
      if (!a) { if (done) done(); return; }
      const startV = volume;
      const t0 = performance.now();
      const dur = Math.max(16, ms);
      fadeTimer = window.setInterval(function () {
        const k = clamp((performance.now() - t0) / dur, 0, 1);
        volume = startV + (target - startV) * k;
        try { a.volume = clamp(volume, 0, 1); } catch (e) { /* noop */ }
        if (k >= 1) {
          window.clearInterval(fadeTimer);
          fadeTimer = 0;
          if (done) done();
        }
      }, 40);
    }

    /** 请求播放；被自动播放策略拒绝时静默失败，等下一次用户手势由 kick() 重试 */
    function safePlay() {
      const a = ensureAudio();
      if (!a || failed || playPending) return;
      playPending = true;
      try {
        const p = a.play();
        if (p && typeof p.then === 'function') {
          p.then(function () { playPending = false; playing = true; updateUi(); })
            .catch(function () { playPending = false; playing = false; updateUi(); });
        } else {
          playPending = false;
          playing = true;
          updateUi();
        }
      } catch (e) {
        playPending = false;
        playing = false;
        updateUi();
      }
    }

    /**
     * 统一裁决当前该不该出声：
     *   armed && !muted && !envPaused：播放（淡入到目标音量）
     *   其余情况：淡出后暂停；重来 / 静音回到开头，环境暂停（切后台 / 竖屏拦截）保留进度
     */
    function syncEngine() {
      const a = ensureAudio();
      if (!a || failed) { updateUi(); return; }
      const shouldPlay = armed && !muted && !envPaused;
      if (shouldPlay) {
        if (a.paused) {
          fadeTo(BUS_GAIN, FADE_IN_MS);
          safePlay();
        } else if (volume < BUS_GAIN * 0.98) {
          fadeTo(BUS_GAIN, FADE_IN_MS);
        }
      } else if (!a.paused || playing) {
        const stopNow = document.hidden;
        if (stopNow) {
          clearFade();
          volume = 0;
          try { a.volume = 0; a.pause(); } catch (e) { /* noop */ }
          if (!armed || muted) { try { a.currentTime = 0; } catch (e) { /* noop */ } }
        } else {
          fadeTo(0, FADE_OUT_MS, function () {
            try { a.pause(); } catch (e) { /* noop */ }
            if (!armed || muted) { try { a.currentTime = 0; } catch (e) { /* noop */ } }
            volume = 0;
            updateUi();
          });
        }
      } else {
        clearFade();
        volume = 0;
        try { a.volume = 0; } catch (e) { /* noop */ }
      }
      updateUi();
    }

    function updateUi() {
      const btn = document.getElementById('sound');
      if (!btn) return;
      const on = !!audio && armed && !muted && !envPaused && !failed && playing && !audio.paused;
      btn.hidden = !SUPPORTED || failed;
      btn.classList.toggle('is-on', on);
      btn.classList.toggle('is-muted', muted || !SUPPORTED || failed);
      btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
      btn.setAttribute('aria-label', muted ? '开启背景音乐' : '关闭背景音乐');
    }

    /* ---------- 对外接口 ---------- */
    function init() {
      muted = loadMuted();
      const btn = document.getElementById('sound');
      if (btn) {
        btn.addEventListener('click', toggle);
        if (!SUPPORTED) btn.hidden = true;
      }
      updateUi();
    }

    /** 解锁后调用：从头开始播放（若未静音） */
    function arm() {
      armed = true;
      envPaused = false;
      const a = ensureAudio();
      if (a) {
        clearFade();
        try { a.currentTime = 0; } catch (e) { /* 元数据未就绪时忽略 */ }
        volume = 0;
        try { a.volume = 0; } catch (e) { /* noop */ }
      }
      updateUi();
      syncEngine();
    }

    /** 重来时调用：淡出并彻底停止，播放进度回到开头 */
    function disarm() {
      armed = false;
      envPaused = false;
      syncEngine();
    }

    /** 环境暂停：切后台或手机竖屏拦截时暂停，保留播放进度 */
    function pauseEnv() {
      envPaused = true;
      syncEngine();
    }

    function resumeEnv() {
      envPaused = false;
      syncEngine();
    }

    function toggle() {
      muted = !muted;
      saveMuted();
      syncEngine();
    }

    /** 若因自动播放策略未能起播，借任意一次用户手势重试；环境暂停恢复时也可续播 */
    function kick() {
      if (!armed || muted || envPaused || failed) return;
      const a = ensureAudio();
      if (!a) return;
      if (a.paused) {
        if (volume <= 0.001) fadeTo(BUS_GAIN, FADE_IN_MS);
        safePlay();
      }
    }

    return {
      init, arm, disarm, pauseEnv, resumeEnv, toggle, kick,
      isOn: () => !!audio && playing && !audio.paused && armed && !muted && !envPaused && !failed,
      position: () => (audio ? Number(audio.currentTime.toFixed(2)) : 0),
      isMuted: () => muted,
      supported: SUPPORTED
    };
  })();

  /* ==========================================================================
   * 7. Scene · Canvas 画布层
   * --------------------------------------------------------------------------
   * 坐标系说明：
   *   树的粒子以「世界坐标」保存：x/z 为相对树轴的水平偏移（px），y 为离地
   *   高度（px，0 在地面，树高为 h）。绘制时统一经 project() 做绕 Y 轴旋转、
   *   透视投影、轻微摆动与俯视偏移，再用「越近越亮」做深度衰减。
   * 生长机制：
   *   每个粒子带一个出生时刻 tb（秒，解锁后计时）。t 超过 tb 后由 reveal()
   *   淡入；灯串按螺旋参数 p 顺序点亮，针叶按高度自上而下铺开。
   * ======================================================================== */
  const LegacyScene = (() => {
    const canvas = document.getElementById('scene');
    const ctx = canvas.getContext('2d', { alpha: false });

    /* ---------- 时间轴（秒，解锁后计时；整体约 12 秒长成，随后落雪） ---------- */
    const T0 = {
      star: 0.9,                 // 树顶星先亮
      needle: 1.0, needleDur: 7.0, needleJitter: 0.9,   // 针叶自上而下铺开
      garland: 1.8, garlandDur: 8.6,                    // 螺旋灯带缓慢绕下
      trunk: 7.8, trunkDur: 2.6,                        // 树干在灯光接近树脚时自地面长出，恰好与灯带同时到底
      ornament: 7.2, ornamentDur: 4.0,                  // 挂饰分批点亮
      flare: 11.8,                                      // 树顶星绽放
      snow: 11.9, snowDur: 5.0                          // 最后才开始下雪，5 秒内渐密
    };

    /**
     * 点击互动默认参数（预设可用 fx.pulse 局部覆写）：
     *   speed     光波自点击处向外扩散的速度（px/s），经过的灯点依次被点亮
     *   cooldown  两次点亮之间的冷却（秒，按场景时间计，暂停时同步冻结）
     *   dur       单次特效总时长（秒），超时后自动回收，避免残留状态卡住后续点击
     *   rings     扩散光环数量（1~3）
     *   sparks    碎光数量（0 表示按设备取默认：桌面 18 / 手机横屏 12）
     *   spread    光环与碎光的扩散半径倍率
     *   sparkSize 碎光尺寸倍率
     *   gravity   碎光下落系数（正值下落、负值上浮、0 水平散开）
     *   life      碎光寿命倍率
     *   star      碎光是否改用十字星芒绘制
     */
    const PULSE = {
      speed: 1500, cooldown: 2.4, dur: 2.0,
      rings: 2, sparks: 0, spread: 1, sparkSize: 1, gravity: 0.035, life: 1, star: false
    };

    /**
     * 雪量三档：以「中」为基准。
     *   frac  相对中档的粒子数量倍数（粒子按最大档建表，切换档位时按序号平滑显隐）
     *   size  雪花尺寸倍数
     *   speed 下落速度倍数
     *   pile  地面积雪累积速率倍数
     */
    const SNOW_LEVELS = {
      1: { frac: 0.42, size: 0.8, speed: 0.85, pile: 0.55 },
      2: { frac: 1.0, size: 1.0, speed: 1.0, pile: 1.0 },
      3: { frac: 1.75, size: 1.2, speed: 1.16, pile: 1.65 }
    };
    const SNOW_PILE_FULL = 1 / 52;        // 中档雪量下地面积雪每秒的进度（约 52 秒堆到上限）
    const SNOW_STORE_KEY = 'xmas.snow.level';

    const TIERS = 7;            // 冷杉裙边层数
    const GARLAND_TURNS = 10.5; // 灯串螺旋圈数

    /* ---------- 固定色（'r,g,b' 形式，供渐变与精灵拼装使用） ---------- */
    const BASE = {
      warm: '255,241,214',
      brass: '240,180,94',
      cool: '154,217,210',
      snow: '226,243,239',
      ember: '255,154,90',
      gold: '255,212,138'
    };

    /**
     * 变体表：只轻微改变配色权重、针叶色温、次级粒子行为与光晕强度，
     * 树的结构、文案版式与主时间线完全一致。
     */
    const VARIANTS = {
      frost: {
        mix: { brass: 0.38, warm: 0.2, accent: 0.34, cool: 0.08 },
        snowMul: 1.55, needleRgb: '66,148,146', extra: 'ice', halo: 0.17, spin: 0.2
      },
      ember: {
        mix: { brass: 0.5, warm: 0.2, accent: 0.22, cool: 0.08 },
        snowMul: 0.7, needleRgb: '86,142,104', extra: 'ember', halo: 0.18, spin: 0.24
      },
      bloom: {
        mix: { brass: 0.42, warm: 0.24, accent: 0.26, cool: 0.08 },
        snowMul: 1, needleRgb: '80,150,120', extra: 'bokeh', halo: 0.18, spin: 0.26
      },
      verdant: {
        mix: { brass: 0.4, warm: 0.2, accent: 0.32, cool: 0.08 },
        snowMul: 0.92, needleRgb: '68,158,114', extra: 'firefly', halo: 0.17, spin: 0.24
      },
      starlight: {
        mix: { brass: 0.36, warm: 0.2, accent: 0.3, cool: 0.14 },
        snowMul: 1.1, needleRgb: '74,128,140', extra: 'orbit', halo: 0.2, spin: 0.22
      }
    };

    /* ---------- 运行时状态 ---------- */
    const S = {
      W: 0, H: 0, compact: false, dpr: 1,
      geo: { cx: 0, floorY: 0, h: 0, R: 0, persp: 0, topY: 0 },
      mode: 'idle',          // idle：待机（只飘雪）；show：已解锁
      t: 0,                  // 解锁后累计秒数（仅在 show 模式推进）
      clock: 0,              // 全局累计秒数（飘雪、闪烁、呼吸共用）
      running: false, raf: 0, last: 0,
      preset: null, seed: 1,
      V: VARIANTS.bloom, extraKind: '',
      // 树型：light 为传统光点树（生）；其余为实体/赛博/水晶/灯笼等独立造型（presets 的 style / theme）
      style: 'light', theme: '', _styleCache: null, _styleCacheKey: '',
      accentRgb: BASE.brass,
      sprites: {}, bgGrad: null, bgGrad2: null,
      pts: { needles: [], garland: [], ornaments: [], ribbon: [] },
      burst: [], snow: [], extras: [], trunkDust: [], trunkSprite: null,
      // 交互状态：用户旋转偏移、松手惯性、俯仰角、拖拽标记、当前点击特效与上次点亮时刻
      userSpin: 0, spinVel: 0, pitch: 0.16, dragging: false,
      pulse: null, lastPulseT: -999,
      // 当前预设的点击特效参数（默认同 PULSE，preset.fx.pulse 覆盖）
      P: Object.assign({}, PULSE),
      // 雪量档位（1 小 / 2 中 / 3 大）、当前显示数量与尺寸/速度过渡值、地面积雪进度（0~1，封顶 1）
      snowLevel: 2, snowCounts: { 1: 0, 2: 0, 3: 0 },
      snowFrac: 0, snowSizeK: 1, snowSpeedK: 1,
      snowPile: 0, pileGlints: [],
      _cos: 1, _sin: 0, _sway: 0, _zoom: 1,
      _o: { sx: 0, sy: 0, k: 1, near: 1 }
    };

    /* ---------- 精灵：所有光点都由径向渐变贴图缩放得到，避免逐点 shadowBlur ---------- */
    /**
     * 生成径向渐变的发光点贴图。
     * @param {string} rgb  颜色 "r,g,b"
     * @param {number} core 中心亮度 0–1
     * @param {number} [sz] 贴图边长（像素）；小光点用 64 足够，会被大幅放大的光晕请传 256
     */
    function makeGlow(rgb, core, sz) {
      const SZ = sz || 64;
      const c = document.createElement('canvas');
      c.width = c.height = SZ;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(SZ / 2, SZ / 2, 0, SZ / 2, SZ / 2, SZ / 2);
      grd.addColorStop(0, 'rgba(255,255,255,' + core + ')');
      grd.addColorStop(0.18, 'rgba(' + rgb + ',0.82)');
      grd.addColorStop(0.44, 'rgba(' + rgb + ',0.26)');
      grd.addColorStop(0.74, 'rgba(' + rgb + ',0.055)');
      grd.addColorStop(1, 'rgba(' + rgb + ',0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, SZ, SZ);
      return c;
    }

    function makeHalo(rgb, core) {
      const SZ = 512;
      const c = document.createElement('canvas');
      c.width = c.height = SZ;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(SZ / 2, SZ / 2, 0, SZ / 2, SZ / 2, SZ / 2);
      grd.addColorStop(0, 'rgba(' + rgb + ',' + core.toFixed(3) + ')');
      grd.addColorStop(0.28, 'rgba(' + rgb + ',' + (core * 0.52).toFixed(3) + ')');
      grd.addColorStop(0.58, 'rgba(' + rgb + ',' + (core * 0.16).toFixed(3) + ')');
      grd.addColorStop(1, 'rgba(' + rgb + ',0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, SZ, SZ);
      return c;
    }

    function buildSprites() {
      const neon = S.V.needleRgb;
      const tipRgb = mixRgb(neon, '205,240,228', 0.6);
      S.sprites = {
        warm: makeGlow(BASE.warm, 0.95),
        // 树顶星与绽放光环会被放大到上百 CSS 像素（3 倍屏下达 400+ 物理像素），
        // 单独提供 256px 大贴图，避免 64px 贴图拉伸后光晕发糊
        warmBig: makeGlow(BASE.warm, 0.95, 256),
        accentBig: makeGlow(S.accentRgb, 0.95, 256),
        brass: makeGlow(BASE.brass, 0.92),
        accent: makeGlow(S.accentRgb, 0.95),
        cool: makeGlow(BASE.cool, 0.9),
        ember: makeGlow(BASE.ember, 0.9),
        gold: makeGlow(BASE.gold, 0.95),
        needle: makeGlow(neon, 0.16),
        tip: makeGlow(tipRgb, 0.4),
        snow: makeGlow(BASE.snow, 0.9),
        wood: makeGlow('226,170,104', 0.6),  // 木尘：树干剥落出的暖褐微粒
        shade: makeHalo('0,0,0', 0.62),      // 根部软阴影
        halo: makeHalo(S.accentRgb, 0.5),
        haloWarm: makeHalo(BASE.brass, 0.5)
      };
    }

    /* ---------- 布局：树（含树干）占左侧约 46% 宽度，右侧留给文案 ---------- */
    function computeGeo() {
      const W = S.W, H = S.H, compact = S.compact;
      const floorY = H * (compact ? 0.875 : 0.865);
      const areaW = W * 0.46;
      const radiusRatio = compact ? 0.385 : 0.345;   // 树冠底半径相对树冠高度
      const maxH = floorY - H * (compact ? 0.1 : 0.095);
      const h = Math.max(96, Math.min(maxH, areaW / (2 * radiusRatio * 0.885 * 1.04)));
      const trunkH = h * 0.105;                      // 树干高度占整棵树的比例
      const hc = h - trunkH;                         // 树冠高度
      const slim = (S.V && S.V.slim) || 1;           // 树冠宽窄倍率：<1 更纤细、>1 更饱满（可由预设 fx.slim 覆写）
      S.geo = {
        floorY,
        h,                                           // 整棵树（树干底 → 树顶星）高度
        hc,                                          // 树冠高度
        trunkH,                                      // 树干高度
        R: hc * radiusRatio * slim,                  // 树冠底半径
        cx: areaW * 0.5 + W * 0.004,
        persp: hc * 2.35,
        topY: floorY - h,
        coneBaseY: floorY - trunkH
      };
    }

    /** 把「树冠归一化高度 yN（0 树顶 → 1 树冠底）」换算成离地高度（px） */
    function coneY(yN) {
      const g = S.geo;
      return g.trunkH + (1 - yN) * g.hc;
    }

    function buildBackground() {
      const W = S.W, H = S.H;
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#04100e');
      g.addColorStop(0.55, '#061712');
      g.addColorStop(1, '#030c0a');
      S.bgGrad = g;

      // 树后方一片极淡的松青环境光，避免背景死黑
      const g2 = ctx.createRadialGradient(W * 0.24, H * 0.5, 0, W * 0.24, H * 0.5, Math.max(W, H) * 0.62);
      g2.addColorStop(0, 'rgba(22, 70, 57, 0.55)');
      g2.addColorStop(0.5, 'rgba(10, 38, 31, 0.24)');
      g2.addColorStop(1, 'rgba(4, 16, 14, 0)');
      S.bgGrad2 = g2;
    }

    /**
     * 冷杉外轮廓包络：y 为归一化高度（0 树顶 → 1 树底）。
     * 在圆锥基础上叠加裙边锯齿层，返回相对 R 的半径系数；
     * 层数默认 TIERS，可由预设 fx.tiers 覆写（层少更利落，层多更蓬松细碎）。
     */
    function envelope(y) {
      const tiers = (S.V && S.V.tiers) || TIERS;
      const base = Math.pow(y, 1.04);
      const skirt = y * tiers - Math.floor(y * tiers);
      return base * (0.74 + 0.26 * Math.pow(skirt, 0.85));
    }

    /** 按权重表生成取色器，供灯串 / 挂饰按变体比例挑选精灵 */
    function weightedPicker(mix, rng) {
      const entries = Object.keys(mix).map((k) => [k, mix[k]]);
      return () => {
        const r = rng();
        let acc = 0;
        for (let i = 0; i < entries.length; i++) {
          acc += entries[i][1];
          if (r <= acc) return entries[i][0];
        }
        return entries[entries.length - 1][0];
      };
    }

    /* ---------- 粒子生成 ---------- */

    /** 针叶点阵 + 螺旋灯串 + 灯带骨架 + 挂饰，全部写入 S.pts */
    function buildTree(rng) {
      const { h, R } = S.geo;
      const compact = S.compact;
      const k = Math.min(1.35, Math.max(0.62, h / 720)); // 随树高微调光点尺寸
      const sizeScale = compact ? 0.84 : 1;
      const turns = (S.V && S.V.turns) || GARLAND_TURNS;  // 灯串螺旋圈数（可由预设 fx.turns 覆写）
      const pts = { needles: [], garland: [], ornaments: [], ribbon: [] };

      // 1) 针叶：偏底部分布、靠外壳更亮，负责树的体量与剪影
      const nNeedles = compact ? 800 : 1600;
      for (let i = 0; i < nNeedles; i++) {
        const yN = 0.015 + Math.pow(rng(), 0.74) * 0.975;
        const theta = rng() * TAU;
        const shell = 0.55 + 0.45 * Math.pow(rng(), 0.62);
        const rr = envelope(yN) * shell;
        const tip = rng() < 0.16;
        const size = (tip ? 5.6 : 4.2) * (0.72 + rng() * 0.75) * k * sizeScale;
        const a = (tip ? 0.5 : 0.3 + 0.28 * rng()) * (0.55 + 0.45 * shell);
        const tw = rng() < 0.2
          ? { phase: rng() * TAU, speed: 0.8 + rng() * 1.8, amp: 0.22 + rng() * 0.3 }
          : null;
        pts.needles.push({
          x: Math.cos(theta) * rr * R,
          z: Math.sin(theta) * rr * R,
          y: coneY(yN),
          tb: T0.needle + yN * T0.needleDur + rng() * T0.needleJitter,
          size,
          a,
          spr: tip ? S.sprites.tip : S.sprites.needle,
          tw
        });
      }

      // 2) 螺旋灯串：主视觉结构，按 p 顺序自上而下点亮
      const pickColor = weightedPicker(S.V.mix, rng);
      const nGarland = compact ? 140 : 280;
      for (let i = 0; i < nGarland; i++) {
        const p = i / (nGarland - 1);
        const yN = 0.035 + p * 0.94;
        const theta = p * turns * TAU + 0.65;
        const rr = envelope(yN) * 1.035 + 0.012;
        const colorKey = pickColor();
        const size = (compact ? 7.6 : 10.5) * (0.8 + rng() * 0.55) * k * sizeScale;
        pts.garland.push({
          p,
          x: Math.cos(theta) * rr * R,
          z: Math.sin(theta) * rr * R,
          y: coneY(yN),
          tb: T0.garland + p * T0.garlandDur + rng() * 0.06,
          size,
          a: 0.7 + rng() * 0.3,
          spr: S.sprites[colorKey],
          tw: { phase: rng() * TAU, speed: 0.6 + rng() * 1.9, amp: 0.26 + rng() * 0.34 }
        });
      }

      // 3) 灯带骨架：一条沿螺旋的细光带，生长时前端带亮头
      const nRibbon = compact ? 150 : 240;
      for (let i = 0; i < nRibbon; i++) {
        const p = i / (nRibbon - 1);
        const yN = 0.03 + p * 0.95;
        const theta = p * turns * TAU + 0.65;
        const rr = (envelope(yN) * 1.035 + 0.012) * R;
        pts.ribbon.push({
          p,
          x: Math.cos(theta) * rr,
          z: Math.sin(theta) * rr,
          y: coneY(yN)
        });
      }

      // 4) 挂饰：外轮廓上的大光球，球体实心 + 光晕 + 高光
      const nOrn = compact ? 8 : 13;
      for (let i = 0; i < nOrn; i++) {
        const f = (i + 0.25 + rng() * 0.5) / nOrn;
        const yN = 0.16 + f * 0.74;
        const theta = rng() * TAU;
        const rr = envelope(yN) * (1.02 + rng() * 0.035) + 0.01;
        const pick = rng();
        const colorKey = pick < 0.52 ? 'accent' : pick < 0.78 ? 'brass' : pick < 0.92 ? 'warm' : 'cool';
        const size = (compact ? 15 : 22) * (0.82 + rng() * 0.5) * k * sizeScale;
        const coreRgb = colorKey === 'accent' ? S.accentRgb : BASE[colorKey];
        pts.ornaments.push({
          x: Math.cos(theta) * rr * R,
          z: Math.sin(theta) * rr * R,
          y: coneY(yN),
          tb: T0.ornament + f * T0.ornamentDur,
          size,
          core: size * 0.17,
          coreColor: 'rgb(' + mixRgb(coreRgb, '255,255,255', 0.35) + ')',
          spr: S.sprites[colorKey],
          tw: { phase: rng() * TAU, speed: 1.1 + rng() * 1.3, amp: 0.16 + rng() * 0.14 }
        });
      }

      S.pts = pts;
    }

    /** 树顶星绽放时喷出的碎光（一次性粒子） */
    function buildBurst(rng) {
      const { h } = S.geo;
      const compact = S.compact;
      const n = compact ? 30 : 46;
      const list = [];
      for (let i = 0; i < n; i++) {
        list.push({
          ang: rng() * TAU,
          sp: (0.16 + rng() * 0.3) * h,
          size: (compact ? 6 : 8) + rng() * 11,
          delay: rng() * 0.18,
          life: 0.75 + rng() * 0.7,
          spr: rng() < 0.55 ? S.sprites.accent : S.sprites.warm
        });
      }
      S.burst = list;
    }

    /**
     * 飘雪粒子表：按最大档（大雪）的数量一次生成，每颗粒子带 on（0~1）表示当前档位下
     * 是否可见，切档位时在 updateSnow 中平滑淡入淡出，不会整屏跳变。
     */
    function buildSnow(rng, mul) {
      const compact = S.compact;
      const mid = Math.round((compact ? 74 : 150) * (mul || 1));
      const counts = {
        1: Math.round(mid * SNOW_LEVELS[1].frac),
        2: mid,
        3: Math.round(mid * SNOW_LEVELS[3].frac)
      };
      const active = counts[S.snowLevel] || mid;
      const list = [];
      for (let i = 0; i < counts[3]; i++) {
        const layer = rng(); // 0 远 → 1 近
        list.push({
          x: rng(),
          y: rng(),
          r: (compact ? 2.6 : 3.4) + layer * (compact ? 4.6 : 6.6),
          sp: 0.018 + (0.3 + layer) * 0.035,
          wind: (rng() - 0.5) * 0.012,
          dx: 8 + rng() * 26,
          sw: 0.3 + rng() * 0.6,
          ph: rng() * TAU,
          tw: 0.8 + rng() * 1.6,
          a: 0.18 + layer * 0.42 + rng() * 0.12,
          on: i < active ? 1 : 0
        });
      }
      S.snow = list;
      S.snowCounts = counts;
      S.snowFrac = active;                               // 当前可见数量（浮点，切档时平滑靠近目标）
      S.snowSizeK = SNOW_LEVELS[S.snowLevel].size;
      S.snowSpeedK = SNOW_LEVELS[S.snowLevel].speed;
    }

    /** 雪面闪点：沿雪垄表面分布，随机相位闪烁（独立种子，不影响树形序列） */
    function buildPileGlints() {
      const rng = mulberry32((S.seed ^ 0x3A17C0DE) >>> 0);
      const n = S.compact ? 12 : 20;
      const list = [];
      for (let i = 0; i < n; i++) {
        list.push({
          t: (rng() - 0.5) * 1.84,                       // 避开两端尖角
          dy: -1.5 - rng() * 4,                          // 贴在雪面略上方
          size: (S.compact ? 3.6 : 4.6) * (0.7 + rng() * 0.8),
          speed: 0.9 + rng() * 1.8,
          phase: rng() * TAU,
          a: 0.35 + rng() * 0.45,
          warm: rng() < 0.3
        });
      }
      S.pileGlints = list;
    }

    /** 变体次级粒子：firefly（萤火绕树）/ ember（余烬上升）/ bokeh（光斑缓浮）/ ice（冰晶闪烁）/ orbit（星屑环绕） */
    function buildExtras(rng) {
      const { h, R } = S.geo;
      const compact = S.compact;
      const k = Math.min(1.3, Math.max(0.65, h / 720));
      const kind = S.V.extra;
      const list = [];

      if (kind === 'firefly') {
        const n = compact ? 14 : 22;
        for (let i = 0; i < n; i++) {
          const yN = 0.16 + rng() * 0.8;
          list.push({
            rr: (envelope(Math.min(0.98, yN)) + 0.05 + rng() * 0.1) * R,
            y: coneY(yN),
            phase: rng() * TAU,
            speed: (rng() < 0.5 ? -1 : 1) * (0.22 + rng() * 0.4),
            size: (compact ? 9 : 12) * (0.75 + rng() * 0.6) * k,
            a: 0.55 + rng() * 0.35,
            twSpeed: 1.1 + rng() * 1.9,
            twPhase: rng() * TAU,
            bobAmp: (0.012 + rng() * 0.02) * h,
            bobPh: rng() * TAU,
            spr: rng() < 0.62 ? S.sprites.accent : S.sprites.warm
          });
        }
      } else if (kind === 'ember') {
        const n = compact ? 20 : 34;
        for (let i = 0; i < n; i++) {
          list.push({
            x0: (rng() - 0.5) * 1.5 * R,
            z0: (rng() - 0.5) * 1.5 * R,
            sp: 0.13 + rng() * 0.12,
            off: rng(),
            size: (compact ? 5 : 6) + rng() * 6,
            reach: 0.62 + rng() * 0.5,
            sw: 5 + rng() * 6,
            ph: rng() * TAU,
            bob: 0.04 + rng() * 0.06,
            spr: rng() < 0.5 ? S.sprites.ember : S.sprites.warm
          });
        }
      } else if (kind === 'bokeh') {
        const n = compact ? 9 : 15;
        for (let i = 0; i < n; i++) {
          list.push({
            xk: (rng() - 0.5) * 1.5,
            sp: 0.035 + rng() * 0.045,
            off: rng(),
            size: (compact ? 44 : 64) + rng() * (compact ? 40 : 70),
            a: 0.045 + rng() * 0.05,
            ph: rng() * TAU,
            sway: 0.1 + rng() * 0.16,
            spr: rng() < 0.55 ? S.sprites.accent : S.sprites.gold
          });
        }
      } else if (kind === 'ice') {
        const n = compact ? 16 : 28;
        for (let i = 0; i < n; i++) {
          const yN = 0.08 + rng() * 0.88;
          const theta = rng() * TAU;
          const rr = envelope(yN) * (0.9 + rng() * 0.14);
          list.push({
            x: Math.cos(theta) * rr * R,
            z: Math.sin(theta) * rr * R,
            y: coneY(yN),
            size: (compact ? 7 : 9) + rng() * 6,
            twSpeed: 1.4 + rng() * 2.2,
            twPhase: rng() * TAU,
            spr: rng() < 0.5 ? S.sprites.cool : S.sprites.warm
          });
        }
      } else if (kind === 'orbit') {
        const n = compact ? 10 : 16;
        for (let i = 0; i < n; i++) {
          list.push({
            r: (0.05 + rng() * 0.1) * h,
            sp: (0.5 + rng() * 0.9) * (rng() < 0.5 ? -1 : 1),
            phase: rng() * TAU,
            tilt: 0.25 + rng() * 0.5,
            size: (compact ? 6 : 8) + rng() * 6,
            twSpeed: 1.2 + rng() * 1.6,
            twPhase: rng() * TAU,
            spr: rng() < 0.55 ? S.sprites.accent : S.sprites.cool
          });
        }
      }

      S.extraKind = kind;
      S.extras = list;
    }

    function rebuildShow() {
      const rng = mulberry32(S.seed);
      if (isStyled()) {
        // 独立造型树不构建传统点云树，只保留统一的飘雪与积雪粒子
        S.pts = { needles: [], garland: [], ornaments: [], ribbon: [] };
        S.burst = [];
        S.extras = [];
        S.extraKind = '';
        S.trunkDust = [];
        S.trunkSprite = null;
        buildSnow(rng, S.V.snowMul);
        buildPileGlints();
        return;
      }
      buildTree(rng);
      buildBurst(rng);
      buildExtras(rng);
      buildSnow(rng, S.V.snowMul);
      buildTrunkSprite();
      buildTrunkDust();
      buildPileGlints();
    }

    function rebuildIdle() {
      const rng = mulberry32(0xC0FFEE);
      S.pts = { needles: [], garland: [], ornaments: [], ribbon: [] };
      S.burst = [];
      S.extras = [];
      S.extraKind = '';
      S.trunkDust = [];
      S.pileGlints = [];
      buildSnow(rng, 1);
    }

    function rebuild() {
      if (S.mode === 'show' && S.preset) rebuildShow();
      else rebuildIdle();
    }

    /* ---------- 运动学与投影 ---------- */
    function project(x, z, y, o) {
      const cos = S._cos, sin = S._sin, g = S.geo, zoom = S._zoom;
      let xr = x * cos - z * sin;
      const zr = x * sin + z * cos;
      // 轻微钟摆：越靠树顶横向偏移越大
      xr += y * S._sway;
      const k = g.persp / (g.persp - zr);
      o.sx = g.cx + xr * k * zoom;
      o.sy = g.floorY - y * k * zoom + zr * S.pitch * k * zoom;
      o.k = k;
      o.near = (zr / g.R) * 0.5 + 0.5;
    }

    /** 出生淡入：t 超过 tb 后用 0→1 的缓出曲线显现 */
    function reveal(t, tb, dur) {
      if (t <= tb) return 0;
      const p = (t - tb) / dur;
      if (p >= 1) return 1;
      const q = 1 - p;
      return 1 - q * q;
    }

    /**
     * 点击光波在屏幕某点（sx, sy）处的亮度增益：
     * 以点击处为圆心向外以 PULSE.speed 扩散，光波到达后迅速亮起、再按指数回落；
     * 点击点附近再叠加一层更短促的近场爆闪。没有特效时直接返回 0。
     */
    function flashAt(sx, sy) {
      const p = S.pulse;
      if (!p) return 0;
      const age = p.age;
      const dx = sx - p.x;
      const dy = sy - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      let f = 0;
      const arrive = age - d / (p.speed || PULSE.speed);
      if (arrive > 0) {
        f = (1 - Math.exp(-arrive * 24)) * Math.exp(-arrive * 3.4) * 1.5;
      }
      const rad = S.geo.R * 0.95;
      f += Math.exp(-(d * d) / (rad * rad)) * Math.exp(-age * 4.2) * 0.85;
      return f > 1.7 ? 1.7 : f;
    }

    /** 特效之外各部件使用的全局衰减（仅用于光晕、灯带等没有单独屏幕坐标的元素） */
    function flashGlobal(rate) {
      return S.pulse ? Math.exp(-S.pulse.age * rate) : 0;
    }

    /** 以 (sx, sy) 为中心贴一张发光精灵 */
    function blob(spr, sx, sy, size, alpha) {
      if (alpha <= 0.004 || size <= 0.2) return;
      ctx.globalAlpha = alpha > 1 ? 1 : alpha;
      ctx.drawImage(spr, sx - size * 0.5, sy - size * 0.5, size, size);
    }

    /** 星芒：两段二次曲线围成的纺锤形，沿长轴渐隐 */
    function sparkle(sx, sy, len, wid, rot, alpha, rgb) {
      if (alpha <= 0.003 || len <= 0.2) return;
      const a = alpha > 1 ? 1 : alpha;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      const grd = ctx.createLinearGradient(0, -len, 0, len);
      grd.addColorStop(0, 'rgba(' + rgb + ',0)');
      grd.addColorStop(0.5, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
      grd.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.quadraticCurveTo(wid, 0, 0, len);
      ctx.quadraticCurveTo(-wid, 0, 0, -len);
      ctx.fill();
      ctx.restore();
    }

    /* ---------- 绘制各部件 ---------- */

    function drawHalo(cy, size, alpha) {
      if (alpha <= 0.002) return;
      const g = S.geo;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(S.sprites.halo, g.cx - size / 2, cy - size / 2, size, size);
    }

    /** 地面光池 + 两圈细光环 */
    function drawGround(intro, clock) {
      const g = S.geo;
      if (intro <= 0) return;
      const w = g.h * 1.45;
      const hh = w * 0.28;
      ctx.globalAlpha = clamp(0.62 * intro * (0.86 + 0.14 * Math.sin(clock * 0.9)), 0, 1);
      ctx.drawImage(S.sprites.haloWarm, g.cx - w / 2, g.floorY - hh * 0.46, w, hh);

      ctx.globalAlpha = 0.36 * intro;
      ctx.strokeStyle = 'rgba(255, 228, 186, 0.46)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(g.cx, g.floorY, g.R * 1.36, g.R * 0.27, 0, 0, TAU);
      ctx.stroke();

      ctx.globalAlpha = 0.2 * intro;
      ctx.beginPath();
      ctx.ellipse(g.cx, g.floorY, g.R * 1.05, g.R * 0.2, 0, 0, TAU);
      ctx.stroke();
    }

    /* ---------- 树干：底部实体，向上渐渐消隐为木尘并融入树冠 ---------- */

    /** 树干轮廓：上窄下宽，底部以圆润根盘收边（略微鼓出地面），顶端收细探入树冠 */
    function traceTrunk(c, cx, baseY, topY, bw, tw, lean, trunkH) {
      c.beginPath();
      c.moveTo(cx - bw * 0.98, baseY - trunkH * 0.02);
      c.bezierCurveTo(cx - bw * 0.84, baseY - trunkH * 0.32, cx - tw * 1.18, baseY - trunkH * 0.64, cx + lean - tw, topY);
      c.lineTo(cx + lean + tw, topY);
      c.bezierCurveTo(cx + tw * 1.18, baseY - trunkH * 0.64, cx + bw * 0.84, baseY - trunkH * 0.32, cx + bw * 0.98, baseY - trunkH * 0.02);
      // 底部根盘：左右向中间缓缓收成扁弧，并略微鼓出一点
      c.bezierCurveTo(cx + bw * 0.92, baseY + trunkH * 0.035, cx + bw * 0.36, baseY + trunkH * 0.03, cx, baseY + trunkH * 0.03);
      c.bezierCurveTo(cx - bw * 0.36, baseY + trunkH * 0.03, cx - bw * 0.92, baseY + trunkH * 0.035, cx - bw * 0.98, baseY - trunkH * 0.02);
      c.closePath();
    }

    /**
     * 树干贴图（离屏 canvas，随树高重建）：
     *   1) 画不透明木色、树皮纹理、树冠暖光与右侧轮廓光；
     *   2) 用 destination-out 竖向渐变把上半段逐渐擦成透明——底部是实体木色，越往上越虚；
     *   3) 溶解带里再擦出若干软边小缺口，像木质表面开始剥落成粒子。
     * 这样实体树干会自然化入树冠光点，而不是一根平口木桩托着发光的树。
     */
    function buildTrunkSprite() {
      const g = S.geo;
      const bw = g.R * 0.138;         // 根部半宽
      const tw = g.R * 0.07;          // 顶部半宽
      const baseY = g.floorY + 1;
      const topY = g.coneBaseY - g.hc * 0.06;
      const fullH = baseY - topY;
      const padY = 8;
      const padX = bw * 1.5;
      const cssW = bw * 2 + padX * 2;
      const cssH = fullH + padY * 2;
      // 贴图分辨率跟随屏幕像素密度（2~3 倍），避免 3 倍屏上树干与树皮纹理被放大发虚
      const res = Math.min(3, Math.max(2, S.dpr || 2));
      const c = document.createElement('canvas');
      c.width = Math.ceil(cssW * res);
      c.height = Math.ceil(cssH * res);
      const x = c.getContext('2d');
      x.scale(res, res);

      const cx0 = cssW / 2;
      const baseY0 = padY + fullH;
      const topY0 = padY;

      // 主体：左右暗、中间偏右暖
      traceTrunk(x, cx0, baseY0, topY0, bw, tw, 0, fullH);
      const lg = x.createLinearGradient(cx0 - bw, 0, cx0 + bw, 0);
      lg.addColorStop(0, '#0e0805');
      lg.addColorStop(0.28, '#281810');
      lg.addColorStop(0.6, '#3f2616');
      lg.addColorStop(0.86, '#56371f');
      lg.addColorStop(1, '#1f120b');
      x.fillStyle = lg;
      x.fill();

      // 树皮纹理：沿树干锥度弯曲的纵向曲线，三暗两亮
      const bark = [
        { r: -0.44, wave: 0.05, lw: 0.052, tone: 'rgba(16, 9, 5, 0.56)' },
        { r: 0.02, wave: -0.06, lw: 0.042, tone: 'rgba(16, 9, 5, 0.44)' },
        { r: 0.46, wave: 0.04, lw: 0.048, tone: 'rgba(16, 9, 5, 0.5)' },
        { r: -0.64, wave: -0.03, lw: 0.032, tone: 'rgba(214, 160, 104, 0.18)' },
        { r: 0.7, wave: 0.04, lw: 0.034, tone: 'rgba(238, 190, 128, 0.24)' }
      ];
      x.lineCap = 'round';
      for (let i = 0; i < bark.length; i++) {
        const b = bark[i];
        const y0 = baseY0 - fullH * 0.05;
        const y1 = baseY0 - fullH * 0.95;
        const x0 = cx0 + b.r * bw;
        const x1 = cx0 + b.r * tw;
        x.beginPath();
        x.moveTo(x0, y0);
        x.quadraticCurveTo((x0 + x1) * 0.5 + b.wave * g.R, (y0 + y1) * 0.5, x1, y1);
        x.lineWidth = Math.max(1, g.R * b.lw);
        x.strokeStyle = b.tone;
        x.stroke();
      }

      // 树冠落下的暖光：在靠近溶解带处微微提亮
      traceTrunk(x, cx0, baseY0, topY0, bw, tw, 0, fullH);
      const hover = x.createLinearGradient(0, topY0 + fullH * 0.3, 0, baseY0);
      hover.addColorStop(0, 'rgba(255, 208, 142, 0)');
      hover.addColorStop(0.45, 'rgba(255, 208, 142, 0.06)');
      hover.addColorStop(1, 'rgba(255, 208, 142, 0.03)');
      x.fillStyle = hover;
      x.fill();

      // 轮廓暖光：右侧亮、左侧几乎不可见
      const rim = x.createLinearGradient(cx0 - bw, 0, cx0 + bw, 0);
      rim.addColorStop(0, 'rgba(233, 184, 114, 0.04)');
      rim.addColorStop(0.6, 'rgba(233, 184, 114, 0.08)');
      rim.addColorStop(1, 'rgba(255, 206, 140, 0.36)');
      traceTrunk(x, cx0, baseY0, topY0, bw, tw, 0, fullH);
      x.lineWidth = Math.max(1, g.R * 0.009);
      x.strokeStyle = rim;
      x.stroke();

      // —— 实体 → 虚无：自底向上的竖向擦除
      // u 为自底向上的归一化高度：u ≤ 0.26 完全保留（根部实体）；之后按 1.7 次幂加速衰减，
      // 约 u = 0.88 处彻底透明。树冠底沿约在 u = 0.66，此处只剩十来个百分点的轮廓，随即化入树冠光点
      x.globalCompositeOperation = 'destination-out';
      const fade = x.createLinearGradient(0, topY0, 0, baseY0);
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const yy = i / steps;       // 0 顶部 → 1 底部
        const u = 1 - yy;           // 0 底部 → 1 顶部
        const keep = u <= 0.26 ? 1 : Math.pow(1 - Math.min(1, (u - 0.26) / 0.62), 1.7);
        fade.addColorStop(yy, 'rgba(0,0,0,' + (1 - keep).toFixed(3) + ')');
      }
      x.fillStyle = fade;
      x.fillRect(0, 0, cssW, cssH);

      // 溶解带里再擦出软边缺口：上半段渐密，两侧边缘也咬出几个缺角，打破笔直的“帐篷”轮廓
      const holeRng = mulberry32(0x51A7C0DE);
      const holes = 22;
      for (let i = 0; i < holes; i++) {
        const edgeBite = i >= holes - 8;                   // 最后 8 个专门咬侧边
        // 缺口只开在溶解带中上段：根部保持完整，越往上越破碎
        const u = edgeBite ? 0.42 + holeRng() * 0.36 : 0.36 + holeRng() * 0.52;
        const yy = baseY0 - u * fullH;
        const half = bw + (tw - bw) * u;
        const side = holeRng() < 0.5 ? -1 : 1;
        const hx = cx0 + (edgeBite ? side * half * 0.96 : (holeRng() - 0.5) * 1.66 * half);
        const hr = (edgeBite ? 2.4 + holeRng() * 3.0 : 1.8 + holeRng() * 3.4) * (0.55 + u * 0.9);
        const grd = x.createRadialGradient(hx, yy, 0, hx, yy, hr);
        grd.addColorStop(0, 'rgba(0,0,0,0.95)');
        grd.addColorStop(0.55, 'rgba(0,0,0,0.55)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = grd;
        x.beginPath();
        x.arc(hx, yy, hr, 0, TAU);
        x.fill();
      }
      x.globalCompositeOperation = 'source-over';

      S.trunkSprite = { canvas: c, w: cssW, h: cssH, padY, baseY, topY };
    }

    /**
     * 木尘 → 树光：沿树干溶解带生成的上升微粒。
     * 起点是木色尘埃，越往上升越偏树冠的强调色 / 暖白，最终混进针叶点阵里。
     * 使用独立种子，不改变树形的随机序列。
     */
    function buildTrunkDust() {
      const g = S.geo, compact = S.compact;
      const rng = mulberry32((S.seed ^ 0x51ED270B) >>> 0);
      const k = Math.min(1.3, Math.max(0.65, g.h / 720));
      const n = compact ? 44 : 82;
      const list = [];
      for (let i = 0; i < n; i++) {
        list.push({
          u: rng(),                                 // 生命相位偏移
          sp: 0.085 + rng() * 0.075,                // 每秒生命进度（约 6~12 秒升完）
          r0: (rng() - 0.5) * 2,                    // 初始横向位置（相对该高度半宽）
          h0: 0.22 + rng() * 0.42,                  // 起始高度（占树干全高比例，自底向上）
          rise: (0.3 + rng() * 0.42) * g.hc,        // 上升距离
          out: (rng() - 0.5) * 0.95,                // 向外扩散（× R）
          sway: 0.035 + rng() * 0.075,              // 横向摆动振幅（× R）
          ph: rng() * TAU,
          size: (compact ? 4.4 : 6.2) * (0.6 + rng() * 0.85) * k,
          a: 0.6 + rng() * 0.35,
          warm: rng()                               // 融入树光时偏强调色还是暖白
        });
      }
      S.trunkDust = list;
    }

    /**
     * 树干：在灯光铺到树脚时（T0.trunk）自地面向上长出。
     * 贴图底部为实体，上半段已渐隐并带缺口；这里按生长进度只画贴图的下半段，
     * 并叠加根部暗影与根部落光。返回时混合模式固定为 'lighter'。
     */
    function drawTrunk(t, clock) {
      const p = clamp((t - T0.trunk) / T0.trunkDur, 0, 1);
      if (p <= 0) return;
      const spr = S.trunkSprite;
      if (!spr) return;
      const g = S.geo;
      const grow = easeOutCubic(p);
      const cx = g.cx;
      const baseY = spr.baseY;
      const bw = g.R * 0.138;

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      // 根部软阴影：压住地面光池，边缘完全柔化，不再是一块生硬的椭圆
      const shW = bw * 4.6;
      const shH = bw * 1.55;
      ctx.globalAlpha = clamp(0.9 * Math.min(1, grow * 1.5), 0, 1);
      ctx.drawImage(S.sprites.shade, cx - shW / 2, baseY - shH * 0.5 - 1, shW, shH);
      ctx.globalAlpha = 1;

      // 自地面向上长出：从贴图底部裁出一段绘制（贴图顶部本身已透明）
      const img = spr.canvas;
      const srcH = img.height * grow;
      if (srcH > 0.5) {
        ctx.drawImage(
          img,
          0, img.height - srcH, img.width, srcH,
          cx - spr.w / 2, baseY + spr.padY - spr.h * grow, spr.w, spr.h * grow
        );
      }

      // 根部落光
      ctx.globalCompositeOperation = 'lighter';
      const baseGlow = grow * (0.82 + 0.18 * Math.sin(clock * 0.9));
      blob(S.sprites.haloWarm, cx, baseY - g.trunkH * 0.05, g.R * 1.2, 0.36 * baseGlow);
      // 树冠底部的暖光向下漫一点，在实体与光点之间搭一层过渡
      blob(S.sprites.haloWarm, cx, baseY - g.trunkH * 0.86, g.R * 0.95, 0.22 * grow);
    }

    /** 树干溶解带升起的木尘：先木色、后树光，把实体树干与光点树冠接在一起 */
    function drawTrunkDust(t, clock) {
      const g = S.geo;
      const tr = clamp((t - T0.trunk) / T0.trunkDur, 0, 1);
      if (tr <= 0) return;
      const list = S.trunkDust;
      if (!list.length) return;
      const grow = easeOutCubic(tr);
      const baseY = g.floorY + 1;
      const fullH = g.trunkH + g.hc * 0.06;
      const sprites = S.sprites;
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        // 起始高度附近的树干要已长出，木尘才出现
        const vis = clamp((grow - d.h0 * 0.86 + 0.06) / 0.14, 0, 1);
        if (vis <= 0) continue;

        const life = (clock * d.sp + d.u) % 1;
        const y0 = baseY - d.h0 * fullH;
        const half = g.R * (0.138 - 0.068 * Math.min(0.92, d.h0));
        const x0 = g.cx + d.r0 * half;
        const lift = 1 - (1 - life) * (1 - life);
        const y = y0 - lift * d.rise;
        const x = x0 + d.out * g.R * life * life + Math.sin(life * 5.2 + d.ph) * g.R * d.sway;
        const fade = Math.sin(Math.PI * Math.pow(life, 0.85));
        const a = d.a * fade * vis * (1 + 1.1 * flashAt(x, y));
        if (a <= 0.004) continue;
        const size = d.size * (0.7 + 0.65 * life);

        // 木色尘埃逐渐退场，树光微粒同步骤增——颜色与质感一起被树「同化」
        blob(sprites.wood, x, y, size * 1.3, a * (1 - life * 0.9));
        blob(d.warm < 0.55 ? sprites.accent : sprites.warm, x, y, size, a * life * 0.95);
      }
    }

    /* ---------- 地面积雪：随落雪时间增厚，到上限即停 ---------- */

    /**
     * 雪垄轮廓：t ∈ [-1, 1] 为相对半宽的横向位置，返回相对最大高度的系数。
     * 两端归零；树根正下方略凹（saddle 较小），两侧形成圆润雪包，再叠两道缓波纹。
     */
    function pileProfile(t) {
      const env = Math.pow(Math.max(0, Math.cos(t * Math.PI * 0.5)), 1.35);
      const saddle = 0.34 + 0.92 * Math.pow(Math.abs(t), 1.1);   // 树根处略凹，两侧堆成雪垄
      const ripples = 0.86 + 0.1 * Math.cos(t * 9 + 0.7) + 0.06 * Math.cos(t * 16 - 1.1);
      return Math.max(0, env * saddle * ripples);
    }

    /**
     * 当前积雪几何：
     *   halfW 随进度从树根附近向两侧铺开（先快后慢），避免积雪初期出现一条横贯画面的细白线；
     *   H 为高度系数，按 1.45 次幂缓入，初期只有极薄一层且半透明淡入，之后逐渐堆成雪垄。
     */
    function pileGeom() {
      const g = S.geo;
      const amt = S.snowPile;
      // 峰值高度先快后慢（amt^0.7），避免还没堆高就已经铺满整片地面；
      // 半宽按 amt^0.75 展开，早期只是树根旁的一小堆雪，随后再向两侧长成雪垄。
      const peak = g.R * 0.23 * Math.pow(amt, 0.7);
      const halfW = g.R * 1.42 * Math.pow(amt, 0.75);
      return {
        g: g,
        amt: amt,
        halfW: Math.max(1, halfW),
        H: peak / 0.46,                                  // pileProfile 的峰值约为 0.46
        vis: clamp(peak / (g.R * 0.03), 0, 1)            // 极早期整体半透明淡入
      };
    }

    /** 给定屏幕 x，返回当前积雪表面 y；不在雪垄范围内返回地面线以下的值（落雪判落地用） */
    function pileSurfaceY(px) {
      const pg = pileGeom();
      const g = pg.g;
      const t = (px - g.cx) / pg.halfW;
      if (t <= -1 || t >= 1) return g.floorY + 4;
      return g.floorY + 3 - pg.H * pileProfile(t);
    }

    /**
     * 绘制地面积雪：
     *   主体用普通混合画冷白雪面与向下的夜色渐变、两侧压暗做出体积；
     *   再切叠加混合画顶部暖白轮廓光、树根落光与雪晶闪点。
     * 进入时可为任意混合模式，返回时固定为 'lighter'。
     */
    function drawSnowPile(t, clock) {
      if (S.snowPile <= 0.002) return;
      const pg = pileGeom();
      const g = pg.g;
      const amt = pg.amt;
      const halfW = pg.halfW;
      const H = pg.H;
      const vis = pg.vis;
      if (vis <= 0.01) return;
      const baseY = g.floorY + 3;
      const N = 56;
      const xs = [];
      const ys = [];
      for (let i = 0; i <= N; i++) {
        const tt = -1 + (i / N) * 2;
        xs.push(g.cx + tt * halfW);
        ys.push(baseY - H * pileProfile(tt));
      }

      // —— 雪体（初期随 vis 淡入）
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = vis;
      ctx.beginPath();
      ctx.moveTo(xs[0], baseY + 8);
      for (let i = 0; i <= N; i++) ctx.lineTo(xs[i], ys[i]);
      ctx.lineTo(xs[N], baseY + 8);
      ctx.closePath();
      const topRef = baseY - H * 0.46;
      const fill = ctx.createLinearGradient(0, topRef, 0, baseY + 8);
      fill.addColorStop(0, '#c9e0dc');
      fill.addColorStop(0.3, '#9dbfba');
      fill.addColorStop(0.64, '#5f827d');
      fill.addColorStop(0.86, 'rgba(48, 76, 73, 0.55)');
      fill.addColorStop(1, 'rgba(34, 56, 54, 0)');   // 底边渐隐入地面光池，不留生硬横边
      ctx.fillStyle = fill;
      ctx.fill();

      // 侧面压暗、中间偏右提亮：让雪堆有圆润体积感
      const shade = ctx.createLinearGradient(g.cx - halfW, 0, g.cx + halfW, 0);
      shade.addColorStop(0, 'rgba(6, 20, 18, 0.5)');
      shade.addColorStop(0.32, 'rgba(6, 20, 18, 0.05)');
      shade.addColorStop(0.62, 'rgba(255, 255, 255, 0.08)');
      shade.addColorStop(1, 'rgba(6, 20, 18, 0.5)');
      ctx.fillStyle = shade;
      ctx.fill();

      // —— 叠加混合：轮廓光、树根暖光与雪晶
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1;
      const rimK = clamp((H * 0.46) / (g.R * 0.07), 0, 1);   // 雪堆还薄时轮廓光很弱，避免出现一条亮线
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i <= N; i++) {
        if (i === 0) ctx.moveTo(xs[i], ys[i]);
        else ctx.lineTo(xs[i], ys[i]);
      }
      ctx.lineWidth = Math.max(1, g.R * 0.008);
      ctx.strokeStyle = 'rgba(226, 244, 238, ' + (0.42 * rimK).toFixed(3) + ')';
      ctx.stroke();

      // 暖色次描边（略向下错开一拍，像树光从上方打在雪脊上）
      if (rimK > 0.05) {
        ctx.save();
        ctx.translate(0, 1.5);
        ctx.strokeStyle = 'rgba(255, 226, 178, ' + ((0.2 + 0.12 * amt) * rimK).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, g.R * 0.006);
        ctx.stroke();
        ctx.restore();
      }

      // 树根附近的暖光落在雪面
      const glowW = g.R * 1.9;
      const glowH = Math.max(20, H * 2.6);
      ctx.globalAlpha = 0.34 * amt * vis;
      ctx.drawImage(S.sprites.haloWarm, g.cx - glowW / 2, baseY - H * 0.42 - glowH / 2, glowW, glowH);
      ctx.globalAlpha = 1;

      // 雪晶闪点
      const glints = S.pileGlints;
      for (let i = 0; i < glints.length; i++) {
        const gl = glints[i];
        const sx = g.cx + gl.t * halfW;
        const sy = baseY - H * pileProfile(gl.t) + gl.dy;
        const tw = Math.pow(0.5 + 0.5 * Math.sin(clock * gl.speed + gl.phase), 3);
        const a = gl.a * amt * vis * (0.15 + 0.85 * tw);
        if (a <= 0.004) continue;
        blob(gl.warm ? S.sprites.warm : S.sprites.snow, sx, sy, gl.size * (0.7 + 0.5 * tw), a);
      }
    }

    /** 螺旋灯带：只画到生长前沿 pF，前端带一个跳动的亮头 */
    function drawRibbon(t, clock) {
      const arr = S.pts.ribbon;
      if (!arr.length) return;
      const pF = clamp((t - T0.garland) / T0.garlandDur, 0, 1);
      if (pF <= 0) return;

      const o = S._o;
      let started = false;
      let lx = 0, ly = 0;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      for (let i = 0; i < arr.length; i++) {
        const p = arr[i];
        if (p.p > pF) break;
        project(p.x, p.z, p.y, o);
        if (!started) { ctx.moveTo(o.sx, o.sy); started = true; }
        else ctx.lineTo(o.sx, o.sy);
        lx = o.sx; ly = o.sy;
      }
      ctx.lineWidth = (S.compact ? 1.1 : 1.5) * S._zoom;
      const lineA = Math.min(0.45, (pF >= 1 ? 0.085 : 0.17) * (1 + 0.7 * flashGlobal(3.2)));
      ctx.strokeStyle = 'rgba(255, 225, 170, ' + lineA.toFixed(3) + ')';
      ctx.stroke();

      if (pF < 1) {
        const pulse = 0.75 + 0.25 * Math.sin(clock * 16);
        const size = (S.compact ? 20 : 28) * pulse;
        blob(S.sprites.warm, lx, ly, size, 0.85 * pulse);
        blob(S.sprites.accent, lx, ly, size * 1.7, 0.3);
      }
    }

    function drawNeedles(t, clock) {
      const arr = S.pts.needles;
      const o = S._o;
      const zoom = S._zoom;
      const hasPulse = !!S.pulse;
      for (let i = 0; i < arr.length; i++) {
        const p = arr[i];
        if (t <= p.tb) continue;
        const k = reveal(t, p.tb, 0.9);
        project(p.x, p.z, p.y, o);
        const depth = 0.34 + 0.66 * clamp(o.near, 0, 1);
        const f = hasPulse ? flashAt(o.sx, o.sy) : 0;   // 点击光波经过时的点亮增益
        let a = p.a * k * depth * (1 + 1.15 * f);
        if (p.tw) a *= 1 + p.tw.amp * Math.sin(clock * p.tw.speed + p.tw.phase);
        if (a <= 0.004) continue;
        const size = p.size * (0.55 + 0.45 * k) * zoom * o.k * (1 + 0.28 * f);
        ctx.globalAlpha = a > 1 ? 1 : a;
        ctx.drawImage(p.spr, o.sx - size * 0.5, o.sy - size * 0.5, size, size);
      }
    }

    function drawGarland(t, clock) {
      const arr = S.pts.garland;
      const o = S._o;
      const g = S.geo;
      const zoom = S._zoom;
      const hasPulse = !!S.pulse;
      for (let i = 0; i < arr.length; i++) {
        const p = arr[i];
        if (t <= p.tb) continue;
        const k = reveal(t, p.tb, 0.55);
        project(p.x, p.z, p.y, o);
        const depth = 0.42 + 0.58 * clamp(o.near, 0, 1);
        const tw = 1 + p.tw.amp * Math.sin(clock * p.tw.speed + p.tw.phase);
        const f = hasPulse ? flashAt(o.sx, o.sy) : 0;   // 点击光波经过时的点亮增益
        let a = p.a * k * depth * tw * (1 + 1.35 * f);
        if (a < 0.004) continue;
        if (a > 1) a = 1;
        const size = p.size * (0.55 + 0.45 * k) * zoom * o.k * (1 + 0.5 * f);
        ctx.globalAlpha = a;
        ctx.drawImage(p.spr, o.sx - size * 0.5, o.sy - size * 0.5, size, size);

        // 地面倒影：只取离地面较近的灯点，压扁并快速衰减
        const dist = g.floorY - o.sy;
        if (dist > 0 && dist < g.h * 0.42) {
          const ra = a * 0.2 * (1 - dist / (g.h * 0.42));
          if (ra > 0.004) {
            ctx.globalAlpha = ra;
            const rs = size * (1 - dist / (g.h * 0.9));
            ctx.drawImage(p.spr, o.sx - rs * 0.55, g.floorY + dist - rs * 0.4, rs * 1.1, rs * 0.7);
          }
        }
      }
    }

    function drawOrnaments(t, clock) {
      const arr = S.pts.ornaments;
      const o = S._o;
      const g = S.geo;
      const zoom = S._zoom;
      const hasPulse = !!S.pulse;
      for (let i = 0; i < arr.length; i++) {
        const p = arr[i];
        if (t <= p.tb) continue;
        const local = clamp((t - p.tb) / 0.62, 0, 1);
        const pop = easeOutBack(local);
        project(p.x, p.z, p.y, o);
        const depth = 0.55 + 0.45 * clamp(o.near, 0, 1);
        const tw = 1 + p.tw.amp * Math.sin(clock * p.tw.speed + p.tw.phase);
        const a = clamp(Math.min(1, local * 1.15) * depth * tw, 0, 1);
        const base = p.size * zoom * o.k;
        const f = hasPulse ? flashAt(o.sx, o.sy) : 0;
        const lit = f > 1.3 ? 1.3 : f;

        // 光晕（点亮时更大更亮）
        blob(p.spr, o.sx, o.sy, base * (0.78 + 0.3 * pop) * 1.65 * (1 + 0.6 * lit), a * 0.8 * (1 + 0.4 * lit));
        // 灯体
        ctx.globalAlpha = a;
        ctx.fillStyle = p.coreColor;
        ctx.beginPath();
        ctx.arc(o.sx, o.sy, Math.max(0.1, p.core * zoom * o.k * (0.4 + 0.6 * pop) * (1 + 0.45 * lit)), 0, TAU);
        ctx.fill();
        // 高光
        blob(S.sprites.warm, o.sx - base * 0.04, o.sy - base * 0.05, base * 0.34 * (1 + 0.4 * lit), a * 0.55 * (1 + 0.8 * lit));
        // 倒影
        const dist = g.floorY - o.sy;
        if (dist > 0 && dist < g.h * 0.5) {
          const ra = a * 0.24 * (1 - dist / (g.h * 0.5));
          if (ra > 0.004) {
            blob(p.spr, o.sx, g.floorY + dist, base * (1 - dist / (g.h * 1.1)) * 1.3, ra);
          }
        }
      }
    }

    /** 树顶星：光晕 + 四长四短星芒 + 绽放瞬间的钟形增强 */
    function drawStar(t, clock) {
      if (t <= T0.star) return;
      const g = S.geo;
      const o = S._o;
      const on = clamp((t - T0.star) / 0.7, 0, 1);
      const pop = easeOutBack(on);
      const fa = t - T0.flare;
      const flare = fa > 0 ? Math.exp(-Math.pow(fa / 0.55, 2)) : 0;
      const breathe = 1 + 0.05 * Math.sin(clock * 1.9);

      project(0, 0, g.h, o);
      const sx = o.sx, sy = o.sy;
      const pboost = flashGlobal(3.4);   // 点击时的整体提亮
      const unit = (S.compact ? 0.86 : 1) * o.k * S._zoom * pop * (1 + 0.8 * flare) * breathe * (1 + 0.25 * pboost);

      const haloSize = g.h * 0.46 * unit * (1 + 1.1 * flare);
      blob(S.sprites.warmBig, sx, sy, haloSize, 0.5 * on * (0.85 + 0.15 * Math.sin(clock * 1.3)) * (1 + 0.8 * pboost));
      blob(S.sprites.accentBig, sx, sy, haloSize * 0.78, 0.5 * on * (1 + 0.6 * pboost));

      const len = g.h * 0.092 * unit;
      const wid = len * 0.115;
      sparkle(sx, sy, len, wid, 0, 0.95 * on, '255,244,220');
      sparkle(sx, sy, len * 0.78, wid * 0.9, Math.PI / 2, 0.85 * on, '255,236,200');
      sparkle(sx, sy, len * 0.5, wid * 0.7, Math.PI / 4, 0.7 * on, S.accentRgb);
      sparkle(sx, sy, len * 0.5, wid * 0.7, -Math.PI / 4, 0.7 * on, S.accentRgb);

      blob(S.sprites.warm, sx, sy, len * 0.5, on);
    }

    /** 绽放冲击环 + 碎光 */
    function drawBurst(t) {
      const age = t - T0.flare;
      if (age < 0 || age > 2.2) return;
      const g = S.geo;
      const o = S._o;
      project(0, 0, g.h, o);
      const sx = o.sx, sy = o.sy;

      const rings = [
        { d: 0, r: g.h * 0.36, lw: 1.6, a: 0.5, rgb: S.accentRgb },
        { d: 0.12, r: g.h * 0.46, lw: 1, a: 0.28, rgb: '255,236,200' }
      ];
      for (let i = 0; i < rings.length; i++) {
        const rg = rings[i];
        const p = (age - rg.d) / 0.72;
        if (p <= 0 || p >= 1) continue;
        const rad = easeOutCubic(p) * rg.r;
        ctx.globalAlpha = (1 - p) * (1 - p) * rg.a;
        ctx.strokeStyle = 'rgba(' + rg.rgb + ',1)';
        ctx.lineWidth = rg.lw * (1 - p * 0.6);
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, TAU);
        ctx.stroke();
      }

      for (let i = 0; i < S.burst.length; i++) {
        const b = S.burst[i];
        const p = (age - b.delay) / b.life;
        if (p <= 0 || p >= 1) continue;
        const d = easeOutCubic(p) * b.sp;
        const bx = sx + Math.cos(b.ang) * d;
        const by = sy + Math.sin(b.ang) * d * 0.9 + p * p * g.h * 0.045;
        const a = (1 - p) * (1 - p) * 0.95;
        blob(b.spr, bx, by, b.size * (1 - p * 0.55), a);
      }
    }

    function drawExtras(t, clock) {
      const list = S.extras;
      if (!list.length) return;
      const kind = S.extraKind;
      const g = S.geo;
      const o = S._o;
      const show = clamp((t - 1.6) / 2.2, 0, 1);
      if (show <= 0) return;

      if (kind === 'firefly') {
        // 萤火：绕树轴旋转，亮灭像呼吸，随深度变暗
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          const ang = f.phase + clock * f.speed;
          const x = Math.cos(ang) * f.rr;
          const z = Math.sin(ang) * f.rr;
          const y = f.y + Math.sin(clock * 0.9 + f.bobPh) * f.bobAmp;
          if (y < 0) continue;
          project(x, z, y, o);
          const depth = 0.35 + 0.65 * clamp(o.near, 0, 1);
          const glow = Math.pow(0.5 + 0.5 * Math.sin(clock * f.twSpeed + f.twPhase), 2.4);
          const pf = flashAt(o.sx, o.sy);
          const a = f.a * depth * (0.16 + 0.84 * glow) * show * (1 + 1.3 * pf);
          const size = f.size * o.k * S._zoom * (0.75 + 0.35 * glow) * (1 + 0.3 * pf);
          blob(f.spr, o.sx, o.sy, size * 1.7, a * 0.5);
          blob(f.spr, o.sx, o.sy, size, a);
        }
      } else if (kind === 'ember') {
        // 余烬：自树底区域缓缓上升，边升边摆
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          const p = (clock * f.sp + f.off) % 1;
          const y = p * f.reach * g.h;
          const x = f.x0 + Math.sin(p * f.sw + f.ph) * g.R * f.bob;
          const z = f.z0 + Math.cos(p * f.sw * 0.7 + f.ph) * g.R * f.bob;
          project(x, z, y, o);
          const depth = 0.4 + 0.6 * clamp(o.near, 0, 1);
          const a = Math.sin(p * Math.PI) * 0.7 * depth * show * (1 + 1.1 * flashAt(o.sx, o.sy));
          blob(f.spr, o.sx, o.sy, f.size * o.k * S._zoom * (0.7 + 0.5 * p), a);
        }
      } else if (kind === 'bokeh') {
        // 光斑：大而柔的圆斑自树后缓慢上浮
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          const p = (clock * f.sp + f.off) % 1;
          const sy = g.floorY - p * g.h * 1.1 + g.h * 0.05;
          const sx = g.cx + f.xk * g.R * 2 + Math.sin(p * 5 + f.ph) * g.R * f.sway;
          const a = Math.sin(p * Math.PI) * f.a * show;
          if (a <= 0.003) continue;
          ctx.globalAlpha = a > 1 ? 1 : a;
          ctx.drawImage(f.spr, sx - f.size / 2, sy - f.size / 2, f.size, f.size);
        }
      } else if (kind === 'ice') {
        // 冰晶：贴在树壳上的短促闪烁点
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          project(f.x, f.z, f.y, o);
          const depth = 0.4 + 0.6 * clamp(o.near, 0, 1);
          const s = Math.pow(0.5 + 0.5 * Math.sin(clock * f.twSpeed + f.twPhase), 5);
          const a = (s * 0.85 + 0.28 * flashAt(o.sx, o.sy)) * depth * show;
          if (a <= 0.004) continue;
          blob(f.spr, o.sx, o.sy, f.size * o.k * S._zoom * (0.7 + 0.5 * s), a);
        }
      } else if (kind === 'orbit') {
        // 星屑：绕着树顶星做微倾斜的椭圆环绕
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          const ang = f.phase + clock * f.sp;
          const x = Math.cos(ang) * f.r;
          const z = Math.sin(ang) * f.r * 0.72;
          const y = g.h + Math.sin(ang) * f.r * f.tilt * 0.5 - g.h * 0.01;
          project(x, z, y, o);
          const depth = 0.45 + 0.55 * clamp(o.near, 0, 1);
          const tw = Math.pow(0.5 + 0.5 * Math.sin(clock * f.twSpeed + f.twPhase), 2);
          const a = (0.25 + 0.75 * tw) * depth * show * 0.9 * (1 + 1.1 * flashAt(o.sx, o.sy));
          blob(f.spr, o.sx, o.sy, f.size * o.k * S._zoom * (0.7 + 0.4 * tw), a);
        }
      }
    }

    /* ---------- 3D 互动：拖拽旋转、松手惯性、点击点亮（带冷却） ---------- */

    /** 拖拽：水平位移改变旋转偏移，垂直位移改变俯视角度（夹在 0.05~0.3 之间） */
    function dragRotate(dx, dy) {
      if (failed || S.mode !== 'show') return;
      S.userSpin += dx * 0.0062;
      S.pitch = clamp(S.pitch + dy * 0.0011, 0.05, 0.3);
    }

    function setDragging(flag) {
      S.dragging = !!flag;
    }

    /** 松手后的惯性角速度（rad/s），夹紧防止甩飞 */
    function fling(vel) {
      if (failed) return;
      S.spinVel = clamp(Number(vel) || 0, -5.5, 5.5);
    }

    /**
     * 点击点亮：以屏幕坐标 (x, y) 为圆心发出一圈光波，沿途灯点依次亮一下。
     * 冷却期内直接拒绝并返回剩余时间，不改变任何状态，避免连点叠加造成卡顿或状态错乱。
     * @returns {{ok: boolean, cool: number}} ok 为本次是否生效；cool 为剩余冷却秒数
     */
    function pulse(x, y) {
      if (failed || REDUCE || S.mode !== 'show' || !S.preset) return { ok: false, cool: 0 };
      const P = S.P;
      const wait = S.lastPulseT + P.cooldown - S.t;
      if (wait > 0) return { ok: false, cool: wait };
      S.lastPulseT = S.t;
      // 独立造型树：交给各自的点击特效（buildTapFx 预生成粒子，drawStyledTap 逐帧绘制）
      if (S.style && S.style !== 'light') {
        const sp = { x: x, y: y, age: 0, style: S.style, theme: S.theme || '', seed: (S.t * 1000 + 17) | 0 };
        sp.fx = buildTapFx(sp);
        S.pulse = sp;
        return { ok: true, cool: P.cooldown };
      }
      const g = S.geo;
      const sparks = [];
      const baseN = S.compact ? 12 : 18;
      const n = Math.max(4, Math.round((P.sparks > 0 ? P.sparks : baseN) * (S.compact ? 0.78 : 1)));
      for (let i = 0; i < n; i++) {
        const warm = Math.random() >= 0.55;
        sparks.push({
          ang: (i / n) * TAU + Math.random() * 0.6,
          sp: (0.25 + Math.random() * 0.55) * g.R * P.spread,
          size: ((S.compact ? 5 : 7) + Math.random() * 8) * P.sparkSize,
          delay: Math.random() * 0.12,
          life: (0.55 + Math.random() * 0.5) * P.life,
          spr: warm ? S.sprites.warm : S.sprites.accent,
          rgb: warm ? '255,236,200' : S.accentRgb,
          rot: Math.random() * TAU
        });
      }
      // 把本次特效的样式快照存进 pulse，绘制时只读它，避免中途状态变化造成错乱
      S.pulse = {
        x: x, y: y, age: 0, sparks: sparks,
        rings: P.rings, spread: P.spread, gravity: P.gravity, star: P.star, speed: P.speed
      };
      return { ok: true, cool: P.cooldown };
    }

    /** 复位互动状态（重来 / 重新解锁时调用） */
    function resetInteraction() {
      S.userSpin = 0;
      S.spinVel = 0;
      S.pitch = 0.16;
      S.dragging = false;
      S.pulse = null;
      S.lastPulseT = -999;
    }

    /** 点击特效：点击处的爆闪、扩散光环与向外飞散的碎光（样式可由预设 fx.pulse 覆写） */
    function drawPulseFx() {
      const p = S.pulse;
      if (!p) return;
      const g = S.geo;
      const age = p.age;
      const spread = p.spread || 1;

      // 点击点爆闪
      const burst = Math.exp(-age * 6.5);
      if (burst > 0.004) {
        blob(S.sprites.accentBig, p.x, p.y, g.R * 1.15 * spread * (0.35 + (1 - Math.exp(-age * 9)) * 0.85), 0.5 * burst);
        blob(S.sprites.warmBig, p.x, p.y, g.R * 0.44 * spread * (0.4 + (1 - Math.exp(-age * 10))), 0.85 * burst);
      }

      // 扩散光环：1~3 圈，外圈更慢更淡
      const ringCount = clamp(Math.round(p.rings || 2), 1, 3);
      for (let i = 0; i < ringCount; i++) {
        const delay = i * 0.09;
        const dur = 0.95 + i * 0.2;
        const q = (age - delay) / dur;
        if (q <= 0 || q >= 1) continue;
        const rgb = i % 2 === 0 ? S.accentRgb : '255,228,186';
        ctx.globalAlpha = (1 - q) * (1 - q) * (0.5 - i * 0.1);
        ctx.strokeStyle = 'rgba(' + rgb + ',1)';
        ctx.lineWidth = (2.0 - i * 0.35) * (1 - q * 0.6);
        ctx.beginPath();
        ctx.arc(p.x, p.y, easeOutCubic(q) * g.R * (1.9 + i * 0.58) * spread, 0, TAU);
        ctx.stroke();
      }

      // 碎光：圆形光点，或十字星芒（p.star）
      if (p.sparks) {
        for (let i = 0; i < p.sparks.length; i++) {
          const s = p.sparks[i];
          const q = (age - s.delay) / s.life;
          if (q <= 0 || q >= 1) continue;
          const dd = easeOutCubic(q) * s.sp;
          const bx = p.x + Math.cos(s.ang) * dd;
          const by = p.y + Math.sin(s.ang) * dd * 0.92 + q * q * g.h * (p.gravity || 0);
          const alpha = (1 - q) * (1 - q);
          if (p.star) {
            // 十字星芒：细长锐利的小星屑，比圆形光点更“亮一下”；中段仍叠一颗暖色光核
            sparkle(bx, by, s.size * 1.45 * (1 - q * 0.35), s.size * 0.22, s.rot + q * 0.9, alpha * 0.95, s.rgb);
            blob(s.spr, bx, by, s.size * 0.95, alpha * 0.85);
          } else {
            blob(s.spr, bx, by, s.size * (1 - q * 0.5), alpha);
          }
        }
      }
    }

    /**
     * 飘雪：k 为整体能见度（0 隐藏 → 1 全量）。
     * 解锁后要等树长成、星芒绽放（T0.snow）才由 0 缓缓升到 1；
     * 粒子本身始终在漂移，所以雪是「整屏渐渐显形」而不是从顶端一条线开始。
     */
    function drawSnow(k) {
      if (k <= 0.003) return;
      const W = S.W, H = S.H, clock = S.clock;
      const arr = S.snow;
      const spr = S.sprites.snow;
      const sizeMul = (S.compact ? 0.86 : 1) * S.snowSizeK;   // 尺寸随雪量档位平滑变化
      for (let i = 0; i < arr.length; i++) {
        const f = arr[i];
        if (f.on <= 0.012) continue;                           // 当前档位下已淡出的雪花不画
        let sx = f.x * W + Math.sin(clock * f.sw + f.ph) * f.dx;
        sx = ((sx % W) + W) % W;
        const sy = f.y * H;
        const a = f.a * k * f.on * (0.72 + 0.28 * Math.sin(clock * f.tw + f.ph));
        const size = f.r * sizeMul;
        ctx.globalAlpha = a > 1 ? 1 : a;
        ctx.drawImage(spr, sx - size * 0.5, sy - size * 0.5, size, size);
      }
    }

    /* ==========================================================================
     * 独立造型树（preset.style / preset.theme）
     *   cyber     科技赛博：霓虹线框全息锥体 + 电路节点 + 网格地台
     *   evergreen 实体常青树：theme = balloon（气球雪花）/ snow（积雪松）/ gold（缀金星币）
     *   elegant   礼服感：深绿树体 + 珍珠垂链 + 香槟金丝带与蝴蝶结
     *   cute      粉彩童话：圆润粉树 + 爱心糖果蝴蝶结 + 礼物盒
     *   crystal   深靛水晶：实时投影的 3D 三角棱面 + 环绕水晶碎片
     *   lantern   红金灯笼：深绿树体挂满红灯笼与金饰 + 烟花
     * 每个造型自带独立的点击特效（buildTapFx / drawStyledTap）。
     * ======================================================================== */

    function isStyled() {
      return !!(S.style && S.style !== 'light');
    }

    /** 造型数据按 样式/主题/种子/横竖档 缓存，尺寸变化时自动重建 */
    function styleData(builder) {
      const key = (S.style || '') + '|' + (S.theme || '') + '|' + S.seed + '|' + (S.compact ? 1 : 0);
      if (S._styleCacheKey === key && S._styleCache) return S._styleCache;
      S._styleCache = builder();
      S._styleCacheKey = key;
      return S._styleCache;
    }

    function starPath(c, x, y, ro, ri, points, rot) {
      c.beginPath();
      const n = points * 2;
      for (let i = 0; i < n; i++) {
        const rad = i % 2 === 0 ? ro : ri;
        const a = rot + (i / n) * TAU;
        const px = x + Math.cos(a) * rad;
        const py = y + Math.sin(a) * rad;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
    }

    function heartPath(c, x, y, s) {
      c.beginPath();
      c.moveTo(x, y + s * 0.42);
      c.bezierCurveTo(x - s * 1.15, y - s * 0.28, x - s * 0.58, y - s * 1.05, x, y - s * 0.4);
      c.bezierCurveTo(x + s * 0.58, y - s * 1.05, x + s * 1.15, y - s * 0.28, x, y + s * 0.42);
      c.closePath();
    }

    function snowflakePath(c, x, y, r, rot, color, lw) {
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        c.rotate(TAU / 6);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(0, -r);
        c.moveTo(0, -r * 0.58);
        c.lineTo(r * 0.26, -r * 0.82);
        c.moveTo(0, -r * 0.58);
        c.lineTo(-r * 0.26, -r * 0.82);
        c.stroke();
      }
      c.restore();
    }

    /** 通用五角星树顶：柔光 + 实体星 + 中心高光 */
    function drawTopperStar(sx, sy, s, flare, rgb, solid, rot) {
      if (s <= 0.2 || flare <= 0.002) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      blob(S.sprites.warmBig, sx, sy, s * 5.2 * (1 + 0.55 * flare), 0.58 * Math.min(1, flare * 1.25));
      blob(S.sprites.accentBig, sx, sy, s * 3.6 * (1 + 0.3 * flare), 0.36 * Math.min(1, flare * 1.25));
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = clamp(flare * 1.5, 0, 1);
      ctx.globalCompositeOperation = 'source-over';
      starPath(ctx, sx, sy, s * 1.12, s * 0.46, 5, rot);
      const grd = ctx.createLinearGradient(sx - s, sy - s, sx + s, sy + s);
      grd.addColorStop(0, '#fff6d8');
      grd.addColorStop(0.5, solid || '#FFE3A0');
      grd.addColorStop(1, 'rgba(' + rgb + ',0.9)');
      ctx.fillStyle = grd;
      ctx.fill();
      ctx.strokeStyle = 'rgba(' + rgb + ',0.85)';
      ctx.lineWidth = Math.max(1, s * 0.07);
      ctx.stroke();
      starPath(ctx, sx, sy, s * 0.52, s * 0.22, 5, rot);
      ctx.fillStyle = 'rgba(255,253,244,0.92)';
      ctx.fill();
      ctx.restore();
    }

    /** 树顶星绽放瞬间（T0.flare）的冲击环与星屑，所有造型共用 */
    function drawFlareRing(t, sx, sy, rgb) {
      const ft = t - T0.flare;
      if (ft <= 0 || ft > 1.7) return;
      const q = ft / 1.7;
      const g = S.geo;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 2; k++) {
        const qq = clamp((q - k * 0.14) / (1 - k * 0.14), 0, 1);
        if (qq <= 0) continue;
        ctx.globalAlpha = (1 - qq) * (1 - qq) * (0.58 - k * 0.24);
        ctx.strokeStyle = 'rgba(' + rgb + ',1)';
        ctx.lineWidth = Math.max(1, g.R * (0.024 - k * 0.008)) * (1 - qq * 0.6);
        ctx.beginPath();
        ctx.arc(sx, sy, easeOutCubic(qq) * g.h * (0.3 + k * 0.12), 0, TAU);
        ctx.stroke();
      }
      const rng = mulberry32(0xFA1E57 + Math.round(g.R * 7));
      for (let i = 0; i < 16; i++) {
        const ang = rng() * TAU;
        const sp = g.h * (0.12 + rng() * 0.24);
        const d = easeOutCubic(q) * sp;
        const a = (1 - q) * (1 - q) * 0.9;
        if (a <= 0.01) continue;
        const bx = sx + Math.cos(ang) * d;
        const by = sy + Math.sin(ang) * d + q * q * g.h * 0.03;
        blob(i % 3 === 0 ? S.sprites.accent : S.sprites.warm, bx, by, g.R * 0.075 * (1 - q * 0.5), a);
      }
      ctx.restore();
    }

    /** 造型树的地面光池（暖光 + 主题色光环） */
    function drawStyledGround(rgb, alpha, clock) {
      const g = S.geo;
      if (alpha <= 0.002) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const w = g.h * 1.42;
      const hh = w * 0.27;
      ctx.globalAlpha = clamp(0.48 * alpha * (0.86 + 0.14 * Math.sin(clock * 0.9)), 0, 1);
      ctx.drawImage(S.sprites.haloWarm, g.cx - w / 2, g.floorY - hh * 0.46, w, hh);
      ctx.globalAlpha = 0.32 * alpha;
      ctx.drawImage(S.sprites.halo, g.cx - w * 0.42, g.floorY - hh * 0.62, w * 0.84, hh * 1.55);
      ctx.globalAlpha = 0.32 * alpha;
      ctx.strokeStyle = 'rgba(' + rgb + ',1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(g.cx, g.floorY, g.R * 1.3, g.R * 0.25, 0, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 0.16 * alpha;
      ctx.beginPath();
      ctx.ellipse(g.cx, g.floorY, g.R * 0.98, g.R * 0.18, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    /* ---------- A. 赛博科技树（默） ---------- */

    function buildCyberData() {
      const rng = mulberry32((S.seed ^ 0xC7B3) >>> 0);
      const bits = [];
      const nBits = S.compact ? 20 : 34;
      for (let i = 0; i < nBits; i++) {
        bits.push({
          yN: 0.05 + rng() * 0.9,
          theta: rng() * TAU,
          rr: 0.06 + rng() * 0.2,
          size: 1.8 + rng() * 2.8,
          ph: rng() * TAU,
          sp: 0.5 + rng() * 1.4,
          rise: 0.02 + rng() * 0.05,
          magenta: rng() < 0.34
        });
      }
      const stars = [];
      const nStars = S.compact ? 26 : 46;
      for (let i = 0; i < nStars; i++) {
        stars.push({ x: rng(), y: rng() * 0.82, r: 0.8 + rng() * 1.6, ph: rng() * TAU, cyan: rng() < 0.4 });
      }
      return { bits: bits, stars: stars };
    }

    function drawCyberStar(sx, sy, s, on, flare, clock, accent) {
      if (on <= 0.01) return;
      const rgb = accent;
      const rot = clock * 0.35;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      blob(S.sprites.accentBig, sx, sy, s * 6.2 * (1 + 0.5 * flare), 0.5 * on);
      blob(S.sprites.warmBig, sx, sy, s * 3.6 * (1 + 0.4 * flare), 0.42 * on);
      // 十字星芒
      const len = s * (2.0 + 1.1 * flare + 0.2 * Math.sin(clock * 1.7));
      ctx.globalAlpha = 0.9 * on;
      ctx.fillStyle = 'rgba(' + rgb + ',0.95)';
      ctx.beginPath();
      ctx.moveTo(sx, sy - len); ctx.lineTo(sx + s * 0.22, sy - s * 0.22); ctx.lineTo(sx + len, sy);
      ctx.lineTo(sx + s * 0.22, sy + s * 0.22); ctx.lineTo(sx, sy + len); ctx.lineTo(sx - s * 0.22, sy + s * 0.22);
      ctx.lineTo(sx - len, sy); ctx.lineTo(sx - s * 0.22, sy - s * 0.22); ctx.closePath();
      ctx.fill();
      // 旋转菱形外框
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.75 * on;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.strokeRect(-s * 0.62, -s * 0.62, s * 1.24, s * 1.24);
      ctx.restore();
      ctx.restore();
    }

    function drawCyber(t, clock, intro, grow) {
      const g = S.geo, W = S.W, H = S.H;
      const data = styleData(buildCyberData);
      const cx = g.cx, floorY = g.floorY, R = g.R;
      const topY = g.topY + g.h * 0.085;
      const coneBaseY = g.coneBaseY;
      const accent = S.accentRgb;
      const magenta = '255,95,210';
      const o = S._o;

      // —— 深空蓝底 + 霓虹环境光
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#03071a');
      bg.addColorStop(0.55, '#06102c');
      bg.addColorStop(1, '#02030d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      blob(S.sprites.accentBig, cx, floorY - g.h * 0.46, g.h * 2.0, 0.28 * intro);
      blob(S.sprites.warmBig, cx + R * 0.7, floorY - g.h * 0.38, g.h * 1.3, 0.16 * intro);
      // 星点
      for (let i = 0; i < data.stars.length; i++) {
        const st = data.stars[i];
        const a = 0.18 + 0.32 * Math.pow(0.5 + 0.5 * Math.sin(clock * 1.4 + st.ph), 2);
        blob(st.cyan ? S.sprites.accent : S.sprites.warm, st.x * W, st.y * H, st.r * 3.6, a * intro);
      }

      // —— 透视网格地台
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(' + accent + ',1)';
      ctx.lineWidth = 1;
      const horizon = floorY - g.h * 0.012;
      for (let i = -7; i <= 7; i++) {
        ctx.globalAlpha = (0.24 - Math.abs(i) * 0.012) * intro;
        ctx.beginPath();
        ctx.moveTo(cx + i * R * 0.16, horizon);
        ctx.lineTo(cx + i * R * 1.0, H + 8);
        ctx.stroke();
      }
      for (let k = 1; k <= 6; k++) {
        const q = k / 6;
        const yy = horizon + Math.pow(q, 1.75) * g.h * 0.13;
        ctx.globalAlpha = (0.3 - q * 0.14) * intro;
        ctx.beginPath();
        ctx.ellipse(cx, yy, R * (1.05 + q * 2.7), R * (0.15 + q * 0.42), 0, 0, Math.PI);
        ctx.stroke();
      }
      ctx.restore();

      // —— 树体（自下而上生长裁切）
      const clipTop = floorY - (floorY - topY) * grow - 4;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - R * 2.4, clipTop, R * 4.8, floorY - clipTop + 10);
      ctx.clip();

      // 全息锥体主体
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      const cone = ctx.createLinearGradient(cx - R, 0, cx + R, 0);
      cone.addColorStop(0, 'rgba(7,20,64,0.88)');
      cone.addColorStop(0.46, 'rgba(16,58,124,0.6)');
      cone.addColorStop(0.72, 'rgba(20,106,158,0.52)');
      cone.addColorStop(1, 'rgba(7,18,54,0.88)');
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.quadraticCurveTo(cx - R * 0.5, topY + (coneBaseY - topY) * 0.56, cx - R * 0.97, coneBaseY);
      ctx.quadraticCurveTo(cx, coneBaseY + R * 0.2, cx + R * 0.97, coneBaseY);
      ctx.quadraticCurveTo(cx + R * 0.5, topY + (coneBaseY - topY) * 0.56, cx, topY);
      ctx.closePath();
      ctx.fillStyle = cone;
      ctx.fill();
      // 内部横向扫描线与流动光带
      ctx.save();
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(' + accent + ',1)';
      ctx.lineWidth = 1;
      const lineStep = Math.max(3.2, R * 0.04);
      for (let yy = topY; yy < coneBaseY + R * 0.2; yy += lineStep) {
        ctx.globalAlpha = 0.1;
        ctx.beginPath();
        ctx.moveTo(cx - R * 1.1, yy);
        ctx.lineTo(cx + R * 1.1, yy);
        ctx.stroke();
      }
      const sw = (clock * 0.2) % 1;
      const sy = topY + (coneBaseY - topY) * sw;
      const sg = ctx.createLinearGradient(0, sy - R * 0.15, 0, sy + R * 0.15);
      sg.addColorStop(0, 'rgba(' + accent + ',0)');
      sg.addColorStop(0.5, 'rgba(' + accent + ',0.32)');
      sg.addColorStop(1, 'rgba(' + accent + ',0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = sg;
      ctx.fillRect(cx - R * 1.05, sy - R * 0.15, R * 2.1, R * 0.3);
      ctx.restore();

      // 经线
      const RINGS = 7, SEG = 24, MER = 6;
      ctx.lineCap = 'round';
      for (let m = 0; m < MER; m++) {
        const th = (m / MER) * TAU;
        ctx.beginPath();
        for (let k = 0; k <= RINGS; k++) {
          const yN = 0.06 + (k / RINGS) * 0.92;
          const rr = Math.pow(yN, 1.03) * 1.02;
          project(Math.cos(th) * rr * R, Math.sin(th) * rr * R, coneY(yN), o);
          if (k === 0) ctx.moveTo(o.sx, o.sy);
          else ctx.lineTo(o.sx, o.sy);
        }
        ctx.strokeStyle = 'rgba(' + accent + ',0.34)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // 环线 + 交点节点
      for (let k = 0; k <= RINGS; k++) {
        const yN = 0.06 + (k / RINGS) * 0.92;
        const rr = Math.pow(yN, 1.03) * 1.03;
        const main = k % 2 === 0;
        ctx.beginPath();
        for (let j = 0; j <= SEG; j++) {
          const th = (j / SEG) * TAU;
          project(Math.cos(th) * rr * R, Math.sin(th) * rr * R, coneY(yN), o);
          if (j === 0) ctx.moveTo(o.sx, o.sy);
          else ctx.lineTo(o.sx, o.sy);
        }
        ctx.strokeStyle = 'rgba(' + (main ? accent : magenta) + ',' + (main ? 0.62 : 0.36) + ')';
        ctx.lineWidth = main ? 1.5 : 1.1;
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        for (let j = 0; j < SEG; j += 3) {
          const th = (j / SEG) * TAU;
          project(Math.cos(th) * rr * R, Math.sin(th) * rr * R, coneY(yN), o);
          const tw = Math.pow(0.5 + 0.5 * Math.sin(clock * 2.1 + j * 1.7 + k * 0.9), 3);
          blob(main ? S.sprites.accent : S.sprites.warm, o.sx, o.sy, R * (0.085 + 0.05 * tw), (0.35 + 0.45 * tw) * (main ? 1 : 0.55));
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      // 漂浮数据方块
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < data.bits.length; i++) {
        const b = data.bits[i];
        const yN = 0.07 + ((b.yN + clock * b.rise) % 0.9);
        const th = b.theta + clock * 0.22 * b.sp;
        const rr = Math.pow(yN, 1.03) * 1.02 + b.rr;
        project(Math.cos(th) * rr * R, Math.sin(th) * rr * R, coneY(yN), o);
        ctx.globalAlpha = 0.55 + 0.38 * Math.sin(clock * 2.6 + b.ph);
        ctx.fillStyle = 'rgba(' + (b.magenta ? magenta : accent) + ',0.95)';
        ctx.fillRect(o.sx - b.size * 0.5, o.sy - b.size * 0.5, b.size, b.size);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // —— 齿轮感底座：发光圆柱 + 三圈扩散环
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5 * intro;
      const col = ctx.createLinearGradient(0, coneBaseY, 0, floorY + 4);
      col.addColorStop(0, 'rgba(' + accent + ',0)');
      col.addColorStop(0.5, 'rgba(' + accent + ',0.35)');
      col.addColorStop(1, 'rgba(' + accent + ',0.08)');
      ctx.fillStyle = col;
      ctx.fillRect(cx - R * 0.34, coneBaseY, R * 0.68, g.trunkH + 6);
      ctx.strokeStyle = 'rgba(' + accent + ',0.65)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - R * 0.34, coneBaseY, R * 0.68, g.trunkH + 4);
      for (let k = 0; k < 3; k++) {
        const q = ((clock * 0.22) + k * 0.33) % 1;
        ctx.globalAlpha = (1 - q) * (1 - q) * 0.56 * intro;
        ctx.strokeStyle = 'rgba(' + accent + ',1)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(cx, floorY + 2, R * (0.34 + q * 1.0), R * (0.08 + q * 0.25), 0, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();

      // —— 顶部赛博星
      const starY = g.topY + g.h * 0.062;
      const starOn = clamp((t - 0.65) / 1.1, 0, 1);
      const ft = t - T0.flare;
      const flare = ft > 0 ? Math.exp(-ft * 1.9) : 0;
      drawCyberStar(cx, starY, R * 0.2 * (1 + 0.1 * flare), starOn, flare, clock, accent);
      drawFlareRing(t, cx, starY, accent);
    }

    /* ---------- B. 实体常青树（娜 = balloon 气球雪花 / 昶 = snow 积雪松 / 佰 = gold 缀金星币） ---------- */

    const FIR_THEMES = {
      balloon: {
        tiers: 6, snow: 0, glowRgb: '255,214,170', groundRgb: '255,210,150',
        palette: { dark: '#0a3122', mid: '#135738', light: '#267f4c', light2: '#3e9c61', rim: '#07261a', vein: 'rgba(156,232,168,0.26)' },
        trunk: { dark: '#22120a', mid: '#5a3620', light: '#8a5a34', rim: '#1a0e08' },
        lights: { n: 46, colors: ['warm', 'accent', 'warm', 'gold'] },
        balls: { n: 15, colors: ['255,95,95', '255,209,102', '92,200,255', '255,159,178', '255,255,255'] },
        stars: { n: 0 },
        flakes: { n: 8 },
        balloons: { n: 7, colors: ['255,126,138', '255,216,107', '127,232,194', '124,200,255', '198,168,255'] },
        gifts: [['#E85563', '#FFE9B8'], ['#3E9BD6', '#FFF3D6'], ['#F2B441', '#D9483F']],
        gift: true,
        star: { solid: '#FFD76E', rgb: '255,214,120' }
      },
      snow: {
        tiers: 6, snow: 1, glowRgb: '190,225,255', groundRgb: '180,220,255',
        palette: { dark: '#092b29', mid: '#135044', light: '#247562', light2: '#4a9c86', rim: '#061f1d', vein: 'rgba(196,240,236,0.24)' },
        trunk: { dark: '#21130b', mid: '#523522', light: '#7d5738', rim: '#170d08' },
        lights: { n: 40, colors: ['cool', 'warm', 'cool', 'accent'] },
        balls: { n: 12, colors: ['227,240,255', '159,216,255', '255,255,255', '199,201,255'] },
        stars: { n: 0 },
        flakes: { n: 10 },
        balloons: { n: 0, colors: [] },
        gifts: [],
        gift: false,
        star: { solid: '#EAF7FF', rgb: '200,236,255' }
      },
      gold: {
        tiers: 6, snow: 0, glowRgb: '255,220,140', groundRgb: '255,210,120',
        palette: { dark: '#0a2f1d', mid: '#14522f', light: '#2a7a44', light2: '#569f5f', rim: '#061e12', vein: 'rgba(255,224,150,0.24)' },
        trunk: { dark: '#24130a', mid: '#5d3a1e', light: '#8f6232', rim: '#1a0e07' },
        lights: { n: 44, colors: ['warm', 'gold', 'warm', 'accent'] },
        balls: { n: 10, colors: ['255,211,110', '255,107,94', '255,233,168', '217,164,65'] },
        stars: { n: 9 },
        flakes: { n: 4 },
        balloons: { n: 0, colors: [] },
        gifts: [['#C43B32', '#FFD36E'], ['#1E6B43', '#FFD36E'], ['#DDA53C', '#FFF2CC']],
        gift: true,
        star: { solid: '#FFE08A', rgb: '255,214,120' }
      }
    };

    function buildFirData() {
      const theme = S.theme || 'balloon';
      const cfg = FIR_THEMES[theme] || FIR_THEMES.balloon;
      const rng = mulberry32((S.seed ^ 0x3F17A5) >>> 0);
      const items = [];
      // 螺旋小灯
      const nL = S.compact ? Math.round(cfg.lights.n * 0.6) : cfg.lights.n;
      for (let i = 0; i < nL; i++) {
        const p = i / (nL - 1);
        const yN = 0.07 + p * 0.9;
        const th = p * 8.4 * TAU + 0.5;
        items.push({
          type: 'light', yN: yN, theta: th, rr: Math.pow(yN, 0.95) * 1.035,
          sf: 0.07 * (0.75 + rng() * 0.5),
          key: cfg.lights.colors[Math.floor(rng() * cfg.lights.colors.length)],
          ph: rng() * TAU, sp: 1.2 + rng() * 1.8
        });
      }
      // 亮面灯球
      const nB = S.compact ? Math.round(cfg.balls.n * 0.75) : cfg.balls.n;
      for (let i = 0; i < nB; i++) {
        const yN = 0.12 + rng() * 0.74;
        items.push({
          type: 'ball', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * (0.94 + rng() * 0.06),
          sf: 0.074 * (0.75 + rng() * 0.5),
          rgb: cfg.balls.colors[Math.floor(rng() * cfg.balls.colors.length)], ph: rng() * TAU
        });
      }
      // 金色五角星（gold 主题）
      const nS = S.compact ? Math.round(cfg.stars.n * 0.7) : cfg.stars.n;
      for (let i = 0; i < nS; i++) {
        const yN = 0.14 + rng() * 0.72;
        items.push({
          type: 'star', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 1.0,
          sf: 0.07 * (0.75 + rng() * 0.45), ph: rng() * TAU
        });
      }
      // 雪花挂饰
      const nF = S.compact ? Math.round(cfg.flakes.n * 0.75) : cfg.flakes.n;
      for (let i = 0; i < nF; i++) {
        const yN = 0.14 + rng() * 0.72;
        items.push({
          type: 'flake', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 1.0,
          sf: 0.062 * (0.8 + rng() * 0.5), ph: rng() * TAU
        });
      }
      // 气球（balloon 主题）
      const nBal = S.compact ? Math.round(cfg.balloons.n * 0.72) : cfg.balloons.n;
      for (let i = 0; i < nBal; i++) {
        const f = (i + 0.35 + rng() * 0.4) / Math.max(1, nBal);
        const yN = 0.2 + f * 0.6;
        items.push({
          type: 'balloon', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 1.04 + 0.08,
          sf: 0.122 + rng() * 0.04,
          rgb: cfg.balloons.colors[i % cfg.balloons.colors.length],
          ph: rng() * TAU, speed: 1.0 + rng() * 0.5
        });
      }
      return { cfg: cfg, items: items };
    }

    /** 实体常青树主体：树干 + 层叠裙边树冠（自下而上被生长裁切） */
    function drawFirBody(cfg, grow) {
      const g = S.geo;
      const cx = g.cx, floorY = g.floorY, R = g.R, hc = g.hc;
      const topY = g.topY + g.h * 0.04;
      const baseCrown = g.coneBaseY + g.h * 0.008;
      const n = cfg.tiers;

      // 树干
      const twB = R * 0.096, twT = R * 0.062;
      const trTop = baseCrown - hc * 0.06, trBot = floorY + 2;
      const tg = ctx.createLinearGradient(cx - twB, 0, cx + twB, 0);
      tg.addColorStop(0, cfg.trunk.dark);
      tg.addColorStop(0.34, cfg.trunk.mid);
      tg.addColorStop(0.68, cfg.trunk.light);
      tg.addColorStop(1, cfg.trunk.rim);
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(cx - twB, trBot);
      ctx.quadraticCurveTo(cx, trBot + R * 0.05, cx + twB, trBot);
      ctx.quadraticCurveTo(cx + twT, (trTop + trBot) * 0.5, cx + twT, trTop);
      ctx.lineTo(cx - twT, trTop);
      ctx.quadraticCurveTo(cx - twT, (trTop + trBot) * 0.5, cx - twB, trBot);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,8,4,0.35)';
      ctx.lineWidth = Math.max(1, R * 0.012);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * twB * 0.42, trBot - 2);
        ctx.quadraticCurveTo(cx + i * twT * 0.4, (trTop + trBot) * 0.5, cx + i * twT * 0.42, trTop + 2);
        ctx.stroke();
      }

      // 层叠裙边：从底层画到顶层，上层自然压在底层之上
      for (let j = n - 1; j >= 0; j--) {
        const baseY = topY + hc * ((j + 1) / n) * 0.99;
        const apexY = Math.max(topY, baseY - (hc / n) * 1.72);
        const halfW = R * Math.pow((j + 1) / n, 0.93) * 1.07;
        const droop = hc * 0.034 * (1 + (1 - j / n) * 0.25);
        const leanApex = (floorY - apexY) * S._sway;
        const leanBase = (floorY - baseY) * S._sway;
        const ax = cx + leanApex;
        const bxL = cx - halfW + leanBase, bxR = cx + halfW + leanBase;
        const midY = (apexY + baseY) * 0.52;

        ctx.beginPath();
        ctx.moveTo(ax, apexY);
        ctx.quadraticCurveTo(cx - halfW * 0.42 + leanBase, midY - hc * 0.02, bxL, baseY);
        // 三个圆润垂坠的裙边
        ctx.quadraticCurveTo(cx - halfW * 0.52 + leanBase, baseY + droop * 1.15, cx - halfW * 0.2 + leanBase, baseY + droop * 0.92);
        ctx.quadraticCurveTo(cx + leanBase, baseY + droop * 1.28, cx + halfW * 0.2 + leanBase, baseY + droop * 0.92);
        ctx.quadraticCurveTo(cx + halfW * 0.52 + leanBase, baseY + droop * 1.15, bxR, baseY);
        ctx.quadraticCurveTo(cx + halfW * 0.42 + leanBase, midY - hc * 0.02, ax, apexY);
        ctx.closePath();

        const lg = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
        lg.addColorStop(0, cfg.palette.dark);
        lg.addColorStop(0.22, cfg.palette.mid);
        lg.addColorStop(0.5, cfg.palette.light);
        lg.addColorStop(0.74, cfg.palette.light2);
        lg.addColorStop(0.9, cfg.palette.mid);
        lg.addColorStop(1, cfg.palette.rim);
        ctx.fillStyle = lg;
        ctx.fill();

        ctx.save();
        ctx.clip();
        // 顶部压暗、底沿提亮，做出枝层的圆润体积
        const topShade = ctx.createLinearGradient(0, apexY, 0, baseY + droop);
        topShade.addColorStop(0, 'rgba(0,0,0,0.26)');
        topShade.addColorStop(0.55, 'rgba(0,0,0,0)');
        topShade.addColorStop(0.88, 'rgba(255,255,255,0.06)');
        topShade.addColorStop(1, 'rgba(0,0,0,0.12)');
        ctx.fillStyle = topShade;
        ctx.fillRect(cx - halfW * 1.2, apexY - 2, halfW * 2.4, baseY - apexY + droop + 8);
        // 枝脉
        ctx.strokeStyle = cfg.palette.vein;
        ctx.lineWidth = Math.max(1, R * 0.012);
        ctx.lineCap = 'round';
        for (let k = -2; k <= 2; k++) {
          const f = k / 2.4;
          ctx.beginPath();
          ctx.moveTo(ax, apexY + hc * 0.02);
          ctx.quadraticCurveTo(cx + f * halfW * 0.46 + leanBase, midY, cx + f * halfW * 0.92 + leanBase, baseY + droop * 0.72);
          ctx.stroke();
        }
        // 枝尖小针叶：沿底沿点几簇短亮线
        ctx.strokeStyle = 'rgba(220,255,220,0.14)';
        ctx.lineWidth = Math.max(1, R * 0.008);
        for (let k = -3; k <= 3; k++) {
          const f = k / 3.2;
          const px0 = cx + f * halfW * 0.9 + leanBase;
          const py0 = baseY + droop * 0.6;
          ctx.beginPath();
          ctx.moveTo(px0, py0);
          ctx.lineTo(px0 + f * R * 0.025, py0 + R * 0.05);
          ctx.stroke();
        }
        ctx.restore();

        // 积雪主题：在每层底沿铺一条蓬松雪脊
        if (cfg.snow > 0) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          const cap = function () {
            ctx.beginPath();
            ctx.moveTo(bxL + halfW * 0.05, baseY - 1);
            ctx.quadraticCurveTo(cx - halfW * 0.52 + leanBase, baseY + droop * 1.15 - 1, cx - halfW * 0.2 + leanBase, baseY + droop * 0.92 - 1);
            ctx.quadraticCurveTo(cx + leanBase, baseY + droop * 1.28 - 1, cx + halfW * 0.2 + leanBase, baseY + droop * 0.92 - 1);
            ctx.quadraticCurveTo(cx + halfW * 0.52 + leanBase, baseY + droop * 1.15 - 1, bxR - halfW * 0.05, baseY - 1);
          };
          cap();
          ctx.strokeStyle = 'rgba(206,235,250,0.96)';
          ctx.lineWidth = Math.max(2, hc * 0.038 * cfg.snow);
          ctx.stroke();
          cap();
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.lineWidth = Math.max(1, hc * 0.017 * cfg.snow);
          ctx.stroke();
          for (let m = -1; m <= 1; m++) {
            const pxx = cx + m * halfW * 0.36 + leanBase;
            const pyy = baseY + droop * (m === 0 ? 1.02 : 0.8) - 1;
            blob(S.sprites.snow, pxx, pyy, Math.max(6, hc * 0.075), 0.95);
          }
          ctx.restore();
        }
      }
    }

    /** 树根前的礼物盒 */
    function drawFirGifts(cfg, alpha, cx, floorY, R, jig) {
      const list = [
        { x: -R * 0.48, w: R * 0.42, h: R * 0.34, c: cfg.gifts[0][0], b: cfg.gifts[0][1] },
        { x: R * 0.52, w: R * 0.36, h: R * 0.3, c: cfg.gifts[1][0], b: cfg.gifts[1][1] },
        { x: -R * 0.1, w: R * 0.3, h: R * 0.26, c: cfg.gifts[2][0], b: cfg.gifts[2][1] }
      ];
      ctx.save();
      ctx.translate(jig, 0);
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < list.length; i++) {
        const gb = list[i];
        const w = gb.w, h = gb.h;
        const x0 = cx + gb.x - w / 2;
        const y0 = floorY - h + 2;
        ctx.fillStyle = 'rgba(0,0,0,0.36)';
        ctx.beginPath();
        ctx.ellipse(cx + gb.x, floorY + 2, w * 0.58, h * 0.15, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = gb.c;
        ctx.fillRect(x0, y0, w, h);
        // 顶部亮面与右侧暗面
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(x0, y0, w, h * 0.26);
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(x0 + w * 0.72, y0, w * 0.28, h);
        // 十字丝带
        ctx.fillStyle = gb.b;
        ctx.fillRect(x0 + w * 0.42, y0, w * 0.16, h);
        ctx.fillRect(x0, y0 + h * 0.4, w, h * 0.14);
        // 蝴蝶结
        ctx.beginPath();
        ctx.ellipse(x0 + w * 0.34, y0, w * 0.2, h * 0.12, -0.35, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(x0 + w * 0.66, y0, w * 0.2, h * 0.12, 0.35, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x0 + w * 0.5, y0, w * 0.075, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    /** 单个实体树装饰（灯 / 灯球 / 金星 / 雪花 / 气球），由远到近调用 */
    function drawFirItem(cfg, it, sx, sy, R, clock, alpha) {
      if (alpha <= 0.01) return;
      if (it.type === 'light') {
        const tw = 0.55 + 0.45 * Math.sin(clock * it.sp + it.ph);
        const spr = S.sprites[it.key] || S.sprites.warm;
        ctx.globalCompositeOperation = 'lighter';
        blob(spr, sx, sy, R * it.sf * 2.2 * (0.8 + 0.4 * tw), 0.32 * tw * alpha);
        blob(spr, sx, sy, R * it.sf * (0.8 + 0.3 * tw), (0.55 + 0.4 * tw) * alpha);
        return;
      }
      if (it.type === 'ball') {
        const r = R * it.sf;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.26 * alpha;
        blob(S.sprites.warmBig, sx, sy, r * 4.2, 0.5 * alpha);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
        // 吊绳与金属帽
        ctx.strokeStyle = 'rgba(240,224,180,0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, sy - r * 1.08);
        ctx.lineTo(sx, sy - r * 1.75);
        ctx.stroke();
        ctx.fillStyle = 'rgba(226,190,120,0.95)';
        ctx.fillRect(sx - r * 0.2, sy - r * 1.2, r * 0.4, r * 0.24);
        // 亮面球体
        const grd = ctx.createRadialGradient(sx - r * 0.36, sy - r * 0.4, r * 0.06, sx, sy, r * 1.06);
        grd.addColorStop(0, 'rgba(255,255,255,0.96)');
        grd.addColorStop(0.2, 'rgba(' + it.rgb + ',1)');
        grd.addColorStop(0.76, 'rgba(' + it.rgb + ',1)');
        grd.addColorStop(1, 'rgba(18,10,10,0.6)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
        // 高光点
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.ellipse(sx - r * 0.36, sy - r * 0.38, r * 0.16, r * 0.24, -0.6, 0, TAU);
        ctx.fill();
        return;
      }
      if (it.type === 'star') {
        const r = R * it.sf * (0.85 + 0.15 * Math.sin(clock * 1.6 + it.ph));
        ctx.globalCompositeOperation = 'lighter';
        blob(S.sprites.warmBig, sx, sy, r * 5.2, 0.42 * alpha);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#FFD86E';
        ctx.strokeStyle = 'rgba(255,190,70,0.9)';
        ctx.lineWidth = Math.max(0.8, r * 0.1);
        starPath(ctx, sx, sy, r * 1.1, r * 0.46, 5, Math.sin(clock * 0.5 + it.ph) * 0.25 - 0.3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,251,230,0.9)';
        starPath(ctx, sx, sy, r * 0.42, r * 0.18, 5, Math.sin(clock * 0.5 + it.ph) * 0.25 - 0.3);
        ctx.fill();
        return;
      }
      if (it.type === 'flake') {
        const r = R * it.sf;
        ctx.globalCompositeOperation = 'lighter';
        blob(S.sprites.snow, sx, sy, r * 2.6, 0.5 * alpha);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
        snowflakePath(ctx, sx, sy, r, clock * 0.18 + it.ph, 'rgba(240,250,255,0.96)', Math.max(1, r * 0.16));
        ctx.globalAlpha = 1;
        return;
      }
      if (it.type === 'balloon') {
        const rx = R * it.sf, ry = rx * 1.2;
        const by = sy + Math.sin(clock * it.speed * 1.25 + it.ph) * R * 0.028;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
        // 气球绳
        ctx.strokeStyle = 'rgba(255,246,232,0.45)';
        ctx.lineWidth = Math.max(1, R * 0.008);
        ctx.beginPath();
        ctx.moveTo(sx, by + ry * 0.98);
        ctx.quadraticCurveTo(sx + rx * 0.28, by + ry * 1.55, sx - rx * 0.12, by + ry * 2.15);
        ctx.stroke();
        // 气球体
        const bg = ctx.createRadialGradient(sx - rx * 0.34, by - ry * 0.36, rx * 0.06, sx, by, ry * 1.12);
        bg.addColorStop(0, 'rgba(255,255,255,0.96)');
        bg.addColorStop(0.2, 'rgba(' + it.rgb + ',1)');
        bg.addColorStop(0.72, 'rgba(' + it.rgb + ',0.98)');
        bg.addColorStop(1, 'rgba(' + it.rgb + ',0.8)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(sx, by - ry);
        ctx.bezierCurveTo(sx + rx * 1.14, by - ry * 0.92, sx + rx * 1.1, by + ry * 0.72, sx, by + ry);
        ctx.bezierCurveTo(sx - rx * 1.1, by + ry * 0.72, sx - rx * 1.14, by - ry * 0.92, sx, by - ry);
        ctx.closePath();
        ctx.fill();
        // 打结
        ctx.fillStyle = 'rgba(' + it.rgb + ',0.95)';
        ctx.beginPath();
        ctx.moveTo(sx - rx * 0.16, by + ry * 0.98);
        ctx.lineTo(sx + rx * 0.16, by + ry * 0.98);
        ctx.lineTo(sx, by + ry * 1.32);
        ctx.closePath();
        ctx.fill();
        // 高光
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.ellipse(sx - rx * 0.36, by - ry * 0.36, rx * 0.15, ry * 0.22, -0.55, 0, TAU);
        ctx.fill();
        return;
      }
    }

    function drawFirTheme(theme, t, clock, intro, grow) {
      const g = S.geo, R = g.R, cx = g.cx;
      const data = styleData(buildFirData);
      const cfg = data.cfg;

      // 背后主题光晕
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp((S.V.halo || 0.18) * 2.0 * intro * (0.85 + 0.15 * Math.sin(clock * 0.7)) * (1 + 0.35 * flashGlobal(3.2)), 0, 1);
      const hs = Math.max(g.h, R * 2) * 2.06;
      ctx.drawImage(S.sprites.halo, cx - hs / 2, g.floorY - g.h * 0.5 - hs / 2, hs, hs);
      ctx.restore();

      drawStyledGround(cfg.groundRgb, intro, clock);

      // 树下柔影（把树压在地面上）
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.4 * intro;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.ellipse(cx, g.floorY + 2, R * 0.95, R * 0.16, 0, 0, TAU);
      ctx.fill();
      ctx.restore();

      const tapAge = S.pulse ? S.pulse.age : null;
      const jig = tapAge != null ? Math.sin(tapAge * 24) * Math.exp(-tapAge * 3.4) * R * 0.022 : 0;

      // 树体 + 装饰（自下而上裁切，随生长逐步露出）
      const clipTop = g.floorY - g.h * grow - 4;
      ctx.save();
      ctx.translate(jig, 0);
      ctx.beginPath();
      ctx.rect(cx - R * 2.8, clipTop, R * 5.6, g.floorY - clipTop + 14);
      ctx.clip();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      drawFirBody(cfg, grow);

      // 装饰：按屏幕深度由远到近排序
      const o = S._o;
      const arr = [];
      const reveal = clamp((t - 1.1) / 2.6, 0, 1);
      for (let i = 0; i < data.items.length; i++) {
        const it = data.items[i];
        let bob = 0;
        if (it.type === 'balloon') bob = Math.sin(clock * it.speed * 1.3 + it.ph) * R * 0.03;
        const rrPx = it.rr * R;
        project(Math.cos(it.theta) * rrPx, Math.sin(it.theta) * rrPx, coneY(it.yN) + bob, o);
        arr.push({ it: it, sx: o.sx, sy: o.sy, near: o.near, k: o.k });
      }
      arr.sort(function (a, b) { return a.near - b.near; });
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        const depthA = 0.58 + 0.42 * clamp(a.near * 1.35, 0, 1);
        drawFirItem(cfg, a.it, a.sx, a.sy, R, clock, reveal * depthA);
      }
      ctx.restore();

      // 树根礼物盒 / 雪堆
      const giftA = clamp((grow - 0.6) / 0.3, 0, 1);
      if (cfg.gift && giftA > 0.02) {
        drawFirGifts(cfg, giftA, cx, g.floorY, R, jig);
      } else if (theme === 'snow') {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.translate(jig, 0);
        ctx.globalAlpha = clamp(grow, 0, 1);
        blob(S.sprites.snow, cx, g.floorY + 1, R * 1.55, 0.95);
        blob(S.sprites.snow, cx - R * 0.56, g.floorY + 3, R * 0.95, 0.9);
        blob(S.sprites.snow, cx + R * 0.62, g.floorY + 3, R * 0.85, 0.85);
        ctx.restore();
      }

      // 树顶星
      const sy = g.topY + g.h * 0.005;
      const starA = clamp((t - 0.9) / 1.0, 0, 1);
      const ft = t - T0.flare;
      const flare = (ft > 0 ? Math.exp(-ft * 1.8) : 0) * 0.5 + 0.5;
      drawTopperStar(cx, sy, R * 0.26, starA * flare, cfg.star.rgb, cfg.star.solid, Math.sin(clock * 0.4) * 0.05);
      drawFlareRing(t, cx, sy, cfg.star.rgb);
    }

    /* ---------- C. 礼服珍珠风（通） ---------- */

    const ELEGANT_BODY = {
      tiers: 6, snow: 0,
      palette: { dark: '#08261f', mid: '#0f3d30', light: '#1a5945', light2: '#2a7a60', rim: '#061b16', vein: 'rgba(232,214,170,0.2)' },
      trunk: { dark: '#1a0f09', mid: '#472b19', light: '#6f4527', rim: '#120a06' }
    };

    function buildElegantData() {
      const rng = mulberry32((S.seed ^ 0xE1E6A0) >>> 0);
      const items = [];
      const nL = S.compact ? 26 : 42;
      for (let i = 0; i < nL; i++) {
        const p = i / (nL - 1);
        const yN = 0.08 + p * 0.88;
        const th = p * 7.6 * TAU + 0.3;
        items.push({
          type: 'light', yN: yN, theta: th, rr: Math.pow(yN, 0.95) * 1.03,
          sf: 0.058 * (0.75 + rng() * 0.45),
          key: rng() < 0.6 ? 'warm' : 'gold', ph: rng() * TAU, sp: 1.0 + rng() * 1.4
        });
      }
      const nB = S.compact ? 9 : 14;
      for (let i = 0; i < nB; i++) {
        const yN = 0.14 + rng() * 0.7;
        items.push({
          type: 'ball', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 0.96,
          sf: 0.064 * (0.78 + rng() * 0.42),
          rgb: rng() < 0.55 ? '255,224,160' : '250,238,215', ph: rng() * TAU
        });
      }
      const nS = S.compact ? 5 : 8;
      for (let i = 0; i < nS; i++) {
        const yN = 0.16 + rng() * 0.66;
        items.push({
          type: 'star', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 1.03,
          sf: 0.06 * (0.8 + rng() * 0.4), ph: rng() * TAU
        });
      }
      return items;
    }

    function drawBow(x, y, s, rot, fill, dark) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = fill;
      ctx.strokeStyle = dark;
      ctx.lineWidth = Math.max(0.8, s * 0.06);
      // 左右两个环
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-s * 0.6, -s * 0.9, -s * 1.45, -s * 0.55, -s * 1.25, 0);
      ctx.bezierCurveTo(-s * 1.1, s * 0.32, -s * 0.4, s * 0.16, 0, 0);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(s * 0.6, -s * 0.9, s * 1.45, -s * 0.55, s * 1.25, 0);
      ctx.bezierCurveTo(s * 1.1, s * 0.32, s * 0.4, s * 0.16, 0, 0);
      ctx.fill(); ctx.stroke();
      // 两条飘带
      ctx.beginPath();
      ctx.moveTo(-s * 0.16, s * 0.05);
      ctx.quadraticCurveTo(-s * 0.52, s * 0.85, -s * 0.74, s * 1.42);
      ctx.lineTo(-s * 0.44, s * 1.28);
      ctx.quadraticCurveTo(-s * 0.24, s * 0.68, s * 0.06, s * 0.14);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.12, s * 0.06);
      ctx.quadraticCurveTo(s * 0.42, s * 0.86, s * 0.58, s * 1.4);
      ctx.lineTo(s * 0.86, s * 1.24);
      ctx.quadraticCurveTo(s * 0.6, s * 0.66, s * 0.3, s * 0.12);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 中央结
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.27, s * 0.33, 0, 0, TAU);
      ctx.fillStyle = dark;
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.07, -s * 0.09, s * 0.1, s * 0.14, -0.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    /** 珍珠垂链：三段悬垂弧线，沿弧线排布带高光的珍珠 */
    function drawPearlSwag(yN, sag, count, R, g, clock) {
      const topY = g.topY + g.h * 0.04;
      const hc = g.hc;
      const yy = topY + hc * yN;
      const hw = R * Math.pow(yN, 0.93) * 0.96;
      const lean = (g.floorY - yy) * S._sway;
      const x0 = g.cx - hw + lean, x1 = g.cx + hw + lean;
      const cxp = g.cx + lean, cyp = yy + hc * sag;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      // 垂链细线
      ctx.strokeStyle = 'rgba(255,240,214,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, yy);
      ctx.quadraticCurveTo(cxp, cyp, x1, yy);
      ctx.stroke();
      // 珍珠
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const mt = 1 - t;
        const px = mt * mt * x0 + 2 * mt * t * cxp + t * t * x1;
        const py = mt * mt * yy + 2 * mt * t * cyp + t * t * yy;
        const pr = R * 0.026 * (0.72 + 0.42 * Math.sin(Math.PI * t)) * (0.95 + 0.05 * Math.sin(clock * 1.5 + i));
        // 柔光
        ctx.globalCompositeOperation = 'lighter';
        blob(S.sprites.warm, px, py, pr * 4.2, 0.34);
        // 珠体
        ctx.globalCompositeOperation = 'source-over';
        const pg = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.38, pr * 0.06, px, py, pr);
        pg.addColorStop(0, 'rgba(255,255,255,1)');
        pg.addColorStop(0.42, 'rgba(250,238,214,1)');
        pg.addColorStop(0.85, 'rgba(214,188,152,0.96)');
        pg.addColorStop(1, 'rgba(120,96,72,0.85)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawElegant(t, clock, intro, grow) {
      const g = S.geo, R = g.R, cx = g.cx;
      const items = styleData(buildElegantData);
      const topY = g.topY + g.h * 0.04;

      // 香槟暖光与地面
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp((S.V.halo || 0.18) * 2.1 * intro * (0.85 + 0.15 * Math.sin(clock * 0.6)) * (1 + 0.3 * flashGlobal(3.2)), 0, 1);
      const hs = Math.max(g.h, R * 2) * 2.05;
      ctx.drawImage(S.sprites.halo, cx - hs / 2, g.floorY - g.h * 0.5 - hs / 2, hs, hs);
      ctx.restore();
      drawStyledGround('246,214,160', intro, clock);

      const tapAge = S.pulse ? S.pulse.age : null;
      const jig = tapAge != null ? Math.sin(tapAge * 20) * Math.exp(-tapAge * 3.2) * R * 0.012 : 0;

      const clipTop = g.floorY - g.h * grow - 4;
      ctx.save();
      ctx.translate(jig, 0);
      ctx.beginPath();
      ctx.rect(cx - R * 2.8, clipTop, R * 5.6, g.floorY - clipTop + 14);
      ctx.clip();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      drawFirBody(ELEGANT_BODY, grow);

      // 香槟金缎带：两条沿树身斜下的柔和光带
      const ribA = clamp((grow - 0.35) / 0.4, 0, 1);
      if (ribA > 0.01) {
        ctx.save();
        ctx.globalAlpha = ribA;
        ctx.lineCap = 'round';
        const ribbon = function (yy, w) {
          const hw = R * Math.pow(yy, 0.93) * 0.9;
          const py = topY + g.hc * yy;
          const lean = (g.floorY - py) * S._sway;
          ctx.beginPath();
          ctx.moveTo(cx - hw + lean, py);
          ctx.bezierCurveTo(cx - hw * 0.3 + lean, py + R * 0.28, cx + hw * 0.3 + lean, py - R * 0.28, cx + hw + lean, py + R * 0.06);
          ctx.strokeStyle = 'rgba(214,170,140,0.9)';
          ctx.lineWidth = w;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,232,196,0.55)';
          ctx.lineWidth = Math.max(1, w * 0.3);
          ctx.stroke();
        };
        ribbon(0.44, R * 0.075);
        ribbon(0.68, R * 0.06);
        ctx.restore();
      }

      // 三段珍珠垂链
      const pearlA = clamp((t - 1.6) / 2.2, 0, 1);
      if (pearlA > 0.02) {
        ctx.save();
        ctx.globalAlpha = pearlA;
        drawPearlSwag(0.3, 0.11, S.compact ? 9 : 12, R, g, clock);
        drawPearlSwag(0.52, 0.14, S.compact ? 11 : 15, R, g, clock);
        drawPearlSwag(0.76, 0.12, S.compact ? 13 : 18, R, g, clock);
        ctx.restore();
      }

      // 金球 / 暖灯 / 金星（投影排序）
      const o = S._o;
      const arr = [];
      const reveal = clamp((t - 1.3) / 2.4, 0, 1);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const rrPx = it.rr * R;
        project(Math.cos(it.theta) * rrPx, Math.sin(it.theta) * rrPx, coneY(it.yN), o);
        arr.push({ it: it, sx: o.sx, sy: o.sy, near: o.near });
      }
      arr.sort(function (a, b) { return a.near - b.near; });
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        drawFirItem(null, a.it, a.sx, a.sy, R, clock, reveal * (0.6 + 0.4 * clamp(a.near * 1.35, 0, 1)));
      }
      ctx.restore();

      // 蝴蝶结（压在树体之上，跟随生长淡入）
      const bowA = clamp((grow - 0.72) / 0.26, 0, 1);
      if (bowA > 0.01) {
        ctx.save();
        ctx.translate(jig, 0);
        ctx.globalAlpha = bowA;
        const by = topY + g.hc * 0.82;
        const bx = cx + R * 0.72 + (g.floorY - by) * S._sway;
        drawBow(bx, by, R * 0.17, -0.15, '#d9a3a1', '#a56f70');
        const by2 = topY + g.hc * 0.24;
        const bx2 = cx - R * 0.3 + (g.floorY - by2) * S._sway;
        drawBow(bx2, by2, R * 0.115, 0.2, '#e9c489', '#b98f52');
        ctx.restore();
      }

      // 树顶金星
      const sy = g.topY + g.h * 0.005;
      const starA = clamp((t - 0.9) / 1.0, 0, 1);
      const ft = t - T0.flare;
      const flare = (ft > 0 ? Math.exp(-ft * 1.8) : 0) * 0.5 + 0.5;
      drawTopperStar(cx, sy, R * 0.25, starA * flare, '255,222,160', '#F2D28E', Math.sin(clock * 0.35) * 0.04);
      drawFlareRing(t, cx, sy, '255,222,160');
    }

    /* ---------- D. 粉彩童话树（冉） ---------- */

    const CUTE_BODY = {
      tiers: 6, snow: 0,
      palette: { dark: '#c9698c', mid: '#e88fae', light: '#f7b5cb', light2: '#ffd6e2', rim: '#ad5276', vein: 'rgba(255,255,255,0.46)' },
      trunk: { dark: '#7a4654', mid: '#b27381', light: '#dba3ab', rim: '#663844' }
    };

    function buildCuteData() {
      const rng = mulberry32((S.seed ^ 0xC0FE76) >>> 0);
      const items = [];
      const nL = S.compact ? 20 : 32;
      for (let i = 0; i < nL; i++) {
        const p = i / (nL - 1);
        const yN = 0.09 + p * 0.87;
        const th = p * 7.4 * TAU + 0.4;
        items.push({
          type: 'light', yN: yN, theta: th, rr: Math.pow(yN, 0.95) * 1.035,
          sf: 0.062 * (0.78 + rng() * 0.42),
          key: rng() < 0.5 ? 'warm' : 'accent', ph: rng() * TAU, sp: 1.2 + rng() * 1.6
        });
      }
      // 爱心
      const nH = S.compact ? 7 : 11;
      for (let i = 0; i < nH; i++) {
        const yN = 0.16 + rng() * 0.68;
        items.push({
          type: 'heart', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 0.98,
          sf: 0.075 * (0.8 + rng() * 0.4), rgb: rng() < 0.5 ? '255,120,150' : '255,168,190', ph: rng() * TAU
        });
      }
      // 棒棒糖
      const nC = S.compact ? 4 : 7;
      for (let i = 0; i < nC; i++) {
        const yN = 0.16 + rng() * 0.64;
        items.push({
          type: 'lolly', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 0.99,
          sf: 0.085 * (0.8 + rng() * 0.4), rgb: rng() < 0.5 ? '255,238,244' : '255,250,238', accentRgb: rng() < 0.5 ? '255,140,170' : '140,224,206', ph: rng() * TAU
        });
      }
      // 奶油星星
      const nS = S.compact ? 6 : 10;
      for (let i = 0; i < nS; i++) {
        const yN = 0.14 + rng() * 0.7;
        items.push({
          type: 'star', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 1.02,
          sf: 0.06 * (0.8 + rng() * 0.4), ph: rng() * TAU
        });
      }
      return items;
    }

    function drawCuteItem(it, sx, sy, R, clock, alpha) {
      if (it.type === 'light') {
        const tw = 0.55 + 0.45 * Math.sin(clock * it.sp + it.ph);
        ctx.globalCompositeOperation = 'lighter';
        const spr = S.sprites[it.key] || S.sprites.warm;
        blob(spr, sx, sy, R * it.sf * 2.0, 0.32 * tw * alpha);
        blob(spr, sx, sy, R * it.sf * (0.8 + 0.3 * tw), 0.6 * alpha);
        return;
      }
      ctx.globalCompositeOperation = 'source-over';
      if (it.type === 'heart') {
        const s = R * it.sf * (0.92 + 0.08 * Math.sin(clock * 2 + it.ph));
        ctx.globalAlpha = alpha;
        // 高光底
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.sin(clock * 0.8 + it.ph) * 0.14);
        heartPath(ctx, 0, 0, s);
        const grd = ctx.createRadialGradient(-s * 0.32, -s * 0.42, s * 0.05, 0, 0, s * 1.15);
        grd.addColorStop(0, 'rgba(255,235,240,0.98)');
        grd.addColorStop(0.35, 'rgba(' + it.rgb + ',1)');
        grd.addColorStop(1, 'rgba(' + it.rgb + ',0.88)');
        ctx.fillStyle = grd;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.72)';
        ctx.lineWidth = Math.max(1, s * 0.09);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.beginPath();
        ctx.ellipse(-s * 0.4, -s * 0.44, s * 0.17, s * 0.1, -0.6, 0, TAU);
        ctx.fill();
        ctx.restore();
        return;
      }
      if (it.type === 'lolly') {
        const r = R * it.sf * 0.9;
        ctx.globalAlpha = alpha;
        // 棒
        ctx.strokeStyle = 'rgba(255,248,234,0.92)';
        ctx.lineWidth = Math.max(1.2, r * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy + r * 0.9);
        ctx.lineTo(sx, sy + r * 2.15);
        ctx.stroke();
        // 糖盘
        const grd = ctx.createRadialGradient(sx - r * 0.3, sy - r * 0.32, r * 0.05, sx, sy, r);
        grd.addColorStop(0, 'rgba(255,255,255,0.95)');
        grd.addColorStop(0.5, 'rgba(' + it.rgb + ',1)');
        grd.addColorStop(1, 'rgba(' + it.rgb + ',0.92)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
        // 螺旋纹
        ctx.strokeStyle = 'rgba(' + it.accentRgb + ',0.9)';
        ctx.lineWidth = Math.max(1, r * 0.13);
        ctx.beginPath();
        for (let a = 0; a < 4.6; a += 0.2) {
          const rr = r * 0.86 * (a / 4.8);
          const px = sx + Math.cos(a + it.ph) * rr;
          const py = sy + Math.sin(a + it.ph) * rr;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath();
        ctx.ellipse(sx - r * 0.34, sy - r * 0.38, r * 0.17, r * 0.11, -0.55, 0, TAU);
        ctx.fill();
        return;
      }
      if (it.type === 'star') {
        const r = R * it.sf * (0.88 + 0.12 * Math.sin(clock * 1.6 + it.ph));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#FFEB9C';
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = Math.max(1, r * 0.14);
        starPath(ctx, sx, sy, r * 1.06, r * 0.48, 5, Math.sin(clock * 0.5 + it.ph) * 0.3 - 0.3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        starPath(ctx, sx, sy, r * 0.38, r * 0.17, 5, Math.sin(clock * 0.5 + it.ph) * 0.3 - 0.3);
        ctx.fill();
        return;
      }
    }

    function drawCute(t, clock, intro, grow) {
      const g = S.geo, R = g.R, cx = g.cx;
      const items = styleData(buildCuteData);
      const topY = g.topY + g.h * 0.04;

      // 粉彩柔光背景
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      blob(S.sprites.warmBig, cx, g.floorY - g.h * 0.48, g.h * 1.9, 0.2 * intro);
      blob(S.sprites.accentBig, cx, g.floorY - g.h * 0.46, g.h * 1.45, 0.2 * intro);
      ctx.restore();
      drawStyledGround('255,170,196', intro, clock);

      const tapAge = S.pulse ? S.pulse.age : null;
      const jig = tapAge != null ? Math.sin(tapAge * 22) * Math.exp(-tapAge * 3.0) * R * 0.02 : 0;

      const clipTop = g.floorY - g.h * grow - 4;
      ctx.save();
      ctx.translate(jig, 0);
      ctx.beginPath();
      ctx.rect(cx - R * 2.8, clipTop, R * 5.6, g.floorY - clipTop + 14);
      ctx.clip();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      drawFirBody(CUTE_BODY, grow);

      // 柔白波浪裙边高光：让粉树看起来像奶油一样软乎乎
      const o = S._o;
      const arr = [];
      const reveal = clamp((t - 1.2) / 2.4, 0, 1);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const rrPx = it.rr * R;
        project(Math.cos(it.theta) * rrPx, Math.sin(it.theta) * rrPx, coneY(it.yN), o);
        arr.push({ it: it, sx: o.sx, sy: o.sy, near: o.near });
      }
      arr.sort(function (a, b) { return a.near - b.near; });
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        drawCuteItem(a.it, a.sx, a.sy, R, clock, reveal * (0.68 + 0.32 * clamp(a.near * 1.35, 0, 1)));
      }
      ctx.restore();

      // 礼物盒
      const giftA = clamp((grow - 0.6) / 0.3, 0, 1);
      if (giftA > 0.02) {
        drawFirGifts({ gifts: [['#FF9FB8', '#FFF2F6'], ['#9BD9CC', '#FFF2F6'], ['#FFD778', '#FF9FB8']] }, giftA, cx, g.floorY, R, jig);
      }

      // 粉色蝴蝶结与顶星
      const bowA = clamp((grow - 0.72) / 0.26, 0, 1);
      if (bowA > 0.01) {
        ctx.save();
        ctx.translate(jig, 0);
        ctx.globalAlpha = bowA;
        const by = topY + g.hc * 0.84;
        const bx = cx - R * 0.66 + (g.floorY - by) * S._sway;
        drawBow(bx, by, R * 0.155, 0.14, '#ff8fab', '#d45f82');
        ctx.restore();
      }
      const sy = g.topY + g.h * 0.005;
      const starA = clamp((t - 0.9) / 1.0, 0, 1);
      const ft = t - T0.flare;
      const flare = (ft > 0 ? Math.exp(-ft * 1.8) : 0) * 0.5 + 0.5;
      // 粉彩圆角星（圆润可爱）
      drawTopperStar(cx, sy, R * 0.255, starA * flare, '255,206,150', '#FFE08A', Math.sin(clock * 0.4) * 0.05);
      // 星星下方小蝴蝶结
      if (bowA > 0.01) {
        ctx.save();
        ctx.globalAlpha = bowA;
        drawBow(cx + (g.floorY - (topY + R * 0.15)) * S._sway, topY + R * 0.12, R * 0.1, 0, '#ff8fab', '#d45f82');
        ctx.restore();
      }
      drawFlareRing(t, cx, sy, '255,214,170');
    }

    /* ---------- E. 深靛水晶树（豫） ---------- */

    function buildCrystalData() {
      const rng = mulberry32((S.seed ^ 0xC0DE57) >>> 0);
      const shards = [];
      const n = S.compact ? 7 : 12;
      for (let i = 0; i < n; i++) {
        shards.push({
          yN: 0.18 + rng() * 0.66, theta: rng() * TAU, rr: 1.16 + rng() * 0.28,
          sf: 0.05 + rng() * 0.045, ph: rng() * TAU, sp: 0.25 + rng() * 0.45, hue: rng()
        });
      }
      return { shards: shards };
    }

    function drawCrystal(t, clock, intro, grow) {
      const g = S.geo, W = S.W, H = S.H, R = g.R, cx = g.cx, floorY = g.floorY;
      const data = styleData(buildCrystalData);
      const accent = S.accentRgb;
      const topY = g.topY + g.h * 0.1;
      const baseY = g.coneBaseY;
      const o = S._o;

      // 深靛夜色背景
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#05061c');
      bg.addColorStop(0.55, '#0b0d2e');
      bg.addColorStop(1, '#030414');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      blob(S.sprites.accentBig, cx, g.floorY - g.h * 0.46, g.h * 2.0, 0.3 * intro);
      blob(S.sprites.warmBig, cx + R * 0.5, g.floorY - g.h * 0.55, g.h * 1.1, 0.12 * intro);
      // 细碎星尘
      const rng = mulberry32((S.seed ^ 0x51A7) >>> 0);
      for (let i = 0; i < 34; i++) {
        const px = rng() * W, py = rng() * H * 0.86;
        const tw = 0.2 + 0.4 * Math.pow(0.5 + 0.5 * Math.sin(clock * 1.3 + rng() * TAU), 2);
        blob(i % 4 === 0 ? S.sprites.warm : S.sprites.accent, px, py, 2 + rng() * 2.5, tw * intro);
      }
      ctx.restore();

      // 唯美冷蓝地面光环
      drawStyledGround('150,165,255', intro, clock);

      // —— 实时 3D 棱面：顶点围绕 Y 轴转动，用 project 做透视
      const L = 7, M = 8;
      const clipTop = g.floorY - g.h * grow - 4;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - R * 2.6, clipTop, R * 5.2, g.floorY - clipTop + 12);
      ctx.clip();
      ctx.globalCompositeOperation = 'source-over';

      const vx = [], vy = [], vz = [], vnear = [], vsx = [], vsy = [];
      for (let i = 0; i <= L; i++) {
        const yN = 0.08 + (i / L) * 0.9;
        const rr = R * Math.pow(yN, 1.04) * 1.02;
        const y = coneY(yN);
        for (let j = 0; j < M; j++) {
          const th = (j / M) * TAU + (i % 2) * (Math.PI / M);
          project(Math.cos(th) * rr, Math.sin(th) * rr, y, o);
          vx.push(o.sx); vy.push(o.sy); vnear.push(o.near);
        }
      }
      const idx = function (i, j) { return i * M + ((j % M) + M) % M; };
      const faces = [];
      for (let i = 0; i < L; i++) {
        for (let j = 0; j < M; j++) {
          // 每格拆成两个三角面，交替对角线形成菱面
          const a = idx(i, j), b = idx(i, j + 1), c = idx(i + 1, j), d = idx(i + 1, j + 1);
          if ((i + j) % 2 === 0) {
            faces.push({ p: [a, b, d], near: (vnear[a] + vnear[b] + vnear[d]) / 3, tone: ((i * 5 + j * 3) % 7) / 6 });
            faces.push({ p: [a, d, c], near: (vnear[a] + vnear[d] + vnear[c]) / 3, tone: ((i * 3 + j * 5 + 2) % 7) / 6 });
          } else {
            faces.push({ p: [a, b, c], near: (vnear[a] + vnear[b] + vnear[c]) / 3, tone: ((i * 5 + j * 3) % 7) / 6 });
            faces.push({ p: [b, d, c], near: (vnear[b] + vnear[d] + vnear[c]) / 3, tone: ((i * 3 + j * 5 + 2) % 7) / 6 });
          }
        }
      }
      faces.sort(function (p, q) { return p.near - q.near; });
      // 轮流混入 深靛→紫→亮蓝 三个色阶，随视角转动自然明暗变化
      const palDeep = [18, 22, 74], palMid = [58, 56, 170], palLite = [128, 142, 255], palHot = [206, 222, 255];
      for (let i = 0; i < faces.length; i++) {
        const fc = faces[i];
        const nearK = clamp(fc.near, 0, 1);
        const light = clamp(0.22 + nearK * 0.62 + fc.tone * 0.22, 0, 1);
        let r, gg, b;
        if (light < 0.5) {
          const k = light / 0.5;
          r = palDeep[0] + (palMid[0] - palDeep[0]) * k;
          gg = palDeep[1] + (palMid[1] - palDeep[1]) * k;
          b = palDeep[2] + (palMid[2] - palDeep[2]) * k;
        } else if (light < 0.82) {
          const k = (light - 0.5) / 0.32;
          r = palMid[0] + (palLite[0] - palMid[0]) * k;
          gg = palMid[1] + (palLite[1] - palMid[1]) * k;
          b = palMid[2] + (palLite[2] - palMid[2]) * k;
        } else {
          const k = (light - 0.82) / 0.18;
          r = palLite[0] + (palHot[0] - palLite[0]) * k;
          gg = palLite[1] + (palHot[1] - palLite[1]) * k;
          b = palLite[2] + (palHot[2] - palLite[2]) * k;
        }
        const A = fc.p[0], B = fc.p[1], C = fc.p[2];
        ctx.beginPath();
        ctx.moveTo(vx[A], vy[A]);
        ctx.lineTo(vx[B], vy[B]);
        ctx.lineTo(vx[C], vy[C]);
        ctx.closePath();
        ctx.fillStyle = 'rgba(' + (r | 0) + ',' + (gg | 0) + ',' + (b | 0) + ',0.94)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(180,196,255,0.28)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      // 棱线高光提亮
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < L; i += 2) {
        const yN = 0.08 + (i / L) * 0.9;
        const rr = R * Math.pow(yN, 1.04) * 1.025;
        const y = coneY(yN);
        ctx.beginPath();
        for (let j = 0; j <= M; j++) {
          const th = (j / M) * TAU + (i % 2) * (Math.PI / M);
          project(Math.cos(th) * rr, Math.sin(th) * rr, y, o);
          if (j === 0) ctx.moveTo(o.sx, o.sy);
          else ctx.lineTo(o.sx, o.sy);
        }
        ctx.strokeStyle = 'rgba(' + accent + ',0.42)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      // 棱面星闪
      for (let i = 0; i < 18; i++) {
        const r2 = mulberry32((S.seed ^ 0x7E57) + i * 977);
        const ii = Math.floor(r2() * L);
        const jj = Math.floor(r2() * M);
        const yN = 0.08 + ((ii + 0.5) / L) * 0.9;
        const rr = R * Math.pow(yN, 1.04) * 1.03;
        const y = coneY(yN);
        const th = (jj / M) * TAU;
        project(Math.cos(th) * rr, Math.sin(th) * rr, y, o);
        const tw = Math.pow(0.5 + 0.5 * Math.sin(clock * (1.6 + r2() * 1.8) + r2() * TAU), 5);
        if (tw < 0.02) continue;
        blob(S.sprites.warm, o.sx, o.sy, R * 0.14 * (0.6 + tw), 0.75 * tw);
        blob(S.sprites.accent, o.sx, o.sy, R * 0.08 * (0.6 + tw), 0.8 * tw);
      }
      ctx.restore();

      // —— 环绕悬浮水晶碎片
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < data.shards.length; i++) {
        const sh = data.shards[i];
        const th = sh.theta + clock * sh.sp * 0.35;
        const rr = sh.rr * R;
        const yOff = Math.sin(clock * (0.7 + sh.sp) + sh.ph) * R * 0.05;
        project(Math.cos(th) * rr, Math.sin(th) * rr, coneY(sh.yN) + yOff, o);
        const s = R * sh.sf;
        ctx.save();
        ctx.translate(o.sx, o.sy);
        ctx.rotate(clock * sh.sp + sh.ph);
        // 菱形碎片
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.4);
        ctx.lineTo(s * 0.75, 0);
        ctx.lineTo(0, s * 1.4);
        ctx.lineTo(-s * 0.75, 0);
        ctx.closePath();
        const sg = ctx.createLinearGradient(-s, -s, s, s);
        sg.addColorStop(0, 'rgba(206,218,255,0.95)');
        sg.addColorStop(0.5, 'rgba(' + accent + ',0.9)');
        sg.addColorStop(1, 'rgba(52,44,148,0.75)');
        ctx.fillStyle = sg;
        ctx.globalAlpha = grow > 0.08 ? 1 : 0;
        ctx.fill();
        ctx.strokeStyle = 'rgba(220,230,255,0.65)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        ctx.globalCompositeOperation = 'lighter';
        blob(S.sprites.accentBig, o.sx, o.sy, s * 5, 0.32);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();

      // 水晶底座（菱形晶柱）
      if (grow > 0.6) {
        const ga = clamp((grow - 0.6) / 0.3, 0, 1);
        ctx.save();
        ctx.globalAlpha = ga;
        ctx.globalCompositeOperation = 'source-over';
        const bw = R * 0.2, bh = g.trunkH;
        const bg2 = ctx.createLinearGradient(cx - bw, 0, cx + bw, 0);
        bg2.addColorStop(0, '#1a1c5c'); bg2.addColorStop(0.5, '#4a4ad0'); bg2.addColorStop(1, '#14164a');
        ctx.fillStyle = bg2;
        ctx.beginPath();
        ctx.moveTo(cx - bw * 0.6, baseY + 1);
        ctx.lineTo(cx - bw, floorY);
        ctx.lineTo(cx + bw, floorY);
        ctx.lineTo(cx + bw * 0.6, baseY + 1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(170,182,255,0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // 顶部菱形水晶星
      const starY = g.topY + g.h * 0.075;
      const starA = clamp((t - 0.7) / 1.0, 0, 1);
      const ft = t - T0.flare;
      const flare = ft > 0 ? Math.exp(-ft * 1.9) : 0;
      if (starA > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        blob(S.sprites.accentBig, cx, starY, R * (0.75 + 0.6 * flare), 0.55 * starA);
        blob(S.sprites.warmBig, cx, starY, R * 0.48, 0.42 * starA);
        ctx.globalAlpha = starA;
        // 四芒星 + 菱形
        const s = R * 0.2 * (1 + 0.12 * flare);
        ctx.fillStyle = 'rgba(215,225,255,0.96)';
        ctx.beginPath();
        ctx.moveTo(cx, starY - s * 1.7);
        ctx.lineTo(cx + s * 0.32, starY);
        ctx.lineTo(cx, starY + s * 1.7);
        ctx.lineTo(cx - s * 0.32, starY);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx - s * 1.5, starY);
        ctx.lineTo(cx, starY - s * 0.26);
        ctx.lineTo(cx + s * 1.5, starY);
        ctx.lineTo(cx, starY + s * 0.26);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      drawFlareRing(t, cx, starY, accent);
    }

    /* ---------- F. 红金灯笼树（辞） ---------- */

    const LANTERN_BODY = {
      tiers: 6, snow: 0,
      palette: { dark: '#08261b', mid: '#0f4229', light: '#1d5f38', light2: '#2f7f4b', rim: '#061a12', vein: 'rgba(255,214,140,0.22)' },
      trunk: { dark: '#1e1008', mid: '#4a2c16', light: '#724a28', rim: '#150b06' }
    };

    function buildLanternData() {
      const rng = mulberry32((S.seed ^ 0x1A57E8) >>> 0);
      const items = [];
      const nL = S.compact ? 24 : 38;
      for (let i = 0; i < nL; i++) {
        const p = i / (nL - 1);
        const yN = 0.07 + p * 0.88;
        const th = p * 7.8 * TAU + 0.35;
        items.push({
          type: 'light', yN: yN, theta: th, rr: Math.pow(yN, 0.95) * 1.035,
          sf: 0.065 * (0.75 + rng() * 0.45),
          key: rng() < 0.55 ? 'warm' : 'gold', ph: rng() * TAU, sp: 1.1 + rng() * 1.6
        });
      }
      // 红灯笼
      const nLan = S.compact ? 9 : 14;
      for (let i = 0; i < nLan; i++) {
        const f = (i + 0.25 + rng() * 0.5) / nLan;
        const yN = 0.14 + f * 0.74;
        items.push({
          type: 'lantern', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 1.0 + 0.02,
          sf: 0.105 + rng() * 0.045, ph: rng() * TAU, fudai: rng() < 0.35
        });
      }
      // 金球
      const nB = S.compact ? 6 : 9;
      for (let i = 0; i < nB; i++) {
        const yN = 0.14 + rng() * 0.7;
        items.push({
          type: 'ball', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 0.96,
          sf: 0.064 * (0.8 + rng() * 0.4),
          rgb: rng() < 0.6 ? '255,210,110' : '255,120,92', ph: rng() * TAU
        });
      }
      // 金雪花/金箔片
      const nF = S.compact ? 5 : 8;
      for (let i = 0; i < nF; i++) {
        const yN = 0.14 + rng() * 0.7;
        items.push({
          type: 'flake', yN: yN, theta: rng() * TAU, rr: Math.pow(yN, 0.95) * 1.01,
          sf: 0.06 * (0.8 + rng() * 0.4), ph: rng() * TAU
        });
      }
      return items;
    }

    /** 灯笼：红纱椭圆灯体 + 金盖金穗 + 暖光 + 隐约「福」字 */
    function drawLanternItem(it, sx, sy, R, clock, alpha) {
      const rx = R * it.sf * 0.95;
      const ry = rx * 1.06;
      const sway = Math.sin(clock * 1.2 + it.ph) * 0.05;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(sway);
      ctx.globalCompositeOperation = 'lighter';
      blob(S.sprites.warmBig, 0, 0, rx * 5.2, 0.34 * alpha);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha;
      // 挂绳
      ctx.strokeStyle = 'rgba(255,220,150,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -ry * 1.42); ctx.lineTo(0, -ry); ctx.stroke();
      // 灯体（红纱渐变）
      const lg = ctx.createRadialGradient(-rx * 0.32, -ry * 0.28, rx * 0.06, 0, 0, ry * 1.12);
      lg.addColorStop(0, '#ffd98a');
      lg.addColorStop(0.28, '#ff8a5c');
      lg.addColorStop(0.62, '#e04834');
      lg.addColorStop(1, '#8f1f1c');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      ctx.fill();
      // 灯骨
      ctx.strokeStyle = 'rgba(255,216,146,0.45)';
      ctx.lineWidth = Math.max(0.8, rx * 0.07);
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.abs(rx * (0.36 + 0.28 * Math.abs(k))) + 0.5, ry, 0, 0, TAU);
        ctx.stroke();
      }
      // 上下金盖
      ctx.fillStyle = '#e7b858';
      ctx.fillRect(-rx * 0.42, -ry * 1.08, rx * 0.84, ry * 0.22);
      ctx.fillRect(-rx * 0.42, ry * 0.86, rx * 0.84, ry * 0.22);
      ctx.beginPath();
      ctx.ellipse(0, -ry * 1.1, rx * 0.5, ry * 0.14, 0, 0, TAU);
      ctx.fill();
      // 流苏
      ctx.strokeStyle = '#ffd476';
      ctx.lineWidth = Math.max(1, rx * 0.11);
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(k * rx * 0.16, ry * 1.08);
        ctx.lineTo(k * rx * 0.2, ry * 1.62);
        ctx.stroke();
      }
      // 福字（仅部分灯笼，小号宋体）
      if (it.fudai) {
        ctx.fillStyle = 'rgba(255,236,180,0.92)';
        ctx.font = '600 ' + Math.max(7, rx * 0.95).toFixed(1) + 'px "Noto Serif SC", "Source Han Serif SC", "Songti SC", SimSun, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('福', 0, ry * 0.02);
      }
      // 高光
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,248,224,0.5)';
      ctx.beginPath();
      ctx.ellipse(-rx * 0.36, -ry * 0.34, rx * 0.2, ry * 0.32, -0.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawLantern(t, clock, intro, grow) {
      const g = S.geo, R = g.R, cx = g.cx;
      const items = styleData(buildLanternData);
      const topY = g.topY + g.h * 0.04;

      // 暖红氛围 + 地面暖光
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp((S.V.halo || 0.18) * 2.1 * intro * (0.85 + 0.15 * Math.sin(clock * 0.65)) * (1 + 0.35 * flashGlobal(3.2)), 0, 1);
      const hs = Math.max(g.h, R * 2) * 2.05;
      ctx.drawImage(S.sprites.halo, cx - hs / 2, g.floorY - g.h * 0.5 - hs / 2, hs, hs);
      blob(S.sprites.warmBig, cx, g.floorY - g.h * 0.42, g.h * 1.3, 0.18 * intro);
      ctx.restore();
      drawStyledGround('255,170,96', intro, clock);

      const tapAge = S.pulse ? S.pulse.age : null;
      const jig = tapAge != null ? Math.sin(tapAge * 22) * Math.exp(-tapAge * 3.3) * R * 0.02 : 0;

      const clipTop = g.floorY - g.h * grow - 4;
      ctx.save();
      ctx.translate(jig, 0);
      ctx.beginPath();
      ctx.rect(cx - R * 2.8, clipTop, R * 5.6, g.floorY - clipTop + 14);
      ctx.clip();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      drawFirBody(LANTERN_BODY, grow);

      const o = S._o;
      const arr = [];
      const reveal = clamp((t - 1.2) / 2.4, 0, 1);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const rrPx = it.rr * R;
        project(Math.cos(it.theta) * rrPx, Math.sin(it.theta) * rrPx, coneY(it.yN), o);
        arr.push({ it: it, sx: o.sx, sy: o.sy, near: o.near });
      }
      arr.sort(function (a, b) { return a.near - b.near; });
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        const depthA = reveal * (0.62 + 0.38 * clamp(a.near * 1.35, 0, 1));
        if (a.it.type === 'lantern') {
          drawLanternItem(a.it, a.sx, a.sy, R, clock, depthA);
        } else if (a.it.type === 'flake') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = depthA;
          snowflakePath(ctx, a.sx, a.sy, R * a.it.sf, clock * 0.2 + a.it.ph, 'rgba(255,222,152,0.95)', Math.max(1, R * a.it.sf * 0.16));
          ctx.globalAlpha = 1;
        } else {
          drawFirItem(null, a.it, a.sx, a.sy, R, clock, depthA);
        }
      }
      ctx.restore();

      // 树根礼物盒
      const giftA = clamp((grow - 0.6) / 0.3, 0, 1);
      if (giftA > 0.02) {
        drawFirGifts({ gifts: [['#C43B32', '#FFD36E'], ['#1E6B43', '#FFD36E'], ['#DDA53C', '#FFF2CC']] }, giftA, cx, g.floorY, R, jig);
      }

      // 顶部金星 + 小红灯笼
      const sy = g.topY + g.h * 0.005;
      const starA = clamp((t - 0.9) / 1.0, 0, 1);
      const ft = t - T0.flare;
      const flare = (ft > 0 ? Math.exp(-ft * 1.8) : 0) * 0.5 + 0.5;
      drawTopperStar(cx, sy, R * 0.25, starA * flare, '255,214,120', '#FFD76E', Math.sin(clock * 0.4) * 0.05);
      drawFlareRing(t, cx, sy, '255,190,110');
    }

    /* ---------- 点击特效：按造型预生成粒子 ---------- */

    function buildTapFx(p) {
      const g = S.geo, R = g.R;
      const rng = mulberry32((p.seed ^ 0x7A9E57) >>> 0);
      const style = p.style, theme = p.theme || '';

      if (style === 'cyber') {
        const pixels = [];
        const n = S.compact ? 26 : 42;
        for (let i = 0; i < n; i++) {
          pixels.push({
            ang: rng() * TAU, sp: R * (0.3 + rng() * 0.72), size: 2 + rng() * 4.6,
            delay: rng() * 0.16, life: 0.55 + rng() * 0.55,
            magenta: rng() < 0.36, rot: rng() * TAU, spin: (rng() - 0.5) * 7
          });
        }
        return { pixels: pixels };
      }

      if (style === 'evergreen') {
        const flakes = [];
        const n = S.compact ? 36 : 54;
        for (let i = 0; i < n; i++) {
          const a = rng() * TAU;
          const rr = Math.sqrt(rng()) * R * 0.88;
          flakes.push({
            x0: clamp(p.x + Math.cos(a) * rr * 0.85, g.cx - R * 1.02, g.cx + R * 1.02),
            y0: clamp(p.y + Math.sin(a) * rr * 0.55, g.topY + g.h * 0.06, g.coneBaseY - R * 0.06),
            delay: rng() * 0.32, vx: (rng() - 0.5) * 0.3 * R, vy: (0.32 + rng() * 0.55) * R,
            gr: (0.32 + rng() * 0.4) * R, amp: R * (0.05 + rng() * 0.08), sw: 1.5 + rng() * 2.2,
            ph: rng() * TAU, size: 2.2 + rng() * 3.4, life: 1.5 + rng() * 1.0,
            flake: rng() < 0.48, rot: rng() * TAU, spin: (rng() - 0.5) * 2.6
          });
        }
        const bits = [];
        const nBits = theme === 'gold' ? (S.compact ? 22 : 34) : theme === 'balloon' ? (S.compact ? 14 : 20) : 0;
        for (let i = 0; i < nBits; i++) {
          const a = rng() * TAU;
          const rr = Math.sqrt(rng()) * R * 0.85;
          bits.push({
            x0: clamp(p.x + Math.cos(a) * rr * 0.85, g.cx - R * 1.0, g.cx + R * 1.0),
            y0: clamp(p.y + Math.sin(a) * rr * 0.6, g.topY + g.h * 0.06, g.coneBaseY),
            delay: rng() * 0.3, vx: (rng() - 0.5) * 0.55 * R, vy: (0.25 + rng() * 0.4) * R,
            gr: (0.25 + rng() * 0.32) * R, ph: rng() * TAU, sw: 2 + rng() * 2.4,
            size: 2.8 + rng() * 3.4, life: 1.4 + rng() * 1.1,
            rot: rng() * TAU, spin: (rng() - 0.5) * 5,
            kind: theme === 'gold' ? (rng() < 0.5 ? 'star' : 'coin') : 'confetti',
            rgb: theme === 'gold' ? (rng() < 0.5 ? '255,214,110' : '255,238,180')
              : ['255,138,160', '255,214,110', '124,214,190', '124,200,255', '198,168,255'][Math.floor(rng() * 5)]
          });
        }
        return { flakes: flakes, bits: bits, theme: theme };
      }

      if (style === 'elegant') {
        const pearls = [];
        const n = S.compact ? 18 : 28;
        for (let i = 0; i < n; i++) {
          pearls.push({
            ang: (i / n) * TAU + rng() * 0.4, sp: R * (0.32 + rng() * 0.62),
            size: 1.8 + rng() * 3.2, delay: rng() * 0.14, life: 0.8 + rng() * 0.55
          });
        }
        const dust = [];
        for (let i = 0; i < 26; i++) {
          dust.push({
            ox: (rng() - 0.5) * R * 1.6, oy: (rng() - 0.5) * g.h * 0.7,
            size: 1.6 + rng() * 2.8, delay: rng() * 0.5, life: 0.8 + rng() * 0.7, ph: rng() * TAU
          });
        }
        return { pearls: pearls, dust: dust };
      }

      if (style === 'cute') {
        const hearts = [];
        const nH = S.compact ? 12 : 18;
        for (let i = 0; i < nH; i++) {
          const ang = -Math.PI * 0.5 + (rng() - 0.5) * Math.PI * 1.5;
          hearts.push({
            ang: ang, sp: R * (0.4 + rng() * 0.85), size: 4 + rng() * 4.6,
            delay: rng() * 0.2, life: 1.0 + rng() * 0.7,
            rot: (rng() - 0.5) * 0.8, spin: (rng() - 0.5) * 1.6,
            rgb: ['255,120,150', '255,166,192', '255,210,140'][Math.floor(rng() * 3)]
          });
        }
        const stars = [];
        for (let i = 0; i < 9; i++) {
          stars.push({
            ang: rng() * TAU, sp: R * (0.3 + rng() * 0.7), size: 2.6 + rng() * 3.0,
            delay: rng() * 0.2, life: 0.8 + rng() * 0.5, rot: rng() * TAU
          });
        }
        const confetti = [];
        for (let i = 0; i < 20; i++) {
          confetti.push({
            x0: clamp(p.x + (rng() - 0.5) * R * 1.7, g.cx - R * 1.05, g.cx + R * 1.05),
            y0: clamp(p.y + (rng() - 0.5) * g.h * 0.3, g.topY + g.h * 0.05, g.coneBaseY),
            delay: rng() * 0.4, vx: (rng() - 0.5) * 0.36 * R, vy: (0.18 + rng() * 0.3) * R,
            gr: (0.22 + rng() * 0.25) * R, ph: rng() * TAU, sw: 2 + rng() * 2.4,
            size: 2.6 + rng() * 3.0, life: 1.2 + rng() * 0.9, rot: rng() * TAU, spin: (rng() - 0.5) * 5,
            rgb: ['255,143,171', '255,214,150', '155,217,204', '255,245,230', '255,178,206'][Math.floor(rng() * 5)]
          });
        }
        return { hearts: hearts, stars: stars, confetti: confetti };
      }

      if (style === 'crystal') {
        const shards = [];
        const n = S.compact ? 12 : 18;
        for (let i = 0; i < n; i++) {
          shards.push({
            ang: (i / n) * TAU + rng() * 0.4, sp: R * (0.55 + rng() * 0.95),
            size: 3.4 + rng() * 6.0, delay: rng() * 0.1, life: 0.65 + rng() * 0.55,
            rot: rng() * TAU, spin: (rng() - 0.5) * 9, tone: rng()
          });
        }
        const glints = [];
        for (let i = 0; i < 16; i++) {
          glints.push({
            ang: rng() * TAU, dist: R * (0.3 + rng() * 0.75), size: 2 + rng() * 3.2,
            delay: rng() * 0.25, life: 0.5 + rng() * 0.45
          });
        }
        return { shards: shards, glints: glints };
      }

      if (style === 'lantern') {
        const bursts = [];
        const centers = [
          { ox: 0, oy: 0, delay: 0, rgb: '255,214,120' },
          { ox: -R * 0.6, oy: -R * 0.42, delay: 0.18, rgb: '255,120,86' },
          { ox: R * 0.62, oy: -R * 0.18, delay: 0.34, rgb: '255,232,180' }
        ];
        for (let b = 0; b < centers.length; b++) {
          const c = centers[b];
          const sparks = [];
          const m = S.compact ? 14 : 20;
          for (let i = 0; i < m; i++) {
            sparks.push({
              ang: (i / m) * TAU + rng() * 0.35, sp: R * (0.45 + rng() * 0.75),
              size: 1.6 + rng() * 2.4, curvy: (rng() - 0.5) * 0.35
            });
          }
          bursts.push({
            bx: clamp(p.x + c.ox, g.cx - R * 1.1, g.cx + R * 1.1),
            by: clamp(p.y + c.oy, g.topY + g.h * 0.05, g.coneBaseY),
            delay: c.delay, rgb: c.rgb, sparks: sparks
          });
        }
        const bits = [];
        for (let i = 0; i < 24; i++) {
          const a = rng() * TAU;
          const rr = Math.sqrt(rng()) * R * 0.9;
          bits.push({
            x0: clamp(p.x + Math.cos(a) * rr * 0.9, g.cx - R * 1.05, g.cx + R * 1.05),
            y0: clamp(p.y + Math.sin(a) * rr * 0.55, g.topY + g.h * 0.05, g.coneBaseY),
            delay: rng() * 0.35, vx: (rng() - 0.5) * 0.4 * R, vy: (0.22 + rng() * 0.36) * R,
            gr: (0.22 + rng() * 0.28) * R, ph: rng() * TAU, sw: 2 + rng() * 2.6,
            size: 2.6 + rng() * 3.2, life: 1.3 + rng() * 1.1, rot: rng() * TAU, spin: (rng() - 0.5) * 5,
            rgb: rng() < 0.5 ? '255,206,110' : '255,116,86',
            coin: rng() < 0.35
          });
        }
        return { bursts: bursts, bits: bits };
      }
      return {};
    }

    function drawTapCyber(p) {
      const g = S.geo, R = g.R, age = p.age, fx = p.fx;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fl = Math.exp(-age * 7);
      blob(S.sprites.accentBig, p.x, p.y, R * (0.7 + (1 - Math.exp(-age * 9)) * 0.9), 0.46 * fl);
      blob(S.sprites.warmBig, p.x, p.y, R * 0.5, 0.32 * fl);
      // 三层方框光环
      for (let i = 0; i < 3; i++) {
        const q = (age - i * 0.06) / 0.95;
        if (q <= 0 || q >= 1) continue;
        const s = easeOutCubic(q) * R * (1.35 + i * 0.42);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.PI / 4 + q * (i % 2 ? -0.7 : 0.7));
        ctx.globalAlpha = (1 - q) * (1 - q) * (0.82 - i * 0.2);
        ctx.strokeStyle = 'rgba(' + (i === 1 ? '255,95,210' : S.accentRgb) + ',1)';
        ctx.lineWidth = 1.6 * (1 - q * 0.5);
        ctx.strokeRect(-s, -s, s * 2, s * 2);
        ctx.restore();
      }
      // 像素碎块
      for (let i = 0; i < fx.pixels.length; i++) {
        const px = fx.pixels[i];
        const a = age - px.delay;
        if (a <= 0 || a >= px.life) continue;
        const q = a / px.life;
        const d = easeOutCubic(q) * px.sp;
        const bx = p.x + Math.cos(px.ang) * d;
        const by = p.y + Math.sin(px.ang) * d;
        const alpha = (1 - q) * (1 - q);
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(px.rot + a * px.spin);
        ctx.globalAlpha = alpha * 0.95;
        ctx.fillStyle = 'rgba(' + (px.magenta ? '255,95,210' : S.accentRgb) + ',1)';
        const s = px.size * (1 - q * 0.35);
        ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
        ctx.restore();
      }
      // 树身扫描带
      const sw = age / 0.5;
      if (sw < 1) {
        const yy = g.topY + (g.coneBaseY - g.topY) * sw;
        const sg = ctx.createLinearGradient(0, yy - R * 0.12, 0, yy + R * 0.12);
        sg.addColorStop(0, 'rgba(' + S.accentRgb + ',0)');
        sg.addColorStop(0.5, 'rgba(' + S.accentRgb + ',0.5)');
        sg.addColorStop(1, 'rgba(' + S.accentRgb + ',0)');
        ctx.globalAlpha = 1 - sw * 0.5;
        ctx.fillStyle = sg;
        ctx.fillRect(g.cx - R * 1.1, yy - R * 0.12, R * 2.2, R * 0.24);
      }
      // 故障横条
      if (age < 0.3) {
        const rng = mulberry32((p.seed ^ 0x9E37) >>> 0);
        ctx.globalAlpha = 0.55 * (1 - age / 0.3);
        for (let i = 0; i < 5; i++) {
          const yy = g.topY + rng() * (g.coneBaseY - g.topY);
          const w = R * (0.3 + rng() * 1.1);
          ctx.fillStyle = 'rgba(' + (i % 2 ? '255,95,210' : S.accentRgb) + ',1)';
          ctx.fillRect(g.cx - w * 0.5 + (rng() - 0.5) * R * 0.6, yy, w, 2);
        }
      }
      ctx.restore();
    }

    function drawTapFir(p) {
      const g = S.geo, R = g.R, age = p.age, fx = p.fx, theme = fx.theme || p.theme;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fl = Math.exp(-age * 5.5);
      const tint = theme === 'snow' ? '226,244,255' : theme === 'gold' ? '255,224,150' : S.accentRgb;
      blob(S.sprites.snow, p.x, p.y, R * (0.6 + 0.55 * (1 - Math.exp(-age * 8))), 0.5 * fl);
      blob(S.sprites.accentBig, p.x, p.y, R * 0.85 * (0.6 + 0.5 * (1 - Math.exp(-age * 8))), 0.26 * fl);
      ctx.restore();

      // 从树冠簌簌落下的雪花
      for (let i = 0; i < fx.flakes.length; i++) {
        const f = fx.flakes[i];
        const a = age - f.delay;
        if (a <= 0 || a >= f.life) continue;
        const q = a / f.life;
        const fade = Math.pow(1 - q, 0.8);
        const x = f.x0 + f.vx * a + Math.sin(a * f.sw + f.ph) * f.amp * (0.4 + q);
        const y = f.y0 + f.vy * a + 0.5 * f.gr * a * a;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        if (f.flake) {
          snowflakePath(ctx, x, y, f.size * 1.35, f.rot + a * f.spin, 'rgba(246,252,255,' + (0.92 * fade).toFixed(3) + ')', Math.max(0.8, f.size * 0.23));
        } else {
          ctx.globalAlpha = 0.85 * fade;
          ctx.fillStyle = 'rgba(246,252,255,0.96)';
          ctx.beginPath();
          ctx.arc(x, y, f.size * 0.7, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }

      // 主题掉落物：金字/金币（gold）或彩色纸屑（balloon）
      for (let i = 0; i < fx.bits.length; i++) {
        const b = fx.bits[i];
        const a = age - b.delay;
        if (a <= 0 || a >= b.life) continue;
        const q = a / b.life;
        const fade = Math.pow(1 - q, 0.75);
        const x = b.x0 + b.vx * a + Math.sin(a * b.sw + b.ph) * R * 0.07;
        const y = b.y0 + b.vy * a + 0.5 * b.gr * a * a;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(b.rot + a * b.spin);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = fade;
        if (b.kind === 'star') {
          ctx.fillStyle = 'rgba(' + b.rgb + ',1)';
          ctx.strokeStyle = 'rgba(255,246,214,0.9)';
          ctx.lineWidth = 0.8;
          starPath(ctx, 0, 0, b.size * 1.15, b.size * 0.48, 5, 0);
          ctx.fill(); ctx.stroke();
        } else if (b.kind === 'coin') {
          ctx.fillStyle = 'rgba(' + b.rgb + ',1)';
          ctx.beginPath(); ctx.arc(0, 0, b.size, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(255,246,214,0.85)';
          ctx.lineWidth = Math.max(1, b.size * 0.2);
          ctx.beginPath(); ctx.arc(0, 0, b.size * 0.62, 0, TAU); ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(' + b.rgb + ',0.95)';
          ctx.fillRect(-b.size, -b.size * 0.3, b.size * 2, b.size * 0.6);
        }
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    function drawTapElegant(p) {
      const g = S.geo, R = g.R, age = p.age, fx = p.fx;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fl = Math.exp(-age * 5.5);
      blob(S.sprites.warmBig, p.x, p.y, R * (0.72 + 0.5 * (1 - Math.exp(-age * 8))), 0.5 * fl);
      blob(S.sprites.accentBig, p.x, p.y, R * 0.6, 0.26 * fl);
      for (let i = 0; i < 2; i++) {
        const q = (age - i * 0.1) / 1.1;
        if (q <= 0 || q >= 1) continue;
        ctx.globalAlpha = (1 - q) * (1 - q) * (0.62 - i * 0.24);
        ctx.strokeStyle = 'rgba(255,224,168,1)';
        ctx.lineWidth = (1.7 - i * 0.5) * (1 - q * 0.5);
        ctx.beginPath();
        ctx.arc(p.x, p.y, easeOutCubic(q) * R * (1.5 + i * 0.5), 0, TAU);
        ctx.stroke();
      }
      // 金粉微光
      for (let i = 0; i < fx.dust.length; i++) {
        const d = fx.dust[i];
        const q = (age - d.delay) / d.life;
        if (q <= 0 || q >= 1) continue;
        const a = Math.sin(Math.PI * q) * 0.85;
        const bx = p.x + d.ox;
        const by = p.y + d.oy - q * R * 0.16;
        blob(i % 3 === 0 ? S.sprites.accent : S.sprites.warm, bx, by, d.size * 2.4, a);
      }
      ctx.restore();
      // 珍珠四散
      for (let i = 0; i < fx.pearls.length; i++) {
        const pr = fx.pearls[i];
        const a = age - pr.delay;
        if (a <= 0 || a >= pr.life) continue;
        const q = a / pr.life;
        const d = easeOutCubic(q) * pr.sp;
        const bx = p.x + Math.cos(pr.ang) * d;
        const by = p.y + Math.sin(pr.ang) * d * 0.86 - R * 0.08 * q;
        const r = pr.size * (1 - q * 0.35);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        blob(S.sprites.warm, bx, by, r * 4, 0.35 * (1 - q));
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.pow(1 - q, 0.7);
        const pg = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.38, r * 0.05, bx, by, r);
        pg.addColorStop(0, 'rgba(255,255,255,1)');
        pg.addColorStop(0.45, 'rgba(250,238,214,1)');
        pg.addColorStop(1, 'rgba(168,142,106,0.9)');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    function drawTapCute(p) {
      const g = S.geo, R = g.R, age = p.age, fx = p.fx;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fl = Math.exp(-age * 5.5);
      blob(S.sprites.warmBig, p.x, p.y, R * (0.7 + 0.5 * (1 - Math.exp(-age * 8))), 0.42 * fl);
      blob(S.sprites.accentBig, p.x, p.y, R * 0.8, 0.34 * fl);
      // 星屑
      for (let i = 0; i < fx.stars.length; i++) {
        const st = fx.stars[i];
        const a = age - st.delay;
        if (a <= 0 || a >= st.life) continue;
        const q = a / st.life;
        const d = easeOutCubic(q) * st.sp;
        const bx = p.x + Math.cos(st.ang) * d;
        const by = p.y + Math.sin(st.ang) * d;
        const alpha = (1 - q) * (1 - q);
        ctx.globalAlpha = alpha * 0.95;
        ctx.fillStyle = '#FFEA9A';
        starPath(ctx, bx, by, st.size * 1.3 * (1 - q * 0.3), st.size * 0.58 * (1 - q * 0.3), 5, st.rot + q * 1.2);
        ctx.fill();
      }
      ctx.restore();
      // 爱心
      for (let i = 0; i < fx.hearts.length; i++) {
        const h = fx.hearts[i];
        const a = age - h.delay;
        if (a <= 0 || a >= h.life) continue;
        const q = a / h.life;
        const d = easeOutCubic(q) * h.sp;
        const bx = p.x + Math.cos(h.ang) * d;
        const by = p.y + Math.sin(h.ang) * d - R * 0.22 * q;
        const sc = Math.min(1, q * 3.2) * (0.75 + 0.25 * Math.sin(q * Math.PI));
        const s = h.size * sc;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(h.rot + a * h.spin);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.pow(1 - q, 0.7);
        heartPath(ctx, 0, 0, s);
        const hg = ctx.createRadialGradient(-s * 0.3, -s * 0.4, s * 0.05, 0, 0, s * 1.1);
        hg.addColorStop(0, 'rgba(255,244,248,1)');
        hg.addColorStop(0.4, 'rgba(' + h.rgb + ',1)');
        hg.addColorStop(1, 'rgba(' + h.rgb + ',0.9)');
        ctx.fillStyle = hg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = Math.max(0.8, s * 0.12);
        ctx.stroke();
        ctx.restore();
      }
      // 彩纸
      for (let i = 0; i < fx.confetti.length; i++) {
        const c = fx.confetti[i];
        const a = age - c.delay;
        if (a <= 0 || a >= c.life) continue;
        const q = a / c.life;
        const fade = Math.pow(1 - q, 0.75);
        const x = c.x0 + c.vx * a + Math.sin(a * c.sw + c.ph) * R * 0.08;
        const y = c.y0 + c.vy * a + 0.5 * c.gr * a * a;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(c.rot + a * c.spin);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = fade;
        ctx.fillStyle = 'rgba(' + c.rgb + ',0.95)';
        ctx.fillRect(-c.size, -c.size * 0.32, c.size * 2, c.size * 0.64);
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    function drawTapCrystal(p) {
      const g = S.geo, R = g.R, age = p.age, fx = p.fx;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fl = Math.exp(-age * 7);
      blob(S.sprites.accentBig, p.x, p.y, R * (0.75 + 0.6 * (1 - Math.exp(-age * 9))), 0.52 * fl);
      blob(S.sprites.warmBig, p.x, p.y, R * 0.45, 0.4 * fl);
      // 菱形光环
      for (let i = 0; i < 3; i++) {
        const q = (age - i * 0.07) / 0.9;
        if (q <= 0 || q >= 1) continue;
        const s = easeOutCubic(q) * R * (1.25 + i * 0.36);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.PI / 4 + q * (i % 2 ? 0.5 : -0.5));
        ctx.globalAlpha = (1 - q) * (1 - q) * (0.76 - i * 0.2);
        ctx.strokeStyle = 'rgba(' + (i === 1 ? '214,224,255' : S.accentRgb) + ',1)';
        ctx.lineWidth = 1.5 * (1 - q * 0.5);
        ctx.strokeRect(-s, -s, s * 2, s * 2);
        ctx.restore();
      }
      ctx.restore();
      // 水晶碎片
      for (let i = 0; i < fx.shards.length; i++) {
        const sh = fx.shards[i];
        const a = age - sh.delay;
        if (a <= 0 || a >= sh.life) continue;
        const q = a / sh.life;
        const d = easeOutCubic(q) * sh.sp;
        const bx = p.x + Math.cos(sh.ang) * d;
        const by = p.y + Math.sin(sh.ang) * d + q * q * R * 0.08;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(sh.rot + a * sh.spin);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.pow(1 - q, 0.75);
        const s = sh.size * (1 - q * 0.3);
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.55, s * 0.5);
        ctx.lineTo(-s * 0.55, s * 0.5);
        ctx.closePath();
        ctx.fillStyle = sh.tone < 0.5 ? 'rgba(' + S.accentRgb + ',0.92)' : 'rgba(214,224,255,0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(240,244,255,0.7)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }
      // 星闪
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < fx.glints.length; i++) {
        const gl = fx.glints[i];
        const q = (age - gl.delay) / gl.life;
        if (q <= 0 || q >= 1) continue;
        const a = Math.sin(Math.PI * q);
        const bx = p.x + Math.cos(gl.ang) * gl.dist;
        const by = p.y + Math.sin(gl.ang) * gl.dist * 0.9;
        blob(i % 2 ? S.sprites.accent : S.sprites.warm, bx, by, gl.size * 2.6, a * 0.9);
      }
      ctx.restore();
    }

    function drawTapLantern(p) {
      const g = S.geo, R = g.R, age = p.age, fx = p.fx;
      for (let b = 0; b < fx.bursts.length; b++) {
        const bu = fx.bursts[b];
        const a = age - bu.delay;
        if (a <= 0) continue;
        const q = a / 1.05;
        if (q < 1) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          // 爆点余光
          const fl = Math.exp(-a * 6.5);
          blob(S.sprites.warmBig, bu.bx, bu.by, R * (0.55 + 0.5 * (1 - Math.exp(-a * 10))), 0.5 * fl);
          const fade = Math.pow(1 - q, 1.4);
          for (let i = 0; i < bu.sparks.length; i++) {
            const sp = bu.sparks[i];
            const d = easeOutCubic(q) * sp.sp;
            const ang = sp.ang + sp.curvy * q;
            const bx = bu.bx + Math.cos(ang) * d;
            const by = bu.by + Math.sin(ang) * d + q * q * R * 0.16;
            const tx = bu.bx + Math.cos(ang) * d * 0.55;
            const ty = bu.by + Math.sin(ang) * d * 0.55 + q * q * R * 0.03;
            ctx.globalAlpha = fade * 0.85;
            ctx.strokeStyle = 'rgba(' + bu.rgb + ',1)';
            ctx.lineWidth = Math.max(1, sp.size * 0.7);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(bx, by);
            ctx.stroke();
            ctx.globalAlpha = fade;
            ctx.fillStyle = 'rgba(255,244,214,0.95)';
            ctx.beginPath();
            ctx.arc(bx, by, sp.size * (1 - q * 0.4), 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      // 落下的金红纸屑 / 金箔
      for (let i = 0; i < fx.bits.length; i++) {
        const b = fx.bits[i];
        const a = age - b.delay;
        if (a <= 0 || a >= b.life) continue;
        const q = a / b.life;
        const fade = Math.pow(1 - q, 0.75);
        const x = b.x0 + b.vx * a + Math.sin(a * b.sw + b.ph) * R * 0.08;
        const y = b.y0 + b.vy * a + 0.5 * b.gr * a * a;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(b.rot + a * b.spin);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = fade;
        if (b.coin) {
          ctx.fillStyle = 'rgba(' + b.rgb + ',1)';
          ctx.beginPath(); ctx.arc(0, 0, b.size, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(255,246,214,0.85)';
          ctx.lineWidth = Math.max(1, b.size * 0.2);
          ctx.beginPath(); ctx.arc(0, 0, b.size * 0.62, 0, TAU); ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(' + b.rgb + ',0.95)';
          ctx.fillRect(-b.size, -b.size * 0.3, b.size * 2, b.size * 0.6);
        }
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    function drawStyledTap(p) {
      if (!p || !p.fx) return;
      if (p.style === 'cyber') drawTapCyber(p);
      else if (p.style === 'evergreen') drawTapFir(p);
      else if (p.style === 'elegant') drawTapElegant(p);
      else if (p.style === 'cute') drawTapCute(p);
      else if (p.style === 'crystal') drawTapCrystal(p);
      else if (p.style === 'lantern') drawTapLantern(p);
    }

    /** 独立造型的统一主渲染：造型树 → 点击特效 → 雪堆 → 飘雪 */
    function renderStyled(t, clock, intro, snowEase) {
      const grow = easeOutCubic(clamp((t - 0.45) / 9.1, 0, 1));
      const style = S.style;
      const theme = S.theme;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      if (style === 'cyber') drawCyber(t, clock, intro, grow);
      else if (style === 'evergreen') drawFirTheme(theme, t, clock, intro, grow);
      else if (style === 'elegant') drawElegant(t, clock, intro, grow);
      else if (style === 'cute') drawCute(t, clock, intro, grow);
      else if (style === 'crystal') drawCrystal(t, clock, intro, grow);
      else if (style === 'lantern') drawLantern(t, clock, intro, grow);

      if (S.pulse) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1;
        drawStyledTap(S.pulse);
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1;
      if (style !== 'cyber' && style !== 'crystal') drawSnowPile(t, clock);
      drawSnow(snowEase);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    /* ---------- 主渲染 ---------- */
    function render() {
      const W = S.W, H = S.H, g = S.geo;

      // 背景（普通混合），随后整帧切到叠加混合，让所有光点自然发亮
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = S.bgGrad;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = S.bgGrad2;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';

      if (S.mode !== 'show' || !S.preset) {
        // 待机（钥匙页背后）：只留一层极淡的光晕，雪要留到解锁后的最后一刻才落
        drawHalo(g.floorY - (g.trunkH + g.hc * 0.5), Math.max(g.h, g.R * 2) * 2.05, 0.3 + 0.08 * Math.sin(S.clock * 0.8));
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        return;
      }

      const t = S.t;
      const clock = S.clock;
      const V = S.V;

      // 树体运动学：匀速慢转 + 用户拖拽偏移 + 双重正弦轻摆 + 解锁后的轻微回落定
      const A = 0.62 + t * V.spin + S.userSpin;
      S._cos = Math.cos(A);
      S._sin = Math.sin(A);
      S._sway = Math.sin(t * 0.5) * 0.02 + Math.sin(t * 0.23 + 1.1) * 0.008;
      S._zoom = 1 + 0.05 * Math.exp(-t / 3.6);
      const intro = easeOutCubic(clamp(t / 3.6, 0, 1));

      // 飘雪进度：树顶星绽放之后才由 0 缓缓升到 1（smoothstep）
      const sk = clamp((t - T0.snow) / T0.snowDur, 0, 1);
      const snowEase = sk * sk * (3 - 2 * sk);

      if (isStyled()) {
        renderStyled(t, clock, intro, snowEase);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        return;
      }

      // 背后大光晕（对准树冠中心）
      drawHalo(
        g.floorY - (g.trunkH + g.hc * 0.5),
        Math.max(g.h, g.R * 2) * 2.05,
        V.halo * 2.2 * intro * (0.82 + 0.18 * Math.sin(clock * 0.7)) * (1 + 0.5 * flashGlobal(3.2))
      );

      drawGround(intro, clock);
      drawTrunk(t, clock);
      drawSnowPile(t, clock);
      drawTrunkDust(t, clock);
      drawRibbon(t, clock);
      drawNeedles(t, clock);
      drawGarland(t, clock);
      drawOrnaments(t, clock);
      drawStar(t, clock);
      drawBurst(t);
      drawExtras(t, clock);
      drawPulseFx();
      drawSnow(snowEase);

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    /* ---------- 帧循环与雪更新 ---------- */
    /**
     * 雪花更新：
     *   - 按当前档位平滑调整可见数量（f.on 淡入淡出），并按档位缩放落速；
     *   - 落在雪垄范围内的雪花抵达雪面即视为「落地」，回到顶部重新飘落，
     *     这样雪堆看起来是由一片片雪积起来的，而不是穿过地面继续往下掉。
     */
    function updateSnow(dt) {
      const arr = S.snow;
      const H = S.H, W = S.W, g = S.geo;
      const speedK = S.snowSpeedK;
      const kOn = Math.min(1, dt * 4.2);
      const pileOn = S.mode === 'show' && S.snowPile > 0.004;
      const pg = pileOn ? pileGeom() : null;
      const halfPile = pg ? pg.halfW : 0;
      const pileBase = pg ? pg.g.floorY + 2 : 0;
      const pileH = pg ? pg.H : 0;
      for (let i = 0; i < arr.length; i++) {
        const f = arr[i];
        const want = i < S.snowFrac ? 1 : 0;
        f.on += (want - f.on) * kOn;

        f.y += f.sp * speedK * dt;
        f.x += f.wind * dt;

        // 落在雪垄范围内的雪花：抵达雪面即视为落地（回到顶部重新飘落）
        if (pg) {
          const tt = (f.x * W - g.cx) / halfPile;
          if (tt > -1 && tt < 1 && f.y * H > pileBase - pileH * pileProfile(tt)) {
            f.y = -0.04;
            f.x = Math.random();
          }
        }
        if (f.y * H > H + 12) {
          f.y = -0.04;
          f.x = Math.random();
        }
        if (f.x > 1.02) f.x -= 1.04;
        else if (f.x < -0.02) f.x += 1.04;
      }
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
        // 松手后的旋转惯性：指数衰减，最终交还给自动慢转
        if (!S.dragging && S.spinVel !== 0) {
          S.userSpin += S.spinVel * dt;
          S.spinVel *= Math.exp(-dt * 2.3);
          if (Math.abs(S.spinVel) < 0.012) S.spinVel = 0;
        }
        // 点击特效按场景时间推进，到点自动回收；冷却同样以 S.t 为准
        if (S.pulse) {
          S.pulse.age += dt;
          if (S.pulse.age > S.P.dur) S.pulse = null;
        }
        // 落雪在地面堆积：按档位速率缓慢增厚，封顶 1（堆满后不再增长）
        if (S.snowPile < 1 && S.t > T0.snow) {
          const ss = clamp((S.t - T0.snow) / T0.snowDur, 0, 1);
          const ease = ss * ss * (3 - 2 * ss);
          S.snowPile = Math.min(1, S.snowPile + dt * SNOW_PILE_FULL * SNOW_LEVELS[S.snowLevel].pile * ease);
        }
      }
      // 雪量档位过渡：数量、尺寸、速度都平滑靠近目标值（待机时也推进，切回时无跳变）
      const lvl = SNOW_LEVELS[S.snowLevel];
      const kSnow = Math.min(1, dt * 3.4);
      S.snowFrac += ((S.snowCounts[S.snowLevel] || 0) - S.snowFrac) * kSnow;
      S.snowSizeK += (lvl.size - S.snowSizeK) * kSnow;
      S.snowSpeedK += (lvl.speed - S.snowSpeedK) * kSnow;
      updateSnow(dt);
      try {
        render();
      } catch (err) {
        // 渲染异常只停画布，不影响钥匙页与文案
        failed = true;
        stopLoop();
        if (window.console && console.error) console.error('[一树微光] 渲染异常：', err);
        return;
      }

      S.raf = requestAnimationFrame(frame);
    }

    function startLoop() {
      if (failed || S.running || REDUCE) return;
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

    function resize() {
      const W = Math.max(1, window.innerWidth);
      const H = Math.max(1, window.innerHeight);
      S.W = W;
      S.H = H;
      S.compact = H <= 520;
      // 画布像素密度：跟随设备 DPR（手机常见 3 倍屏，原来封顶 2 会被放大 1.5 倍而发糊），
      // 上限 3；同时用总像素预算兜底，避免超大屏 / 超高 DPR 设备把画布撑得过大拖慢帧率
      const rawDpr = window.devicePixelRatio || 1;
      let dpr = Math.min(rawDpr, 3);
      const MAX_PIXELS = 12e6;
      if (W * H * dpr * dpr > MAX_PIXELS) dpr = Math.sqrt(MAX_PIXELS / (W * H));
      S.dpr = Math.max(1, dpr);

      canvas.width = Math.round(W * S.dpr);
      canvas.height = Math.round(H * S.dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);

      computeGeo();
      buildBackground();
      rebuild();
      if (!S.running) render();
    }

    /* ---------- 对外接口 ---------- */
    // failed：场景异常时整体降级，钥匙页与文案仍可独立工作
    let failed = false;

    /** 读取本地保存的雪量档位（1 小 / 2 中 / 3 大），默认中档 */
    function loadSnowLevel() {
      try {
        const saved = parseInt(window.localStorage.getItem(SNOW_STORE_KEY), 10);
        if (saved === 1 || saved === 2 || saved === 3) return saved;
      } catch (err) { /* 隐私模式下忽略 */ }
      return 2;
    }

    /**
     * 切换雪量档位：立即写入偏好；数量 / 尺寸 / 速度在 frame 中平滑过渡，
     * 堆积速率随档位放大，量变只影响「积多快」，不会低于已堆好的高度。
     * @param {number} level 1 小 / 2 中 / 3 大
     */
    function setSnowLevel(level) {
      const lv = clamp(Math.round(Number(level) || 2), 1, 3);
      if (S.snowLevel === lv) return S.snowLevel;
      S.snowLevel = lv;
      try { window.localStorage.setItem(SNOW_STORE_KEY, String(lv)); } catch (err) { /* noop */ }
      return S.snowLevel;
    }

    function getSnowLevel() { return S.snowLevel; }

    function init() {
      try {
        S.snowLevel = loadSnowLevel();
        S.mode = 'idle';
        S.V = VARIANTS.bloom;
        S.accentRgb = BASE.brass;
        buildSprites();
        resize();
      } catch (err) {
        failed = true;
        if (window.console && console.error) {
          console.error('[一树微光] 场景初始化失败，已降级为纯文案模式：', err);
        }
      }
    }

    /**
     * 解锁：切换主题与变体、重建粒子并立即进入生长时间线。
     * @param {object} preset 预设对象
     * @param {number} seed   由钥匙指纹派生的种子，保证同一把钥匙的树形稳定
     */
    function start(preset, seed) {
      if (failed) return;
      S.preset = preset;
      S.seed = seed >>> 0;
      // 预设可在 fx 里局部覆写所选变体的参数（旋转速度、光晕、雪量、灯串配色、针叶色等），
      // 未写到的字段沿用变体默认值；mix 做浅合并，允许只调某一类灯点的权重。
      const baseV = VARIANTS[preset.variant] || VARIANTS.verdant;
      const fx = preset.fx && typeof preset.fx === 'object' ? preset.fx : {};
      S.V = Object.assign({}, baseV, fx, { mix: Object.assign({}, baseV.mix, fx.mix || {}) });
      S.P = Object.assign({}, PULSE, fx.pulse || {});
      S.accentRgb = hexToRgb(preset.accent || '#e9b872');
      S.style = preset.style || 'light';
      S.theme = preset.theme || '';
      S._styleCache = null;
      S._styleCacheKey = '';
      S.mode = 'show';
      S.t = 0;
      S.snowPile = 0;                 // 每次解锁从无积雪开始重新积
      resetInteraction();
      computeGeo();                   // fx.slim 可能改变树冠宽窄，重新计算布局
      buildSprites();
      rebuildShow();

      if (REDUCE) {
        // 减少动效：直接呈现长成后的静态一帧（树、雪、积雪都已就位），不进入帧循环
        S.t = 16;
        S.snowPile = 0.62;
        if (!S.running) render();
      } else if (!S.running) {
        startLoop();
      }
    }

    function stop() {
      if (failed) return;
      S.mode = 'idle';
      S.preset = null;
      S.t = 0;
      S.snowPile = 0;
      S.V = VARIANTS.bloom;
      S.P = Object.assign({}, PULSE);
      S.style = 'light';
      S.theme = '';
      S._styleCache = null;
      S._styleCacheKey = '';
      S.accentRgb = BASE.brass;
      resetInteraction();
      computeGeo();
      buildSprites();
      rebuildIdle();
      if (!S.running) render();
    }

    function pause() { stopLoop(); }
    function resume() { if (!failed && !REDUCE) startLoop(); }
    function resizeSafe() { if (!failed && !App.blocked) resize(); }

    /** 场景是否已完全落定：星芒绽放结束（T0.flare + 1.7s）之后才允许互动与提示 */
    function isSettled() {
      return S.mode === 'show' && S.t >= T0.flare + 1.7;
    }

    /** 只读快照（自检 / 调参用）：积雪进度、雪量档位与当前可见数量、视角偏移 */
    function state() {
      return {
        style: S.style,
        theme: S.theme,
        snowPile: Number(S.snowPile.toFixed(4)),
        snowLevel: S.snowLevel,
        snowVisible: Math.round(S.snowFrac),
        snowTotal: S.snow.length,
        spin: Number(S.userSpin.toFixed(3)),
        pitch: Number(S.pitch.toFixed(3)),
        pulseAge: S.pulse ? Number(S.pulse.age.toFixed(2)) : -1
      };
    }

    return {
      init, start, stop, pause, resume, resize: resizeSafe,
      dragRotate, setDragging, fling, pulse, isSettled,
      setSnowLevel, getSnowLevel, state
    };
  })();

  // 场景引擎选择：优先 WebGL（webgl-scene.js），不可用时回退到上面的 2D 实现；
  // 真正的切换在 boot() 里根据 WebGL 是否初始化成功完成。
  let Scene = LegacyScene;

  /* ==========================================================================
   * 8. App · 状态机与生命周期
   * ======================================================================== */
  const App = {
    phase: 'locked',       // locked →（加载预设）revealing → open
    ready: false,          // 开场全部落定后置真：此时才开放拖拽旋转与点击点亮
    gateLoading: false,    // 已命中指纹、正在「回看记忆」异步加载预设文件
    minLoadMs: 1150,       // 加载动画的最短停留时间，避免本地秒开时一闪而过
    timers: new Set(),
    blocked: false,
    resetBtn: document.getElementById('reset'),
    hud: document.getElementById('hud'),
    snowCtl: document.getElementById('snowctl'),
    fsBtn: document.getElementById('fs'),
    snowBtns: [],
    hint: document.getElementById('hint'),
    hintText: '现在可以互动 · 拖动旋转，轻点让灯亮一下',
    hintTimer: 0,
    hintHideTimer: 0,
    guideMs: 5200,             // 一次性引导气泡停留时长（毫秒）
    settleTimer: 0,
    author: document.getElementById('author'),
    authorBtn: document.getElementById('bless-btn'),
    finale: document.getElementById('finale'),
    redpacket: document.getElementById('redpacket'),
    redpacketBtn: document.getElementById('redpacket-copy'),
    redpacketWhen: document.getElementById('redpacket-when'),
    copyTimer: 0,
    authorDelay: 5000,         // 首次互动后延迟多久显示作者信息与「收到祝福」
    authorTimer: 0,
    interacted: false,
    finaleOn: false,
    drag: { id: null, x: 0, y: 0, startX: 0, startY: 0, startT: 0, lastT: 0, moved: 0, vel: 0 },

    /** 登记一次可整体撤销的延时任务 */
    later(fn, ms) {
      const id = window.setTimeout(() => {
        this.timers.delete(id);
        fn();
      }, ms);
      this.timers.add(id);
      return id;
    },

    clearTimers() {
      this.timers.forEach((id) => window.clearTimeout(id));
      this.timers.clear();
      if (this.settleTimer) {
        window.clearInterval(this.settleTimer);
        this.settleTimer = 0;
      }
    },

    init() {
      this.applyBlock(true);

      this.resetBtn.addEventListener('click', () => this.reset());
      // 「收到祝福」：切换到统一祝福页（树、雪、音乐继续运行）
      if (this.authorBtn) {
        this.authorBtn.addEventListener('click', () => this.enterFinale());
      }
      // 口令红包：复制口令按钮（卡片本体带 data-no-drag，按下不会触发拖树）
      if (this.redpacketBtn) {
        this.redpacketBtn.addEventListener('click', () => this.copyRedPacket());
      }
      this.syncRedPacket();

      // 右上角雪量三档：事件委托到 #snowctl，同步 aria-pressed 与场景档位
      this.snowBtns = this.snowCtl
        ? Array.prototype.slice.call(this.snowCtl.querySelectorAll('.snowctl__opt'))
        : [];
      if (this.snowCtl) {
        this.snowCtl.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest ? e.target.closest('.snowctl__opt') : null;
          if (!btn) return;
          Scene.setSnowLevel(Number(btn.getAttribute('data-snow')));
          this.syncSnowUi();
        });
      }
      this.syncSnowUi();

      // 手机端全屏开关：触屏且浏览器支持元素全屏时才显示按钮
      this.initFullscreen();

      // 自动播放策略兜底：若音频上下文被浏览器留在 suspended，借任意一次手势唤醒；
      // 同时只要进入可互动状态后的任意一次按下（拖树、点击、按雪量 / 音乐键），引导气泡立即收起
      window.addEventListener('pointerdown', (e) => {
        Bgm.kick();
        if (this.ready) this.hideHint();
        this.onPointerDown(e);
      }, { passive: true });
      window.addEventListener('keydown', () => Bgm.kick());
      // 3D 互动：拖拽旋转与点击点亮（指针事件统一覆盖鼠标 / 触屏 / 触控笔）
      window.addEventListener('pointermove', (e) => this.onPointerMove(e), { passive: true });
      window.addEventListener('pointerup', (e) => this.onPointerUp(e), { passive: true });
      window.addEventListener('pointercancel', (e) => this.onPointerCancel(e), { passive: true });
      window.addEventListener('blur', () => this.cancelDrag());

      let resizeTimer = 0;
      const onResize = () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
          this.applyBlock();
          if (!this.blocked) Scene.resize();
        }, 140);
      };
      window.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', () => {
        // 旋转后先立即判定一次；尺寸落定后再补一次，避免出现黑屏等待
        this.applyBlock();
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
          this.applyBlock();
          if (!this.blocked) Scene.resize();
        }, 180);
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          Scene.pause();
          Bgm.pauseEnv();
        } else if (!this.blocked) {
          if (!REDUCE) Scene.resume();
          Bgm.resumeEnv();
        }
      });
    },

    /** 手机竖屏判定：竖向屏 +（触控设备 或 窄屏） */
    detectBlock() {
      const portrait = window.matchMedia('(orientation: portrait)').matches;
      const touch = window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0;
      return portrait && (touch || window.innerWidth <= 820);
    },

    /** 按场景当前雪量档位同步右上角三档按钮的选中态 */
    syncSnowUi() {
      const lv = Scene.getSnowLevel();
      for (let i = 0; i < this.snowBtns.length; i++) {
        const btn = this.snowBtns[i];
        btn.setAttribute('aria-pressed', Number(btn.getAttribute('data-snow')) === lv ? 'true' : 'false');
      }
    },

    /* ---------- 手机端全屏展示 ---------- */

    /** 当前处于全屏的元素（兼容旧 WebKit 前缀） */
    fullscreenElement() {
      return document.fullscreenElement || document.webkitFullscreenElement || null;
    },

    /** 浏览器是否具备元素级全屏能力；iPhone Safari 等不支持时返回 false */
    canFullscreen() {
      const el = document.documentElement;
      const enabled = typeof document.fullscreenEnabled === 'boolean'
        ? document.fullscreenEnabled
        : document.webkitFullscreenEnabled;
      return !!(enabled && (el.requestFullscreen || el.webkitRequestFullscreen));
    },

    /** 是否手持触屏设备：以主指针为粗指针（触屏）为准，桌面端和触屏笔记本都不显示，避免占用 HUD */
    isHandheld() {
      return window.matchMedia('(pointer: coarse)').matches;
    },

    /**
     * 初始化全屏开关：能力满足时解除 hidden 并绑定点击与全屏状态监听。
     * 按钮在钥匙页即固定显示于右上角；解锁后由 unlock() 挂入 HUD 末尾，重来时搬回钥匙页。
     */
    initFullscreen() {
      const btn = this.fsBtn;
      if (!btn) return;
      if (!this.canFullscreen() || !this.isHandheld()) {
        btn.hidden = true;
        return;
      }
      btn.hidden = false;
      btn.addEventListener('click', () => this.toggleFullscreen());
      const onChange = () => {
        this.syncFullscreen();
        // 全屏进出会改变视口尺寸；个别移动浏览器不派发 resize，这里补一次重排
        window.setTimeout(() => {
          if (!this.blocked) Scene.resize();
        }, 120);
      };
      document.addEventListener('fullscreenchange', onChange);
      document.addEventListener('webkitfullscreenchange', onChange);
      this.syncFullscreen();
    },

    /**
     * 切换全屏：进入时请求整个文档全屏并尝试锁定横屏，退出时释放方向锁。
     * 调用来自按钮点击（用户手势），浏览器拒绝时静默保持原状。
     */
    toggleFullscreen() {
      const el = document.documentElement;
      const inFull = !!this.fullscreenElement();
      try {
        if (inFull) {
          const exit = document.exitFullscreen || document.webkitExitFullscreen;
          const ret = exit && exit.call(document);
          this.unlockOrientation();
          if (ret && typeof ret.catch === 'function') ret.catch(() => {});
        } else {
          const req = el.requestFullscreen || el.webkitRequestFullscreen;
          if (!req) return;
          // 旧 WebKit 的 webkitRequestFullscreen 不接受参数，分开调用
          const ret = el.requestFullscreen
            ? el.requestFullscreen({ navigationUI: 'hide' })
            : el.webkitRequestFullscreen();
          if (ret && typeof ret.then === 'function') {
            ret.then(() => {
              this.lockLandscape();
              this.syncFullscreen();
            }).catch(() => {
              this.syncFullscreen();
            });
          } else {
            this.lockLandscape();
            this.syncFullscreen();
          }
        }
      } catch (err) {
        // 浏览器策略拒绝（如非全屏环境、权限限制）时保持原状
      }
    },

    /** 进入全屏后尽量锁定横屏；不支持或用户拒绝时忽略 */
    lockLandscape() {
      try {
        if (screen.orientation && screen.orientation.lock) {
          const p = screen.orientation.lock('landscape');
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch (err) { /* 忽略 */ }
    },

    /** 退出全屏时释放方向锁，恢复系统自动旋转 */
    unlockOrientation() {
      try {
        if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
      } catch (err) { /* 忽略 */ }
    },

    /** 按当前全屏状态同步按钮的图标、文案与无障碍属性 */
    syncFullscreen() {
      const btn = this.fsBtn;
      if (!btn) return;
      const full = !!this.fullscreenElement();
      btn.classList.toggle('is-full', full);
      btn.setAttribute('aria-pressed', full ? 'true' : 'false');
      btn.setAttribute('aria-label', full ? '退出全屏' : '全屏显示');
    },

    /** 若当前处于全屏则退出（重来回到钥匙页时调用，避免按钮随 HUD 隐藏后无法退出） */
    exitFullscreenIfAny() {
      if (!this.fullscreenElement()) return;
      try {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        const ret = exit && exit.call(document);
        if (ret && typeof ret.catch === 'function') ret.catch(() => {});
      } catch (err) { /* 忽略 */ }
      this.unlockOrientation();
      this.syncFullscreen();
    },

    /**
     * 应用竖屏拦截状态：拦截时弹提示层并暂停画布与输入，恢复后自动续播。
     * @param {boolean} silent 初始化时不处理焦点
     */
    applyBlock(silent) {
      const blocked = this.detectBlock();
      if (blocked === this.blocked && !silent) return;
      this.blocked = blocked;
      document.documentElement.classList.toggle('is-blocked', blocked);

      const rotate = document.getElementById('rotate');
      rotate.setAttribute('aria-hidden', blocked ? 'false' : 'true');

      if (blocked) {
        this.cancelDrag();
        Scene.pause();
        Bgm.pauseEnv();
        const ae = document.activeElement;
        if (ae && typeof ae.blur === 'function') ae.blur();
      } else if (!silent) {
        if (!REDUCE) Scene.resume();
        Bgm.resumeEnv();
        if (this.phase === 'locked') Gate.focusInput();
      }
    },

    /**
     * 钥匙命中后的第一步：进入「正在回看记忆中…」加载态，按需异步加载该钥匙对应的预设文件。
     * 加载成功后等动画至少播满 minLoadMs 再交给 unlock() 开始揭幕；失败则退回输入区并允许重试。
     * @param {string} id   预设 id（决定加载 presets/<id>.js）
     * @param {string} hash 命中的钥匙指纹
     */
    beginUnlock(id, hash) {
      if (this.phase !== 'locked' || this.gateLoading) return;
      // 时间锁兜底：即使被脚本直接调用，未到平安夜 / 圣诞节也不加载任何预设
      if (!xmasWindowAt(Date.now()).open) {
        Gate.syncWindow();
        Gate.fail('钥匙正确 · 还未到平安夜，12 月 24 日 00:00 后再来开启');
        return;
      }
      this.gateLoading = true;
      Gate.setLoading(true);
      const started = performance.now();

      Presets.load(id).then((preset) => {
        const wait = Math.max(0, this.minLoadMs - (performance.now() - started));
        window.setTimeout(() => {
          this.gateLoading = false;
          if (this.phase !== 'locked') return;      // 期间被重来 / 拦截等打断则放弃
          this.unlock(preset, hash);
        }, wait);
      }).catch((err) => {
        this.gateLoading = false;
        if (this.phase !== 'locked') return;
        Gate.setLoading(false);
        Gate.fail('记忆读取失败 · 请稍后再试');
        if (window.console && console.warn) console.warn('[一树微光] 预设加载失败：', err);
      });
    },

    /**
     * 解锁成功：写入主题变量、启动画布与文案两条独立时间线，并让钥匙页圆形退场。
     * @param {object} preset 已加载完成的预设对象（来自 presets/<id>.js）
     * @param {string} hash   命中的钥匙指纹
     */
    unlock(preset, hash) {
      if (this.phase !== 'locked') return;
      this.phase = 'revealing';
      this.clearTimers();
      this.ready = false;
      delete document.body.dataset.ready;
      this.cancelDrag();
      this.prepareHint();
      this.clearFinaleUi();

      document.documentElement.style.setProperty('--accent', preset.accent || '#e9b872');
      document.body.dataset.state = 'revealing';
      document.body.dataset.variant = preset.variant || 'bloom';
      document.title = '一树微光 · ' + preset.char;

      const seed = (parseInt(hash.slice(0, 8), 16) ^ parseInt(hash.slice(8), 16)) >>> 0;

      // 三条时间线各自启动，互不等待：画布、文案、背景音乐
      Scene.start(preset, seed);
      Copy.render(preset);
      Bgm.arm();
      Gate.leave();

      // 右上角 HUD（雪量 + 音乐）随舞台淡入；全屏按钮从钥匙页右上角搬进 HUD 末尾，保持同一视觉位置
      if (this.hud && this.fsBtn && this.fsBtn.parentNode !== this.hud) {
        this.hud.appendChild(this.fsBtn);
      }
      if (this.hud) this.hud.hidden = false;
      this.syncSnowUi();

      // 钥匙页离场（圆形揭幕）与舞台状态切换
      this.later(() => Gate.hide(), 1450);
      this.later(() => {
        this.phase = 'open';
        document.body.dataset.state = 'open';
        this.resetBtn.hidden = false;
      }, 1700);
      // 等场景时间走到星芒散尽、雪已落下（Scene.isSettled）后再开放 3D 互动与提示。
      // 用轮询场景时间而不是墙上定时器：切后台 / 竖屏挂起时不会提前解锁互动。
      this.settleTimer = window.setInterval(() => {
        if (this.phase !== 'open') return;
        if (Scene.isSettled()) {
          window.clearInterval(this.settleTimer);
          this.settleTimer = 0;
          this.enableInteraction();
        }
      }, 300);
    },

    /** 开放互动：显示一次「可互动」引导气泡，此后拖拽与点击开始生效（减少动效模式不启用） */
    enableInteraction() {
      if (this.phase !== 'open' || REDUCE) return;
      this.ready = true;
      document.body.dataset.ready = '1';
      this.showGuide();
    },

    /* ---------- 作者信息卡与统一祝福页 ---------- */

    /** 清空作者卡与统一页状态（解锁 / 重来时调用） */
    clearFinaleUi() {
      window.clearTimeout(this.authorTimer);
      this.authorTimer = 0;
      this.interacted = false;
      this.finaleOn = false;
      document.body.classList.remove('is-finale');
      delete document.body.dataset.finale;
      if (this.author) {
        this.author.classList.remove('is-show');
        this.author.setAttribute('aria-hidden', 'true');
      }
      if (this.finale) this.finale.setAttribute('aria-hidden', 'true');
      const copyEl = document.getElementById('copy');
      if (copyEl) copyEl.removeAttribute('aria-hidden');
      // 复位口令红包的复制反馈（状态本身在进入统一页时刷新）
      window.clearTimeout(this.copyTimer);
      this.copyTimer = 0;
      if (this.redpacketBtn) {
        this.redpacketBtn.textContent = '复制口令';
        this.redpacketBtn.classList.remove('is-done');
      }
    },

    /**
     * 同步口令红包的时段状态：pending（未到生效）/ active（24 小时有效期内）/ expired（已结束）。
     * 失效后禁用复制按钮并给出结束文案；其它页面效果不受影响。
     */
    syncRedPacket() {
      const now = Date.now();
      const state = now < RED_PACKET.from ? 'pending' : (now <= RED_PACKET.to ? 'active' : 'expired');
      if (this.redpacket) this.redpacket.dataset.state = state;
      if (this.redpacketWhen) {
        this.redpacketWhen.textContent = state === 'pending'
          ? RED_PACKET.pendingText
          : (state === 'active' ? RED_PACKET.activeText : RED_PACKET.expiredText);
      }
      if (this.redpacketBtn) {
        this.redpacketBtn.disabled = state === 'expired';
        this.redpacketBtn.textContent = '复制口令';
        this.redpacketBtn.classList.remove('is-done');
      }
    },

    /**
     * 复制红包口令：优先使用 Clipboard API，局域网 HTTP 等非安全上下文回退到临时 textarea。
     * 成功 / 失败都在按钮上给出短暂反馈，1.8 秒后恢复原文案。
     */
    copyRedPacket() {
      const btn = this.redpacketBtn;
      if (!btn || btn.disabled) return;
      if (this.redpacket && this.redpacket.dataset.state === 'expired') return;
      const code = RED_PACKET.code;
      const feedback = (ok) => {
        if (!this.redpacketBtn) return;
        window.clearTimeout(this.copyTimer);
        this.redpacketBtn.textContent = ok ? '已复制' : '请长按口令复制';
        this.redpacketBtn.classList.toggle('is-done', ok);
        this.copyTimer = window.setTimeout(() => {
          this.copyTimer = 0;
          if (this.redpacketBtn) {
            this.redpacketBtn.textContent = '复制口令';
            this.redpacketBtn.classList.remove('is-done');
          }
        }, 1800);
      };
      const fallback = () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = code;
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
          document.body.appendChild(ta);
          ta.select();
          ta.setSelectionRange(0, code.length);
          const ok = document.execCommand('copy');
          document.body.removeChild(ta);
          feedback(!!ok);
        } catch (err) {
          feedback(false);
        }
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(code).then(() => feedback(true)).catch(fallback);
      } else {
        fallback();
      }
    },

    /** 首次有效互动：开始 5 秒计时，时间到后显示左下角作者信息与「收到祝福」按钮 */
    noteInteraction() {
      if (this.interacted || this.finaleOn) return;
      this.interacted = true;
      window.clearTimeout(this.authorTimer);
      this.authorTimer = window.setTimeout(() => {
        this.authorTimer = 0;
        if (this.phase === 'open' && this.ready && !this.finaleOn) this.showAuthor();
      }, this.authorDelay);
    },

    showAuthor() {
      if (!this.author) return;
      this.author.classList.add('is-show');
      this.author.setAttribute('aria-hidden', 'false');
    },

    hideAuthor() {
      if (!this.author) return;
      this.author.classList.remove('is-show');
      this.author.setAttribute('aria-hidden', 'true');
    },

    /**
     * 进入统一祝福页：个人文案淡出、「祝圣诞节快乐！」淡入；
     * 不停止场景、不停止飘雪与背景音乐，树仍可拖动与点击。
     */
    enterFinale() {
      if (this.phase !== 'open' || this.finaleOn) return;
      this.finaleOn = true;
      window.clearTimeout(this.authorTimer);
      this.authorTimer = 0;
      this.hideAuthor();
      document.body.classList.add('is-finale');
      document.body.dataset.finale = '1';
      const copyEl = document.getElementById('copy');
      if (copyEl) copyEl.setAttribute('aria-hidden', 'true');
      if (this.finale) this.finale.setAttribute('aria-hidden', 'false');
      this.syncRedPacket();
      document.title = '祝圣诞节快乐 · 一树微光';
    },

    /* ---------- 3D 互动：拖拽旋转、松手惯性、点击点亮 ---------- */

    canInteract() {
      return this.ready && this.phase === 'open' && !this.blocked && !REDUCE;
    },

    onPointerDown(e) {
      if (!this.canInteract()) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const t = e.target;
      if (t && t.closest && t.closest('button, a, input, select, textarea, label, [data-no-drag]')) return;
      const d = this.drag;
      if (d.id !== null) return;               // 只跟踪单个指针，第二根手指忽略，避免角度跳变
      d.id = e.pointerId;
      d.x = d.startX = e.clientX;
      d.y = d.startY = e.clientY;
      d.startT = d.lastT = performance.now();
      d.moved = 0;
      d.vel = 0;
      // 捕获指针：拖出窗口再松手也能收到 pointerup，不会把「拖拽中」状态卡住
      try { document.documentElement.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件或不支持时忽略 */ }
      Scene.setDragging(true);
      document.documentElement.classList.add('is-dragging');
      this.noteInteraction();
    },

    onPointerMove(e) {
      const d = this.drag;
      if (d.id !== e.pointerId) return;
      // 鼠标键已松开却没收到 pointerup（例如在窗口外松手）时，主动结束拖拽，避免卡在拖拽态
      if (e.pointerType === 'mouse' && e.buttons === 0) { this.cancelDrag(); return; }
      const now = performance.now();
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (dx === 0 && dy === 0) return;
      d.x = e.clientX;
      d.y = e.clientY;
      d.moved += Math.abs(dx) + Math.abs(dy);
      const dtMs = Math.max(8, now - d.lastT);
      d.lastT = now;
      if (d.moved <= 3) return;                // 微小抖动不算拖拽
      Scene.dragRotate(dx, dy);
      // 平滑估计角速度（rad/s），用于松手后的惯性
      const inst = (dx * 0.0062) / (dtMs / 1000);
      d.vel = d.vel * 0.72 + inst * 0.28;
    },

    onPointerUp(e) {
      const d = this.drag;
      if (d.id !== e.pointerId) return;
      const now = performance.now();
      const paused = now - d.lastT > 140;      // 松手前停顿过久就不带惯性
      const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      const dur = now - d.startT;
      d.id = null;
      Scene.setDragging(false);
      document.documentElement.classList.remove('is-dragging');

      if (dist < 7 && dur < 600 && d.moved < 14) {
        // 视为一次点击 / 轻点：触发点亮；冷却中只给提示，不改动场景状态
        Scene.fling(0);
        const res = Scene.pulse(e.clientX, e.clientY);
        // 冷却中只给提示气泡，不改动场景状态；点亮成功则让一次性引导按自己的计时自然收起
        if (!res.ok && res.cool > 0) this.flashHint('灯正在回气 · 稍等一下', 1200);
      } else {
        Scene.fling(paused ? 0 : d.vel);
      }
      d.vel = 0;
    },

    onPointerCancel(e) {
      if (this.drag.id !== e.pointerId) return;
      this.cancelDrag();
    },

    /** 中断拖拽（失焦、竖屏拦截、重来时调用），不触发惯性也不触发点击 */
    cancelDrag() {
      const d = this.drag;
      if (d.id === null) return;
      d.id = null;
      d.vel = 0;
      Scene.setDragging(false);
      Scene.fling(0);
      document.documentElement.classList.remove('is-dragging');
    },

    /** 重置提示气泡：清空文字并收起（解锁 / 重来时调用） */
    prepareHint() {
      const h = this.hint;
      if (!h) return;
      window.clearTimeout(this.hintTimer);
      window.clearTimeout(this.hintHideTimer);
      h.classList.remove('is-show');
      h.textContent = '';
    },

    /**
     * 一次性引导：开场落定时出现「现在可以互动…」，停留 guideMs 后自动淡出；
     * 用户在停留期间只要开始交互（按下 / 拖动 / 点击）就会立即收起，不等计时器走完。
     * 每次解锁只出现这一次，不随交互反复弹出（冷却反馈另由 flashHint 临时复用）。
     */
    showGuide() {
      const h = this.hint;
      if (!h) return;
      window.clearTimeout(this.hintTimer);
      window.clearTimeout(this.hintHideTimer);
      h.textContent = this.hintText;
      h.classList.add('is-show');
      this.hintHideTimer = window.setTimeout(() => this.hideHint(), this.guideMs);
    },

    /** 收起提示气泡 */
    hideHint() {
      const h = this.hint;
      if (!h) return;
      window.clearTimeout(this.hintTimer);
      window.clearTimeout(this.hintHideTimer);
      h.classList.remove('is-show');
    },

    /**
     * 冷却反馈：短暂显示一段提示语。
     * 若引导气泡还在展示中，到时只还原文案，仍由引导计时器收起；
     * 若引导已收起，则临时重新弹出 ms 毫秒后再淡出。
     */
    flashHint(text, ms) {
      const h = this.hint;
      if (!h) return;
      window.clearTimeout(this.hintTimer);
      const wasShowing = h.classList.contains('is-show');
      h.textContent = text;
      if (!wasShowing) h.classList.add('is-show');
      this.hintTimer = window.setTimeout(() => {
        if (!h.classList.contains('is-show')) return;
        if (wasShowing) h.textContent = this.hintText;
        else h.classList.remove('is-show');
      }, ms);
    },

    /** 回到钥匙页：清空定时器、文案、音乐与主题，画布退回待机光晕 */
    reset() {
      if (this.phase === 'locked') return;
      this.clearTimers();
      this.phase = 'locked';
      this.ready = false;
      this.gateLoading = false;
      delete document.body.dataset.ready;
      this.cancelDrag();
      this.prepareHint();
      this.clearFinaleUi();

      // 回到钥匙页前先退出全屏：HUD 会随之隐藏，避免全屏状态下找不到退出入口
      this.exitFullscreenIfAny();

      Bgm.disarm();
      Scene.stop();
      Copy.clear();

      document.documentElement.style.removeProperty('--accent');
      document.body.dataset.state = 'locked';
      delete document.body.dataset.variant;
      document.title = '一树微光';
      this.resetBtn.hidden = true;
      if (this.hud) this.hud.hidden = true;
      // 全屏按钮搬回钥匙页的右上角（放在 .gate 之后、仍在 body 下，由 body > .fs 规则固定定位）
      if (this.fsBtn && this.fsBtn.parentNode !== document.body) {
        const gate = document.getElementById('gate');
        if (gate && gate.parentNode) gate.parentNode.insertBefore(this.fsBtn, gate.nextSibling);
        else document.body.appendChild(this.fsBtn);
      }
      Gate.input.value = '';

      Gate.show();
    }
  };

  /* ==========================================================================
   * 启动
   * ======================================================================== */
  function boot() {
    Gate.init();
    // WebGL 优先：初始化失败（或浏览器不支持）时回退到旧的 Canvas 2D 场景
    let glOk = false;
    if (window.XmasGL) {
      try { glOk = window.XmasGL.init(); } catch (err) { glOk = false; }
    }
    if (glOk) {
      Scene = window.XmasGL;
    } else {
      LegacyScene.init();
    }
    Bgm.init();
    try {
      App.init();
    } catch (err) {
      if (window.console && console.error) console.error('[一树微光] 状态机初始化异常：', err);
    }

    if (App.blocked) return;
    if (!REDUCE) Scene.resume();
    Gate.focusInput();
  }

  // 调试入口：可在控制台查看背景音乐状态（XmasAudio.isOn() / isMuted()）
  window.XmasAudio = Bgm;
  // 场景只读快照：方便在控制台确认积雪进度、雪量档位与视角状态
  window.XmasScene = function () {
    return Scene.state();
  };

  boot();
})();
