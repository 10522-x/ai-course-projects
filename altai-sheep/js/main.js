/**
 * 极简电影镜头与两种精品光影（宫崎骏晴空午后 ↔ 落日金风）平滑过渡
 */
(function (global) {
  'use strict';

  const ALTAI = (global.ALTAI = global.ALTAI || {});

  const MOODS = {
    day: {
      zenith: 0x165fc4,
      midSky: 0x5db0eb,
      horizon: 0xd6f0fa,
      sunCol: 0xfff8e2,
      ambCol: 0x7bc4e6,
      cloudTop: 0xfffef8,
      cloudMid: 0xe2eef8,
      cloudShd: 0x87a8d0,
      sunDir: [0.46, 0.44, -0.77],
      warmth: 0.0
    },
    sunset: {
      zenith: 0x263872,
      midSky: 0x7b6a9a,
      horizon: 0xffa66b,
      sunCol: 0xffb366,
      ambCol: 0x8e7294,
      cloudTop: 0xffe0b2,
      cloudMid: 0xf49370,
      cloudShd: 0x624e7e,
      sunDir: [-0.52, 0.16, -0.84],
      warmth: 1.0
    }
  };

  ALTAI.init = function () {
    const THREE = global.THREE;
    const preloader = document.getElementById('preloader');
    const loaderSub = document.getElementById('loader-sub');
    if (!THREE) {
      if (loaderSub) loaderSub.textContent = 'Three.js 加载失败，请检查网络连接后刷新。';
      return;
    }

    const canvas = document.getElementById('meadow-canvas');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, global.innerWidth / global.innerHeight, 0.25, 600);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(global.innerWidth, global.innerHeight);
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    if (typeof THREE.sRGBEncoding !== 'undefined') renderer.outputEncoding = THREE.sRGBEncoding;

    const hemiLight = new THREE.HemisphereLight(0xa8e0ff, 0x3b6630, 0.78);
    scene.add(hemiLight);
    const sunLight = new THREE.DirectionalLight(0xfff6dc, 1.38);
    scene.add(sunLight);

    const world = ALTAI.buildWorld(THREE, scene);

    // 电影级三分法低机位固定构图 + 轻柔鼠标呼吸视差 + 轻度自由拖拽微调
    const baseCamPos = new THREE.Vector3(4.5, 5.2, 16.5);
    const baseLookAt = new THREE.Vector3(-2.5, 4.4, -18.0);
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    const dragOffset = { yaw: 0, pitch: 0 };
    let isDragging = false;
    let dragMoved = false;
    let prevPtr = { x: 0, y: 0 };

    // 光影平滑混合（0 = 宫崎骏晴空午后，1 = 落日金风）
    let moodTarget = 0.0;
    let moodVal = 0.0;

    const raycaster = new THREE.Raycaster();
    const ptrNdc = new THREE.Vector2();
    const cursorWorld = new THREE.Vector3(999, 0, 999);
    const tmpA = new THREE.Color();
    const tmpB = new THREE.Color();
    const sunVecA = new THREE.Vector3(...MOODS.day.sunDir).normalize();
    const sunVecB = new THREE.Vector3(...MOODS.sunset.sunDir).normalize();
    const curSunDir = new THREE.Vector3();
    const curAmb = new THREE.Color();

    function mixHex(h0, h1, u, target) {
      tmpA.setHex(h0);
      tmpB.setHex(h1);
      return target.copy(tmpA).lerp(tmpB, u);
    }

    function applyMood(u) {
      const su = u * u * (3 - 2 * u);
      curSunDir.copy(sunVecA).lerp(sunVecB, su).normalize();

      const skyU = world.materials.sky.uniforms;
      mixHex(MOODS.day.zenith, MOODS.sunset.zenith, su, skyU.uZenithColor.value);
      mixHex(MOODS.day.midSky, MOODS.sunset.midSky, su, skyU.uMidSkyColor.value);
      mixHex(MOODS.day.horizon, MOODS.sunset.horizon, su, skyU.uHorizonColor.value);
      mixHex(MOODS.day.sunCol, MOODS.sunset.sunCol, su, skyU.uSunColor.value);
      mixHex(MOODS.day.cloudTop, MOODS.sunset.cloudTop, su, skyU.uCloudTop.value);
      mixHex(MOODS.day.cloudMid, MOODS.sunset.cloudMid, su, skyU.uCloudMid.value);
      mixHex(MOODS.day.cloudShd, MOODS.sunset.cloudShd, su, skyU.uCloudShadow.value);
      skyU.uSunDir.value.copy(curSunDir);
      skyU.uWarmth.value = su;

      mixHex(MOODS.day.ambCol, MOODS.sunset.ambCol, su, curAmb);

      const mU = world.materials.mountain.uniforms;
      mU.uSunDir.value.copy(curSunDir);
      mU.uSunColor.value.copy(skyU.uSunColor.value);
      mU.uHazeColor.value.copy(skyU.uHorizonColor.value);
      mU.uWarmth.value = su;

      const tU = world.materials.terrain.uniforms;
      tU.uSunDir.value.copy(curSunDir);
      tU.uSunColor.value.copy(skyU.uSunColor.value);
      tU.uAmbientColor.value.copy(curAmb);
      tU.uFogColor.value.copy(skyU.uHorizonColor.value);

      const gU = world.materials.grass.uniforms;
      gU.uSunDir.value.copy(curSunDir);
      gU.uSunColor.value.copy(skyU.uSunColor.value);
      gU.uAmbientColor.value.copy(curAmb);
      gU.uFogColor.value.copy(skyU.uHorizonColor.value);
      gU.uWarmth.value = su;

      const cU = world.materials.canopy.uniforms;
      cU.uSunDir.value.copy(curSunDir);
      cU.uSunColor.value.copy(skyU.uSunColor.value);
      cU.uAmbientColor.value.copy(curAmb);
      cU.uFogColor.value.copy(skyU.uHorizonColor.value);
      cU.uWarmth.value = su;

      const fU = world.materials.flower.uniforms;
      fU.uSunColor.value.copy(skyU.uSunColor.value);
      fU.uAmbientColor.value.copy(curAmb);
      fU.uFogColor.value.copy(skyU.uHorizonColor.value);

      world.materials.woolMats.forEach((wm) => {
        wm.uniforms.uSunDir.value.copy(curSunDir);
        wm.uniforms.uSunColor.value.copy(skyU.uSunColor.value);
        wm.uniforms.uWarmth.value = su;
      });

      world.materials.dandelion.uniforms.uWarmth.value = su;

      sunLight.position.copy(curSunDir).multiplyScalar(80);
      sunLight.color.copy(skyU.uSunColor.value);
      hemiLight.color.copy(skyU.uHorizonColor.value);
    }

    // 极简交互：悬停轻抚草浪、拖拽微调画幅、轻点呼唤附近小羊慢慢走近
    canvas.addEventListener('pointerdown', (e) => {
      isDragging = true;
      dragMoved = false;
      prevPtr.x = e.clientX;
      prevPtr.y = e.clientY;
    });

    global.addEventListener('pointermove', (e) => {
      mouse.tx = (e.clientX / global.innerWidth) * 2 - 1;
      mouse.ty = -(e.clientY / global.innerHeight) * 2 + 1;

      if (isDragging) {
        const dx = e.clientX - prevPtr.x;
        const dy = e.clientY - prevPtr.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) dragMoved = true;
        dragOffset.yaw = Math.max(-0.42, Math.min(0.42, dragOffset.yaw - dx * 0.0022));
        dragOffset.pitch = Math.max(-0.14, Math.min(0.22, dragOffset.pitch + dy * 0.0018));
        prevPtr.x = e.clientX;
        prevPtr.y = e.clientY;
      }

      ptrNdc.set(mouse.tx, mouse.ty);
      raycaster.setFromCamera(ptrNdc, camera);
      const hits = raycaster.intersectObject(world.terrain, false);
      if (hits.length > 0) cursorWorld.copy(hits[0].point);
    });

    global.addEventListener('pointerup', (e) => {
      if (isDragging && !dragMoved && e.target === canvas) {
        ptrNdc.set((e.clientX / global.innerWidth) * 2 - 1, -(e.clientY / global.innerHeight) * 2 + 1);
        raycaster.setFromCamera(ptrNdc, camera);
        const hits = raycaster.intersectObject(world.terrain, false);
        if (hits.length > 0) {
          world.attractTarget = hits[0].point.clone();
          world.attractTimer = 7.0;
          ALTAI.audio.playSoftBleat();
        }
      }
      isDragging = false;
    });

    global.addEventListener('resize', () => {
      camera.aspect = global.innerWidth / global.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(global.innerWidth, global.innerHeight);
    });

    const btnMood = document.getElementById('btn-mood');
    btnMood.addEventListener('click', () => {
      moodTarget = moodTarget < 0.5 ? 1.0 : 0.0;
      btnMood.classList.toggle('active', moodTarget > 0.5);
    });

    const btnAudio = document.getElementById('btn-audio');
    btnAudio.addEventListener('click', () => {
      const on = ALTAI.audio.toggle();
      btnAudio.classList.toggle('active', on);
    });

    global.addEventListener('keydown', (e) => {
      if (e.key === ' ') {
        e.preventDefault();
        btnMood.click();
      } else if (e.key === 'm' || e.key === 'M') {
        btnAudio.click();
      }
    });

    const clock = new THREE.Clock();
    let elapsed = 0;

    function animate() {
      global.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      moodVal += (moodTarget - moodVal) * Math.min(1, dt * 1.4);
      applyMood(moodVal);

      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3.0);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3.0);
      if (!isDragging) {
        dragOffset.yaw *= Math.exp(-dt * 0.45);
        dragOffset.pitch *= Math.exp(-dt * 0.45);
      }

      world.materials.sky.uniforms.uTime.value = elapsed;
      world.materials.mountain.uniforms.uTime.value = elapsed;
      world.materials.terrain.uniforms.uTime.value = elapsed;
      world.materials.grass.uniforms.uTime.value = elapsed;
      world.materials.grass.uniforms.uCursorPos.value.copy(cursorWorld);
      world.materials.canopy.uniforms.uTime.value = elapsed;
      world.materials.flower.uniforms.uTime.value = elapsed;
      world.materials.dandelion.uniforms.uTime.value = elapsed;

      world.update(elapsed, dt);

      // 极其舒缓的电影呼吸镜头
      const breathX = Math.sin(elapsed * 0.22) * 0.85;
      const breathY = Math.cos(elapsed * 0.18) * 0.25;
      const camX = baseCamPos.x + mouse.x * 1.8 + breathX + dragOffset.yaw * 18;
      const camZ = baseCamPos.z - Math.abs(dragOffset.yaw) * 4;
      const minY = ALTAI.getTerrainHeight(camX, camZ) + 2.4;
      const camY = Math.max(minY, baseCamPos.y + mouse.y * 0.75 + breathY + dragOffset.pitch * 8);

      camera.position.set(camX, camY, camZ);
      world.skyDome.position.copy(camera.position);
      camera.lookAt(
        baseLookAt.x + dragOffset.yaw * 10 - mouse.x * 0.6,
        baseLookAt.y - dragOffset.pitch * 4 + mouse.y * 0.5,
        baseLookAt.z
      );

      renderer.render(scene, camera);
    }

    applyMood(0.0);
    animate();

    setTimeout(() => {
      if (preloader) preloader.classList.add('hidden');
    }, 360);
  };
})(window);
