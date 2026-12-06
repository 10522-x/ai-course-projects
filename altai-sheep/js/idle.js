/**
 * 阿勒泰摸鱼牧场 · 治愈放置养成核心系统（Idle Economy + 6 图鉴萌羊 + 6 项 3D 建设 + 离线收益 + 摸鱼番茄钟）
 */
(function (global) {
  'use strict';

  const ALTAI = (global.ALTAI = global.ALTAI || {});
  const SAVE_KEY = 'altai_cozy_pasture_save_v1';

  // 6 大阿勒泰萌羊图鉴配置
  ALTAI.BREEDS = [
    {
      id: 'white',
      name: '阿勒泰小白羊',
      desc: '温顺软萌的草原原住民，在风吹草海里悠闲产毛',
      swatch: 'linear-gradient(135deg, #fffdf5, #e7dec8)',
      baseCost: 30,
      costGrowth: 1.24,
      yieldPerShear: 12,
      growSec: 9.5
    },
    {
      id: 'blackface',
      name: '黑面小花羊',
      desc: '酷萌黑脸配蓬松绒毛，精力充沛，长毛更快',
      swatch: 'linear-gradient(135deg, #4b474d, #242126)',
      baseCost: 85,
      costGrowth: 1.26,
      yieldPerShear: 28,
      growSec: 8.2
    },
    {
      id: 'merino',
      name: '雪山云朵美利奴',
      desc: '毛量极其惊人的超级云朵羊，一剪产出丰厚绒币',
      swatch: 'linear-gradient(135deg, #ffffff, #cde6f5)',
      baseCost: 190,
      costGrowth: 1.28,
      yieldPerShear: 62,
      growSec: 9.0
    },
    {
      id: 'sakura',
      name: '落日粉霞羊',
      desc: '被阿勒泰橘子海晚霞染色的稀有粉羊，自带暖霞绒光',
      swatch: 'linear-gradient(135deg, #ffd1e3, #ff99b8)',
      baseCost: 420,
      costGrowth: 1.30,
      yieldPerShear: 135,
      growSec: 8.8
    },
    {
      id: 'starlight',
      name: '银河星辉羊',
      desc: '在阿勒泰星夜下泛出梦幻微蓝星辉，夜晚产毛加倍',
      swatch: 'linear-gradient(135deg, #a8dcff, #4c7fe0)',
      baseCost: 920,
      costGrowth: 1.32,
      yieldPerShear: 290,
      growSec: 8.5
    },
    {
      id: 'golden',
      name: '传说 · 黄金头羊',
      desc: '戴弯角与金铃铛的牧群之王，每只为全牧场提速 +18%',
      swatch: 'linear-gradient(135deg, #fff2a8, #e8a435)',
      baseCost: 2200,
      costGrowth: 1.42,
      yieldPerShear: 680,
      growSec: 9.0
    }
  ];

  // 6 项真实 3D 可视化牧场建设升级（购买后 3D 草原立刻拔地而起！）
  ALTAI.UPGRADES = [
    {
      id: 'dogLevel',
      name: '边牧助手「小边」训练',
      desc: '自动巡逻牧场并定时收割满毛小羊，Lv.3 解锁第二只金毛边牧搭档！',
      maxLevel: 5,
      costs: [60, 180, 480, 1200, 2800],
      swatch: 'linear-gradient(135deg, #2d3038, #d94330)'
    },
    {
      id: 'windmill',
      name: '山坡木风车自动投草站',
      desc: '在草原高坡建起旋转木风车，定时自动撒鲜草让羊群长毛提速！',
      maxLevel: 3,
      costs: [150, 520, 1600],
      swatch: 'linear-gradient(135deg, #c79a63, #7a5230)'
    },
    {
      id: 'haystack',
      name: '丰饶牧草与饮水木槽',
      desc: '在羊圈旁添置暖金干草垛与清泉木槽，每级让全部绒币价值 +35%',
      maxLevel: 5,
      costs: [95, 260, 680, 1650, 3600],
      swatch: 'linear-gradient(135deg, #f0c965, #94b848)'
    },
    {
      id: 'yurtLights',
      name: '毡房暖光灯串与牧场扩建',
      desc: '点亮环绕毡房与羊圈的浪漫星光灯串，提升离线收益与羊群上限！',
      maxLevel: 3,
      costs: [220, 740, 2100],
      swatch: 'linear-gradient(135deg, #ffe294, #c94732)'
    },
    {
      id: 'campfire',
      name: '星夜观星篝火聚会',
      desc: '升级篝火与漫天萤火虫，夜晚挂机全牧场长毛速度额外大幅提升！',
      maxLevel: 3,
      costs: [180, 580, 1500],
      swatch: 'linear-gradient(135deg, #ff9940, #d93f1a)'
    }
  ];

  function createDefaultSave() {
    return {
      coins: 50,
      totalCoins: 50,
      totalShears: 0,
      breeds: { white: 5, blackface: 1, merino: 0, sakura: 0, starlight: 0, golden: 0 },
      upgrades: { dogLevel: 1, windmill: 0, haystack: 0, yurtLights: 0, campfire: 0 },
      lastSavedAt: Date.now()
    };
  }

  class IdleManager {
    constructor(world, camera, showToast) {
      this.world = world;
      this.camera = camera;
      this.showToast = showToast;
      this.save = this._loadSave();
      this.activeTab = 'breeds';
      this.isShopOpen = false;
      this.focusRemaining = 0; // 摸鱼专注 25 分钟 2x 增益计时
      this.autoShearTimer = 1.6;
      this.windmillFeedTimer = 6.0;
      this.saveTimer = 0;
      this.uiRefreshTimer = 0;

      this.coinsEl = document.getElementById('coin-val');
      this.rateEl = document.getElementById('income-rate');
      this.sheepCountEl = document.getElementById('sheep-count');
      this.focusPillEl = document.getElementById('focus-pill');
      this.floatLayer = document.getElementById('float-layer');
      this.shopDrawer = document.getElementById('shop-drawer');
      this.shopBody = document.getElementById('shop-body');

      this._syncWorldFromSave();
      this._bindShopUI();
      this._checkOfflineRewards();
      this.renderTopEconomy();
      this.renderShop();
    }

    _loadSave() {
      const def = createDefaultSave();
      try {
        const raw = global.localStorage.getItem(SAVE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            coins: Number(parsed.coins) || def.coins,
            totalCoins: Number(parsed.totalCoins) || def.totalCoins,
            totalShears: Number(parsed.totalShears) || 0,
            breeds: Object.assign({}, def.breeds, parsed.breeds || {}),
            upgrades: Object.assign({}, def.upgrades, parsed.upgrades || {}),
            lastSavedAt: Number(parsed.lastSavedAt) || Date.now()
          };
        }
      } catch (e) {}
      return def;
    }

    persist() {
      this.save.lastSavedAt = Date.now();
      try {
        global.localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
      } catch (e) {}
    }

    getTotalSheepCount() {
      return Object.values(this.save.breeds).reduce((a, b) => a + (Number(b) || 0), 0);
    }

    getMaxSheepCap() {
      return 24 + (this.save.upgrades.yurtLights || 0) * 10;
    }

    getBreedCost(breed) {
      const owned = this.save.breeds[breed.id] || 0;
      return Math.round(breed.baseCost * Math.pow(breed.costGrowth, owned));
    }

    getValueMultiplier() {
      const hay = this.save.upgrades.haystack || 0;
      const focusMul = this.focusRemaining > 0 ? 2.0 : 1.0;
      return (1 + hay * 0.35) * focusMul;
    }

    getGrowthSpeedMultiplier(nightFactor) {
      const goldenCount = this.save.breeds.golden || 0;
      const fireLv = this.save.upgrades.campfire || 0;
      const nightBonus = nightFactor > 0.4 ? fireLv * 0.25 : 0;
      const feedBonus = this.world.feeds.length > 0 ? 0.65 : 0;
      return (1 + goldenCount * 0.18 + nightBonus + feedBonus) * (this.focusRemaining > 0 ? 1.35 : 1.0);
    }

    estimateCoinsPerSec() {
      let cps = 0;
      const valMul = this.getValueMultiplier();
      const spdMul = this.getGrowthSpeedMultiplier(0.3);
      ALTAI.BREEDS.forEach((b) => {
        const cnt = this.save.breeds[b.id] || 0;
        if (cnt > 0) {
          cps += (cnt * b.yieldPerShear * valMul) / (b.growSec / spdMul);
        }
      });
      return cps;
    }

    _syncWorldFromSave() {
      this.world.clearFlock();
      ALTAI.BREEDS.forEach((b) => {
        const cnt = Math.min(20, this.save.breeds[b.id] || 0);
        for (let i = 0; i < cnt; i++) {
          this.world.addSheep(b.id, false);
        }
      });
      this.world.syncUpgradesVisuals(this.save.upgrades);
    }

    _checkOfflineRewards() {
      const elapsedSec = Math.floor((Date.now() - this.save.lastSavedAt) / 1000);
      if (elapsedSec < 25) return;
      const capSec = 3600 * (4 + (this.save.upgrades.yurtLights || 0) * 4);
      const effective = Math.min(elapsedSec, capSec);
      const reward = Math.max(5, Math.round(this.estimateCoinsPerSec() * effective * 0.55));
      this.save.coins += reward;
      this.save.totalCoins += reward;
      this.persist();

      const modal = document.getElementById('offline-modal');
      const mins = Math.max(1, Math.round(effective / 60));
      document.getElementById('offline-desc').textContent = `离开阿勒泰的 ${mins} 分钟里，小边一直在默默帮你照看羊群并收毛！`;
      document.getElementById('offline-reward').textContent = '+' + this.formatNum(reward) + ' 绒币';
      modal.classList.add('open');
      document.getElementById('btn-claim-offline').onclick = () => {
        modal.classList.remove('open');
        ALTAI.audio.playUnlock();
      };
    }

    formatNum(n) {
      if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
      if (n >= 10000) return (n / 1000).toFixed(1) + 'K';
      return String(Math.floor(n));
    }

    spawnFloatText(worldPos, text) {
      if (!this.floatLayer || !worldPos) return;
      const v = worldPos.clone();
      v.y += 1.65;
      v.project(this.camera);
      if (v.z > 1) return;
      const x = (v.x * 0.5 + 0.5) * global.innerWidth;
      const y = (-v.y * 0.5 + 0.5) * global.innerHeight;
      const el = document.createElement('div');
      el.className = 'float-coin';
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.textContent = text;
      this.floatLayer.appendChild(el);
      setTimeout(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 1160);
    }

    harvestSheep(sheepObj, byDog) {
      if (!sheepObj || sheepObj.woolGrowth < 0.99) return false;
      const breed = ALTAI.BREEDS.find((b) => b.id === sheepObj.breedId) || ALTAI.BREEDS[0];
      const nightBonus = sheepObj.breedId === 'starlight' && this.lastNight > 0.45 ? 1.8 : 1.0;
      const gain = Math.max(1, Math.round(breed.yieldPerShear * this.getValueMultiplier() * nightBonus));

      sheepObj.woolGrowth = 0;
      sheepObj.shearBounce = 1.0;
      this.world.spawnWoolPuff(sheepObj.pos, sheepObj.breedId);

      this.save.coins += gain;
      this.save.totalCoins += gain;
      this.save.totalShears++;

      this.spawnFloatText(sheepObj.pos, `+${gain} 绒币`);
      if (!byDog) {
        ALTAI.audio.playShear();
        if (Math.random() < 0.35) ALTAI.audio.playBleat(true);
      } else if (Math.random() < 0.25) {
        ALTAI.audio.playShear();
      }
      this.renderTopEconomy();
      return true;
    }

    buyBreed(breedId) {
      const breed = ALTAI.BREEDS.find((b) => b.id === breedId);
      if (!breed) return;
      if (this.getTotalSheepCount() >= this.getMaxSheepCap()) {
        this.showToast('牧场羊群已满！升级「毡房灯串扩建」可增加羊群上限');
        return;
      }
      const cost = this.getBreedCost(breed);
      if (this.save.coins < cost) return;
      this.save.coins -= cost;
      this.save.breeds[breed.id] = (this.save.breeds[breed.id] || 0) + 1;
      const spawned = this.world.addSheep(breed.id, true);
      if (spawned) this.spawnFloatText(spawned.pos, '新成员加入!');
      ALTAI.audio.playUnlock();
      setTimeout(() => ALTAI.audio.playBleat(true), 180);
      this.persist();
      this.renderTopEconomy();
      this.renderShop();
      this.showToast(`领养成功！一只软萌的「${breed.name}」来到了阿勒泰草海`);
    }

    buyUpgrade(upgId) {
      const upg = ALTAI.UPGRADES.find((u) => u.id === upgId);
      if (!upg) return;
      const lv = this.save.upgrades[upg.id] || 0;
      if (lv >= upg.maxLevel) return;
      const cost = upg.costs[lv];
      if (this.save.coins < cost) return;
      this.save.coins -= cost;
      this.save.upgrades[upg.id] = lv + 1;
      this.world.syncUpgradesVisuals(this.save.upgrades);
      ALTAI.audio.playUnlock();
      this.persist();
      this.renderTopEconomy();
      this.renderShop();
      this.showToast(`建设完成！「${upg.name}」升至 Lv.${lv + 1}`);
    }

    activateShowcasePreset() {
      // 录屏/演示神器：一键体验全图鉴 36 只萌羊 + 全 3D 设施拉满！
      this.save.coins += 8888;
      this.save.totalCoins += 8888;
      this.save.breeds = { white: 14, blackface: 6, merino: 6, sakura: 5, starlight: 4, golden: 2 };
      this.save.upgrades = { dogLevel: 4, windmill: 3, haystack: 4, yurtLights: 3, campfire: 3 };
      this._syncWorldFromSave();
      this.persist();
      ALTAI.audio.playUnlock();
      this.renderTopEconomy();
      this.renderShop();
      this.showToast('已切换为「满配豪华阿勒泰牧场」：双边牧 + 旋转风车 + 浪漫灯串 + 全图鉴萌羊！');
    }

    resetProgress() {
      try { global.localStorage.removeItem(SAVE_KEY); } catch (e) {}
      this.save = createDefaultSave();
      this.focusRemaining = 0;
      this._syncWorldFromSave();
      this.persist();
      this.renderTopEconomy();
      this.renderShop();
      this.showToast('已重置牧场，重新开启温馨阿勒泰养成之旅');
    }

    toggleFocusPomodoro() {
      if (this.focusRemaining > 0) {
        this.focusRemaining = 0;
        this.showToast('已结束专注番茄钟');
      } else {
        this.focusRemaining = 25 * 60;
        ALTAI.audio.playUnlock();
        this.showToast('25 分钟摸鱼专注已启动：全牧场绒币双倍收益！');
      }
      this.renderTopEconomy();
      this.renderShop();
    }

    toggleShop(forceOpen) {
      this.isShopOpen = typeof forceOpen === 'boolean' ? forceOpen : !this.isShopOpen;
      this.shopDrawer.classList.toggle('open', this.isShopOpen);
      if (this.isShopOpen) this.renderShop();
    }

    _bindShopUI() {
      document.getElementById('btn-shop').addEventListener('click', () => this.toggleShop());
      document.getElementById('btn-close-shop').addEventListener('click', () => this.toggleShop(false));
      document.querySelectorAll('.shop-tab').forEach((tab) => {
        tab.addEventListener('click', () => {
          this.activeTab = tab.dataset.tab;
          document.querySelectorAll('.shop-tab').forEach((t) => t.classList.toggle('active', t === tab));
          this.renderShop();
        });
      });

      this.shopBody.addEventListener('click', (e) => {
        const breedBtn = e.target.closest('[data-buy-breed]');
        if (breedBtn) { this.buyBreed(breedBtn.dataset.buyBreed); return; }
        const upgBtn = e.target.closest('[data-buy-upg]');
        if (upgBtn) { this.buyUpgrade(upgBtn.dataset.buyUpg); return; }
        if (e.target.closest('#btn-focus-toggle')) { this.toggleFocusPomodoro(); return; }
        if (e.target.closest('#btn-demo-max')) { this.activateShowcasePreset(); return; }
        if (e.target.closest('#btn-reset-save')) { this.resetProgress(); return; }
      });
    }

    renderTopEconomy() {
      this.coinsEl.textContent = this.formatNum(this.save.coins);
      this.rateEl.textContent = '+' + this.estimateCoinsPerSec().toFixed(1) + '/秒';
      this.sheepCountEl.textContent = `${this.getTotalSheepCount()} / ${this.getMaxSheepCap()}`;
      if (this.focusRemaining > 0) {
        const m = Math.floor(this.focusRemaining / 60);
        const s = Math.floor(this.focusRemaining % 60);
        this.focusPillEl.style.display = 'inline-flex';
        this.focusPillEl.textContent = `专注双倍 ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      } else {
        this.focusPillEl.style.display = 'none';
      }
    }

    renderShop() {
      if (!this.isShopOpen) return;
      if (this.activeTab === 'breeds') {
        const capFull = this.getTotalSheepCount() >= this.getMaxSheepCap();
        this.shopBody.innerHTML = ALTAI.BREEDS.map((b) => {
          const owned = this.save.breeds[b.id] || 0;
          const cost = this.getBreedCost(b);
          const canBuy = !capFull && this.save.coins >= cost;
          return `
            <div class="shop-card">
              <div class="shop-card-left">
                <div class="breed-swatch" style="background:${b.swatch};"></div>
                <div class="shop-card-info">
                  <div class="shop-card-name">${b.name}<span class="shop-card-count">×${owned}</span></div>
                  <div class="shop-card-desc">${b.desc}</div>
                  <div class="shop-card-yield">单次剪毛基础 +${b.yieldPerShear} 绒币</div>
                </div>
              </div>
              <button class="buy-btn" data-buy-breed="${b.id}" ${canBuy ? '' : 'disabled'}>${capFull ? '牧场已满' : this.formatNum(cost) + ' 绒币'}</button>
            </div>`;
        }).join('');
      } else if (this.activeTab === 'upgrades') {
        this.shopBody.innerHTML = ALTAI.UPGRADES.map((u) => {
          const lv = this.save.upgrades[u.id] || 0;
          const maxed = lv >= u.maxLevel;
          const cost = maxed ? 0 : u.costs[lv];
          const canBuy = !maxed && this.save.coins >= cost;
          return `
            <div class="shop-card">
              <div class="shop-card-left">
                <div class="breed-swatch" style="background:${u.swatch};"></div>
                <div class="shop-card-info">
                  <div class="shop-card-name">${u.name}<span class="shop-card-count">Lv.${lv}/${u.maxLevel}</span></div>
                  <div class="shop-card-desc">${u.desc}</div>
                </div>
              </div>
              <button class="buy-btn ${maxed ? 'maxed' : ''}" data-buy-upg="${u.id}" ${canBuy ? '' : 'disabled'}>${maxed ? '已满级' : this.formatNum(cost) + ' 绒币'}</button>
            </div>`;
        }).join('');
      } else {
        const unlockedBreeds = ALTAI.BREEDS.filter((b) => (this.save.breeds[b.id] || 0) > 0).length;
        this.shopBody.innerHTML = `
          <div class="stats-box">
            <div class="stats-line"><span>累计收获绒币</span><strong>${this.formatNum(this.save.totalCoins)}</strong></div>
            <div class="stats-line"><span>累计解压剪毛</span><strong>${this.save.totalShears} 次</strong></div>
            <div class="stats-line"><span>已解锁萌羊图鉴</span><strong>${unlockedBreeds} / ${ALTAI.BREEDS.length} 种</strong></div>
            <div class="stats-line"><span>当前挂机预估产速</span><strong>+${this.estimateCoinsPerSec().toFixed(1)} 绒币/秒</strong></div>
          </div>
          <div class="stats-box">
            <div style="color:var(--sun-gold);font-family:var(--font-serif);font-size:14px;">摸鱼专注番茄钟（25 分钟双倍收益）</div>
            <div style="font-size:12px;line-height:1.55;">把牧场挂在副屏或桌角，开启专注倒计时，小边会自动帮你巡逻剪毛收金币，结束时响起清脆牧羊铃！</div>
            <button class="buy-btn" id="btn-focus-toggle" style="width:100%;margin-top:4px;">${this.focusRemaining > 0 ? '结束专注番茄钟' : '开启 25 分钟摸鱼专注 (2x 收益)'}</button>
          </div>
          <div class="stats-box">
            <div style="color:var(--cream);font-family:var(--font-serif);font-size:13.5px;">演示 & 存档管理</div>
            <div class="demo-btn-row">
              <button class="secondary-btn" id="btn-demo-max">一键满配豪华牧场</button>
              <button class="secondary-btn" id="btn-reset-save">重置牧场存档</button>
            </div>
          </div>`;
      }
    }

    update(dt, nightFactor) {
      this.lastNight = nightFactor;

      // 1. 番茄钟计时
      if (this.focusRemaining > 0) {
        this.focusRemaining = Math.max(0, this.focusRemaining - dt);
        if (this.focusRemaining === 0) {
          ALTAI.audio.playUnlock();
          this.showToast('25 分钟专注圆满结束！快来看看牧场收获了多少绒币吧');
        }
      }

      // 2. 羊群绒毛自然生长
      const spdMul = this.getGrowthSpeedMultiplier(nightFactor);
      const sheepList = this.world.sheepList;
      let readySheep = null;
      for (let i = 0; i < sheepList.length; i++) {
        const s = sheepList[i];
        const b = ALTAI.BREEDS.find((x) => x.id === s.breedId) || ALTAI.BREEDS[0];
        if (s.woolGrowth < 1) {
          s.woolGrowth = Math.min(1, s.woolGrowth + (dt * spdMul) / b.growSec);
        } else if (!readySheep) {
          readySheep = s;
        }
      }

      // 3. 边牧助手「小边」自动挂机巡逻收毛！（真正解放双手！）
      const dogLv = this.save.upgrades.dogLevel || 1;
      const autoInterval = Math.max(0.55, 3.0 - dogLv * 0.48);
      this.autoShearTimer -= dt;
      if (this.autoShearTimer <= 0 && readySheep) {
        this.autoShearTimer = autoInterval;
        // 派边牧朝满毛小羊欢快跑去并收获！
        this.world.dog.autoTarget = readySheep.pos;
        this.harvestSheep(readySheep, true);
      }

      // 4. 山坡风车自动投喂鲜草！
      const windLv = this.save.upgrades.windmill || 0;
      if (windLv > 0) {
        this.windmillFeedTimer -= dt;
        if (this.windmillFeedTimer <= 0) {
          this.windmillFeedTimer = Math.max(7, 16 - windLv * 3);
          this.world.spawnFeed(-4 + (Math.random() - 0.5) * 18, 2 + (Math.random() - 0.5) * 16);
        }
      }

      // 5. 定期刷新 HUD & 自动持久化存档
      this.uiRefreshTimer += dt;
      if (this.uiRefreshTimer >= 0.45) {
        this.uiRefreshTimer = 0;
        this.renderTopEconomy();
        if (this.isShopOpen) this.renderShop();
      }

      this.saveTimer += dt;
      if (this.saveTimer >= 5.0) {
        this.saveTimer = 0;
        this.persist();
      }
    }
  }

  ALTAI.IdleManager = IdleManager;
})(window);
