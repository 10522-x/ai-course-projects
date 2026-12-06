/**
 * 《风吹草海 · 阿勒泰无限横摇长卷》—— 动态桌面壁纸 & 禅意牧羊番茄钟
 *
 * 视差四平面：
 * - Plane 1 (0.30x): 360° 无缝晴空积雨云与阿勒泰雪峰（支持晨雾/午后/落日/星河夜牧四档天色）
 * - Plane 2 (1.00x): 360° 无缝草坡长卷（孤树草坡 → 溪谷松林 → 远山毡房野花海）
 *                    含行进草海风浪、林冠摇曳、碧溪碎银波光、夜间毡房暖灯与云隙金斑
 * - Plane 2.5 (1.00x): 60 只写意水彩羊群（含 12 只小羊羔）、护群牧羊犬、点羊微互动、
 *                      碧溪避水逻辑、毡房炊烟、夜间萤火虫与高空飞鸟
 * - Plane 3 (1.32x): 底部柔焦水彩草穗与野花
 *
 * 桌面壁纸与番茄钟特性：
 * - 电影感 3.6 秒「云海俯降入画」开场镜头 + 淡雅题字轻雾
 * - 羊群居中慢跟拍纪录片镜头（自动剔除落单羊 + 中心死区 + 临界阻尼限速）
 * - 禅意牧羊番茄钟（按 T 呼出）：专注期羊群静谧慢牧，完成时清越风铃并自动转场歇息 5 分钟
 * - 一键生成阿勒泰水彩明信片 PNG（按 P）
 * - 原生兼容 Steam Wallpaper Engine 与 Windows 免费 Lively Wallpaper 侧边栏自定义属性
 */
(function (global) {
  'use strict';

  const ALTAI = (global.ALTAI = global.ALTAI || {});
  const OVERSCAN = 1.032;
  const IDLE_TAKEOVER_SEC = 15.0;
  const ASSET_VER = 'v=20261202';
  const BG_PARALLAX = 0.30;
  const FG_PARALLAX = 1.32;

  // 纪录片长镜头节奏参数（围绕羊群主群缓慢跟随）
  const CAM_SMOOTH_TIME = 3.2;
  const CAM_MAX_SPEED_FOLLOW = 0.0085;
  const CAM_MAX_SPEED_RETURN = 0.040;
  const CAM_DEAD_ZONE = 0.006;
  const BASE_MIGRATE_SPEED = 0.0040;
  const MIGRATE_LEASH = 0.042;

  const TIME_MODES = ['auto', 'afternoon', 'sunset', 'night', 'morning'];
  const TIME_LABELS = {
    auto: '自动随本地时间',
    morning: '晨雾清晓',
    afternoon: '晴空午后',
    sunset: '落日金风',
    night: '星河夜牧'
  };

  function wrap01(u) {
    return ((u % 1) + 1) % 1;
  }

  function wrapDelta(du) {
    return (((du + 0.5) % 1) + 1) % 1 - 0.5;
  }

  function smooth01(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  function smoothDamp(current, target, state, smoothTime, maxSpeed, dt) {
    const st = Math.max(0.0001, smoothTime);
    const omega = 2 / st;
    const x = omega * dt;
    const expK = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    let change = current - target;
    const maxChange = maxSpeed * st;
    change = Math.max(-maxChange, Math.min(maxChange, change));
    const clampedTarget = current - change;
    const temp = (state.v + omega * change) * dt;
    state.v = (state.v - omega * temp) * expK;
    let out = clampedTarget + (change + temp) * expK;
    if ((target - current > 0) === (out > target)) {
      out = target;
      state.v = 0;
    }
    return out;
  }

  function resolveAutoTimePreset() {
    const h = new Date().getHours() + new Date().getMinutes() / 60;
    if (h >= 5.5 && h < 9.0) return 'morning';
    if (h >= 9.0 && h < 17.0) return 'afternoon';
    if (h >= 17.0 && h < 20.0) return 'sunset';
    return 'night';
  }

  function moodWeightsFor(preset) {
    if (preset === 'morning') return { morning: 1, warmth: 0, night: 0 };
    if (preset === 'sunset')  return { morning: 0, warmth: 1, night: 0 };
    if (preset === 'night')   return { morning: 0, warmth: 0, night: 1 };
    return { morning: 0, warmth: 0, night: 0 };
  }

  // =========================================================================
  // WebGL 四档天色多平面无缝全景着色器（含晨雾、落日、星河夜空与毡房暖灯）
  // =========================================================================
  const VERT_SRC = `
    attribute vec2 aPos;
    varying vec2 vScreenUv;
    void main() {
      vScreenUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;
    uniform sampler2D uBackdrop;
    uniform sampler2D uMeadow;
    uniform sampler2D uMask;
    uniform float uTime;
    uniform float uCamLand;
    uniform float uCamBg;
    uniform vec2 uUvSpan;
    uniform float uUvMinY;
    uniform vec2 uParallax;
    uniform vec2 uCursorWorld;
    uniform vec2 uSunPatch;
    uniform float uMorning;
    uniform float uWarmth;
    uniform float uNight;
    uniform vec3 uYurtLight1;
    uniform vec3 uYurtLight2;
    varying vec2 vScreenUv;

    const float TWO_PI = 6.28318530718;

    float hash21(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.53);
      return fract(p.x * p.y);
    }

    float noise2D(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float seamlessCloudShadow(float u, float y, float t) {
      float a = u * TWO_PI - t * 0.036;
      vec2 ring = vec2(cos(a), sin(a)) * 2.25;
      float n1 = noise2D(ring * 1.15 + vec2(y * 2.6 - t * 0.015, y * 1.4));
      float n2 = noise2D(ring * 2.40 + vec2(-y * 3.2 + 7.1, y * 2.2 - t * 0.02));
      float n3 = noise2D(ring * 4.50 + vec2(y * 5.0 + 13.4, -y * 3.8));
      return n1 * 0.55 + n2 * 0.30 + n3 * 0.15;
    }

    // 360° 环形无缝星河（随 0.30x 远景夜空缓慢视差移动）
    vec3 starrySky(float u, float y, float t, float cloudBright) {
      float skyMask = smoothstep(0.46, 0.14, y);
      if (skyMask <= 0.001) return vec3(0.0);

      // 柔和银河斜带
      float ang = u * TWO_PI;
      float mwBand = exp(-pow((y - 0.19 - sin(ang * 2.0 + 0.6) * 0.06) * 9.0, 2.0));
      float mwNoise = noise2D(vec2(cos(ang) * 4.0 + 3.0, sin(ang) * 4.0 + y * 9.0));
      vec3 glow = vec3(0.14, 0.22, 0.38) * mwBand * (0.45 + 0.55 * mwNoise) * 0.55;

      // 双层闪烁繁星（严格整数周期 168 / 92，360° 零接缝）
      vec2 g1 = vec2(fract(u) * 168.0, y * 62.0);
      vec2 id1 = vec2(mod(floor(g1.x), 168.0), floor(g1.y));
      vec2 f1 = fract(g1) - 0.5;
      float r1 = hash21(id1 + 11.3);
      float s1 = 0.0;
      if (r1 > 0.86) {
        vec2 off = vec2(hash21(id1 + 2.7) - 0.5, hash21(id1 + 8.1) - 0.5) * 0.52;
        float d = length(f1 - off);
        float tw = 0.58 + 0.42 * sin(t * (1.8 + fract(r1 * 43.0) * 2.6) + r1 * 62.0);
        s1 = smoothstep(0.16, 0.02, d) * tw * smoothstep(0.86, 0.99, r1);
      }

      vec2 g2 = vec2(fract(u) * 92.0, y * 34.0);
      vec2 id2 = vec2(mod(floor(g2.x), 92.0), floor(g2.y));
      vec2 f2 = fract(g2) - 0.5;
      float r2 = hash21(id2 + 57.1);
      float s2 = 0.0;
      if (r2 > 0.91) {
        vec2 off = vec2(hash21(id2 + 4.3) - 0.5, hash21(id2 + 9.9) - 0.5) * 0.45;
        float d = length(f2 - off);
        float tw = 0.72 + 0.28 * sin(t * (1.3 + fract(r2 * 29.0) * 1.9) + r2 * 40.0);
        s2 = smoothstep(0.18, 0.015, d) * tw * 1.35;
      }

      vec3 starTint = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.93, 0.78), fract(r1 * 17.0));
      float cloudOcclude = 1.0 - smoothstep(0.55, 0.92, cloudBright) * 0.62;
      return (glow + starTint * (s1 * 0.85 + s2)) * skyMask * cloudOcclude;
    }

    vec3 yurtGlow(vec2 landUv, vec3 light, float t) {
      if (light.z <= 0.001) return vec3(0.0);
      float du = mod(landUv.x - light.x + 0.5, 1.0) - 0.5;
      vec2 d = vec2(du * 4.625, landUv.y - light.y);
      float d2 = dot(d, d);
      float flick = 0.91 + 0.09 * sin(t * 3.7 + light.x * 40.0) * cos(t * 2.1);
      float core = exp(-d2 * 13500.0);
      float halo = exp(-d2 * 780.0);
      return (vec3(1.0, 0.86, 0.50) * core * 1.05 + vec3(1.0, 0.54, 0.18) * halo * 0.42) * light.z * flick;
    }

    void main() {
      vec2 sc = vec2(vScreenUv.x - 0.5, 1.0 - vScreenUv.y);
      float baseY = clamp(uUvMinY + sc.y * uUvSpan.y, 0.002, 0.998);
      float baseU = fract(uCamLand + sc.x * uUvSpan.x);

      // 1. 采样 1.0x 草坡控制遮罩，计算 2.5D 微视差偏移
      float depth0 = texture2D(uMask, vec2(baseU, baseY)).b;
      vec2 landUv = vec2(
        fract(baseU + uParallax.x * (depth0 - 0.35)),
        clamp(baseY + uParallax.y * (depth0 - 0.35), 0.002, 0.998)
      );

      vec4 mask = texture2D(uMask, landUv);
      float grassW = mask.r;
      float treeW  = mask.g;
      float depth  = mask.b;
      float creekW = mask.a;

      // 2. 严格周期草海风浪 + 林冠摇曳 + 碧溪波光位移
      float angU = landUv.x * TWO_PI;
      float wave1 = sin(angU * 11.0 + landUv.y * 12.0 - uTime * 2.05);
      float wave2 = sin(angU * 23.0 - landUv.y * 18.0 - uTime * 2.95) * 0.45;
      float gustField = smoothstep(-0.25, 0.90, sin(angU * 3.0 + landUv.y * 2.5 - uTime * 1.12));
      float grassShiftX = (wave1 + wave2) * 0.00072 * (0.55 + gustField * 0.85) * grassW * (0.4 + depth * 0.9);
      float grassShiftY = cos(angU * 13.0 - uTime * 2.2) * 0.00072 * grassW * depth;

      float treeSwayX = sin(uTime * 1.55 + landUv.y * 16.0 + angU * 4.0) * 0.00086 * treeW;
      float treeSwayY = cos(uTime * 1.25 + angU * 6.0) * 0.00105 * treeW;

      float creekRipX = sin(angU * 44.0 + landUv.y * 62.0 - uTime * 3.4) * 0.00042 * creekW;
      float creekRipY = cos(angU * 31.0 - landUv.y * 46.0 + uTime * 2.7) * 0.00042 * creekW;

      float duCur = mod(landUv.x - uCursorWorld.x + 0.5, 1.0) - 0.5;
      vec2 toCur = vec2(duCur * 4.625, landUv.y - uCursorWorld.y);
      float dCur = length(toCur);
      float curActive = step(0.0, uCursorWorld.y);
      float curPush = exp(-dCur * dCur * 130.0) * grassW * curActive;
      vec2 curShift = normalize(toCur + vec2(0.0001)) * curPush * vec2(0.0015, 0.0042);

      vec2 finalLandUv = vec2(
        fract(landUv.x + grassShiftX + treeSwayX + creekRipX + curShift.x),
        clamp(landUv.y + grassShiftY + treeSwayY + creekRipY + curShift.y, 0.002, 0.998)
      );
      vec4 meadow = texture2D(uMeadow, finalLandUv);

      // 3. Plane 1 (0.30x 远景云山，有界呼吸漂移)
      float skyCloudZone = smoothstep(0.42, 0.16, baseY);
      float cloudDrift = (sin(uTime * 0.035) * 0.0055 + sin(uTime * 0.18 + baseY * 4.5) * 0.00045) * skyCloudZone;
      vec2 bgUv = vec2(
        fract(uCamBg + sc.x * uUvSpan.x - uParallax.x * 0.22 + cloudDrift),
        clamp(baseY - uParallax.y * 0.22, 0.002, 0.998)
      );
      vec3 skyMtn = texture2D(uBackdrop, bgUv).rgb;
      float skyLumRaw = dot(skyMtn, vec3(0.299, 0.587, 0.114));

      vec3 col = mix(skyMtn, meadow.rgb, meadow.a);
      float dayStrength = clamp(1.0 - uNight * 0.85, 0.15, 1.0);

      // 4. 草浪波光 + 碧溪波光
      float shimmer = clamp((wave1 * 0.5 + 0.5) * gustField, 0.0, 1.0) * grassW;
      vec3 shimmerTint = mix(vec3(0.96, 1.0, 0.68), vec3(1.0, 0.78, 0.38), uWarmth);
      shimmerTint = mix(shimmerTint, vec3(0.55, 0.74, 0.98), uNight);
      col += shimmerTint * shimmer * (0.056 + uWarmth * 0.052 - uNight * 0.028);

      float glintWave = sin(angU * 96.0 - uTime * 3.7 + landUv.y * 88.0) *
                        cos(angU * 61.0 + uTime * 2.6 - landUv.y * 54.0);
      float creekSparkle = pow(max(0.0, glintWave), 2.8) * creekW;
      vec3 glintTint = mix(vec3(0.95, 1.0, 1.0), vec3(1.0, 0.86, 0.56), uWarmth);
      glintTint = mix(glintTint, vec3(0.76, 0.88, 1.0), uNight);
      col += glintTint * creekSparkle * (0.38 + uWarmth * 0.14 - uNight * 0.12);

      // 5. 环形云影 + 云隙金斑
      float cloudShadow = smoothstep(0.45, 0.76, seamlessCloudShadow(landUv.x, landUv.y, uTime));
      vec3 shadowColor = mix(vec3(0.75, 0.85, 0.96), vec3(0.76, 0.68, 0.88), uWarmth);
      col = mix(col, col * shadowColor, cloudShadow * grassW * 0.30 * dayStrength);

      float duSun = mod(landUv.x - uSunPatch.x + 0.5, 1.0) - 0.5;
      vec2 spDiff = vec2(duSun * 3.1, (landUv.y - uSunPatch.y) * 2.55);
      float sunSpot = exp(-dot(spDiff, spDiff) * 20.0) * grassW;
      vec3 spotTint = mix(vec3(1.0, 0.98, 0.72), vec3(1.0, 0.76, 0.36), uWarmth);
      spotTint = mix(spotTint, vec3(0.45, 0.62, 0.92), uNight);
      col += spotTint * sunSpot * (0.090 + uWarmth * 0.062 - uNight * 0.045);

      // 6. 晨雾清晓调色与山谷流动薄雾
      if (uMorning > 0.001) {
        vec3 dawnTint = col * vec3(0.96, 1.01, 1.06) + vec3(0.05, 0.04, 0.01) * smoothstep(0.45, 0.10, baseY);
        float mistWave = 0.72 + 0.28 * sin(angU * 4.0 - uTime * 0.22 + baseY * 10.0);
        float valleyMist = exp(-pow((baseY - 0.56) * 7.2, 2.0)) * mistWave;
        float farHaze = smoothstep(0.78, 0.45, baseY) * 0.16;
        vec3 mistCol = vec3(0.86, 0.93, 0.96);
        vec3 morn = mix(dawnTint, mistCol, clamp(valleyMist * 0.42 + farHaze, 0.0, 0.52));
        col = mix(col, morn, uMorning);
      }

      // 7. 落日橘子海金风调色
      if (uWarmth > 0.001) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 warmHighlight = col * vec3(1.18, 0.94, 0.68) + vec3(0.14, 0.04, -0.04) * smoothstep(0.35, 0.95, lum);
        vec3 twilightShadow = col * vec3(0.92, 0.82, 1.06);
        vec3 graded = mix(twilightShadow, warmHighlight, smoothstep(0.18, 0.78, lum));
        float horizonGlow = exp(-pow((baseY - 0.44) * 4.5, 2.0)) * (1.0 - meadow.a * 0.65);
        graded += vec3(0.98, 0.45, 0.18) * horizonGlow * 0.24;
        col = mix(col, graded, uWarmth);
      }

      // 8. 星河夜牧调色 + 繁星银河 + 远山月光 + 哈萨克毡房暖灯
      if (uNight > 0.001) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 nightSky = col * vec3(0.10, 0.16, 0.34) + vec3(0.015, 0.032, 0.075);
        // 积雨云顶缘柔白月光
        nightSky += vec3(0.16, 0.25, 0.42) * smoothstep(0.64, 0.96, lum) * 0.55;
        vec3 nightLand = col * vec3(0.17, 0.26, 0.36) + vec3(0.012, 0.024, 0.042);
        // 草坡月光微银边
        nightLand += vec3(0.09, 0.16, 0.26) * smoothstep(0.50, 0.88, lum) * 0.35;
        vec3 nightBase = mix(nightSky, nightLand, meadow.a);
        // 天空清透繁星（被树冠与山坡自然遮挡）
        nightBase += starrySky(bgUv.x, baseY, uTime, skyLumRaw) * (1.0 - meadow.a);
        // 柔和地平线月晕
        float moonHaze = exp(-pow((baseY - 0.48) * 5.8, 2.0)) * (1.0 - meadow.a * 0.55);
        nightBase += vec3(0.12, 0.20, 0.35) * moonHaze * 0.45;
        col = mix(col, nightBase, uNight);
      }

      // 9. 两座哈萨克毡房的温暖灯火（黄昏微亮，夜牧温暖点亮整个山坡！）
      float lanternOn = clamp(uNight * 1.05 + uWarmth * 0.36, 0.0, 1.0);
      if (lanternOn > 0.01) {
        vec3 glowSum = yurtGlow(landUv, uYurtLight1, uTime) + yurtGlow(landUv, uYurtLight2, uTime);
        col += glowSum * lanternOn * meadow.a;
      }

      // 10. 斜射丁达尔阳光（白天柔和、黄昏炽金、夜间转为微弱月光柱）
      float diag = (vScreenUv.x * 0.78 - (1.0 - vScreenUv.y) * 0.55) + 0.10;
      float beam1 = exp(-pow((diag - 0.02) * 14.0, 2.0));
      float beam2 = exp(-pow((diag + 0.15) * 11.0, 2.0)) * 0.72;
      float beam3 = exp(-pow((diag - 0.20) * 12.0, 2.0)) * 0.62;
      float beamFade = smoothstep(0.05, 0.35, baseY) * smoothstep(0.96, 0.48, baseY);
      float breath = 0.78 + 0.22 * sin(uTime * 0.55);
      vec3 beamCol = mix(vec3(1.0, 0.97, 0.82), vec3(1.0, 0.74, 0.38), uWarmth);
      beamCol = mix(beamCol, vec3(0.62, 0.78, 1.0), uNight);
      float beamAmt = (0.044 + uWarmth * 0.088 + uMorning * 0.024) * (1.0 - uNight * 0.55);
      col += beamCol * (beam1 + beam2 + beam3) * beamFade * breath * beamAmt;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  function loadImage(src, fallbackSrc) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        if (fallbackSrc) loadImage(fallbackSrc).then(resolve, reject);
        else reject(new Error('Failed to load ' + src));
      };
      img.src = src;
    });
  }

  function loadJSON(src) {
    return fetch(src).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' loading ' + src);
      return r.json();
    });
  }

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile error');
    }
    return sh;
  }

  function createSeamlessTexture(gl, isWebGL2, img) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, isWebGL2 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    return tex;
  }

  async function boot() {
    const preloader = document.getElementById('preloader');
    const loaderSub = document.getElementById('loader-sub');
    const openingVeil = document.getElementById('opening-veil');
    const whisperToast = document.getElementById('whisper-toast');

    let toastTimer = null;
    function showWhisper(text, ms) {
      if (!whisperToast) return;
      whisperToast.textContent = text;
      whisperToast.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => whisperToast.classList.remove('show'), ms || 2000);
    }

    let backdropImg, meadowImg, maskImg, meta;
    try {
      [backdropImg, meadowImg, maskImg, meta] = await Promise.all([
        loadImage('assets/pano_backdrop.webp?' + ASSET_VER, 'assets/pano_backdrop.jpg?' + ASSET_VER),
        loadImage('assets/pano_meadow.webp?' + ASSET_VER, 'assets/pano_meadow.png?' + ASSET_VER),
        loadImage('assets/pano_mask.png?' + ASSET_VER),
        global.ALTAI_PANO_META ? Promise.resolve(global.ALTAI_PANO_META) : loadJSON('assets/pano_meta.json?' + ASSET_VER)
      ]);
    } catch (err) {
      if (loaderSub) loaderSub.textContent = '全景画卷加载失败：' + err.message;
      return;
    }

    const bgCanvas = document.getElementById('bg-webgl');
    const lifeCanvas = document.getElementById('life-canvas');
    const glOpts = { antialias: true, alpha: false, powerPreference: 'high-performance' };
    let isWebGL2 = true;
    let gl = bgCanvas.getContext('webgl2', glOpts);
    if (!gl) {
      isWebGL2 = false;
      gl = bgCanvas.getContext('webgl', glOpts);
    }
    const ctx = lifeCanvas.getContext('2d');
    if (!gl) {
      if (loaderSub) loaderSub.textContent = '当前浏览器不支持 WebGL。';
      return;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (loaderSub) loaderSub.textContent = '着色器链接失败：' + gl.getProgramInfoLog(prog);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const texBackdrop = createSeamlessTexture(gl, isWebGL2, backdropImg);
    const texMeadow = createSeamlessTexture(gl, isWebGL2, meadowImg);
    const texMask = createSeamlessTexture(gl, isWebGL2, maskImg);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texBackdrop);
    gl.uniform1i(gl.getUniformLocation(prog, 'uBackdrop'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texMeadow);
    gl.uniform1i(gl.getUniformLocation(prog, 'uMeadow'), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texMask);
    gl.uniform1i(gl.getUniformLocation(prog, 'uMask'), 2);

    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uCamLand = gl.getUniformLocation(prog, 'uCamLand');
    const uCamBg = gl.getUniformLocation(prog, 'uCamBg');
    const uUvSpan = gl.getUniformLocation(prog, 'uUvSpan');
    const uUvMinY = gl.getUniformLocation(prog, 'uUvMinY');
    const uParallax = gl.getUniformLocation(prog, 'uParallax');
    const uCursorWorld = gl.getUniformLocation(prog, 'uCursorWorld');
    const uSunPatch = gl.getUniformLocation(prog, 'uSunPatch');
    const uMorning = gl.getUniformLocation(prog, 'uMorning');
    const uWarmth = gl.getUniformLocation(prog, 'uWarmth');
    const uNight = gl.getUniformLocation(prog, 'uNight');
    const uYurtLight1 = gl.getUniformLocation(prog, 'uYurtLight1');
    const uYurtLight2 = gl.getUniformLocation(prog, 'uYurtLight2');

    // 地表采样画布（给羊脚下实时绘制地形同色草丝遮挡）
    const PROBE_W = 512, PROBE_H = 110;
    let probePixels = null;
    try {
      const probeCanvas = document.createElement('canvas');
      probeCanvas.width = PROBE_W;
      probeCanvas.height = PROBE_H;
      const probeCtx = probeCanvas.getContext('2d');
      probeCtx.drawImage(meadowImg, 0, 0, PROBE_W, PROBE_H);
      probePixels = probeCtx.getImageData(0, 0, PROBE_W, PROBE_H).data;
    } catch (e) {
      probePixels = null; // 离线 file:// 安全降级
    }

    function sampleGround(wx, ny, warmth, night) {
      let r = 86, g = 140, b = 62;
      if (probePixels) {
        const u = wrap01(wx);
        const px = Math.max(0, Math.min(PROBE_W - 1, Math.floor(u * (PROBE_W - 1))));
        const py = Math.max(0, Math.min(PROBE_H - 1, Math.floor(ny * (PROBE_H - 1))));
        const idx = (py * PROBE_W + px) * 4;
        if (probePixels[idx + 3] >= 40) {
          r = probePixels[idx];
          g = probePixels[idx + 1];
          b = probePixels[idx + 2];
        }
      }
      if (warmth > 0.01) {
        r = Math.min(255, r * (1 + warmth * 0.16) + warmth * 12);
        g = Math.min(255, g * (1 - warmth * 0.04));
        b = Math.max(0, b * (1 - warmth * 0.24));
      }
      if (night > 0.01) {
        r = r * (1 - night * 0.78) + night * 8;
        g = g * (1 - night * 0.68) + night * 14;
        b = b * (1 - night * 0.52) + night * 24;
      }
      return { r: Math.round(r), g: Math.round(g), b: Math.round(b) };
    }

    // -------------------------------------------------------------------------
    // 环形地形查询（地平线、树荫、碧溪、毡房炊烟与夜灯）
    // -------------------------------------------------------------------------
    const walkHorizon = meta.walkHorizon || [];
    const nHor = walkHorizon.length;
    const creekPath = meta.creekPath || [];
    const shadeZones = meta.shadeZones || [];
    const yurtChimneys = meta.yurtChimneys || [];
    const yurtLights = meta.yurtLights || [[0.814, 0.656, 1.0], [0.794, 0.654, 0.85]];
    const pastureStops = meta.pastureStops || [];

    function getMinWalkY(wx) {
      if (!nHor) return 0.62;
      const f = wrap01(wx) * nHor;
      const i0 = Math.floor(f) % nHor;
      const i1 = (i0 + 1) % nHor;
      const t = f - Math.floor(f);
      return walkHorizon[i0] * (1 - t) + walkHorizon[i1] * t;
    }

    function getDepthAt(wx, ny) {
      const hy = getMinWalkY(wx);
      return Math.max(0, Math.min(1, (ny - hy + 0.07) / 0.48)) * 0.90;
    }

    function getShadeFactor(wx, ny) {
      let sh = 0;
      const u = wrap01(wx);
      for (let i = 0; i < shadeZones.length; i++) {
        const z = shadeZones[i];
        const dx = wrapDelta(u - z.u) / z.rx;
        const dy = (ny - z.y) / z.ry;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1.25) sh = Math.max(sh, Math.max(0, 1 - d2 * 0.8) * 0.44);
      }
      return sh;
    }

    function approxCloudShadow(wx, ny, t) {
      const a = wrap01(wx) * Math.PI * 2 - t * 0.036;
      const v =
        Math.sin(Math.cos(a) * 2.4 + ny * 3.1) * 0.5 +
        Math.cos(Math.sin(a) * 3.1 - ny * 2.6) * 0.35 +
        Math.sin((Math.cos(a) + ny) * 2.0) * 0.15;
      return Math.max(0, Math.min(1, (v + 0.1) * 0.62));
    }

    function getCreekAvoidance(wx, ny) {
      if (creekPath.length < 2) return null;
      const u = wrap01(wx);
      if (u < 0.37 || u > 0.59 || ny < 0.64 || ny > 0.89) return null;
      let bestDist2 = 999, bestPushX = 0, bestPushY = 0;
      for (let i = 0; i < creekPath.length - 1; i++) {
        const a = creekPath[i], b = creekPath[i + 1];
        const abx = (b[0] - a[0]) * 4.625;
        const aby = b[1] - a[1];
        const apx = (u - a[0]) * 4.625;
        const apy = ny - a[1];
        const len2 = abx * abx + aby * aby || 0.0001;
        const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / len2));
        const cx = a[0] + (b[0] - a[0]) * t;
        const cy = a[1] + (b[1] - a[1]) * t;
        const hw = (a[2] + (b[2] - a[2]) * t) + 0.015;
        const dx = (u - cx) * 4.625;
        const dy = ny - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < hw * hw && d2 < bestDist2) {
          bestDist2 = d2;
          const d = Math.sqrt(d2) || 0.001;
          const str = (hw - d) / hw;
          bestPushX = (dx / d) * str * 0.012;
          bestPushY = ((dy >= -0.004 ? 1 : -1) * Math.max(0.45, Math.abs(dy / d))) * str * 0.036;
        }
      }
      return bestDist2 < 999 ? { fx: bestPushX, fy: bestPushY } : null;
    }

    function nudgeOffCreek(wx, ny) {
      let y = ny;
      for (let step = 0; step < 5; step++) {
        const av = getCreekAvoidance(wx, y);
        if (!av) break;
        y = Math.min(0.86, y + (av.fy >= 0 ? 0.016 : -0.016));
      }
      return Math.max(getMinWalkY(wx) + 0.016, Math.min(0.85, y));
    }

    // -------------------------------------------------------------------------
    // 视口与四平面亚像素锁止（含电影感 3.6s 云海俯降开场镜头偏移）
    // -------------------------------------------------------------------------
    const panoAspect = (meta.panoW || backdropImg.width) / (meta.panoH || backdropImg.height);
    let vw = 1, vh = 1, dpr = 1;
    let uvSpanX = 0.37, uvSpanY = 0.97, baseUvMinY = 0.015;
    let currentUvMinY = 0.015;
    let introElapsed = 0;
    const INTRO_DURATION = 3.6;

    function resize() {
      dpr = Math.min(global.devicePixelRatio || 1, 2);
      vw = global.innerWidth;
      vh = global.innerHeight;
      bgCanvas.width = Math.floor(vw * dpr);
      bgCanvas.height = Math.floor(vh * dpr);
      lifeCanvas.width = Math.floor(vw * dpr);
      lifeCanvas.height = Math.floor(vh * dpr);
      gl.viewport(0, 0, bgCanvas.width, bgCanvas.height);

      const viewAspect = vw / vh;
      uvSpanY = 1.0 / OVERSCAN;
      baseUvMinY = (1.0 - uvSpanY) * 0.5;
      currentUvMinY = baseUvMinY;
      uvSpanX = Math.min(0.85, (viewAspect / panoAspect) * uvSpanY);
    }
    resize();
    global.addEventListener('resize', resize);

    let camX = 0.145;
    let camVel = 0;
    let speedSetting = 1.0; // 可由 Wallpaper Engine / Lively 侧边栏调节 (0.4..2.0)

    function worldToScreen(wx, ny, pX, pY) {
      const du = wrapDelta(wx - camX);
      const depth = getDepthAt(wx, ny);
      const baseOffU = du - pX * (depth - 0.35);
      const baseY = ny - pY * (depth - 0.35);
      return {
        x: (0.5 + baseOffU / uvSpanX) * vw,
        y: ((baseY - currentUvMinY) / uvSpanY) * vh,
        du,
        depth,
        visible: Math.abs(baseOffU) < uvSpanX * 0.62
      };
    }

    function screenToWorld(sx, sy) {
      const screenOffU = (sx / vw - 0.5) * uvSpanX;
      return {
        wx: camX + screenOffU,
        y: currentUvMinY + (sy / vh) * uvSpanY
      };
    }

    // =========================================================================
    // 60 只写意远景水彩羊群（含 12 只贴身小羊羔）+ 忠诚牧羊犬
    // =========================================================================
    const flock = [];
    const TOTAL_SHEEP = 60;
    for (let i = 0; i < TOTAL_SHEEP; i++) {
      const isLamb = i >= 48;
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.pow(Math.random(), 0.65);
      const wx = 0.145 + Math.cos(ang) * 0.082 * rad;
      const rawY = 0.695 + Math.sin(ang) * 0.055 * rad;
      const ny = nudgeOffCreek(wx, Math.max(getMinWalkY(wx) + 0.015, Math.min(0.83, rawY)));

      flock.push({
        id: i,
        wx, ny,
        vx: 0, vy: 0,
        facing: Math.random() < 0.72 ? 1 : -1,
        size: isLamb ? (0.55 + Math.random() * 0.13) : (0.82 + Math.random() * 0.32),
        isLamb,
        motherId: isLamb ? (4 + (i - 48) * 3) : -1,
        isCream: Math.random() < 0.16,
        isResting: Math.random() < 0.14,
        isGrazing: Math.random() < 0.68,
        phase: Math.random() * Math.PI * 2,
        timer: 2.5 + Math.random() * 6.5,
        joyBounce: 0,
        spreadOffX: (Math.random() - 0.5) * 0.125,
        spreadOffY: (Math.random() - 0.5) * 0.085
      });
    }

    function nextEastTarget(currentWx, targetU01) {
      const curU = wrap01(currentWx);
      let step = targetU01 - curU;
      if (step <= 0.015) step += 1.0;
      return currentWx + step;
    }

    // 修正起步停靠点，确保依次停靠全部 7 处阿勒泰风貌点
    let autoStopIdx = 1;
    let autoStopTimer = pastureStops.length ? pastureStops[autoStopIdx].stay : 14;
    let timeSinceUserInput = IDLE_TAKEOVER_SEC + 1;
    let wasAutoRoaming = true;
    let manualCamHold = 0;

    const activePasture = { wx: 0.165, y: 0.715, rest: false };
    let autoTargetWx = pastureStops.length
      ? nextEastTarget(activePasture.wx, pastureStops[autoStopIdx].u)
      : activePasture.wx + 0.18;
    const sunPatch = { wx: activePasture.wx, y: activePasture.y };

    const dog = {
      wx: 0.105,
      ny: 0.715,
      vx: 0, vy: 0,
      targetWx: 0.105,
      targetY: 0.715,
      facing: 1,
      patrolAng: 0
    };

    // -------------------------------------------------------------------------
    // 生态细节：涟漪、风痕、飞鸟、阳光飞絮、夜间萤火虫、毡房炊烟、1.32x 近景草穗
    // -------------------------------------------------------------------------
    const ripples = [];
    const windTrail = [];
    let userHerdForce = { wx: 0, y: 0, vx: 0, vy: 0, life: 0 };

    const birds = Array.from({ length: 11 }, (_, i) => ({
      u: (i / 11) + Math.random() * 0.04,
      ny: 0.10 + (i % 4) * 0.055 + Math.random() * 0.025,
      speed: 0.0042 + Math.random() * 0.0028,
      size: 3.4 + Math.random() * 2.4,
      phase: i * 1.4
    }));

    const motes = Array.from({ length: 82 }, (_, i) => ({
      x: Math.random(),
      y: 0.22 + Math.random() * 0.76,
      vx: 0.010 + Math.random() * 0.014,
      vy: -0.002 + Math.random() * 0.005,
      r: 1.0 + Math.random() * 2.0,
      depth: 0.45 + Math.random() * 0.75,
      phase: i * 0.85
    }));

    // 星河夜牧专属：38 只暖金色草海萤火虫
    const fireflies = Array.from({ length: 38 }, (_, i) => ({
      u: Math.random(),
      ny: 0.59 + Math.random() * 0.29,
      driftU: (Math.random() - 0.5) * 0.0024,
      phase: i * 1.17 + Math.random() * 6.28,
      r: 2.2 + Math.random() * 2.4
    }));

    const smokePuffs = [];
    for (let c = 0; c < yurtChimneys.length; c++) {
      for (let k = 0; k < 9; k++) {
        smokePuffs.push({
          chimIdx: c,
          age: (k / 9) * 6.5,
          life: 6.5,
          seed: Math.random() * Math.PI * 2
        });
      }
    }

    const fgTufts = Array.from({ length: 96 }, (_, i) => ({
      u: (i + Math.random() * 0.75) / 96,
      h: 20 + Math.random() * 34,
      blades: 3 + Math.floor(Math.random() * 3),
      lean: (Math.random() - 0.35) * 0.45,
      tone: Math.random(),
      hasFlower: Math.random() < 0.28,
      flowerWhite: Math.random() < 0.42,
      phase: Math.random() * Math.PI * 2
    }));

    // =========================================================================
    // 四档天色状态机 + URL 参数读取（支持 ?time=night&pomo=1&focus=25）
    // =========================================================================
    const params = new URLSearchParams(global.location.search || '');
    const initTimeParam = (params.get('time') || '').toLowerCase();
    let timeMode = TIME_MODES.includes(initTimeParam) ? initTimeParam : 'afternoon';
    // 默认开屏先呈现经典通透吉卜力晴空午后（用户按 Space 或壁纸配置选 auto 可实时随本地时间切换！）
    const moodCurr = Object.assign({}, moodWeightsFor(timeMode === 'auto' ? resolveAutoTimePreset() : timeMode));

    const btnMood = document.getElementById('btn-mood');
    function setTimeMode(mode, notify) {
      if (!TIME_MODES.includes(mode)) return;
      timeMode = mode;
      const effective = mode === 'auto' ? resolveAutoTimePreset() : mode;
      if (btnMood) btnMood.classList.toggle('active', effective !== 'afternoon');
      if (notify) {
        const label = mode === 'auto'
          ? '自动天色 · ' + TIME_LABELS[effective]
          : TIME_LABELS[mode];
        showWhisper(label);
      }
    }
    setTimeMode(timeMode, false);

    if (btnMood) {
      btnMood.addEventListener('click', () => {
        const nextIdx = (TIME_MODES.indexOf(timeMode) + 1) % TIME_MODES.length;
        setTimeMode(TIME_MODES[nextIdx], true);
      });
    }

    // =========================================================================
    // 禅意「牧羊番茄钟」（专注时静谧慢牧，完成响清越风铃并欢快转场 5 分钟！）
    // =========================================================================
    const FOCUS_PRESETS = [25, 45, 15];
    const BREAK_MINS = 5;
    const pomoDock = document.getElementById('pomo-dock');
    const pomoTimeBtn = document.getElementById('pomo-time-btn');
    const pomoPhaseEl = document.getElementById('pomo-phase');
    const pomoDotsEl = document.getElementById('pomo-dots');
    const pomoToggleBtn = document.getElementById('pomo-toggle');
    const pomoSwitchBtn = document.getElementById('pomo-switch');
    const pomoResetBtn = document.getElementById('pomo-reset');
    const pomoProgressEl = document.getElementById('pomo-progress');
    const btnPomo = document.getElementById('btn-pomo');

    function todayKey() {
      const d = new Date();
      return 'altai_pomo_' + d.getFullYear() + '_' + (d.getMonth() + 1) + '_' + d.getDate();
    }

    function readTodayRounds() {
      try { return Math.max(0, Math.min(12, parseInt(global.localStorage.getItem(todayKey()) || '0', 10) || 0)); }
      catch (e) { return 0; }
    }

    function saveTodayRounds(n) {
      try { global.localStorage.setItem(todayKey(), String(n)); } catch (e) {}
    }

    const initFocusParam = parseInt(params.get('focus') || '25', 10);
    const pomo = {
      visible: params.get('pomo') === '1',
      mode: 'focus', // 'focus' | 'break'
      focusMins: [15, 25, 45, 60].includes(initFocusParam) ? initFocusParam : 25,
      remainingSec: ([15, 25, 45, 60].includes(initFocusParam) ? initFocusParam : 25) * 60,
      running: false,
      roundsToday: readTodayRounds()
    };

    function formatMMSS(sec) {
      const s = Math.max(0, Math.ceil(sec));
      const m = Math.floor(s / 60);
      const r = s % 60;
      return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }

    function renderPomoUI() {
      if (!pomoDock) return;
      pomoDock.classList.toggle('hidden', !pomo.visible);
      pomoDock.classList.toggle('is-paused', !pomo.running);
      pomoDock.classList.toggle('is-break', pomo.mode === 'break');
      if (btnPomo) btnPomo.classList.toggle('active', pomo.visible || pomo.running);

      if (pomoTimeBtn) pomoTimeBtn.textContent = formatMMSS(pomo.remainingSec);
      if (pomoPhaseEl) {
        pomoPhaseEl.textContent = pomo.mode === 'focus'
          ? (pomo.running ? '牧草专注中' : '牧草专注')
          : (pomo.running ? '转场歇息中' : '转场歇息');
      }
      if (pomoToggleBtn) pomoToggleBtn.textContent = pomo.running ? '暂停' : '开始';
      if (pomoSwitchBtn) pomoSwitchBtn.textContent = pomo.mode === 'focus' ? '歇息' : '专注';

      const total = (pomo.mode === 'focus' ? pomo.focusMins : BREAK_MINS) * 60;
      const pct = Math.max(0, Math.min(100, ((total - pomo.remainingSec) / Math.max(1, total)) * 100));
      if (pomoProgressEl) pomoProgressEl.style.width = pct.toFixed(2) + '%';

      if (pomoDotsEl) {
        const count = Math.min(8, pomo.roundsToday);
        if (pomoDotsEl.childElementCount !== count) {
          pomoDotsEl.innerHTML = '';
          for (let i = 0; i < count; i++) {
            const dot = document.createElement('span');
            dot.className = 'pomo-dot';
            pomoDotsEl.appendChild(dot);
          }
        }
      }
    }

    function triggerTranshumanceBreak() {
      // 专注完成：立刻把牧点切到偏东下一处风貌，让羊群欢快转场陪你休息 5 分钟！
      if (pastureStops.length) {
        autoStopIdx = (autoStopIdx + 1) % pastureStops.length;
        autoTargetWx = nextEastTarget(activePasture.wx, pastureStops[autoStopIdx].u);
        autoStopTimer = pastureStops[autoStopIdx].stay;
      }
      timeSinceUserInput = IDLE_TAKEOVER_SEC + 1;
    }

    function setPomoVisible(v) {
      pomo.visible = Boolean(v);
      renderPomoUI();
    }

    function setPomoFocusMins(mins) {
      const m = Math.max(5, Math.min(90, Math.round(Number(mins) || 25)));
      pomo.focusMins = m;
      if (pomo.mode === 'focus' && !pomo.running) {
        pomo.remainingSec = m * 60;
      }
      renderPomoUI();
    }

    if (btnPomo) {
      btnPomo.addEventListener('click', () => {
        setPomoVisible(!pomo.visible);
        if (pomo.visible) showWhisper('牧羊番茄钟 · 点时间可切 25/45/15 分钟');
      });
    }

    if (pomoTimeBtn) {
      pomoTimeBtn.addEventListener('click', () => {
        if (pomo.mode !== 'focus') return;
        const idx = FOCUS_PRESETS.indexOf(pomo.focusMins);
        pomo.focusMins = FOCUS_PRESETS[(idx + 1) % FOCUS_PRESETS.length];
        pomo.remainingSec = pomo.focusMins * 60;
        pomo.running = false;
        renderPomoUI();
        showWhisper('专注时长：' + pomo.focusMins + ' 分钟');
      });
    }

    if (pomoToggleBtn) {
      pomoToggleBtn.addEventListener('click', () => {
        pomo.running = !pomo.running;
        if (pomo.running) ALTAI.audio.playChime('click');
        renderPomoUI();
      });
    }

    if (pomoSwitchBtn) {
      pomoSwitchBtn.addEventListener('click', () => {
        pomo.mode = pomo.mode === 'focus' ? 'break' : 'focus';
        pomo.remainingSec = (pomo.mode === 'focus' ? pomo.focusMins : BREAK_MINS) * 60;
        pomo.running = true;
        if (pomo.mode === 'break') {
          triggerTranshumanceBreak();
          showWhisper('转场歇息 5 分钟 · 随羊群散散步');
        } else {
          showWhisper('回到牧草专注 · 羊群放慢脚步');
        }
        ALTAI.audio.playChime('click');
        renderPomoUI();
      });
    }

    if (pomoResetBtn) {
      pomoResetBtn.addEventListener('click', () => {
        pomo.running = false;
        pomo.remainingSec = (pomo.mode === 'focus' ? pomo.focusMins : BREAK_MINS) * 60;
        renderPomoUI();
      });
    }

    renderPomoUI();

    // =========================================================================
    // 一键高清明信片导出（在 WebGL 当帧绘制完毕后立刻合成，100% 不黑屏）
    // =========================================================================
    let pendingPostcard = false;
    function exportPostcardNow() {
      const out = document.createElement('canvas');
      out.width = bgCanvas.width;
      out.height = bgCanvas.height;
      const oc = out.getContext('2d');
      oc.drawImage(bgCanvas, 0, 0);
      oc.drawImage(lifeCanvas, 0, 0);

      // 极淡优雅明信片题字与小小朱红印章
      const pad = Math.round(out.width * 0.032);
      const fontSize = Math.max(18, Math.round(out.width * 0.017));
      oc.save();
      oc.font = `500 ${fontSize}px "Noto Serif SC", "Songti SC", Georgia, serif`;
      oc.fillStyle = 'rgba(255, 252, 244, 0.88)';
      oc.shadowColor = 'rgba(10, 22, 36, 0.45)';
      oc.shadowBlur = 10;
      oc.fillText('风 吹 草 海 · 阿 勒 泰', pad, out.height - pad * 1.25);

      const d = new Date();
      const dateStr = d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
      const subSize = Math.max(11, Math.round(fontSize * 0.56));
      oc.font = `400 ${subSize}px "Noto Serif SC", Georgia, serif`;
      oc.fillStyle = 'rgba(255, 250, 236, 0.72)';
      oc.fillText(dateStr + '  ·  ' + TIME_LABELS[timeMode === 'auto' ? resolveAutoTimePreset() : timeMode], pad, out.height - pad * 0.55);

      // 角落极小朱红方印
      const seal = Math.max(16, Math.round(fontSize * 0.92));
      const sx = out.width - pad - seal;
      const sy = out.height - pad - seal;
      oc.shadowBlur = 0;
      oc.strokeStyle = 'rgba(196, 62, 52, 0.85)';
      oc.fillStyle = 'rgba(196, 62, 52, 0.18)';
      oc.lineWidth = Math.max(1.5, seal * 0.08);
      oc.fillRect(sx, sy, seal, seal);
      oc.strokeRect(sx, sy, seal, seal);
      oc.fillStyle = 'rgba(222, 78, 66, 0.92)';
      oc.font = `600 ${Math.round(seal * 0.56)}px "Noto Serif SC", serif`;
      oc.textAlign = 'center';
      oc.textBaseline = 'middle';
      oc.fillText('牧', sx + seal * 0.5, sy + seal * 0.53);
      oc.restore();

      try {
        const a = document.createElement('a');
        const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
        a.download = '阿勒泰_风吹草海_' + stamp + '.png';
        a.href = out.toDataURL('image/png');
        a.click();
        showWhisper('已保存水彩明信片');
      } catch (e) {
        showWhisper('当前环境不支持直接下载截图');
      }
    }

    const btnPostcard = document.getElementById('btn-postcard');
    if (btnPostcard) {
      btnPostcard.addEventListener('click', () => { pendingPostcard = true; });
    }

    // =========================================================================
    // 丝滑输入：点单只羊可爱互动 + 点草坡/划风放羊 + 滚轮/拖天空自由巡视
    // =========================================================================
    const mouse = { nx: 0, ny: 0, tnx: 0, tny: 0, worldU: 0, worldY: -1 };
    const keys = { left: false, right: false };

    let isDrawingWind = false;
    let isPanningSky = false;
    let prevDrawPt = null;
    let panLastX = 0;

    function bringDistantFlockNearby(targetWx) {
      for (let i = 0; i < flock.length; i++) {
        const s = flock[i];
        const diff = s.wx - targetWx;
        if (Math.abs(diff) > 0.52) s.wx -= Math.round(diff);
      }
      if (Math.abs(dog.wx - targetWx) > 0.52) dog.wx -= Math.round(dog.wx - targetWx);
    }

    global.addEventListener('pointermove', (e) => {
      mouse.tnx = (e.clientX / vw) * 2 - 1;
      mouse.tny = (e.clientY / vh) * 2 - 1;
      const p = screenToWorld(e.clientX, e.clientY);
      mouse.worldU = wrap01(p.wx);
      mouse.worldY = p.y >= getMinWalkY(p.wx) - 0.03 ? p.y : -1;

      if (isPanningSky) {
        const dxPx = e.clientX - panLastX;
        panLastX = e.clientX;
        camX -= (dxPx / vw) * uvSpanX;
        camVel = Math.max(-0.06, Math.min(0.06, -(dxPx / vw) * uvSpanX * 4.0));
        timeSinceUserInput = 0;
        manualCamHold = 6.0;
        return;
      }

      if (isDrawingWind && p.y >= getMinWalkY(p.wx) - 0.025 && p.y <= 0.93) {
        timeSinceUserInput = 0;
        manualCamHold = 0;
        if (prevDrawPt) {
          const dx = p.wx - prevDrawPt.wx;
          const dy = p.y - prevDrawPt.y;
          if (Math.hypot(dx * 3.0, dy) > 0.008) {
            windTrail.push({ wx: p.wx, y: p.y, life: 1.0 });
            if (windTrail.length > 28) windTrail.shift();
            userHerdForce = { wx: p.wx, y: p.y, vx: dx * 16, vy: dy * 14, life: 1.8 };
            activePasture.wx = p.wx + dx * 3.2;
            activePasture.y = nudgeOffCreek(activePasture.wx, p.y + dy * 2.2);
            activePasture.rest = false;
            dog.targetWx = p.wx - dx * 2.2;
            dog.targetY = Math.max(getMinWalkY(dog.targetWx) + 0.015, Math.min(0.86, p.y - dy * 1.4));
            prevDrawPt = p;
          }
        } else {
          prevDrawPt = p;
        }
      }
    });

    lifeCanvas.addEventListener('pointerdown', (e) => {
      // 用户提前操作时柔和结束开场镜头
      if (introElapsed < INTRO_DURATION) introElapsed = INTRO_DURATION;
      if (openingVeil) openingVeil.classList.remove('show');

      const p = screenToWorld(e.clientX, e.clientY);
      const minY = getMinWalkY(p.wx);

      if (e.button === 2 || e.button === 1 || p.y < minY - 0.02) {
        isPanningSky = true;
        panLastX = e.clientX;
        timeSinceUserInput = 0;
        manualCamHold = 6.0;
        lifeCanvas.style.cursor = 'grabbing';
        return;
      }

      if (p.y > 0.92) return;

      // 优先检测是否刚好点中某只可爱小羊（轻蹦 + 咩一声 + 小光环，不打断大群宁静！）
      let hitSheep = null, bestD = 26;
      for (let i = 0; i < flock.length; i++) {
        const sc = worldToScreen(flock[i].wx, flock[i].ny, 0, 0);
        if (!sc.visible) continue;
        const d = Math.hypot(sc.x - e.clientX, (sc.y - 6) - e.clientY);
        if (d < bestD) { bestD = d; hitSheep = flock[i]; }
      }
      if (hitSheep) {
        hitSheep.joyBounce = 1.0;
        hitSheep.isResting = false;
        hitSheep.isGrazing = false;
        ripples.push({ wx: hitSheep.wx, y: hitSheep.ny, life: 0, warm: true });
        ALTAI.audio.playSoftBleat(hitSheep.isLamb);
        // 附近两三只小羊也会好奇蹭过来蹦一下
        for (let i = 0; i < flock.length; i++) {
          const o = flock[i];
          if (o === hitSheep) continue;
          const dist = Math.hypot((o.wx - hitSheep.wx) * 3.0, o.ny - hitSheep.ny);
          if (dist < 0.045) { o.joyBounce = Math.max(o.joyBounce, 0.55); o.isResting = false; }
        }
        return;
      }

      timeSinceUserInput = 0;
      manualCamHold = 0;
      isDrawingWind = true;
      prevDrawPt = p;

      bringDistantFlockNearby(p.wx);
      activePasture.wx = p.wx;
      activePasture.y = nudgeOffCreek(p.wx, p.y);
      activePasture.rest = getShadeFactor(p.wx, activePasture.y) > 0.14;
      dog.targetWx = p.wx + (dog.wx < p.wx ? -0.022 : 0.022);
      dog.targetY = Math.max(getMinWalkY(dog.targetWx) + 0.015, Math.min(0.86, activePasture.y + 0.012));

      ripples.push({ wx: p.wx, y: activePasture.y, life: 0, warm: false });
      ALTAI.audio.playSoftBleat(false);
    });

    lifeCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

    global.addEventListener('pointerup', () => {
      isDrawingWind = false;
      isPanningSky = false;
      prevDrawPt = null;
      lifeCanvas.style.cursor = 'default';
    });

    global.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      camVel += (delta / 1200) * 0.07;
      camVel = Math.max(-0.07, Math.min(0.07, camVel));
      timeSinceUserInput = 0;
      manualCamHold = 6.5;
    }, { passive: false });

    const btnAudio = document.getElementById('btn-audio');
    if (btnAudio) {
      btnAudio.addEventListener('click', () => {
        const on = ALTAI.audio.toggle();
        btnAudio.classList.toggle('active', on);
        showWhisper(on ? '草原微风已开启' : '草原微风已静音');
      });
    }

    global.addEventListener('keydown', (e) => {
      if (e.key === ' ') { e.preventDefault(); if (btnMood) btnMood.click(); }
      else if (e.key === 't' || e.key === 'T') { if (btnPomo) btnPomo.click(); }
      else if (e.key === 'm' || e.key === 'M') { if (btnAudio) btnAudio.click(); }
      else if (e.key === 'p' || e.key === 'P') { pendingPostcard = true; }
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        keys.left = true; timeSinceUserInput = 0; manualCamHold = 5.5;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        keys.right = true; timeSinceUserInput = 0; manualCamHold = 5.5;
      }
    });

    global.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
    });

    // =========================================================================
    // 原生动态桌面壁纸接口：Wallpaper Engine + Lively Wallpaper
    // =========================================================================
    global.wallpaperPropertyListener = {
      applyUserProperties(props) {
        if (!props) return;
        if (props.timemode && props.timemode.value) {
          setTimeMode(String(props.timemode.value), false);
        }
        if (props.showpomodoro && props.showpomodoro.value !== undefined) {
          setPomoVisible(Boolean(props.showpomodoro.value));
        }
        if (props.focusminutes && props.focusminutes.value !== undefined) {
          setPomoFocusMins(props.focusminutes.value);
        }
        if (props.camspeed && props.camspeed.value !== undefined) {
          speedSetting = Math.max(0.35, Math.min(2.2, Number(props.camspeed.value) || 1.0));
        }
        if (props.soundenabled && props.soundenabled.value !== undefined) {
          const on = ALTAI.audio.setEnabled(Boolean(props.soundenabled.value));
          if (btnAudio) btnAudio.classList.toggle('active', on);
        }
        if (props.volume && props.volume.value !== undefined) {
          ALTAI.audio.setVolume(Number(props.volume.value) / 100);
        }
      }
    };

    global.livelyPropertyListener = function (name, val) {
      if (name === 'timemode') {
        const mapped = typeof val === 'number' ? TIME_MODES[val] : String(val);
        if (mapped) setTimeMode(mapped, false);
      } else if (name === 'showpomodoro') setPomoVisible(Boolean(val));
      else if (name === 'focusminutes') setPomoFocusMins(val);
      else if (name === 'camspeed') speedSetting = Math.max(0.35, Math.min(2.2, Number(val) / 100 || 1.0));
      else if (name === 'soundenabled') {
        const on = ALTAI.audio.setEnabled(Boolean(val));
        if (btnAudio) btnAudio.classList.toggle('active', on);
      } else if (name === 'volume') {
        ALTAI.audio.setVolume(Number(val) / 100);
      }
    };

    // =========================================================================
    // 印象派水彩写意羊群、牧羊犬、毡房炊烟、夜间萤火虫与 1.32x 近景草穗绘制
    // =========================================================================
    function drawPainterlySheep(s, t, pX, pY, warmth, night) {
      const pos = worldToScreen(s.wx, s.ny, pX, pY);
      if (!pos.visible) return;

      const depthNorm = Math.max(0, Math.min(1, (s.ny - 0.55) / 0.32));
      const rx = vw * (0.0044 + depthNorm * 0.0054) * s.size;
      const ry = rx * (s.isResting ? 0.54 : 0.66);

      const spd = Math.hypot(s.vx * 3.0, s.vy);
      const walkHop = spd > 0.0022 ? Math.abs(Math.sin(t * 7.2 + s.phase)) * ry * 0.25 : 0;
      const joyHop = s.joyBounce > 0 ? Math.sin(s.joyBounce * Math.PI) * ry * 1.15 : 0;
      const nibble = s.isGrazing ? Math.sin(t * 3.1 + s.phase) * ry * 0.08 : 0;

      const cx = pos.x;
      const cy = pos.y - ry * 0.68 - walkHop - joyHop;

      const treeShd = getShadeFactor(s.wx, s.ny);
      const cldShd = approxCloudShadow(s.wx, s.ny, t) * 0.24 * (1 - night * 0.7);
      const shade = Math.min(0.62, treeShd + cldShd);

      // 草地软影
      ctx.fillStyle = night > 0.5
        ? `rgba(8, 16, 28, ${(0.34 - shade * 0.10).toFixed(3)})`
        : `rgba(22, 48, 28, ${(0.30 - shade * 0.13).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(cx, pos.y + ry * 0.06, rx * 1.04, ry * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      // 细微蹄影
      if (!s.isResting && rx > 6.0) {
        ctx.strokeStyle = night > 0.5
          ? 'rgba(34, 42, 58, 0.58)'
          : `rgba(54, 46, 40, ${(0.52 - shade * 0.2).toFixed(2)})`;
        ctx.lineWidth = Math.max(0.95, rx * 0.13);
        ctx.beginPath();
        const stride = spd > 0.0022 ? Math.sin(t * 7.2 + s.phase) * rx * 0.24 : 0;
        ctx.moveTo(cx - rx * 0.40, cy + ry * 0.55);
        ctx.lineTo(cx - rx * 0.40 + stride, pos.y + ry * 0.04);
        ctx.moveTo(cx + rx * 0.36, cy + ry * 0.55);
        ctx.lineTo(cx + rx * 0.36 - stride, pos.y + ry * 0.04);
        ctx.stroke();
      }

      const baseR = s.isCream ? 236 : 252;
      const baseG = s.isCream ? 222 : 247;
      const baseB = s.isCream ? 198 : 234;

      let litR = (baseR * (1 - shade * 0.36)) * (1 + warmth * 0.06);
      let litG = (baseG * (1 - shade * 0.30)) * (1 - warmth * 0.08);
      let litB = (baseB * (1 - shade * 0.18)) * (1 - warmth * 0.26);

      // 夜间柔和银蓝月光羊毛色
      if (night > 0.01) {
        litR = litR * (1 - night * 0.50) + night * 30;
        litG = litG * (1 - night * 0.42) + night * 42;
        litB = litB * (1 - night * 0.24) + night * 64;
      }
      litR = Math.min(255, Math.round(litR));
      litG = Math.min(255, Math.round(litG));
      litB = Math.min(255, Math.round(litB));

      const shdR = Math.round(litR * (night > 0.5 ? 0.62 : warmth > 0.5 ? 0.74 : 0.72));
      const shdG = Math.round(litG * (night > 0.5 ? 0.68 : warmth > 0.5 ? 0.66 : 0.77));
      const shdB = Math.round(litB * (night > 0.5 ? 0.80 : warmth > 0.5 ? 0.76 : 0.88));

      ctx.fillStyle = `rgb(${shdR}, ${shdG}, ${shdB})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy + ry * 0.12, rx * 0.98, ry * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgb(${litR}, ${litG}, ${litB})`;
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.22 * s.facing, cy - ry * 0.06, rx * 0.76, ry * 0.68, -0.08 * s.facing, 0, Math.PI * 2);
      ctx.ellipse(cx + rx * 0.24 * s.facing, cy - ry * 0.10, rx * 0.68, ry * 0.64, 0.10 * s.facing, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = night > 0.5
        ? `rgba(186, 214, 255, ${(0.36 - shade * 0.18).toFixed(2)})`
        : warmth > 0.45
          ? `rgba(255, 224, 152, ${(0.55 - shade * 0.35).toFixed(2)})`
          : `rgba(255, 255, 248, ${(0.48 - shade * 0.30).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy - ry * 0.34, rx * 0.62, ry * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      // 含蓄深棕写意小羊头
      const headX = cx + s.facing * rx * (s.isGrazing ? 0.96 : 0.86);
      const headY = cy + (s.isGrazing ? ry * 0.42 + nibble : -ry * 0.12);
      ctx.fillStyle = night > 0.5
        ? 'rgba(34, 42, 60, 0.84)'
        : `rgba(68, 56, 48, ${(0.82 - shade * 0.2).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(headX, headY, rx * 0.30, ry * 0.26, s.facing * (s.isGrazing ? 0.55 : -0.15), 0, Math.PI * 2);
      ctx.fill();

      // 脚下实时取色的青草轻遮
      const gCol = sampleGround(s.wx, s.ny, warmth, night);
      const sway = Math.sin(t * 2.2 + wrap01(s.wx) * 60.0) * rx * 0.22;
      ctx.strokeStyle = `rgba(${gCol.r}, ${gCol.g}, ${gCol.b}, 0.82)`;
      ctx.lineWidth = Math.max(0.95, rx * 0.13);
      ctx.lineCap = 'round';
      for (let k = -1; k <= 1; k++) {
        const bx = cx + k * rx * 0.42;
        ctx.beginPath();
        ctx.moveTo(bx, pos.y + ry * 0.12);
        ctx.quadraticCurveTo(bx + sway * 0.5, pos.y - ry * 0.15, bx + sway, pos.y - ry * 0.34);
        ctx.stroke();
      }
    }

    function drawDistantDog(t, pX, pY, warmth, night) {
      const pos = worldToScreen(dog.wx, dog.ny, pX, pY);
      if (!pos.visible) return;
      const depthNorm = Math.max(0, Math.min(1, (dog.ny - 0.55) / 0.32));
      const rx = vw * (0.0052 + depthNorm * 0.0054);
      const ry = rx * 0.50;
      const spd = Math.hypot(dog.vx * 3.0, dog.vy);
      const hop = spd > 0.004 ? Math.abs(Math.sin(t * 11.5)) * ry * 0.4 : 0;
      const cx = pos.x, cy = pos.y - ry * 0.72 - hop;

      ctx.fillStyle = night > 0.5 ? 'rgba(8, 16, 28, 0.34)' : 'rgba(20, 44, 26, 0.30)';
      ctx.beginPath();
      ctx.ellipse(cx, pos.y + ry * 0.06, rx * 1.05, ry * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = night > 0.5 ? '#161f30' : warmth > 0.5 ? '#3a2d2d' : '#242830';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 0.92, ry * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = night > 0.5 ? '#a4badb' : warmth > 0.5 ? '#f5dfc4' : '#f4f2ec';
      ctx.beginPath();
      ctx.ellipse(cx + dog.facing * rx * 0.55, cy + ry * 0.05, rx * 0.34, ry * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = night > 0.5 ? '#161f30' : warmth > 0.5 ? '#3a2d2d' : '#242830';
      ctx.beginPath();
      ctx.ellipse(cx + dog.facing * rx * 0.86, cy - ry * 0.42, rx * 0.33, ry * 0.30, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawYurtSmoke(dt, t, pX, pY, warmth, night) {
      if (!yurtChimneys.length) return;
      ctx.save();
      for (let i = 0; i < smokePuffs.length; i++) {
        const sp = smokePuffs[i];
        sp.age += dt;
        if (sp.age >= sp.life) {
          sp.age -= sp.life;
          sp.seed = Math.random() * Math.PI * 2;
        }
        const ch = yurtChimneys[sp.chimIdx];
        const p = sp.age / sp.life;
        const wx = ch[0] + p * 0.0085 + Math.sin(t * 0.9 + sp.seed) * 0.0014 * p;
        const ny = ch[1] - p * 0.072;
        const pos = worldToScreen(wx, ny, pX, pY);
        if (!pos.visible) continue;

        const rad = (2.8 + p * 12.0) * (vw / 1400);
        const alpha = Math.sin(p * Math.PI) * (night > 0.5 ? 0.16 : warmth > 0.5 ? 0.14 : 0.17);
        const grad = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, rad);
        if (night > 0.5) {
          grad.addColorStop(0, `rgba(255, 224, 168, ${alpha.toFixed(3)})`);
          grad.addColorStop(1, 'rgba(180, 198, 232, 0)');
        } else if (warmth > 0.45) {
          grad.addColorStop(0, `rgba(255, 240, 224, ${alpha.toFixed(3)})`);
          grad.addColorStop(1, 'rgba(255, 230, 200, 0)');
        } else {
          grad.addColorStop(0, `rgba(246, 250, 255, ${alpha.toFixed(3)})`);
          grad.addColorStop(1, 'rgba(232, 244, 255, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawNightFireflies(dt, t, pX, pY, night) {
      if (night <= 0.04) return;
      ctx.save();
      for (let i = 0; i < fireflies.length; i++) {
        const ff = fireflies[i];
        ff.u = wrap01(ff.u + ff.driftU * dt);
        const bobY = ff.ny + Math.sin(t * 1.2 + ff.phase) * 0.012;
        const pos = worldToScreen(ff.u, bobY, pX, pY);
        if (!pos.visible) continue;

        const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.1 + ff.phase), 2.0);
        const a = pulse * night * 0.85;
        const rad = ff.r * (2.4 + pulse * 1.4);
        const grad = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, rad);
        grad.addColorStop(0, `rgba(255, 246, 178, ${a.toFixed(3)})`);
        grad.addColorStop(0.4, `rgba(255, 212, 92, ${(a * 0.48).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 190, 60, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawForegroundParallaxGrass(t, pX, warmth, night) {
      const fgCam = wrap01(camX * FG_PARALLAX);
      const scaleH = Math.min(1.25, vh / 820);
      ctx.save();
      ctx.lineCap = 'round';

      for (let i = 0; i < fgTufts.length; i++) {
        const tf = fgTufts[i];
        const du = wrapDelta(tf.u - fgCam);
        const baseOffU = du - pX * 0.95;
        if (Math.abs(baseOffU) > uvSpanX * 0.58) continue;

        const bx = (0.5 + baseOffU / uvSpanX) * vw;
        const by = vh + 4;
        const h = tf.h * scaleH;
        const sway = Math.sin(t * 2.15 + tf.phase + tf.u * 25.0) * (h * 0.24) + h * tf.lean;

        let r = (46 + tf.tone * 36) * (1 + warmth * 0.34);
        let g = (92 + tf.tone * 46) * (1 - warmth * 0.06);
        let b = (40 + tf.tone * 20) * (1 - warmth * 0.28);
        if (night > 0.01) {
          r = r * (1 - night * 0.78) + night * 10;
          g = g * (1 - night * 0.68) + night * 18;
          b = b * (1 - night * 0.45) + night * 32;
        }

        ctx.strokeStyle = `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.58)`;
        for (let k = 0; k < tf.blades; k++) {
          const frac = tf.blades > 1 ? (k / (tf.blades - 1) - 0.5) : 0;
          const bh = h * (0.72 + (k % 2) * 0.32);
          const ox = bx + frac * 14 * scaleH;
          const tipX = ox + sway * (0.75 + Math.abs(frac) * 0.5) + frac * 11 * scaleH;
          const tipY = by - bh;
          ctx.lineWidth = (2.1 + (1 - Math.abs(frac)) * 1.4) * scaleH;
          ctx.beginPath();
          ctx.moveTo(ox, by);
          ctx.quadraticCurveTo(ox + sway * 0.35, by - bh * 0.55, tipX, tipY);
          ctx.stroke();

          if (tf.hasFlower && k === Math.floor(tf.blades / 2)) {
            ctx.fillStyle = night > 0.5
              ? 'rgba(176, 206, 244, 0.55)'
              : tf.flowerWhite
                ? (warmth > 0.5 ? 'rgba(255, 232, 198, 0.72)' : 'rgba(255, 254, 242, 0.74)')
                : (warmth > 0.5 ? 'rgba(255, 194, 82, 0.78)' : 'rgba(255, 224, 96, 0.76)');
            ctx.beginPath();
            ctx.arc(tipX, tipY - 1.5, 2.6 * scaleH, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    // =========================================================================
    // 60FPS 主循环：开场云海降落 + 四档天色过渡 + 番茄钟联动 + 慢跟拍镜头
    // =========================================================================
    let lastTime = performance.now();
    let elapsed = 0;
    let userParallaxMix = 0;
    let prevCamX = camX;
    const camFollow = { v: 0 };
    let prevFlockCx = null;
    let flockVelX = 0;
    let pomoTickAcc = 0;
    const debugState = (ALTAI.state = {});

    if (/[?&]debug=1/.test(global.location.search)) {
      const hud = document.createElement('pre');
      hud.id = 'debug-hud';
      hud.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;margin:0;padding:6px 8px;' +
        'font:12px/1.4 monospace;color:#fff;background:rgba(0,0,0,0.55);border-radius:6px;pointer-events:none;';
      document.body.appendChild(hud);
      setInterval(() => {
        const s = debugState;
        if (s.camX === undefined) return;
        hud.textContent =
          'flockScreenOffset ' + s.flockScreenOffset.toFixed(3) +
          '\ncamSpeed(screens/s) ' + s.camSpeedScreensPerSec.toFixed(4) +
          '\nauto ' + s.auto + '  stop ' + s.stop + '  time ' + timeMode;
      }, 250);
    }

    function frame(now) {
      global.requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      // 电影开场 3.6 秒云海俯降镜头（丝滑平滑落到草坡羊群）
      if (introElapsed < INTRO_DURATION) {
        introElapsed = Math.min(INTRO_DURATION, introElapsed + dt);
        const k = 1 - Math.pow(1 - introElapsed / INTRO_DURATION, 3);
        currentUvMinY = baseUvMinY - (1 - k) * 0.11;
      } else {
        currentUvMinY = baseUvMinY;
      }

      // 禅意番茄钟计时与状态联动
      if (pomo.running) {
        pomo.remainingSec -= dt;
        pomoTickAcc += dt;
        if (pomo.remainingSec <= 0) {
          if (pomo.mode === 'focus') {
            pomo.roundsToday += 1;
            saveTodayRounds(pomo.roundsToday);
            pomo.mode = 'break';
            pomo.remainingSec = BREAK_MINS * 60;
            ALTAI.audio.playChime('focus_done');
            triggerTranshumanceBreak();
            showWhisper('专注完成 · 随羊群转场歇息 5 分钟', 3600);
          } else {
            pomo.mode = 'focus';
            pomo.remainingSec = pomo.focusMins * 60;
            pomo.running = false;
            ALTAI.audio.playChime('break_done');
            showWhisper('歇息结束 · 随时开启下一轮牧草专注', 3200);
          }
          renderPomoUI();
          pomoTickAcc = 0;
        } else if (pomoTickAcc >= 0.5) {
          renderPomoUI();
          pomoTickAcc = 0;
        }
      }

      // 番茄钟节奏倍率：专注时更加静谧（0.72x），转场歇息时欢快明朗（1.75x）
      const pomoPace = (pomo.running && pomo.mode === 'break')
        ? 1.75
        : (pomo.running && pomo.mode === 'focus')
          ? 0.72
          : 1.0;
      const effectiveSpeed = speedSetting * pomoPace;

      // 四档天色平滑过渡
      const activePreset = timeMode === 'auto' ? resolveAutoTimePreset() : timeMode;
      const targetMood = moodWeightsFor(activePreset);
      const moodLerp = Math.min(1, dt * 1.15);
      moodCurr.morning += (targetMood.morning - moodCurr.morning) * moodLerp;
      moodCurr.warmth  += (targetMood.warmth  - moodCurr.warmth)  * moodLerp;
      moodCurr.night   += (targetMood.night   - moodCurr.night)   * moodLerp;

      timeSinceUserInput += dt;
      if (manualCamHold > 0) manualCamHold = Math.max(0, manualCamHold - dt);
      if (userHerdForce.life > 0) userHerdForce.life = Math.max(0, userHerdForce.life - dt);

      if (keys.left)  camVel += (-0.055 - camVel) * Math.min(1, dt * 4.0);
      if (keys.right) camVel += ( 0.055 - camVel) * Math.min(1, dt * 4.0);
      camX += camVel * dt;
      if (!keys.left && !keys.right) camVel *= Math.exp(-dt * 4.5);

      const isAutoRoaming = timeSinceUserInput >= IDLE_TAKEOVER_SEC;

      // 羊群主群视觉重心（按距离加权剔除落单羊，镜头稳稳围绕主群）
      let rawCx = 0, rawCy = 0;
      for (let i = 0; i < flock.length; i++) { rawCx += flock[i].wx; rawCy += flock[i].ny; }
      rawCx /= flock.length;
      rawCy /= flock.length;
      let wSum = 0, flockCx = 0, flockCy = 0;
      let straggler = null, maxStraggle = 0;
      for (let i = 0; i < flock.length; i++) {
        const s = flock[i];
        const d = (s.wx - rawCx) * 2.8;
        const w = Math.exp(-(d * d) / 0.03);
        wSum += w;
        flockCx += s.wx * w;
        flockCy += s.ny * w;
        const dP = Math.hypot((s.wx - activePasture.wx) * 2.8, (s.ny - activePasture.y) * 2.0);
        if (dP > maxStraggle) { maxStraggle = dP; straggler = s; }
      }
      flockCx = wSum > 0.001 ? flockCx / wSum : rawCx;
      flockCy = wSum > 0.001 ? flockCy / wSum : rawCy;

      if (prevFlockCx === null) prevFlockCx = flockCx;
      const flockStep = flockCx - prevFlockCx;
      prevFlockCx = flockCx;
      if (Math.abs(flockStep) < 0.2) {
        flockVelX += (flockStep / Math.max(dt, 1e-4) - flockVelX) * Math.min(1, dt * 0.8);
      }

      if (isAutoRoaming && !wasAutoRoaming && pastureStops.length) {
        activePasture.wx = flockCx;
        activePasture.y = nudgeOffCreek(flockCx, flockCy);
        const curU = wrap01(flockCx);
        let bestIdx = 0, bestStep = 2;
        for (let k = 0; k < pastureStops.length; k++) {
          let st = pastureStops[k].u - curU;
          if (st <= 0.035) st += 1.0;
          if (st < bestStep) { bestStep = st; bestIdx = k; }
        }
        autoStopIdx = bestIdx;
        autoTargetWx = flockCx + bestStep;
        autoStopTimer = pastureStops[autoStopIdx].stay;
      }
      wasAutoRoaming = isAutoRoaming;

      if (isAutoRoaming && pastureStops.length) {
        const stop = pastureStops[autoStopIdx];
        const flockToStop = Math.hypot((autoTargetWx - flockCx) * 3.0, stop.y - flockCy);
        if (flockToStop < 0.075) {
          autoStopTimer -= dt * (pomo.running && pomo.mode === 'break' ? 1.8 : 1.0);
          if (autoStopTimer <= 0) {
            autoStopIdx = (autoStopIdx + 1) % pastureStops.length;
            autoTargetWx = nextEastTarget(activePasture.wx, pastureStops[autoStopIdx].u);
            autoStopTimer = pastureStops[autoStopIdx].stay;
          }
        }
        const remaining = autoTargetWx - activePasture.wx;
        const migSpd = BASE_MIGRATE_SPEED * effectiveSpeed;
        if (Math.abs(remaining) > 0.0005 && (activePasture.wx - flockCx) < MIGRATE_LEASH) {
          activePasture.wx += Math.sign(remaining) * Math.min(Math.abs(remaining), migSpd * dt);
        }
        activePasture.y += (stop.y - activePasture.y) * Math.min(1, dt * 0.09);
        activePasture.rest = flockToStop < 0.075 && (stop.rest || moodCurr.night > 0.65);
      }

      // 云隙阳光斑始终柔和覆盖在羊群身上
      const sunTx = flockCx * 0.68 + activePasture.wx * 0.32;
      const sunTy = flockCy * 0.6 + activePasture.y * 0.4;
      sunPatch.wx += (sunTx - sunPatch.wx) * Math.min(1, dt * 0.35);
      sunPatch.y  += (sunTy - sunPatch.y)  * Math.min(1, dt * 0.35);

      // 纪录片慢跟拍镜头（以主群为视觉中心 + 中心死区 + 临界阻尼限速）
      const manualCam = isPanningSky || keys.left || keys.right || manualCamHold > 0;
      if (manualCam) {
        camFollow.v = camVel;
      } else {
        const lead = Math.max(-0.014, Math.min(0.014, flockVelX * 2.5));
        const err = wrapDelta(flockCx + lead - camX);
        const absErr = Math.abs(err);
        const effErr = absErr < CAM_DEAD_ZONE ? 0 : err - Math.sign(err) * CAM_DEAD_ZONE;
        const returnMix = smooth01((absErr - 0.05) / 0.12);
        const followCap = CAM_MAX_SPEED_FOLLOW * Math.max(0.7, effectiveSpeed);
        const maxSpd = followCap + (CAM_MAX_SPEED_RETURN - followCap) * returnMix;
        const smoothT = CAM_SMOOTH_TIME - 1.0 * returnMix;
        camX = smoothDamp(camX, camX + effErr, camFollow, smoothT, maxSpd, dt);
      }

      debugState.camX = camX;
      debugState.flockCx = flockCx;
      debugState.flockScreenOffset = wrapDelta(flockCx - camX) / uvSpanX;
      debugState.camSpeedScreensPerSec = ((camX - prevCamX) / Math.max(dt, 1e-4)) / uvSpanX;
      debugState.auto = isAutoRoaming;
      debugState.stop = pastureStops.length ? pastureStops[autoStopIdx].name : '';

      mouse.nx += (mouse.tnx - mouse.nx) * Math.min(1, dt * 2.6);
      mouse.ny += (mouse.tny - mouse.ny) * Math.min(1, dt * 2.6);
      userParallaxMix += ((isAutoRoaming ? 0 : 1) - userParallaxMix) * Math.min(1, dt * 1.6);
      const pX = mouse.nx * 0.0042 * userParallaxMix + Math.sin(elapsed * 0.21) * 0.0014;
      const pY = mouse.ny * 0.0062 * userParallaxMix + Math.cos(elapsed * 0.17) * 0.0022;

      // 1. 渲染底层 WebGL 四档天色无限长卷
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uCamLand, wrap01(camX));
      gl.uniform1f(uCamBg, wrap01(camX * BG_PARALLAX));
      gl.uniform2f(uUvSpan, uvSpanX, uvSpanY);
      gl.uniform1f(uUvMinY, currentUvMinY);
      gl.uniform2f(uParallax, pX, pY);
      gl.uniform2f(uCursorWorld, mouse.worldU, mouse.worldY);
      gl.uniform2f(uSunPatch, wrap01(sunPatch.wx), sunPatch.y);
      gl.uniform1f(uMorning, moodCurr.morning);
      gl.uniform1f(uWarmth, moodCurr.warmth);
      gl.uniform1f(uNight, moodCurr.night);
      const yl1 = yurtLights[0] || [0.814, 0.656, 1.0];
      const yl2 = yurtLights[1] || [0.794, 0.654, 0.85];
      gl.uniform3f(uYurtLight1, yl1[0], yl1[1], yl1[2]);
      gl.uniform3f(uYurtLight2, yl2[0], yl2[1], yl2[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // 2. 牧羊犬自主护群与侧翼包抄
      if (isAutoRoaming) {
        dog.patrolAng += dt * (0.34 * effectiveSpeed);
        if (straggler && maxStraggle > 0.24) {
          const outDx = (straggler.wx - activePasture.wx) * 2.8;
          const outDy = straggler.ny - activePasture.y;
          const outD = Math.hypot(outDx, outDy) || 0.01;
          dog.targetWx = straggler.wx + ((outDx / outD) * 0.042) / 2.8;
          dog.targetY = nudgeOffCreek(dog.targetWx, straggler.ny + (outDy / outD) * 0.020);
        } else {
          dog.targetWx = flockCx + Math.cos(dog.patrolAng) * 0.055;
          dog.targetY = nudgeOffCreek(dog.targetWx, flockCy + Math.sin(dog.patrolAng) * 0.042);
        }
      }

      const ddx = (dog.targetWx - dog.wx) * 2.8;
      const ddy = dog.targetY - dog.ny;
      const dDist = Math.hypot(ddx, ddy * 1.7);
      if (dDist > 0.014) {
        const dSpd = Math.min(0.062, 0.020 + dDist * 0.24) * Math.max(0.75, effectiveSpeed);
        dog.vx += (((ddx / dDist) * dSpd) / 2.8 - dog.vx) * Math.min(1, dt * 5.0);
        dog.vy += ((ddy / dDist) * dSpd * 0.62 - dog.vy) * Math.min(1, dt * 5.0);
      } else {
        dog.vx *= Math.exp(-dt * 6);
        dog.vy *= Math.exp(-dt * 6);
      }
      dog.wx += dog.vx * dt;
      dog.ny = Math.max(getMinWalkY(dog.wx) + 0.015, Math.min(0.86, dog.ny + dog.vy * dt));
      if (Math.abs(dog.vx) > 0.0007) dog.facing = dog.vx >= 0 ? 1 : -1;

      // 3. 更新 60 只写意羊群的无限世界 Boids 物理
      for (let i = 0; i < flock.length; i++) {
        const s = flock[i];
        if (s.joyBounce > 0) s.joyBounce = Math.max(0, s.joyBounce - dt * 1.9);
        let fx = 0, fy = 0;

        if (s.isLamb && flock[s.motherId]) {
          const mom = flock[s.motherId];
          const mx = (mom.wx - s.wx) * 2.8;
          const my = mom.ny - s.ny;
          const md = Math.hypot(mx, my * 1.8);
          if (md > 0.018) {
            fx += ((mx / md) * 0.036) / 2.8;
            fy += (my / md) * 0.020;
            s.isResting = false;
          }
        } else {
          const gx = (activePasture.wx + s.spreadOffX - s.wx) * 2.8;
          const gy = activePasture.y + s.spreadOffY - s.ny;
          const gd = Math.hypot(gx, gy * 1.8);
          if (gd > 0.025) {
            fx += ((gx / gd) * Math.min(0.024, gd * 0.11)) / 2.8;
            fy += (gy / gd) * Math.min(0.011, gd * 0.052);
            if (gd > 0.11) { s.isResting = false; s.isGrazing = false; }
          }
        }

        let aliX = 0, aliY = 0, nCount = 0;
        for (let j = 0; j < flock.length; j++) {
          if (i === j) continue;
          const o = flock[j];
          const dx = (o.wx - s.wx) * 2.8;
          const dy = (o.ny - s.ny) * 2.0;
          const d2 = dx * dx + dy * dy;
          if (d2 < 0.0044 && d2 > 0.000001) {
            const d = Math.sqrt(d2);
            aliX += o.vx; aliY += o.vy; nCount++;
            const minSep = s.isLamb ? 0.014 : 0.021;
            if (d < minSep) {
              const push = (minSep - d) / minSep;
              fx -= ((dx / d) * push * 0.028) / 2.8;
              fy -= (dy / d) * push * 0.014;
            }
          }
        }
        if (nCount > 0) {
          fx += (aliX / nCount) * 0.36;
          fy += (aliY / nCount) * 0.36;
        }

        const dDogX = (s.wx - dog.wx) * 2.8;
        const dDogY = (s.ny - dog.ny) * 1.9;
        const dDog = Math.hypot(dDogX, dDogY);
        if (dDog < 0.068 && dDog > 0.001) {
          const pushD = Math.pow(1 - dDog / 0.068, 1.3) * 0.052;
          fx += ((dDogX / dDog) * pushD) / 2.8;
          fy += (dDogY / dDog) * pushD * 0.54;
          s.isResting = false; s.isGrazing = false;
        }

        const creekAv = getCreekAvoidance(s.wx, s.ny);
        if (creekAv) {
          const migratingDist = Math.hypot((activePasture.wx - s.wx) * 2.8, activePasture.y - s.ny);
          const bankScale = migratingDist > 0.18 ? 0.18 : 1.0;
          fx += creekAv.fx * bankScale;
          fy += creekAv.fy * bankScale;
          s.isResting = false;
          s.isGrazing = false;
        }

        if (userHerdForce.life > 0) {
          const df = Math.hypot((s.wx - userHerdForce.wx) * 2.8, (s.ny - userHerdForce.y) * 1.8);
          if (df < 0.18) {
            const w = (1 - df / 0.18) * (userHerdForce.life / 1.8);
            fx += userHerdForce.vx * w * 0.065;
            fy += userHerdForce.vy * w * 0.045;
            s.isResting = false; s.isGrazing = false;
          }
        }

        s.timer -= dt;
        if (s.timer <= 0) {
          const nightRestBias = moodCurr.night > 0.55 ? 0.35 : 0;
          if (activePasture.rest || getShadeFactor(s.wx, s.ny) > 0.15) {
            s.isResting = Math.random() < Math.min(0.85, 0.55 + nightRestBias);
            s.isGrazing = !s.isResting;
          } else {
            const roll = Math.random();
            s.isResting = roll < (0.08 + nightRestBias * 0.6);
            s.isGrazing = !s.isResting && roll < 0.72;
          }
          s.timer = 3.2 + Math.random() * 6.5;
        }

        const drag = s.isResting ? 5.6 : s.isGrazing ? 3.8 : 2.0;
        s.vx = (s.vx + fx * dt) * Math.exp(-drag * dt);
        s.vy = (s.vy + fy * dt) * Math.exp(-drag * dt);
        const maxSpd = (s.isLamb ? 0.0175 : 0.0155) * Math.max(0.7, Math.min(1.65, effectiveSpeed));
        const spdNorm = Math.hypot(s.vx * 2.8, s.vy);
        if (spdNorm > maxSpd) {
          const k = maxSpd / spdNorm;
          s.vx *= k;
          s.vy *= k;
        }

        s.wx += s.vx * dt;
        s.ny = Math.max(getMinWalkY(s.wx) + 0.014, Math.min(0.875, s.ny + s.vy * dt));
        if (Math.abs(s.vx) > 0.00045) s.facing = s.vx >= 0 ? 1 : -1;
      }

      // 4. 渲染 2D 远景生命层 + 夜间萤火虫 + 1.32x 近景草穗层
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.life += dt;
        const p = rp.life / (rp.warm ? 0.95 : 1.35);
        if (p >= 1) { ripples.splice(i, 1); continue; }
        const sc = worldToScreen(rp.wx, rp.y, pX, pY);
        if (!sc.visible) continue;
        ctx.save();
        ctx.strokeStyle = rp.warm
          ? `rgba(255, 236, 168, ${((1 - p) * 0.65).toFixed(3)})`
          : `rgba(255, 248, 214, ${((1 - p) * 0.42).toFixed(3)})`;
        ctx.lineWidth = rp.warm ? 1.8 : 1.5;
        const rad = rp.warm ? (8 + p * 26) : (12 + p * 54);
        ctx.beginPath();
        ctx.ellipse(sc.x, sc.y, rad, rad * (rp.warm ? 0.55 : 0.36), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (windTrail.length > 1) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = windTrail.length - 1; i >= 0; i--) {
          windTrail[i].life -= dt * 1.1;
          if (windTrail[i].life <= 0) { windTrail.splice(i, 1); continue; }
          if (i > 0) {
            const p0 = worldToScreen(windTrail[i - 1].wx, windTrail[i - 1].y, pX, pY);
            const p1 = worldToScreen(windTrail[i].wx, windTrail[i].y, pX, pY);
            if (!p0.visible && !p1.visible) continue;
            ctx.strokeStyle = `rgba(255, 252, 238, ${(windTrail[i].life * 0.32).toFixed(3)})`;
            ctx.lineWidth = 1.5 + windTrail[i].life * 3.0;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 高空飞鸟（夜晚柔和隐退）
      if (moodCurr.night < 0.85) {
        ctx.save();
        const birdAlpha = (0.82 * (1 - moodCurr.night)).toFixed(3);
        ctx.strokeStyle = moodCurr.warmth > 0.5
          ? `rgba(255, 240, 214, ${birdAlpha})`
          : `rgba(255, 255, 255, ${birdAlpha})`;
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        const birdCam = wrap01(camX * 0.55);
        for (let i = 0; i < birds.length; i++) {
          const b = birds[i];
          b.u = wrap01(b.u + b.speed * dt);
          const du = wrapDelta(b.u - birdCam);
          if (Math.abs(du) > uvSpanX * 0.58) continue;
          const bx = (0.5 + (du - pX * 0.15) / uvSpanX) * vw;
          const by = ((b.ny - pY * 0.15 - currentUvMinY) / uvSpanY) * vh;
          const flap = Math.sin(elapsed * 4.4 + b.phase) * b.size * 0.52;
          ctx.beginPath();
          ctx.moveTo(bx - b.size, by + flap);
          ctx.quadraticCurveTo(bx - b.size * 0.35, by - b.size * 0.32, bx, by);
          ctx.quadraticCurveTo(bx + b.size * 0.35, by - b.size * 0.32, bx + b.size, by + flap);
          ctx.stroke();
        }
        ctx.restore();
      }

      drawYurtSmoke(dt, elapsed, pX, pY, moodCurr.warmth, moodCurr.night);

      const renderList = [];
      for (let i = 0; i < flock.length; i++) {
        renderList.push({ kind: 'sheep', ny: flock[i].ny, ref: flock[i] });
      }
      renderList.push({ kind: 'dog', ny: dog.ny, ref: dog });
      renderList.sort((a, b) => a.ny - b.ny);
      for (let i = 0; i < renderList.length; i++) {
        if (renderList[i].kind === 'sheep') drawPainterlySheep(renderList[i].ref, elapsed, pX, pY, moodCurr.warmth, moodCurr.night);
        else drawDistantDog(elapsed, pX, pY, moodCurr.warmth, moodCurr.night);
      }

      drawNightFireflies(dt, elapsed, pX, pY, moodCurr.night);

      // 阳光飞絮（夜晚隐退让位于萤火虫）
      const frameCamDx = camX - prevCamX;
      prevCamX = camX;
      if (moodCurr.night < 0.85) {
        ctx.save();
        const moteDay = 1 - moodCurr.night * 0.85;
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i];
          m.x = wrap01(m.x + m.vx * dt - frameCamDx * (2.2 + m.depth * 1.1));
          m.y += (m.vy + Math.sin(elapsed * 1.3 + m.phase) * 0.004) * dt;
          if (m.y < 0.05) m.y = 0.96;
          if (m.y > 1.02) m.y = 0.22;

          const mx = (m.x - pX * m.depth * 2.2) * vw;
          const my = (m.y - pY * m.depth * 1.1) * vh;
          const alpha = (0.22 + 0.30 * (0.5 + 0.5 * Math.sin(elapsed * 1.9 + m.phase))) * (0.85 + moodCurr.warmth * 0.25) * moteDay;
          const grad = ctx.createRadialGradient(mx, my, 0, mx, my, m.r * 2.3);
          if (moodCurr.warmth > 0.45) {
            grad.addColorStop(0, `rgba(255, 240, 195, ${alpha.toFixed(3)})`);
            grad.addColorStop(1, 'rgba(255, 196, 102, 0)');
          } else {
            grad.addColorStop(0, `rgba(255, 255, 244, ${alpha.toFixed(3)})`);
            grad.addColorStop(1, 'rgba(255, 252, 224, 0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(mx, my, m.r * 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      drawForegroundParallaxGrass(elapsed, pX, moodCurr.warmth, moodCurr.night);

      if (pendingPostcard) {
        pendingPostcard = false;
        exportPostcardNow();
      }
    }

    global.requestAnimationFrame(frame);
    setTimeout(() => {
      if (preloader) preloader.classList.add('hidden');
      if (openingVeil) {
        openingVeil.classList.add('show');
        setTimeout(() => openingVeil.classList.remove('show'), 2500);
      }
    }, 300);
  }

  boot();
})(window);
