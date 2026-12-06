/**
 * 极简电影级画质 GLSL 着色器库（宫崎骏《起风了》× 阿勒泰油画级光影）
 * 专注把每一个像素的色彩、云层、山岚、8 万根草海、树叶与毛绒羊毛雕琢到屏保级！
 */
(function (global) {
  'use strict';

  const ALTAI = (global.ALTAI = global.ALTAI || {});

  const NOISE_GLSL = `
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

    float fbm4(vec2 p) {
      float v = 0.0;
      float amp = 0.5;
      mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
      for (int i = 0; i < 4; i++) {
        v += amp * noise2D(p);
        p = rot * p * 2.03 + vec2(13.7, 29.1);
        amp *= 0.5;
      }
      return v;
    }

    float fbm5(vec2 p) {
      float v = 0.0;
      float amp = 0.52;
      mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
      for (int i = 0; i < 5; i++) {
        v += amp * noise2D(p);
        p = rot * p * 2.05 + vec2(11.3, 19.7);
        amp *= 0.48;
      }
      return v;
    }

    float ridgedFbm(vec2 p) {
      float v = 0.0;
      float amp = 0.55;
      mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
      for (int i = 0; i < 5; i++) {
        float n = 1.0 - abs(noise2D(p) * 2.0 - 1.0);
        v += amp * n * n;
        p = rot * p * 2.12 + vec2(7.3, 21.9);
        amp *= 0.48;
      }
      return v;
    }
  `;

  ALTAI.Textures = {
    // 1. 柔和草地接触阴影
    createSoftShadowTexture: function (THREE) {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0, 'rgba(14, 34, 20, 0.48)');
      g.addColorStop(0.55, 'rgba(14, 34, 20, 0.20)');
      g.addColorStop(1, 'rgba(14, 34, 20, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    },

    // 2. 宫崎骏油画笔触巨树树叶簇团（层次丰富、蓬松自然、毫无几何轮廓）
    createPainterlyLeafTexture: function (THREE) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 512;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 512, 512);

      // 420 笔交叠的手绘油画叶瓣笔触（外缘通透镂空、中心饱满）
      for (let i = 0; i < 420; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.pow(Math.random(), 0.58) * 212;
        const x = 256 + Math.cos(ang) * rad;
        const y = 256 + Math.sin(ang) * rad * 0.90;
        const len = 18 + Math.random() * 24;
        const wid = len * (0.48 + Math.random() * 0.24);
        const topBias = 1.0 - (y / 512);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang + (Math.random() - 0.5) * 1.4);

        const r = Math.random() + topBias * 0.42;
        if (r > 1.02) ctx.fillStyle = '#a8d95b';      // 暖阳叶尖亮绿
        else if (r > 0.72) ctx.fillStyle = '#6db34a'; // 鲜嫩中绿
        else if (r > 0.38) ctx.fillStyle = '#3f8440'; // 沉稳森林绿
        else ctx.fillStyle = '#255c37';               // 树冠深影青绿

        ctx.beginPath();
        ctx.ellipse(0, 0, len * 0.5, wid * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    },

    // 3. 沧桑温暖油画树皮纹理
    createBarkTexture: function (THREE) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 512;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#5c4334';
      ctx.fillRect(0, 0, 256, 512);
      for (let i = 0; i < 220; i++) {
        const x = Math.random() * 256;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(32,20,14,0.34)' : i % 3 === 1 ? 'rgba(155,126,98,0.18)' : 'rgba(66,88,52,0.12)';
        ctx.lineWidth = 1.2 + Math.random() * 3.4;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + (Math.random() - 0.5) * 18, 170, x + (Math.random() - 0.5) * 18, 340, x, 512);
        ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      return tex;
    },

    // 4. 细腻小白雏菊与金莲花丛（小巧克制，自然融入草海）
    createWildflowerTexture: function (THREE) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);

      const blooms = [
        { x: 96, y: 78, col: '#fffdf5', core: '#f4c44e', r: 15 },
        { x: 158, y: 92, col: '#ffe878', core: '#e08b28', r: 13 },
        { x: 128, y: 112, col: '#fff9ea', core: '#f2be44', r: 12 },
        { x: 74, y: 126, col: '#e6d8ff', core: '#ffe685', r: 10 },
        { x: 182, y: 130, col: '#fffdf5', core: '#f4c44e', r: 11 }
      ];
      blooms.forEach((b) => {
        ctx.strokeStyle = '#3f843a';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(128, 252);
        ctx.quadraticCurveTo((128 + b.x) * 0.5, 175, b.x, b.y);
        ctx.stroke();

        for (let p = 0; p < 7; p++) {
          const a = (p / 7) * Math.PI * 2;
          ctx.save();
          ctx.translate(b.x + Math.cos(a) * b.r * 0.58, b.y + Math.sin(a) * b.r * 0.58);
          ctx.rotate(a);
          ctx.fillStyle = b.col;
          ctx.beginPath();
          ctx.ellipse(0, 0, b.r * 0.52, b.r * 0.26, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = b.core;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.3, 0, Math.PI * 2);
        ctx.fill();
      });
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    }
  };

  ALTAI.Shaders = {
    // 1. 电影级宫崎骏天空 + 巨型立体积雨云（双层立体云塔 + 银边散射 + 高空丝云）
    createSkyDomeMaterial: function (THREE) {
      return new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uZenithColor: { value: new THREE.Color(0x1b66c9) },
          uMidSkyColor: { value: new THREE.Color(0x63b2eb) },
          uHorizonColor: { value: new THREE.Color(0xd8f1fa) },
          uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78) },
          uSunColor: { value: new THREE.Color(0xfff7dc) },
          uCloudTop: { value: new THREE.Color(0xfffef8) },
          uCloudMid: { value: new THREE.Color(0xe1eef8) },
          uCloudShadow: { value: new THREE.Color(0x88a8cf) },
          uWarmth: { value: 0.0 } // 0 = 宫崎骏晴空午后, 1 = 落日橘子海金风
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uZenithColor;
          uniform vec3 uMidSkyColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uCloudTop;
          uniform vec3 uCloudMid;
          uniform vec3 uCloudShadow;
          uniform float uWarmth;
          varying vec3 vDir;
          ${NOISE_GLSL}

          // 地平线上巍峨耸立的《起风了》巨型手绘积雨云塔
          float horizonTowerCloud(vec3 d, float t) {
            float az = atan(d.x, -d.z);
            vec2 p = vec2(az * 2.15 + t * 0.012, d.y * 5.2);
            vec2 warp = vec2(fbm4(p * 1.15 + vec2(t * 0.008, 0.0)), fbm4(p * 1.15 + vec2(5.2, 1.7)));
            float n = fbm5(p + warp * 0.65);
            // 底部平展、上部鼓胀耸立的积雨云剪影
            float baseMask = smoothstep(0.03, 0.14, d.y) * smoothstep(0.50, 0.16, d.y);
            float billow = smoothstep(0.36, 0.68, n + baseMask * 0.24 - d.y * 0.55);
            return billow * smoothstep(0.02, 0.11, d.y);
          }

          // 高空舒展的宽幅漫游云层
          float canopyCloud(vec2 proj, float t) {
            vec2 flow = vec2(t * 0.011, t * 0.005);
            vec2 q = vec2(fbm4(proj * 0.72 + flow), fbm4(proj * 0.72 - flow * 0.6 + vec2(3.7, 7.1)));
            float n = fbm5(proj * 0.85 + q * 0.52 + flow);
            return smoothstep(0.47, 0.80, n);
          }

          void main() {
            vec3 d = normalize(vDir);
            vec3 sDir = normalize(uSunDir);
            float elev = clamp(d.y, 0.0, 1.0);

            // 三段通透宫崎骏天色渐变
            vec3 col = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.32, elev));
            col = mix(col, uZenithColor, smoothstep(0.24, 0.88, elev));

            // 太阳柔和辉光与暖金霞带
            float sunDot = max(dot(d, sDir), 0.0);
            float sunDisc = smoothstep(0.9972, 0.9991, sunDot);
            float sunHalo = pow(sunDot, 10.0) * (0.42 + uWarmth * 0.78);
            float sunMist = pow(sunDot, 2.5) * (0.14 + uWarmth * 0.36);
            col += uSunColor * (sunDisc * 2.2 + sunHalo + sunMist);

            float sunsetRibbon = exp(-abs(d.y - 0.05) * 9.0) * uWarmth;
            col += vec3(1.0, 0.48, 0.24) * sunsetRibbon * 0.52;

            // 层 1：高空轻盈漫游白云 + 细微丝云
            if (d.y > 0.04) {
              vec2 proj = d.xz / (d.y + 0.26);
              float fade = smoothstep(0.04, 0.22, d.y) * smoothstep(0.98, 0.58, d.y);
              float cirrus = smoothstep(0.58, 0.86, fbm4(proj * 1.6 + vec2(uTime * 0.006, 0.0)));
              col = mix(col, uCloudTop, cirrus * 0.22 * fade);

              float cHigh = canopyCloud(proj, uTime);
              if (cHigh > 0.01) {
                vec2 sOff = normalize(sDir.xz + vec2(0.0001)) * 0.14;
                float cSun = canopyCloud(proj + sOff, uTime);
                float lit = clamp((cHigh - cSun) * 2.0 + 0.56, 0.0, 1.0);
                vec3 cc = mix(uCloudShadow, uCloudMid, smoothstep(0.18, 0.54, lit));
                cc = mix(cc, uCloudTop, smoothstep(0.52, 0.82, lit));
                cc += uSunColor * pow(sunDot, 5.0) * (0.45 + uWarmth * 0.9) * (1.0 - cHigh * 0.5);
                col = mix(col, cc, cHigh * fade * 0.86);
              }
            }

            // 层 2：地平线远山上方巍峨的宫崎骏巨型积雨云峰！
            if (d.y > 0.01 && d.y < 0.55) {
              float cTower = horizonTowerCloud(d, uTime);
              if (cTower > 0.01) {
                float cTowerSun = horizonTowerCloud(normalize(d + sDir * 0.032), uTime);
                float litT = clamp((cTower - cTowerSun) * 2.4 + 0.48 + d.y * 0.85, 0.0, 1.0);
                vec3 tc = mix(uCloudShadow, uCloudMid, smoothstep(0.16, 0.52, litT));
                tc = mix(tc, uCloudTop, smoothstep(0.50, 0.82, litT));
                // 巨型云朵边缘奶油金银边
                tc += uSunColor * pow(sunDot, 4.0) * (0.38 + uWarmth * 0.85) * (1.0 - cTower * 0.45);
                tc = mix(uHorizonColor, tc, smoothstep(0.02, 0.14, d.y));
                col = mix(col, tc, cTower * 0.94);
              }
            }

            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
    },

    // 2. 柔雾空气透视阿勒泰雪山（高雅青蓝远山 + 冰川积雪 + 落日金雪）
    createAlpineMountainMaterial: function (THREE) {
      return new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78) },
          uSunColor: { value: new THREE.Color(0xfff5d8) },
          uHazeColor: { value: new THREE.Color(0xc8ebf8) },
          uWarmth: { value: 0.0 }
        },
        vertexShader: `
          varying vec3 vWorldPos;
          varying vec3 vNormal;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uHazeColor;
          uniform float uWarmth;
          varying vec3 vWorldPos;
          varying vec3 vNormal;
          ${NOISE_GLSL}

          void main() {
            vec3 n = normalize(vNormal);
            vec2 rUv = vWorldPos.xz * 0.05 + vec2(0.0, vWorldPos.y * 0.045);
            float e0 = ridgedFbm(rUv);
            float ex = ridgedFbm(rUv + vec2(0.06, 0.0));
            float ez = ridgedFbm(rUv + vec2(0.0, 0.06));
            vec3 dn = normalize(n + vec3((e0 - ex) * 1.5, 0.0, (e0 - ez) * 1.5));

            float h = vWorldPos.y;
            float slope = 1.0 - max(dn.y, 0.0);

            vec3 pineSlope = vec3(0.16, 0.36, 0.30);
            vec3 rockCol = mix(vec3(0.28, 0.34, 0.46), vec3(0.48, 0.49, 0.56), e0);
            vec3 snowCol = vec3(0.98, 0.99, 1.0);

            float snowLine = 17.0 + (e0 - 0.5) * 9.0 + slope * 17.0;
            float snowMask = smoothstep(snowLine - 3.0, snowLine + 4.5, h);
            float greenMask = (1.0 - smoothstep(4.5, 16.0, h)) * (1.0 - smoothstep(0.28, 0.65, slope));

            vec3 base = mix(rockCol, pineSlope, greenMask);
            base = mix(base, snowCol, snowMask);

            float diff = max(dot(dn, normalize(uSunDir)), 0.0);
            vec3 coolShadow = mix(vec3(0.38, 0.54, 0.78), vec3(0.42, 0.38, 0.60), uWarmth);
            vec3 col = base * mix(coolShadow, uSunColor * 1.2, smoothstep(0.04, 0.80, diff));

            // 落日金峰高光
            col += vec3(1.0, 0.56, 0.24) * snowMask * pow(diff, 1.2) * uWarmth * 0.95;

            // 山脚轻柔流岚薄雾
            float mist = exp(-pow((h - 6.0) * 0.16, 2.0)) * fbm4(vWorldPos.xz * 0.015 + vec2(uTime * 0.012, 0.0));
            col = mix(col, uHazeColor, clamp(mist * 0.58, 0.0, 0.62));

            // 电影级蓝色空气透视融合天际
            float dist = length(vWorldPos.xz);
            col = mix(col, uHazeColor, smoothstep(75.0, 218.0, dist) * 0.68);

            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
    },

    // 3. 油画草原大地（无边绿野 + 飘移云影 + 巨树斑驳软影）
    createMeadowGroundMaterial: function (THREE) {
      return new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78) },
          uSunColor: { value: new THREE.Color(0xfff5d8) },
          uAmbientColor: { value: new THREE.Color(0x7ac4e6) },
          uFogColor: { value: new THREE.Color(0xc8ebf8) },
          uTreePos: { value: new THREE.Vector3(-12.5, 0, -14.5) }
        },
        vertexShader: `
          varying vec3 vWorldPos;
          varying vec3 vNormal;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uAmbientColor;
          uniform vec3 uFogColor;
          uniform vec3 uTreePos;
          varying vec3 vWorldPos;
          varying vec3 vNormal;
          ${NOISE_GLSL}

          void main() {
            vec3 n = normalize(vNormal);
            float macro = fbm4(vWorldPos.xz * 0.038);
            float micro = noise2D(vWorldPos.xz * 0.55);

            // 宫崎骏标志性多层次翠绿水彩山坡
            vec3 deepJade = vec3(0.14, 0.40, 0.19);
            vec3 springGreen = vec3(0.32, 0.66, 0.25);
            vec3 sunlitChartreuse = vec3(0.56, 0.78, 0.30);

            vec3 albedo = mix(deepJade, springGreen, smoothstep(0.22, 0.62, macro));
            albedo = mix(albedo, sunlitChartreuse, smoothstep(0.58, 0.88, macro) * 0.68);
            albedo *= (0.90 + 0.18 * micro);

            // 飘移云影
            float cloudShd = smoothstep(0.42, 0.74, fbm4(vWorldPos.xz * 0.016 - vec2(uTime * 0.028, uTime * 0.012)));
            // 山丘孤树柔和斑驳树荫
            float dTree = length(vWorldPos.xz - (uTreePos.xz + vec2(-2.2, 2.0)));
            float treeShd = (1.0 - smoothstep(2.5, 8.8, dTree)) * (0.55 + 0.45 * noise2D(vWorldPos.xz * 0.9 + uTime * 0.15));
            float sunVis = mix(1.0, 0.56, clamp(cloudShd + treeShd * 0.75, 0.0, 1.0));

            float diff = max(dot(n, normalize(uSunDir)), 0.0) * sunVis;
            vec3 col = albedo * (uAmbientColor * 0.52 + uSunColor * diff * 0.98);

            float dist = length(vWorldPos.xz);
            col = mix(col, uFogColor, smoothstep(56.0, 132.0, dist) * 0.84);

            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
    },

    // 4. 80,000 根极致丝绒风吹草海（丝绸行进风浪 + 根部深影 + 夕阳逆光通透金绿 + 轻柔光标涟漪）
    createVelvetGrassMaterial: function (THREE) {
      return new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78) },
          uSunColor: { value: new THREE.Color(0xfff5d8) },
          uAmbientColor: { value: new THREE.Color(0x7ac4e6) },
          uFogColor: { value: new THREE.Color(0xc8ebf8) },
          uCursorPos: { value: new THREE.Vector3(999, 0, 999) },
          uTreePos: { value: new THREE.Vector3(-12.5, 0, -14.5) },
          uWarmth: { value: 0.0 }
        },
        vertexShader: `
          attribute float aTint;
          attribute float aPhase;
          uniform float uTime;
          uniform vec3 uCursorPos;
          varying float vH;
          varying float vTint;
          varying float vWave;
          varying vec3 vWorldPos;

          void main() {
            vH = uv.y;
            vTint = aTint;

            vec4 instBase = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);

            // 大尺度如海洋般起伏的宫崎骏风吹草浪！
            float w1 = sin(instBase.x * 0.072 + instBase.z * 0.048 - uTime * 1.95) * 0.5 + 0.5;
            float w2 = sin(instBase.x * 0.145 - instBase.z * 0.095 - uTime * 2.85) * 0.25 + 0.25;
            float gust = clamp(w1 * 0.80 + w2 * 0.35, 0.0, 1.0);
            float flutter = sin(uTime * 3.2 + aPhase + instBase.x * 0.4) * 0.18;
            float bend = (gust * 0.78 + flutter) * vH * vH;
            vWave = gust;

            wp.x += bend * 0.92;
            wp.z += bend * 0.48;
            wp.y -= abs(bend) * 0.26;

            // 鼠标轻拂草海涟漪
            vec2 toCur = wp.xz - uCursorPos.xz;
            float dCur = length(toCur);
            if (dCur < 3.4 && dCur > 0.01) {
              float push = (1.0 - dCur / 3.4) * vH * 0.95;
              vec2 dir = normalize(toCur);
              wp.x += dir.x * push;
              wp.z += dir.y * push;
              wp.y -= push * 0.32;
            }

            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uAmbientColor;
          uniform vec3 uFogColor;
          uniform vec3 uTreePos;
          uniform float uWarmth;
          varying float vH;
          varying float vTint;
          varying float vWave;
          varying vec3 vWorldPos;
          ${NOISE_GLSL}

          void main() {
            // 丝绒质感三阶油画翠绿渐变（草根沉稳深影 -> 鲜亮翡翠 -> 阳光金绿草尖）
            vec3 rootAO = vec3(0.07, 0.25, 0.13);
            vec3 bodyGreen = mix(vec3(0.24, 0.60, 0.23), vec3(0.37, 0.69, 0.25), vTint);
            vec3 tipBright = mix(vec3(0.58, 0.86, 0.31), vec3(0.80, 0.90, 0.38), vTint);

            vec3 col = mix(rootAO, bodyGreen, smoothstep(0.0, 0.48, vH));
            col = mix(col, tipBright, smoothstep(0.45, 1.0, vH));

            // 迎风翻涌的丝绸波光草浪
            col += vec3(0.26, 0.30, 0.08) * pow(vWave, 1.55) * vH;

            // 云影与孤树斑驳阴影同步
            float cloudShd = smoothstep(0.42, 0.74, fbm4(vWorldPos.xz * 0.016 - vec2(uTime * 0.028, uTime * 0.012)));
            float dTree = length(vWorldPos.xz - (uTreePos.xz + vec2(-2.2, 2.0)));
            float treeShd = (1.0 - smoothstep(2.5, 8.8, dTree)) * 0.65;
            float sunVis = mix(1.0, 0.52, clamp(cloudShd + treeShd, 0.0, 1.0));

            col *= (uAmbientColor * 0.48 + uSunColor * (0.44 + 0.62 * vH) * sunVis);

            // 柔和逆光次表面透亮金边（晴空是嫩绿透光，落日是暖橘金光！）
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            float backlit = pow(max(dot(-viewDir, normalize(uSunDir)), 0.0), 2.2);
            vec3 rimCol = mix(vec3(0.75, 0.95, 0.36), vec3(1.0, 0.68, 0.24), uWarmth);
            col += rimCol * (backlit * (0.45 + uWarmth * 0.65) + uWarmth * 0.22) * vH;

            float dist = length(vWorldPos.xz);
            col = mix(col, uFogColor, smoothstep(54.0, 124.0, dist) * 0.84);

            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
    },

    // 5. 山丘巨树油画树冠着色器（球面柔和受光 + 沙沙风动 + 阳光穿透叶隙）
    createCanopyMaterial: function (THREE, leafTex) {
      return new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uMap: { value: leafTex },
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78) },
          uSunColor: { value: new THREE.Color(0xfff5d8) },
          uAmbientColor: { value: new THREE.Color(0x7ac4e6) },
          uFogColor: { value: new THREE.Color(0xc8ebf8) },
          uCrownCenter: { value: new THREE.Vector3(-12.5, 10.5, -14.5) },
          uWarmth: { value: 0.0 }
        },
        vertexShader: `
          uniform float uTime;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            float gust = sin(uTime * 1.9 + wp.x * 0.25 + wp.z * 0.22) * 0.24 * uv.y;
            wp.x += gust;
            wp.z += gust * 0.55;
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uMap;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uAmbientColor;
          uniform vec3 uFogColor;
          uniform vec3 uCrownCenter;
          uniform float uWarmth;
          varying vec2 vUv;
          varying vec3 vWorldPos;

          void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.34) discard;

            // 经典吉卜力核心技巧：用整棵树冠的球心向量做统一柔和法线（完全消除叶片卡片硬折角！）
            vec3 crownN = normalize(vWorldPos - uCrownCenter + vec3(0.0, 2.2, 0.0));
            float ndl = dot(crownN, normalize(uSunDir)) * 0.5 + 0.5;
            float painterRamp = smoothstep(0.20, 0.78, ndl);

            vec3 shadowTint = mix(vec3(0.24, 0.44, 0.50), vec3(0.32, 0.32, 0.48), uWarmth);
            vec3 light = mix(shadowTint, uSunColor * 1.18, painterRamp);
            vec3 col = tex.rgb * light;

            // 逆光叶冠透光暖晕
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            float trans = pow(max(dot(-viewDir, normalize(uSunDir)), 0.0), 2.5);
            col += mix(vec3(0.72, 0.92, 0.35), vec3(1.0, 0.68, 0.26), uWarmth) * trans * (0.42 + uWarmth * 0.45);

            float dist = length(vWorldPos.xz);
            col = mix(col, uFogColor, smoothstep(60.0, 134.0, dist) * 0.78);
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
    },

    // 6. 细腻野花着色器
    createWildflowerMaterial: function (THREE, flowerTex) {
      return new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uMap: { value: flowerTex },
          uTime: { value: 0 },
          uSunColor: { value: new THREE.Color(0xfff5d8) },
          uAmbientColor: { value: new THREE.Color(0x7ac4e6) },
          uFogColor: { value: new THREE.Color(0xc8ebf8) }
        },
        vertexShader: `
          attribute float aPhase;
          uniform float uTime;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 instBase = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
            float sway = sin(instBase.x * 0.072 + instBase.z * 0.048 - uTime * 1.95 + aPhase * 0.3) * uv.y * 0.36;
            wp.x += sway;
            wp.z += sway * 0.5;
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uMap;
          uniform vec3 uSunColor;
          uniform vec3 uAmbientColor;
          uniform vec3 uFogColor;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.38) discard;
            vec3 col = tex.rgb * (uAmbientColor * 0.48 + uSunColor * 0.88);
            float dist = length(vWorldPos.xz);
            col = mix(col, uFogColor, smoothstep(52.0, 118.0, dist) * 0.8);
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
    },

    // 7. 云朵般温润毛绒绵羊着色器（柔光次表面绒毛边 + 天光冷暖对比）
    createFluffyWoolMaterial: function (THREE, baseHex) {
      return new THREE.ShaderMaterial({
        uniforms: {
          uBaseColor: { value: new THREE.Color(baseHex || 0xfcf6ea) },
          uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78) },
          uSunColor: { value: new THREE.Color(0xfff5d8) },
          uWarmth: { value: 0.0 }
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vLocalPos;
          varying vec3 vViewDir;
          void main() {
            vec3 p = position;
            float curl = sin(p.x * 12.0 + p.y * 10.0) * cos(p.z * 12.0 - p.y * 9.0) * 0.042;
            p += normal * curl;
            vLocalPos = p;
            vec4 wp = modelMatrix * vec4(p, 1.0);
            vNormal = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uBaseColor;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uWarmth;
          varying vec3 vNormal;
          varying vec3 vLocalPos;
          varying vec3 vViewDir;
          ${NOISE_GLSL}

          void main() {
            float fleece = fbm4(vLocalPos.xz * 8.0 + vec2(vLocalPos.y * 7.0));
            vec3 n = normalize(vNormal + vec3((fleece - 0.5) * 0.24));
            float ndl = dot(n, normalize(uSunDir)) * 0.5 + 0.5;

            // 天光冷蓝阴影 + 奶油暖白亮面（真正宫崎骏动画的温润色彩！）
            vec3 shadowTint = mix(vec3(0.68, 0.77, 0.90), vec3(0.62, 0.56, 0.74), uWarmth);
            vec3 col = mix(uBaseColor * shadowTint, uBaseColor * uSunColor * 1.06, smoothstep(0.22, 0.78, ndl));
            col *= (0.93 + 0.14 * fleece);

            // 逆光绒毛泛着温暖柔光金边
            float fresnel = pow(1.0 - max(dot(n, normalize(vViewDir)), 0.0), 2.1);
            vec3 rim = mix(vec3(1.0, 0.98, 0.88), vec3(1.0, 0.72, 0.34), uWarmth);
            col += rim * fresnel * (0.45 + uWarmth * 0.52);

            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
    },

    // 8. 阳光蒲公英飞絮与微光浮尘
    createDandelionMaterial: function (THREE) {
      return new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uWarmth: { value: 0.0 }
        },
        vertexShader: `
          attribute float aScale;
          attribute float aPhase;
          uniform float uTime;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            p.x = mod(p.x + uTime * 1.15 + aPhase * 7.0 + 44.0, 88.0) - 44.0;
            p.y += sin(uTime * 0.95 + aPhase * 2.0) * 0.85;
            p.z += cos(uTime * 0.55 + aPhase * 1.3) * 1.2;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = 18.0 * aScale * (22.0 / max(-mv.z, 1.0));
            vAlpha = 0.35 + 0.55 * (0.5 + 0.5 * sin(uTime * 1.6 + aPhase * 4.0));
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform float uWarmth;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float glow = pow(1.0 - d * 2.0, 2.2);
            vec3 col = mix(vec3(1.0, 0.99, 0.92), vec3(1.0, 0.82, 0.48), uWarmth);
            gl_FragColor = vec4(col, glow * vAlpha * 0.65);
          }
        `
      });
    }
  };
})(window);
