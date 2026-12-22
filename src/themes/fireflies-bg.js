/**
 * Theme Runtime: fireflies-bg.js (夏日萤火 Canvas 动态背景引擎)
 * 100% 离线零外部依赖，兼容 prefers-reduced-motion
 * 同时服务 `fireflies-night`（静夜版）与 `fireflies-dusk`（暮色版）两套主题
 *
 * 定版特性：
 * - 双预设切换：`fireflies-night`（墨青深空、无星无草）与 `fireflies-dusk`（靛紫暮空、165 颗静止无光晕繁星 + 92~168px 摇曳芦苇剪影）
 * - 自适应等距同心阶梯光圈：按萤火大小分档呈现 2 圈或 3 圈等距柔边同心光环，峰值亮度柔和克制
 * - 四段超长呼吸状态机：缓亮（1.5~2.5s）-> 峰值保持（2.2~4.6s）-> 余弦缓暗（5.2~8.6s）-> 微光低谷（2.4~5.2s，连闪 3~5 轮再短休）
 * - 成群侧边减速飞入：随机 1~4 只错峰滑入后减速漫游 48~78s，带速度自适应小尾巴与边缘内折保护
 * - 周期局部聚集：每 11~20s 唤醒 8~9 只附近萤火柔和盘旋 7~10s 后自然散开
 */
(function (global) {
  'use strict';

  const PRESETS = {
    'fireflies-night': {
      bgTop: '#05080d',
      bgMid: '#081016',
      bgBottom: '#0b141c',
      nebulaA: 'rgba(48, 78, 108, 0.12)',
      nebulaB: 'rgba(34, 68, 76, 0.075)',
      mistA: 'rgba(24, 52, 58, 0.055)',
      starColor: '214, 230, 252',
      starCount: 0,
      showGrass: false,
      grassColor: '4, 8, 12',
      palette: [
        { r: 200, g: 255, b: 92, w: 0.44 },
        { r: 222, g: 255, b: 136, w: 0.22 },
        { r: 255, g: 217, b: 102, w: 0.22 },
        { r: 230, g: 246, b: 255, w: 0.12 }
      ]
    },
    'fireflies-dusk': {
      bgTop: '#060712',
      bgMid: '#0b0f20',
      bgBottom: '#10162b',
      nebulaA: 'rgba(82, 72, 138, 0.14)',
      nebulaB: 'rgba(46, 82, 132, 0.095)',
      mistA: 'rgba(54, 48, 102, 0.06)',
      starColor: '234, 238, 255',
      starCount: 165,
      showGrass: true,
      grassColor: '5, 6, 15',
      palette: [
        { r: 255, g: 217, b: 102, w: 0.44 },
        { r: 255, g: 235, b: 162, w: 0.24 },
        { r: 228, g: 244, b: 255, w: 0.20 },
        { r: 200, g: 255, b: 92, w: 0.12 }
      ]
    }
  };

  function resolvePreset(name) {
    if (name === 'dusk' || name === 'fireflies-dusk') return PRESETS['fireflies-dusk'];
    return PRESETS['fireflies-night'];
  }

  function initFirefliesBackground(options) {
    const opts = options || {};
    const basePreset = resolvePreset(opts.preset);
    const CONFIG = {
      bgTop: opts.bgTop ?? basePreset.bgTop,
      bgMid: opts.bgMid ?? basePreset.bgMid,
      bgBottom: opts.bgBottom ?? basePreset.bgBottom,
      nebulaA: opts.nebulaA ?? basePreset.nebulaA,
      nebulaB: opts.nebulaB ?? basePreset.nebulaB,
      mistA: opts.mistA ?? basePreset.mistA,
      starColor: opts.starColor ?? basePreset.starColor,
      starCount: opts.starCount ?? basePreset.starCount,
      showGrass: opts.showGrass ?? basePreset.showGrass,
      grassColor: opts.grassColor ?? basePreset.grassColor,
      palette: Array.isArray(opts.palette) && opts.palette.length > 0 ? opts.palette : basePreset.palette,
      onStatusChange: typeof opts.onStatusChange === 'function' ? opts.onStatusChange : null
    };

    const canvasId = opts.canvasId || 'fireflyCanvas';
    let canvas = document.getElementById(canvasId);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = canvasId;
      document.body.insertBefore(canvas, document.body.firstChild);
    }

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;

    const prefersReducedMotion =
      Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let elapsedTime = 0;
    let rafId = 0;
    let destroyed = false;

    let stars = [];
    let bokehDrops = [];
    let fireflies = [];
    let visitors = [];
    let grassBlades = [];
    let flyClusters = [];
    let nextFlyId = 1;
    let lastStatusText = '';

    const breeze = {
      active: false,
      dir: 1,
      strength: 0,
      targetStrength: 0,
      timer: 0,
      duration: 3.6,
      nextIn: 7.0
    };

    const visitorSchedule = {
      nextIn: opts.firstVisitorSec ?? 1.8
    };

    const gathering = {
      active: false,
      x: 0.5,
      y: 0.5,
      radius: 95,
      timer: 0,
      duration: 8.0,
      nextIn: opts.firstGatheringSec ?? 5.0,
      memberIds: new Set()
    };

    const rand = (min, max) => Math.random() * (max - min) + min;
    const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
    const randGauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.85;

    function notifyStatus(text) {
      if (!CONFIG.onStatusChange || text === lastStatusText) return;
      lastStatusText = text;
      CONFIG.onStatusChange(text);
    }

    function pickColor(palette) {
      const r = Math.random();
      let sum = 0;
      for (let i = 0; i < palette.length; i++) {
        sum += palette[i].w;
        if (r <= sum) return palette[i];
      }
      return palette[0];
    }

    function initFlyClusters() {
      const seed = new Uint32Array(2);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(seed);
      }
      const count = 2 + ((seed[0] || Math.floor(Math.random() * 10)) % 3);
      flyClusters = [];
      for (let i = 0; i < count; i++) {
        flyClusters.push({
          cx: rand(0.14, 0.88),
          cy: rand(0.24, 0.82),
          spreadX: rand(0.14, 0.26),
          spreadY: rand(0.12, 0.24)
        });
      }
    }

    // 静止无光晕繁密星空（静夜版 starCount = 0）
    function initStars() {
      stars = [];
      if (CONFIG.starCount <= 0) return;
      const maxYRatio = CONFIG.showGrass ? 0.76 : 0.86;
      for (let i = 0; i < CONFIG.starCount; i++) {
        const tier = Math.random();
        let r, baseAlpha;
        if (tier < 0.64) {
          r = rand(0.45, 0.85);
          baseAlpha = rand(0.14, 0.34);
        } else if (tier < 0.92) {
          r = rand(0.90, 1.25);
          baseAlpha = rand(0.26, 0.54);
        } else {
          r = rand(1.25, 1.50);
          baseAlpha = rand(0.42, 0.72);
        }
        stars.push({
          x: Math.random() * width,
          y: Math.pow(Math.random(), 1.25) * height * maxYRatio,
          r,
          baseAlpha,
          phase: rand(0, Math.PI * 2),
          twinkleSpeed: rand(0.35, 1.35)
        });
      }
    }

    // 远景大光圈（同样采用 2~3 层等距柔边同心光圈）
    function initBokeh() {
      bokehDrops = [];
      const count = clamp(Math.floor(width / 240), 5, 7);
      for (let i = 0; i < count; i++) {
        bokehDrops.push({
          x: rand(0, width),
          y: rand(height * 0.16, height * 0.88),
          r: rand(22, 42),
          vx: rand(-5.5, 5.5),
          vy: rand(-5.5, -1.2),
          color: pickColor(CONFIG.palette),
          phase: rand(0, 1),
          period: rand(20.0, 34.0),
          maxAlpha: rand(0.022, 0.048),
          driftSeed: rand(0, Math.PI * 2)
        });
      }
    }

    function createFirefly() {
      const roll = Math.random();
      let archetype, depth, radius, baseSpeed;
      if (roll < 0.25) {
        archetype = 'drifter';
        depth = rand(0.30, 0.50);
        radius = rand(1.4, 1.9);
        baseSpeed = rand(7, 13);
      } else if (roll < 0.60) {
        archetype = 'cruiser';
        depth = rand(0.52, 0.78);
        radius = rand(1.8, 2.5);
        baseSpeed = rand(12, 20);
      } else if (roll < 0.85) {
        archetype = 'glider';
        depth = rand(0.74, 0.96);
        radius = rand(2.1, 2.9);
        baseSpeed = rand(18, 29);
      } else {
        archetype = 'sprinter';
        depth = rand(0.84, 1.0);
        radius = rand(2.2, 3.1);
        baseSpeed = rand(15, 24);
      }

      let x, y;
      if (flyClusters.length > 0 && Math.random() < 0.45) {
        const c = flyClusters[Math.floor(Math.random() * flyClusters.length)];
        x = clamp((c.cx + randGauss() * c.spreadX) * width, 16, width - 16);
        y = clamp((c.cy + randGauss() * c.spreadY) * height, height * 0.12, height * 0.88);
      } else {
        x = rand(16, width - 16);
        y = rand(height * 0.10, height * 0.88);
      }

      const initRoll = Math.random();
      let initGlowState, initGlowDur, initGlowTimer, initBrightness;
      const initPeak = archetype === 'drifter' ? rand(0.36, 0.56) : rand(0.46, 0.72);
      if (initRoll < 0.28) {
        initGlowState = 'hold';
        initGlowDur = rand(2.2, 4.4);
        initGlowTimer = rand(0.8, initGlowDur);
        initBrightness = initPeak;
      } else if (initRoll < 0.62) {
        initGlowState = 'decay';
        initGlowDur = rand(5.0, 8.2);
        initGlowTimer = rand(1.6, initGlowDur);
        initBrightness = rand(0.28, initPeak);
      } else if (initRoll < 0.84) {
        initGlowState = 'dark';
        initGlowDur = rand(2.4, 5.0);
        initGlowTimer = rand(0.6, initGlowDur);
        initBrightness = rand(0.11, 0.16);
      } else {
        initGlowState = 'rise';
        initGlowDur = rand(1.5, 2.5);
        initGlowTimer = rand(0.4, initGlowDur);
        initBrightness = rand(0.14, 0.30);
      }

      return {
        id: nextFlyId++,
        x,
        y,
        archetype,
        depth,
        radius,
        color: pickColor(CONFIG.palette),
        angle: rand(0, Math.PI * 2),
        turnSeedA: rand(0, Math.PI * 2),
        turnSeedB: rand(0, Math.PI * 2),
        turnFreqA: rand(0.18, 0.52),
        turnFreqB: rand(0.45, 0.95),
        baseSpeed,
        speedMult: 1.0,
        moveState: 'cruise',
        moveTimer: rand(2.0, 6.0),
        orbitDir: Math.random() < 0.5 ? 1 : -1,
        orbitRadius: rand(26, 98),
        orbitAngle: rand(0, Math.PI * 2),
        glowState: initGlowState,
        glowTimer: initGlowTimer,
        glowDur: initGlowDur,
        glowPeak: initPeak,
        glowFloor: rand(0.11, 0.16),
        cyclesLeft: Math.floor(rand(3, 6)),
        brightness: initBrightness,
        trail: []
      };
    }

    function initFireflies() {
      const areaFactor = clamp((width * height) / (1440 * 900), 0.72, 1.25);
      const target = Math.floor(34 * areaFactor);
      fireflies = [];
      for (let i = 0; i < target; i++) fireflies.push(createFirefly());
    }

    function triggerGathering() {
      if (fireflies.length < 9) return;
      const gx = rand(width * 0.22, width * 0.78);
      const gy = rand(height * 0.24, height * (CONFIG.showGrass ? 0.66 : 0.74));
      const count = Math.random() < 0.5 ? 8 : 9;

      const sorted = fireflies
        .slice()
        .sort((a, b) => Math.hypot(a.x - gx, a.y - gy) - Math.hypot(b.x - gx, b.y - gy));

      gathering.memberIds.clear();
      for (let i = 0; i < count; i++) {
        const f = sorted[i];
        gathering.memberIds.add(f.id);
        f.orbitRadius = rand(24, 96);
        f.orbitAngle = Math.atan2(f.y - gy, f.x - gx);
        if ((f.glowState === 'dark' || f.glowState === 'rest') && f.glowTimer > 1.8) {
          f.glowTimer = rand(0.2, 1.5);
        }
      }

      gathering.active = true;
      gathering.x = gx;
      gathering.y = gy;
      gathering.radius = rand(82, 118);
      gathering.duration = rand(7.0, 10.2);
      gathering.timer = 0;
    }

    function updateGathering(dt) {
      if (!gathering.active) {
        gathering.nextIn -= dt;
        if (gathering.nextIn <= 0) {
          triggerGathering();
          gathering.nextIn = rand(11.0, 20.0);
        }
      } else {
        gathering.timer += dt;
        gathering.x = clamp(gathering.x + Math.sin(elapsedTime * 0.35) * 8 * dt, width * 0.18, width * 0.82);
        gathering.y = clamp(gathering.y + Math.cos(elapsedTime * 0.28) * 6 * dt, height * 0.20, height * 0.76);
        if (gathering.timer >= gathering.duration) {
          gathering.active = false;
          gathering.memberIds.clear();
        }
      }
    }

    function spawnSingleVisitor(baseX, baseY, baseAngle) {
      if (destroyed || visitors.length >= 14) return;
      const x = baseX + rand(-24, 24);
      const y = clamp(baseY + rand(-52, 52), height * 0.12, height * 0.86);
      visitors.push({
        x,
        y,
        angle: baseAngle + rand(-0.24, 0.24),
        turnSeed: rand(0, Math.PI * 2),
        curveRate: rand(-0.36, 0.36),
        waveFreq: rand(0.75, 1.55),
        waveAmp: rand(0.35, 0.76),
        dashDur: rand(1.0, 1.65),
        speed: rand(72, 114),
        cruiseSpeed: rand(11, 22),
        radius: rand(2.0, 2.9),
        color: pickColor(CONFIG.palette),
        age: 0,
        maxAge: rand(48.0, 78.0),
        glowState: 'rise',
        glowTimer: rand(1.2, 1.9),
        glowDur: 1.5,
        glowPeak: rand(0.50, 0.74),
        glowFloor: rand(0.12, 0.17),
        brightness: 0.16,
        trail: []
      });
    }

    function spawnEdgeVisitorGroup() {
      const edgeRoll = Math.random();
      let baseX, baseY, baseAngle;
      if (edgeRoll < 0.44) {
        baseX = -16;
        baseY = rand(height * 0.18, height * 0.78);
        baseAngle = rand(-0.38, 0.34);
      } else if (edgeRoll < 0.88) {
        baseX = width + 16;
        baseY = rand(height * 0.18, height * 0.78);
        baseAngle = Math.PI + rand(-0.34, 0.38);
      } else {
        const fromLeft = Math.random() < 0.5;
        baseX = fromLeft ? rand(width * 0.10, width * 0.36) : rand(width * 0.64, width * 0.90);
        baseY = height + 16;
        baseAngle = fromLeft ? rand(-1.12, -0.58) : rand(-2.52, -1.98);
      }

      const r = Math.random();
      const groupSize = r < 0.24 ? 1 : (r < 0.66 ? 2 : (r < 0.94 ? 3 : 4));
      for (let i = 0; i < groupSize; i++) {
        const delayMs = i === 0 ? 0 : Math.floor(rand(140, 520) * i);
        if (delayMs === 0) {
          spawnSingleVisitor(baseX, baseY, baseAngle);
        } else {
          setTimeout(function () {
            spawnSingleVisitor(baseX, baseY, baseAngle);
          }, delayMs);
        }
      }
    }

    function initGrass() {
      grassBlades = [];
      if (!CONFIG.showGrass) return;
      const step = Math.max(6, Math.floor(width / 225));
      for (let x = -12; x < width + 20; x += rand(step * 0.65, step * 1.35)) {
        const isTallReed = Math.random() < 0.32;
        grassBlades.push({
          x,
          height: isTallReed ? rand(92, 168) : rand(34, 78),
          width: isTallReed ? rand(1.6, 2.8) : rand(1.1, 2.2),
          lean: rand(-18, 18),
          swayAmp: isTallReed ? rand(7.5, 14.5) : rand(3.5, 7.5),
          swayFreq: rand(0.45, 1.05),
          swayPhase: rand(0, Math.PI * 2),
          hasSeedHead: isTallReed && Math.random() < 0.58
        });
      }
    }

    function resizeCanvas() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (flyClusters.length === 0) initFlyClusters();
      initStars();
      initBokeh();
      initGrass();
      if (fireflies.length === 0) initFireflies();
    }

    function triggerBreeze() {
      breeze.active = true;
      breeze.dir = Math.random() < 0.5 ? 1 : -1;
      breeze.targetStrength = rand(0.55, 1.0);
      breeze.duration = rand(2.8, 5.2);
      breeze.timer = 0;
    }

    function updateBreeze(dt) {
      if (!breeze.active) {
        breeze.nextIn -= dt;
        breeze.strength = Math.max(0, breeze.strength - dt * 0.6);
        if (breeze.nextIn <= 0) {
          triggerBreeze();
          breeze.nextIn = rand(9.0, 22.0);
        }
      } else {
        breeze.timer += dt;
        const p = clamp(breeze.timer / breeze.duration, 0, 1);
        breeze.strength = Math.sin(p * Math.PI) * breeze.targetStrength;
        if (breeze.timer >= breeze.duration) {
          breeze.active = false;
          breeze.strength = 0;
        }
      }
    }

    function drawBackgroundAndMist(t) {
      const bgGrad = ctx.createLinearGradient(0, 0, width * 0.28, height);
      bgGrad.addColorStop(0, CONFIG.bgTop);
      bgGrad.addColorStop(0.52, CONFIG.bgMid);
      bgGrad.addColorStop(1, CONFIG.bgBottom);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const shiftX = Math.sin(t * 0.06) * width * 0.035;
      const shiftY = Math.cos(t * 0.05) * height * 0.025;
      const neb = ctx.createRadialGradient(
        width * 0.78 + shiftX, height * 0.16 + shiftY, 10,
        width * 0.78 + shiftX, height * 0.16 + shiftY, Math.max(width, height) * 0.54
      );
      neb.addColorStop(0, CONFIG.nebulaA);
      neb.addColorStop(0.55, CONFIG.nebulaB);
      neb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, width, height);

      const mX = width * (0.30 + Math.sin(t * 0.07) * 0.07);
      const mY = height * (0.78 + Math.cos(t * 0.06) * 0.04);
      const mist = ctx.createRadialGradient(mX, mY, 10, mX, mY, width * 0.42);
      mist.addColorStop(0, CONFIG.mistA);
      mist.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, 0, width, height);
    }

    // 静止无光晕繁星：仅做透明度明暗呼吸，绝不叠加任何光晕
    function drawStars(t) {
      if (stars.length === 0) return;
      const rgb = CONFIG.starColor;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const twinkle = 0.24 + 0.76 * (0.5 + 0.5 * Math.sin(t * s.twinkleSpeed + s.phase));
        ctx.fillStyle = 'rgba(' + rgb + ', ' + (s.baseAlpha * twinkle).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 自适应等距同心阶梯光圈（小萤火 2 圈、中大萤火 3 圈 + 柔边圆核）
    function drawConcentricAperture(x, y, baseR, depth, color, brightness) {
      const { r, g, b: bl } = color;
      const b = Math.min(1, brightness);
      const scale = 0.84 + b * 0.40;
      const dFactor = 0.78 + depth * 0.30;

      const coreR = Math.max(1.15, baseR * 1.02 * scale * (0.86 + depth * 0.14));
      const ringStep = baseR * 2.25 * scale * dFactor;

      const sizeScore = baseR * (0.72 + depth * 0.28);
      const rings = sizeScore < 2.05
        ? [
            { step: 2.04, a: 0.030 },
            { step: 1.00, a: 0.042 }
          ]
        : [
            { step: 3.06, a: 0.026 },
            { step: 2.02, a: 0.032 },
            { step: 1.00, a: 0.040 }
          ];

      const depthAlpha = 0.68 + depth * 0.34;
      for (let i = 0; i < rings.length; i++) {
        const ringR = coreR + ringStep * rings[i].step;
        const ringA = Math.min(0.14, rings[i].a * b * depthAlpha);
        if (ringA < 0.002) continue;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, ringR);
        grad.addColorStop(0, 'rgba(' + r + ',' + g + ',' + bl + ',' + ringA.toFixed(3) + ')');
        grad.addColorStop(0.84, 'rgba(' + r + ',' + g + ',' + bl + ',' + (ringA * 0.95).toFixed(3) + ')');
        grad.addColorStop(0.94, 'rgba(' + r + ',' + g + ',' + bl + ',' + (ringA * 0.50).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(' + r + ',' + g + ',' + bl + ',0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, ringR, 0, Math.PI * 2);
        ctx.fill();
      }

      const coreMixR = Math.round(r * 0.52 + 255 * 0.48);
      const coreMixG = Math.round(g * 0.52 + 255 * 0.48);
      const coreMixB = Math.round(bl * 0.52 + 245 * 0.48);
      const coreA = Math.min(0.72, b * 0.76);
      const coreGrad = ctx.createRadialGradient(x, y, 0, x, y, coreR);
      coreGrad.addColorStop(0, 'rgba(' + coreMixR + ',' + coreMixG + ',' + coreMixB + ',' + coreA.toFixed(3) + ')');
      coreGrad.addColorStop(0.64, 'rgba(' + coreMixR + ',' + coreMixG + ',' + coreMixB + ',' + (coreA * 0.90).toFixed(3) + ')');
      coreGrad.addColorStop(0.88, 'rgba(' + coreMixR + ',' + coreMixG + ',' + coreMixB + ',' + (coreA * 0.36).toFixed(3) + ')');
      coreGrad.addColorStop(1, 'rgba(' + coreMixR + ',' + coreMixG + ',' + coreMixB + ',0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(x, y, coreR, 0, Math.PI * 2);
      ctx.fill();
    }

    function updateAndDrawBokeh(dt, t) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < bokehDrops.length; i++) {
        const b = bokehDrops[i];
        const driftX = Math.sin(t * 0.22 + b.driftSeed) * 6 + breeze.dir * breeze.strength * 14;
        b.x += (b.vx + driftX) * dt;
        b.y += b.vy * dt;

        if (b.x < -b.r * 2) b.x = width + b.r * 2;
        if (b.x > width + b.r * 2) b.x = -b.r * 2;
        if (b.y < -b.r * 2) b.y = height + b.r * 1.5;

        b.phase += dt / b.period;
        const pulse = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(b.phase * Math.PI * 2));
        const alpha = b.maxAlpha * pulse;

        const layers = b.r < 32
          ? [
              { r: b.r * 1.00, a: alpha * 0.44 },
              { r: b.r * 0.50, a: alpha * 0.58 }
            ]
          : [
              { r: b.r * 1.00, a: alpha * 0.36 },
              { r: b.r * 0.67, a: alpha * 0.44 },
              { r: b.r * 0.34, a: alpha * 0.54 }
            ];
        for (let k = 0; k < layers.length; k++) {
          const lr = layers[k].r;
          const la = layers[k].a;
          const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, lr);
          grad.addColorStop(0, 'rgba(' + b.color.r + ',' + b.color.g + ',' + b.color.b + ',' + la.toFixed(3) + ')');
          grad.addColorStop(0.84, 'rgba(' + b.color.r + ',' + b.color.g + ',' + b.color.b + ',' + (la * 0.94).toFixed(3) + ')');
          grad.addColorStop(0.95, 'rgba(' + b.color.r + ',' + b.color.g + ',' + b.color.b + ',' + (la * 0.48).toFixed(3) + ')');
          grad.addColorStop(1, 'rgba(' + b.color.r + ',' + b.color.g + ',' + b.color.b + ',0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(b.x, b.y, lr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    function stepBioGlow(f, dt, inGathering) {
      f.glowTimer -= dt;
      const activeFloor = inGathering ? Math.max(0.15, f.glowFloor) : f.glowFloor;

      if (f.glowState === 'rise') {
        const p = 1 - clamp(f.glowTimer / f.glowDur, 0, 1);
        const ease = p * p * (3 - 2 * p);
        f.brightness = activeFloor + (f.glowPeak - activeFloor) * ease;
        if (f.glowTimer <= 0) {
          f.glowState = 'hold';
          f.glowDur = inGathering ? rand(2.6, 4.6) : rand(2.2, 4.4);
          f.glowTimer = f.glowDur;
        }
      } else if (f.glowState === 'hold') {
        const p = 1 - clamp(f.glowTimer / f.glowDur, 0, 1);
        const gentleWave = Math.sin(p * Math.PI) * 0.04;
        f.brightness = clamp(f.glowPeak + gentleWave, activeFloor, 0.80);
        if (f.glowTimer <= 0) {
          f.glowState = 'decay';
          f.glowDur = inGathering ? rand(4.8, 7.6) : rand(5.2, 8.6);
          f.glowTimer = f.glowDur;
        }
      } else if (f.glowState === 'decay') {
        const p = 1 - clamp(f.glowTimer / f.glowDur, 0, 1);
        const smoothFall = 0.5 * (1 + Math.cos(Math.PI * p));
        f.brightness = activeFloor + (f.glowPeak - activeFloor) * Math.pow(smoothFall, 1.08);
        if (f.glowTimer <= 0) {
          f.cyclesLeft -= 1;
          if (f.cyclesLeft <= 0 && !inGathering) {
            f.glowState = 'rest';
            f.glowDur = rand(4.2, 8.0);
            f.glowTimer = f.glowDur;
            f.cyclesLeft = Math.floor(rand(3, 6));
          } else {
            f.glowState = 'dark';
            f.glowDur = inGathering ? rand(1.8, 3.6) : rand(2.4, 5.2);
            f.glowTimer = f.glowDur;
          }
        }
      } else if (f.glowState === 'dark') {
        f.brightness += (activeFloor - f.brightness) * Math.min(1, dt * 1.6);
        if (f.glowTimer <= 0) {
          f.glowState = 'rise';
          f.glowDur = rand(1.5, 2.5);
          f.glowTimer = f.glowDur;
          f.glowPeak = inGathering ? rand(0.54, 0.78) : (f.archetype === 'drifter' ? rand(0.36, 0.56) : rand(0.46, 0.72));
        }
      } else {
        f.brightness += (0.012 - f.brightness) * Math.min(1, dt * 1.1);
        if (f.glowTimer <= 0) {
          f.glowState = 'rise';
          f.glowDur = rand(1.8, 2.8);
          f.glowTimer = f.glowDur;
          f.glowPeak = inGathering ? rand(0.54, 0.78) : (f.archetype === 'drifter' ? rand(0.36, 0.56) : rand(0.46, 0.72));
        }
      }
    }

    function updateAndDrawFireflies(dt, t) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        const inGathering = gathering.active && gathering.memberIds.has(f.id);

        let vx, vy;
        if (inGathering) {
          f.orbitAngle += f.orbitDir * dt * rand(0.22, 0.38);
          const targetX = gathering.x + Math.cos(f.orbitAngle) * f.orbitRadius;
          const targetY = gathering.y + Math.sin(f.orbitAngle) * (f.orbitRadius * 0.78);
          const dx = targetX - f.x;
          const dy = targetY - f.y;
          const dist = Math.hypot(dx, dy);
          const pullSpeed = clamp(dist * 0.52, 10, 46);
          const desiredAngle = Math.atan2(dy, dx);
          let diff = desiredAngle - f.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          f.angle += diff * Math.min(1, dt * 2.2);
          vx = Math.cos(f.angle) * pullSpeed;
          vy = Math.sin(f.angle) * pullSpeed;
        } else {
          f.moveTimer -= dt;
          if (f.moveTimer <= 0) {
            const r = Math.random();
            if (f.moveState !== 'cruise') {
              f.moveState = 'cruise';
              f.moveTimer = rand(2.6, 6.2);
            } else if (r < 0.32) {
              f.moveState = 'slow';
              f.moveTimer = rand(1.8, 4.4);
            } else if (r < 0.56 && (f.archetype === 'glider' || f.archetype === 'sprinter' || f.archetype === 'cruiser')) {
              f.moveState = 'dart';
              f.moveTimer = rand(1.0, 2.2);
            } else {
              f.moveTimer = rand(2.2, 5.2);
            }
          }

          const targetMult =
            f.moveState === 'slow' ? 0.70
              : f.moveState === 'dart' ? (f.archetype === 'sprinter' ? 1.48 : 1.32)
              : 1.0;
          f.speedMult += (targetMult - f.speedMult) * Math.min(1, dt * 1.8);

          const angularNoise =
            Math.sin(t * f.turnFreqA + f.turnSeedA) * 0.80 +
            Math.cos(t * f.turnFreqB + f.turnSeedB) * 0.50;
          f.angle += angularNoise * dt * 0.95;

          const spd = f.baseSpeed * f.speedMult;
          const windPushX = breeze.dir * breeze.strength * (18 + f.depth * 22);
          const windPushY = -breeze.strength * (3 + f.depth * 5);

          vx = Math.cos(f.angle) * spd + windPushX;
          vy = Math.sin(f.angle) * spd - 2.8 * f.depth + windPushY;
        }

        f.x += vx * dt;
        f.y += vy * dt;

        const pad = 42;
        if (!inGathering) {
          let wrapped = false;
          if (f.x < -pad) { f.x = width + pad * 0.7; wrapped = true; }
          else if (f.x > width + pad) { f.x = -pad * 0.7; wrapped = true; }
          if (f.y < -pad) { f.y = height + pad * 0.7; wrapped = true; }
          else if (f.y > height + pad) { f.y = -pad * 0.7; wrapped = true; }
          if (wrapped) f.trail.length = 0;
        }

        stepBioGlow(f, dt, inGathering);
        const b = f.brightness;

        const maxTrail = f.moveState === 'dart' ? 12 : (f.archetype === 'glider' ? 8 : 4);
        if (maxTrail > 1 && b > 0.18) {
          const last = f.trail[f.trail.length - 1];
          if (!last || Math.hypot(f.x - last.x, f.y - last.y) > 2.8) {
            f.trail.push({ x: f.x, y: f.y, a: b });
            while (f.trail.length > maxTrail) f.trail.shift();
          }
        } else if (f.trail.length > 0) {
          f.trail.shift();
        }

        if (b <= 0.008) continue;

        const { r, g, b: bl } = f.color;
        if (f.trail.length > 1) {
          ctx.lineCap = 'round';
          for (let k = 1; k < f.trail.length; k++) {
            const p0 = f.trail[k - 1];
            const p1 = f.trail[k];
            if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > 96) continue;
            const ratio = k / f.trail.length;
            const segAlpha = Math.min(0.24, ratio * ratio * p1.a * 0.16);
            if (segAlpha < 0.008) continue;
            ctx.strokeStyle = 'rgba(' + r + ',' + g + ',' + bl + ',' + segAlpha.toFixed(3) + ')';
            ctx.lineWidth = Math.max(0.55, f.radius * ratio * 0.7);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        }

        drawConcentricAperture(f.x, f.y, f.radius, f.depth, f.color, b);
      }

      if (!prefersReducedMotion) {
        visitorSchedule.nextIn -= dt;
        if (visitorSchedule.nextIn <= 0) {
          spawnEdgeVisitorGroup();
          visitorSchedule.nextIn = rand(6.0, 11.5);
        }
      }

      for (let i = visitors.length - 1; i >= 0; i--) {
        const v = visitors[i];
        v.age += dt;

        if (v.age > v.dashDur) {
          v.speed += (v.cruiseSpeed - v.speed) * Math.min(1, dt * 1.45);
          const wander = Math.sin(v.age * v.waveFreq + v.turnSeed) * v.waveAmp + v.curveRate * 0.42;
          v.angle += wander * dt;

          if (v.age < v.maxAge - 5.5) {
            const margin = 84;
            if (v.x < margin || v.x > width - margin || v.y < margin || v.y > height - margin) {
              const toCenter = Math.atan2(height * 0.5 - v.y, width * 0.5 - v.x);
              let diff = toCenter - v.angle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              v.angle += diff * Math.min(1, dt * 1.8);
            }
          }
        } else {
          v.speed += (v.cruiseSpeed * 1.8 - v.speed) * Math.min(1, dt * 0.28);
          v.angle += v.curveRate * 0.28 * dt;
        }

        v.x += Math.cos(v.angle) * v.speed * dt;
        v.y += Math.sin(v.angle) * v.speed * dt;

        v.glowTimer -= dt;
        if (v.glowState === 'rise') {
          const p = 1 - clamp(v.glowTimer / v.glowDur, 0, 1);
          v.brightness = v.glowFloor + (v.glowPeak - v.glowFloor) * (p * p * (3 - 2 * p));
          if (v.glowTimer <= 0) {
            v.glowState = 'hold';
            v.glowDur = rand(2.2, 4.0);
            v.glowTimer = v.glowDur;
          }
        } else if (v.glowState === 'hold') {
          const p = 1 - clamp(v.glowTimer / v.glowDur, 0, 1);
          v.brightness = clamp(v.glowPeak + Math.sin(p * Math.PI) * 0.04, v.glowFloor, 0.78);
          if (v.glowTimer <= 0) {
            v.glowState = 'decay';
            v.glowDur = rand(4.8, 7.8);
            v.glowTimer = v.glowDur;
          }
        } else if (v.glowState === 'decay') {
          const p = 1 - clamp(v.glowTimer / v.glowDur, 0, 1);
          const smoothFall = 0.5 * (1 + Math.cos(Math.PI * p));
          v.brightness = v.glowFloor + (v.glowPeak - v.glowFloor) * Math.pow(smoothFall, 1.08);
          if (v.glowTimer <= 0) {
            v.glowState = 'dark';
            v.glowTimer = rand(2.2, 4.4);
          }
        } else {
          v.brightness += (v.glowFloor - v.brightness) * Math.min(1, dt * 1.6);
          if (v.glowTimer <= 0) {
            v.glowState = 'rise';
            v.glowDur = rand(1.4, 2.2);
            v.glowTimer = v.glowDur;
            v.glowPeak = rand(0.46, 0.72);
          }
        }

        const fadeOut = clamp((v.maxAge - v.age) / 5.5, 0, 1);
        const brightness = v.brightness * fadeOut;

        const speedNorm = clamp((v.speed - v.cruiseSpeed) / 90, 0, 1);
        const desiredTrailLen = Math.floor(7 + speedNorm * 15);
        const last = v.trail[v.trail.length - 1];
        if (!last || Math.hypot(v.x - last.x, v.y - last.y) > 2.8) {
          v.trail.push({ x: v.x, y: v.y, a: brightness });
        }
        while (v.trail.length > desiredTrailLen) v.trail.shift();

        const { r, g, b: bl } = v.color;
        if (v.trail.length > 1) {
          ctx.lineCap = 'round';
          for (let k = 1; k < v.trail.length; k++) {
            const p0 = v.trail[k - 1];
            const p1 = v.trail[k];
            if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > 96) continue;
            const ratio = k / v.trail.length;
            const tailAlpha = Math.min(0.62, Math.pow(ratio, 1.7) * p1.a * (0.28 + speedNorm * 0.32));
            if (tailAlpha < 0.01) continue;
            ctx.strokeStyle = 'rgba(' + r + ',' + g + ',' + bl + ',' + tailAlpha.toFixed(3) + ')';
            ctx.lineWidth = Math.max(0.65, v.radius * ratio * 0.95);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        }

        if (brightness > 0.008) {
          drawConcentricAperture(v.x, v.y, v.radius, 0.95, v.color, brightness);
        }

        const outOfBounds = v.x < -140 || v.x > width + 140 || v.y < -140 || v.y > height + 140;
        if (v.age >= v.maxAge || (v.age > 3.5 && outOfBounds)) {
          visitors.splice(i, 1);
        }
      }

      if (prefersReducedMotion) {
        notifyStatus('已减弱动效');
      } else if (gathering.active) {
        notifyStatus('萤火聚集中 (' + gathering.memberIds.size + '只)');
      } else {
        notifyStatus('下次聚集 ~' + Math.max(1, Math.ceil(gathering.nextIn)) + 's');
      }

      ctx.restore();
    }

    function drawGrassSilhouette(t) {
      if (!CONFIG.showGrass) return;
      const rgb = CONFIG.grassColor;

      const bottomGrad = ctx.createLinearGradient(0, height - 165, 0, height);
      bottomGrad.addColorStop(0, 'rgba(' + rgb + ', 0)');
      bottomGrad.addColorStop(1, 'rgba(' + rgb + ', 0.60)');
      ctx.fillStyle = bottomGrad;
      ctx.fillRect(0, height - 165, width, 165);

      ctx.fillStyle = 'rgba(' + rgb + ', 0.84)';
      for (let i = 0; i < grassBlades.length; i++) {
        const g = grassBlades[i];
        const waveLag = (breeze.dir > 0 ? g.x : (width - g.x)) * 0.0045;
        const gustBend = breeze.dir * breeze.strength * (g.height * 0.25) * (0.72 + 0.28 * Math.sin(t * 2.8 - waveLag));
        const idleSway = Math.sin(t * g.swayFreq + g.swayPhase) * g.swayAmp;
        const totalSway = idleSway + gustBend;

        const baseX = g.x;
        const baseY = height + 4;
        const tipX = baseX + g.lean + totalSway;
        const tipY = height - g.height + Math.abs(gustBend) * 0.14;
        const ctrlX = baseX + (g.lean + totalSway) * 0.36;
        const ctrlY = height - g.height * 0.56;

        ctx.beginPath();
        ctx.moveTo(baseX - g.width * 0.5, baseY);
        ctx.quadraticCurveTo(ctrlX - g.width * 0.2, ctrlY, tipX, tipY);
        ctx.quadraticCurveTo(ctrlX + g.width * 0.25, ctrlY, baseX + g.width * 0.5, baseY);
        ctx.closePath();
        ctx.fill();

        if (g.hasSeedHead) {
          ctx.beginPath();
          ctx.ellipse(tipX, tipY + 4, g.width * 1.25, 8.5, (g.lean + totalSway) * 0.015, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    let lastFrameTime = 0;
    function animate(timestamp) {
      if (destroyed) return;
      if (!lastFrameTime) lastFrameTime = timestamp;
      const dt = Math.min((timestamp - lastFrameTime) / 1000, 0.05);
      lastFrameTime = timestamp;
      if (!prefersReducedMotion) {
        elapsedTime += dt;
        updateBreeze(dt);
        updateGathering(dt);
      }

      drawBackgroundAndMist(elapsedTime);
      drawStars(elapsedTime);
      updateAndDrawBokeh(prefersReducedMotion ? 0 : dt, elapsedTime);
      updateAndDrawFireflies(prefersReducedMotion ? 0 : dt, elapsedTime);
      drawGrassSilhouette(elapsedTime);

      rafId = requestAnimationFrame(animate);
    }

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    rafId = requestAnimationFrame(animate);

    return {
      triggerVisitorGroup: function () {
        spawnEdgeVisitorGroup();
      },
      triggerGathering: function () {
        triggerGathering();
        gathering.nextIn = rand(11.0, 20.0);
      },
      triggerBreeze: function () {
        triggerBreeze();
      },
      destroy: function () {
        destroyed = true;
        if (rafId) cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resizeCanvas);
      }
    };
  }

  initFirefliesBackground.PRESETS = PRESETS;
  global.initFirefliesBackground = initFirefliesBackground;
})(window);
