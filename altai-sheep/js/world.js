/**
 * 极简电影画卷世界：一片无边起伏的阿勒泰丝绒草海、一棵山丘孤树、十八只悠闲绵羊与天边飞鸟
 * 零多余杂物、零生硬几何、把每一份算力都留给绝美画面！
 */
(function (global) {
  'use strict';

  const ALTAI = (global.ALTAI = global.ALTAI || {});

  // 专为三分法电影构图雕刻的柔和连绵山丘（左上方隆起孤树山巅，中右舒展缓坡直通雪山天际）
  ALTAI.getTerrainHeight = function (x, z) {
    // 左侧孤树主山坡隆起
    const dxTree = x + 13.0;
    const dzTree = z + 15.0;
    const hillLeft = 5.4 * Math.exp(-(dxTree * dxTree + dzTree * dzTree) / 480);

    // 右前轻柔草坡呼应构图
    const dxRight = x - 18.0;
    const dzRight = z - 4.0;
    const hillRight = 2.8 * Math.exp(-(dxRight * dxRight + dzRight * dzRight) / 420);

    // 远景微起缓丘
    const undulation =
      Math.sin(x * 0.045 + 0.6) * Math.cos(z * 0.04 - 0.2) * 1.65 +
      Math.sin((x - z) * 0.028) * 1.1;

    return hillLeft + hillRight + undulation;
  };

  ALTAI.TREE_POS = { x: -12.5, z: -14.5 };

  function hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function vNoise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  function jsRidgedFbm(x, y) {
    let v = 0, amp = 0.55, freq = 1;
    for (let i = 0; i < 5; i++) {
      const n = 1 - Math.abs(vNoise2(x * freq, y * freq) * 2 - 1);
      v += amp * n * n;
      freq *= 2.1;
      amp *= 0.48;
    }
    return v;
  }

  // 四段柔和弯曲丝绒草叶
  function createGrassBladeGeometry(THREE) {
    const segs = 4;
    const positions = [], uvs = [], indices = [];
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const w = 0.092 * Math.pow(1 - f, 0.85);
      positions.push(-w, f * 1.18, f * f * 0.28, w, f * 1.18, f * f * 0.28);
      uvs.push(0, f, 1, f);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function createCrossedTuftGeometry(THREE, w, h) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      -w, 0, 0, w, 0, 0, w, h, 0, -w, h, 0,
      0, 0, -w, 0, 0, w, 0, h, w, 0, h, -w
    ], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([
      0, 0, 1, 0, 1, 1, 0, 1,
      0, 0, 1, 0, 1, 1, 0, 1
    ], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    geo.computeVertexNormals();
    return geo;
  }

  // 宫崎骏《起风了》式孤傲温柔的山丘大树（蜿蜒苍劲主干 + 6 根舒展主枝 + 135 片层叠油画叶簇！）
  function createIconicHilltopTree(THREE, barkMat, canopyMat, shadowMat) {
    const group = new THREE.Group();
    const tx = ALTAI.TREE_POS.x;
    const tz = ALTAI.TREE_POS.z;
    const ty = ALTAI.getTerrainHeight(tx, tz);
    group.position.set(tx, ty - 0.25, tz);

    // 微微迎风倾斜的苍劲主树干
    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.4, 0),
      new THREE.Vector3(0.4, 2.2, 0.2),
      new THREE.Vector3(1.1, 4.9, -0.15),
      new THREE.Vector3(1.6, 7.6, -0.3)
    ]);
    const mainTrunk = new THREE.Mesh(new THREE.TubeGeometry(mainCurve, 16, 0.52, 10, false), barkMat);
    group.add(mainTrunk);

    // 树根舒展抓地
    for (let r = 0; r < 5; r++) {
      const a = (r / 5) * Math.PI * 2 + 0.4;
      const rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.25, 1.1, Math.sin(a) * 0.25),
        new THREE.Vector3(Math.cos(a) * 0.95, 0.3, Math.sin(a) * 0.95),
        new THREE.Vector3(Math.cos(a) * 1.75, -0.45, Math.sin(a) * 1.75)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(rootCurve, 8, 0.24, 7, false), barkMat));
    }

    // 6 条自然向外舒展的油画树枝 + 饱满圆润云团状树冠叶簇
    const branchTargets = [
      [4.8, 9.6, 1.8],
      [-3.4, 9.2, 2.2],
      [3.8, 10.6, -3.2],
      [-3.8, 10.2, -2.6],
      [0.6, 11.8, 0.2],
      [5.4, 8.2, -0.6]
    ];
    const cardGeo = new THREE.PlaneGeometry(1, 1);
    const leafCenters = [];

    branchTargets.forEach((bt, idx) => {
      const startPt = mainCurve.getPoint(0.55 + (idx % 3) * 0.18);
      const midPt = startPt.clone().lerp(new THREE.Vector3(bt[0], bt[1], bt[2]), 0.52);
      midPt.y += 0.95;
      const bCurve = new THREE.CatmullRomCurve3([startPt, midPt, new THREE.Vector3(bt[0], bt[1], bt[2])]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(bCurve, 10, 0.21, 7, false), barkMat));
      leafCenters.push(new THREE.Vector3(bt[0], bt[1], bt[2]));
      leafCenters.push(midPt.clone().add(new THREE.Vector3(0, 0.6, 0)));
    });

    // 在每个枝端铺满交叠油画叶簇（球面法线统一着色，如手绘巨幅云朵树冠！）
    leafCenters.forEach((center, ci) => {
      const count = ci % 2 === 0 ? 15 : 8;
      for (let k = 0; k < count; k++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const rad = 0.6 + Math.random() * 2.55;
        const card = new THREE.Mesh(cardGeo, canopyMat);
        card.position.set(
          center.x + Math.sin(phi) * Math.cos(theta) * rad * 1.15,
          center.y + Math.cos(phi) * rad * 0.78,
          center.z + Math.sin(phi) * Math.sin(theta) * rad * 1.15
        );
        const sz = 2.6 + Math.random() * 2.1;
        card.scale.set(sz, sz * 0.92, 1);
        card.rotation.set((Math.random() - 0.5) * 0.85, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.6);
        group.add(card);
      }
    });

    // 树下柔影
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), shadowMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(0.8, 0.35, 0.6);
    group.add(sh);

    return {
      group,
      crownWorldCenter: new THREE.Vector3(tx + 1.0, ty + 9.8, tz - 0.3)
    };
  }

  // 温润如白玉云朵的小绵羊（自然半浸在草海里，零塑料感、零悬浮脚！）
  function createPeacefulSheep(THREE, woolMat, isCaramel, shadowMat) {
    const group = new THREE.Group();
    const faceMat = new THREE.MeshStandardMaterial({
      color: isCaramel ? 0x5c4232 : 0x3b322c,
      roughness: 0.82
    });
    const hoofMat = new THREE.MeshStandardMaterial({ color: 0x2c2420, roughness: 0.88 });

    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.0), shadowMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.05;
    group.add(sh);

    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = 0.64; // 微微沉入丝绒草海，草叶自然没过脚踝！
    const smoothSphere = new THREE.SphereGeometry(1, 18, 14);
    const puffs = [
      [0, 0.06, 0, 0.58, 0.52, 0.76],
      [0, 0.14, 0.36, 0.48, 0.44, 0.45],
      [0, 0.10, -0.40, 0.48, 0.44, 0.45],
      [0.26, 0.04, 0.05, 0.42, 0.38, 0.52],
      [-0.26, 0.04, 0.05, 0.42, 0.38, 0.52],
      [0, 0.28, -0.02, 0.44, 0.38, 0.52],
      [0, 0.22, 0.26, 0.36, 0.33, 0.35]
    ];
    puffs.forEach((p) => {
      const m = new THREE.Mesh(smoothSphere, woolMat);
      m.position.set(p[0], p[1], p[2]);
      m.scale.set(p[3], p[4], p[5]);
      bodyGroup.add(m);
    });

    const tail = new THREE.Mesh(smoothSphere, woolMat);
    tail.scale.set(0.16, 0.18, 0.22);
    tail.position.set(0, 0.04, -0.82);
    bodyGroup.add(tail);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.14, 0.64);
    const headGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.0, 0.45), new THREE.Vector2(0.13, 0.40),
      new THREE.Vector2(0.19, 0.22), new THREE.Vector2(0.27, 0.05),
      new THREE.Vector2(0.28, -0.10), new THREE.Vector2(0.17, -0.22),
      new THREE.Vector2(0.0, -0.24)
    ], 14);
    headGeo.rotateX(Math.PI / 2.15);
    const headMesh = new THREE.Mesh(headGeo, faceMat);
    headMesh.position.set(0, -0.03, 0.12);
    headPivot.add(headMesh);

    const bangs = new THREE.Mesh(smoothSphere, woolMat);
    bangs.scale.set(0.28, 0.20, 0.27);
    bangs.position.set(0, 0.22, 0.06);
    headPivot.add(bangs);

    const earGeo = new THREE.SphereGeometry(0.15, 10, 8);
    earGeo.scale(1.35, 0.36, 0.68);
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(earGeo, faceMat);
      ear.position.set(side * 0.28, 0.05, 0.04);
      ear.rotation.z = -side * 0.48;
      ear.rotation.y = side * 0.2;
      headPivot.add(ear);
    });

    const eyeW = new THREE.MeshBasicMaterial({ color: 0xfffef8 });
    const eyeP = new THREE.MeshBasicMaterial({ color: 0x1a1412 });
    [-0.12, 0.12].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), eyeW);
      eye.position.set(ex, 0.05, 0.34);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 6), eyeP);
      pupil.position.set(ex * 1.02, 0.05, 0.38);
      headPivot.add(eye, pupil);
    });

    bodyGroup.add(headPivot);
    group.add(bodyGroup);

    const legGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.065, 0.0), new THREE.Vector2(0.055, -0.32),
      new THREE.Vector2(0.065, -0.52), new THREE.Vector2(0.0, -0.54)
    ], 8);
    const legs = [
      [-0.22, 0.50, 0.30], [0.22, 0.50, 0.30],
      [-0.22, 0.50, -0.30], [0.22, 0.50, -0.30]
    ].map((c) => {
      const leg = new THREE.Mesh(legGeo, hoofMat);
      leg.position.set(c[0], c[1], c[2]);
      group.add(leg);
      return leg;
    });

    const sc = 0.86 + Math.random() * 0.24;
    group.scale.setScalar(sc);
    return { group, headPivot, legs, tail };
  }

  // 天边悠然盘旋的剪影白鸟（极简动态生机！）
  function createGlidingBird(THREE) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xfffdf8, side: THREE.DoubleSide });
    const wingGeo = new THREE.PlaneGeometry(0.68, 0.18);
    wingGeo.translate(0.34, 0, 0);
    const leftW = new THREE.Mesh(wingGeo, mat);
    leftW.rotation.y = Math.PI;
    const rightW = new THREE.Mesh(wingGeo, mat);
    g.add(leftW, rightW);
    return { group: g, leftW, rightW };
  }

  ALTAI.buildWorld = function (THREE, scene) {
    const world = {
      materials: {},
      sheepList: [],
      birds: [],
      attractTarget: null,
      attractTimer: 0
    };

    const shadowTex = ALTAI.Textures.createSoftShadowTexture(THREE);
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.78 });
    const leafTex = ALTAI.Textures.createPainterlyLeafTexture(THREE);
    const barkTex = ALTAI.Textures.createBarkTexture(THREE);
    const flowerTex = ALTAI.Textures.createWildflowerTexture(THREE);

    // 1. 宫崎骏巨型立体积雨云天穹
    const skyMat = ALTAI.Shaders.createSkyDomeMaterial(THREE);
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(380, 48, 32), skyMat);
    scene.add(skyDome);
    world.skyDome = skyDome;
    world.materials.sky = skyMat;

    // 2. 双层柔雾侵蚀阿勒泰远山雪峰
    const mountainMat = ALTAI.Shaders.createAlpineMountainMaterial(THREE);
    world.materials.mountain = mountainMat;
    function buildMountainRing(innerR, outerR, hBase, amp, segA, segH, seed) {
      const geo = new THREE.CylinderGeometry(innerR, outerR, hBase, segA, segH, true);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const ang = Math.atan2(z, x);
        const ny = (y + hBase * 0.5) / hBase;
        const ridge = jsRidgedFbm(Math.cos(ang) * 2.5 + seed, Math.sin(ang) * 2.5 + seed * 0.7);
        const northBias = Math.pow(Math.max(0, -Math.sin(ang) * 0.65 + 0.45), 1.2);
        const radSlope = outerR - ny * (outerR - innerR) + (ridge - 0.5) * 24 * ny;
        pos.setXYZ(
          i,
          Math.cos(ang) * radSlope,
          -9 + Math.pow(ny, 0.88) * hBase * (0.28 + ridge * amp) * (0.45 + northBias * 0.75),
          Math.sin(ang) * radSlope
        );
      }
      geo.computeVertexNormals();
      scene.add(new THREE.Mesh(geo, mountainMat));
    }
    buildMountainRing(148, 215, 64, 1.28, 220, 26, 2.4);
    buildMountainRing(100, 152, 28, 0.86, 160, 18, 9.2);

    // 3. 无边连绵丝绒山坡大地
    const terrainGeo = new THREE.PlaneGeometry(184, 184, 148, 148);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) tPos.setY(i, ALTAI.getTerrainHeight(tPos.getX(i), tPos.getZ(i)));
    terrainGeo.computeVertexNormals();
    const terrainMat = ALTAI.Shaders.createMeadowGroundMaterial(THREE);
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    scene.add(terrain);
    world.terrain = terrain;
    world.materials.terrain = terrainMat;

    // 4. 一棵电影灵魂孤树（坐落左上三分法山巅，树荫下可卧羊小憩）
    const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.92 });
    const canopyMat = ALTAI.Shaders.createCanopyMaterial(THREE, leafTex);
    const loneTree = createIconicHilltopTree(THREE, barkMat, canopyMat, shadowMat);
    canopyMat.uniforms.uCrownCenter.value.copy(loneTree.crownWorldCenter);
    scene.add(loneTree.group);
    world.materials.canopy = canopyMat;

    // 5. 80,000 根浓密丝绒风吹草海（前中景超高密度，毫无秃斑！）
    const GRASS_COUNT = 80000;
    const bladeGeo = createGrassBladeGeometry(THREE);
    const tints = new Float32Array(GRASS_COUNT);
    const phases = new Float32Array(GRASS_COUNT);
    const dummy = new THREE.Object3D();
    const grassMat = ALTAI.Shaders.createVelvetGrassMaterial(THREE);
    const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, GRASS_COUNT);

    let placed = 0;
    for (let i = 0; i < GRASS_COUNT; i++) {
      // 70% 集中在镜头视锥内连绵草海（x: -44..44, z: -42..26），30% 铺满全景外延
      let gx, gz;
      if (i < GRASS_COUNT * 0.72) {
        const u = Math.random();
        const v = Math.random();
        gx = (u - 0.5) * 76;
        gz = 24 - Math.pow(v, 0.85) * 68;
      } else {
        const r = Math.pow(Math.random(), 0.75) * 68;
        const a = Math.random() * Math.PI * 2;
        gx = Math.cos(a) * r;
        gz = Math.sin(a) * r;
      }
      // 仅避开孤树主干极小根基
      if (Math.hypot(gx - ALTAI.TREE_POS.x, gz - ALTAI.TREE_POS.z) < 1.15) {
        gx += 2.2;
      }
      const gy = ALTAI.getTerrainHeight(gx, gz);
      dummy.position.set(gx, gy - 0.06, gz);
      dummy.rotation.set((Math.random() - 0.5) * 0.18, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.18);
      dummy.scale.set(0.75 + Math.random() * 0.65, 0.62 + Math.random() * 1.05, 1);
      dummy.updateMatrix();
      grassInst.setMatrixAt(placed, dummy.matrix);
      tints[placed] = Math.random();
      phases[placed] = Math.random() * Math.PI * 2;
      placed++;
    }
    bladeGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 1));
    bladeGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    grassInst.instanceMatrix.needsUpdate = true;
    scene.add(grassInst);
    world.materials.grass = grassMat;

    // 6. 950 丛纤巧克制的高原小白雏菊与金莲花
    const FLOWER_COUNT = 950;
    const tuftGeo = createCrossedTuftGeometry(THREE, 0.42, 0.86);
    const fPhases = new Float32Array(FLOWER_COUNT);
    const flowerMat = ALTAI.Shaders.createWildflowerMaterial(THREE, flowerTex);
    const flowerInst = new THREE.InstancedMesh(tuftGeo, flowerMat, FLOWER_COUNT);
    for (let i = 0; i < FLOWER_COUNT; i++) {
      const fx = (Math.random() - 0.5) * 68;
      const fz = 22 - Math.pow(Math.random(), 0.85) * 58;
      dummy.position.set(fx, ALTAI.getTerrainHeight(fx, fz) - 0.05, fz);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      const sc = 0.55 + Math.random() * 0.68;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(i, dummy.matrix);
      fPhases[i] = Math.random() * Math.PI * 2;
    }
    tuftGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(fPhases, 1));
    flowerInst.instanceMatrix.needsUpdate = true;
    scene.add(flowerInst);
    world.materials.flower = flowerMat;

    // 7. 18 只悠闲散布山坡的温润绵羊（16 只奶油白玉羊 + 2 只浅焦糖羊，构图疏密如油画！）
    const whiteWoolMat = ALTAI.Shaders.createFluffyWoolMaterial(THREE, 0xfcf6ea);
    const caramelWoolMat = ALTAI.Shaders.createFluffyWoolMaterial(THREE, 0xe8d5ba);
    world.materials.woolMats = [whiteWoolMat, caramelWoolMat];

    // 精心安排的初始黄金落点（两只在孤树荫下小憩，其余错落于阳光中景山坡！）
    const initialSpots = [
      [-10.2, -11.5, true],  // 树荫下悠闲小憩
      [-14.6, -11.0, true],  // 树荫下悠闲小憩
      [-3.5, -4.5, false], [0.8, -6.2, false], [4.5, -3.8, false],
      [7.2, -7.8, false],  [10.5, -4.2, false], [2.4, -1.2, false],
      [-6.8, -1.8, false], [12.8, -9.5, false], [-1.5, -9.8, false],
      [5.8, -11.4, false], [9.0, 0.8, false],   [-5.2, 2.5, false],
      [1.2, 3.8, false],   [14.2, -2.5, false], [-8.8, -6.5, false],
      [6.4, 4.2, false]
    ];

    initialSpots.forEach((sp, i) => {
      const isCaramel = i === 4 || i === 11;
      const rig = createPeacefulSheep(THREE, isCaramel ? caramelWoolMat : whiteWoolMat, isCaramel, shadowMat);
      const sx = sp[0], sz = sp[1];
      const sy = ALTAI.getTerrainHeight(sx, sz);
      rig.group.position.set(sx, sy, sz);
      scene.add(rig.group);
      world.sheepList.push({
        rig,
        pos: new THREE.Vector3(sx, sy, sz),
        vel: new THREE.Vector3(),
        yaw: Math.random() * Math.PI * 2,
        phase: Math.random() * Math.PI * 2,
        grazeTimer: 2 + Math.random() * 6,
        isGrazing: sp[2] || Math.random() < 0.65,
        homeX: sx,
        homeZ: sz
      });
    });

    // 8. 4 只高空悠然滑翔的白鸟
    for (let i = 0; i < 4; i++) {
      const b = createGlidingBird(THREE);
      b.angle = (i / 4) * Math.PI * 2;
      b.radius = 28 + i * 7;
      b.height = 17 + i * 2.5;
      b.speed = 0.08 + i * 0.015;
      b.flapPhase = i * 1.4;
      scene.add(b.group);
      world.birds.push(b);
    }

    // 9. 随风漂浮的阳光蒲公英飞絮
    const pCount = 220;
    const pPos = new Float32Array(pCount * 3);
    const pScale = new Float32Array(pCount);
    const pPhase = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      const px = (Math.random() - 0.5) * 76;
      const pz = 22 - Math.random() * 64;
      pPos[i * 3] = px;
      pPos[i * 3 + 1] = ALTAI.getTerrainHeight(px, pz) + 0.9 + Math.random() * 6.5;
      pPos[i * 3 + 2] = pz;
      pScale[i] = 0.55 + Math.random() * 1.25;
      pPhase[i] = Math.random() * Math.PI * 2;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('aScale', new THREE.BufferAttribute(pScale, 1));
    pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));
    const dandelionMat = ALTAI.Shaders.createDandelionMaterial(THREE);
    scene.add(new THREE.Points(pGeo, dandelionMat));
    world.materials.dandelion = dandelionMat;

    // 每帧悠闲平和的自然动态
    world.update = function (t, dt) {
      if (world.attractTimer > 0) world.attractTimer = Math.max(0, world.attractTimer - dt);

      const list = world.sheepList;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        let fx = 0, fz = 0;

        // 轻柔防碰撞间距与结伴
        for (let j = 0; j < list.length; j++) {
          if (i === j) continue;
          const o = list[j];
          const dx = o.pos.x - s.pos.x, dz = o.pos.z - s.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < 36 && d2 > 0.001) {
            const d = Math.sqrt(d2);
            if (d < 2.6) {
              const push = (2.6 - d) / 2.6;
              fx -= (dx / d) * push * 3.2;
              fz -= (dz / d) * push * 3.2;
            }
          }
        }

        // 轻点草地时附近几只好奇的小羊悠哉踱步过来看看
        if (world.attractTimer > 0 && world.attractTarget) {
          const dx = world.attractTarget.x - s.pos.x;
          const dz = world.attractTarget.z - s.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 16 && d > 2.4) {
            fx += (dx / d) * 2.4;
            fz += (dz / d) * 2.4;
            s.isGrazing = false;
          }
        }

        // 柔和留在取景构图舒适区内漫步
        const toHomeX = s.homeX - s.pos.x;
        const toHomeZ = s.homeZ - s.pos.z;
        const dHome = Math.hypot(toHomeX, toHomeZ);
        if (dHome > 9.5) {
          fx += (toHomeX / dHome) * 1.4;
          fz += (toHomeZ / dHome) * 1.4;
        }

        // 避开树干
        const dTreeX = s.pos.x - ALTAI.TREE_POS.x, dTreeZ = s.pos.z - ALTAI.TREE_POS.z;
        const dTree = Math.hypot(dTreeX, dTreeZ);
        if (dTree < 2.4 && dTree > 0.01) {
          fx += (dTreeX / dTree) * 4.0;
          fz += (dTreeZ / dTree) * 4.0;
        }

        s.grazeTimer -= dt;
        if (s.grazeTimer <= 0) {
          s.isGrazing = Math.random() < 0.68;
          s.grazeTimer = 3.5 + Math.random() * 6.5;
          if (!s.isGrazing) {
            const a = Math.random() * Math.PI * 2;
            fx += Math.cos(a) * 1.8;
            fz += Math.sin(a) * 1.8;
          }
        }

        const drag = s.isGrazing ? 4.8 : 2.6;
        s.vel.x = (s.vel.x + fx * dt) * Math.exp(-drag * dt);
        s.vel.z = (s.vel.z + fz * dt) * Math.exp(-drag * dt);

        const spd = Math.hypot(s.vel.x, s.vel.z);
        if (spd > 1.55) {
          s.vel.x = (s.vel.x / spd) * 1.55;
          s.vel.z = (s.vel.z / spd) * 1.55;
        }

        s.pos.x += s.vel.x * dt;
        s.pos.z += s.vel.z * dt;
        s.pos.y = ALTAI.getTerrainHeight(s.pos.x, s.pos.z);

        if (spd > 0.14) {
          const targetYaw = Math.atan2(s.vel.x, s.vel.z);
          let diff = targetYaw - s.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          s.yaw += diff * Math.min(1, dt * 3.8);
          s.phase += dt * (3.6 + spd * 2.2);
        }

        const hop = spd > 0.25 ? Math.abs(Math.sin(s.phase)) * Math.min(0.14, spd * 0.06) : 0;
        s.rig.group.position.set(s.pos.x, s.pos.y + hop, s.pos.z);
        s.rig.group.rotation.y = s.yaw;

        const targetTilt = s.isGrazing && spd < 0.35 ? 0.56 + Math.sin(t * 3.8 + i) * 0.07 : 0;
        s.rig.headPivot.rotation.x += (targetTilt - s.rig.headPivot.rotation.x) * Math.min(1, dt * 4.5);
        s.rig.tail.rotation.z = Math.sin(t * 4.5 + i) * 0.18;
        s.rig.legs.forEach((leg, li) => {
          leg.rotation.x = Math.sin(s.phase + (li % 2) * Math.PI) * Math.min(0.45, spd * 0.25);
        });
      }

      // 高空飞鸟悠然盘旋振翅
      world.birds.forEach((b) => {
        b.angle += dt * b.speed;
        const bx = Math.cos(b.angle) * b.radius - 4;
        const bz = Math.sin(b.angle) * b.radius - 26;
        const by = b.height + Math.sin(t * 0.7 + b.flapPhase) * 1.1;
        b.group.position.set(bx, by, bz);
        b.group.rotation.y = -b.angle;
        const flap = Math.sin(t * 4.8 + b.flapPhase) * 0.42;
        b.leftW.rotation.z = -flap;
        b.rightW.rotation.z = flap;
      });
    };

    return world;
  };
})(window);
