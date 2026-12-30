(async () => {
  let MAP_DATA = null;
  async function loadImport(path, common, label) {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`${label}の読み込みに失敗しました: ${response.status}`);
    }
    return common.parseImport(await response.text());
  }

  if (!window.GAME_EFFECT_COMMON) {
    throw new Error('エフェクト共通処理が読み込まれていません');
  }
  if (!window.GAME_ITEM_COMMON) {
    throw new Error('アイテム共通処理が読み込まれていません');
  }
  if (!window.GAME_SKILL_COMMON) {
    throw new Error('スキル共通処理が読み込まれていません');
  }

  const effectIndexResponse = await fetch('./data/effect_import.txt');
  if (!effectIndexResponse.ok) {
    throw new Error(`エフェクトインデックスの読み込みに失敗しました: ${effectIndexResponse.status}`);
  }
  const effectIndex = window.GAME_EFFECT_COMMON.parseIndex(await effectIndexResponse.text());
  const effectDefinitionsById = new Map();
  for (const entry of effectIndex) {
    const response = await fetch(`./data/effects/${entry.file}`);
    if (!response.ok) {
      throw new Error(`エフェクト定義の読み込みに失敗しました: ${entry.id}`);
    }
    effectDefinitionsById.set(entry.id, window.GAME_EFFECT_COMMON.parseDefinition(await response.text(), entry.id));
  }
  const itemDefinitions = await loadImport('./data/item_import.txt', window.GAME_ITEM_COMMON, 'アイテムインポート');
  const skillDefinitions = await loadImport('./data/skill_import.txt', window.GAME_SKILL_COMMON, 'スキルインポート');
  const mapIndexResponse = await fetch('./data/map_import.txt');
  if (!mapIndexResponse.ok) {
    throw new Error(`マップインデックスの読み込みに失敗しました: ${mapIndexResponse.status}`);
  }
  let mapIndex;
  try {
    mapIndex = JSON.parse((await mapIndexResponse.text())
      .replace(/^\uFEFF/, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .trim());
  } catch (error) {
    throw new Error(`マップインデックスを解析できません: ${error.message}`);
  }
  const mapEntry = mapIndex.find((entry) => entry.id === 'grassland');
  if (!mapEntry) throw new Error('草原マップ定義がありません');
  const mapResponse = await fetch(`./data/maps/${mapEntry.file}`);
  if (!mapResponse.ok) throw new Error(`マップ定義の読み込みに失敗しました: ${mapEntry.id}`);
  const mapDefinition = await mapResponse.json();
  if (!mapDefinition
    || mapDefinition.id !== 'grassland'
    || !Number.isInteger(mapDefinition.width)
    || !Number.isInteger(mapDefinition.height)
    || !Array.isArray(mapDefinition.obstacles)) {
    throw new Error('マップ定義が不正です');
  }

  const itemCategories = [
    { type: 'healing', label: '回復' },
    { type: 'battle_use', label: '戦闘用' },
    { type: 'weapon', label: '武器' },
    { type: 'head_armor', label: '防具(頭)' },
    { type: 'body_armor', label: '防具(体)' },
    { type: 'accessory', label: '装飾品' }
  ];
  const itemDefinitionsByCode = window.GAME_ITEM_COMMON.buildMap(itemDefinitions);
  const skillDefinitionsById = window.GAME_SKILL_COMMON.buildMap(skillDefinitions);
  MAP_DATA = {
    name: mapDefinition.name,
    width: mapDefinition.width,
    height: mapDefinition.height,
    terrain: Array.from({ length: mapDefinition.height }, () =>
      Array(mapDefinition.width).fill(mapDefinition.terrain)
    ),
    obstacles: mapDefinition.obstacles
  };
  for (const item of itemDefinitions) {
    if (item.effect?.operation === 'damage_hp'
      && !effectDefinitionsById.has(item.effect.damageEffectId)) {
      throw new Error(`アイテムのエフェクト定義がありません: ${item.effect.damageEffectId}`);
    }
  }
  for (const skill of skillDefinitions) {
    if (!effectDefinitionsById.has(skill.effectId)) {
      throw new Error(`スキルのエフェクト定義がありません: ${skill.effectId}`);
    }
  }
  const healingPotionCode = 'healing_potion';
  const healingPotionDefinition = itemDefinitionsByCode.get(healingPotionCode);
  if (
    !healingPotionDefinition
    || healingPotionDefinition.type !== 'healing'
    || healingPotionDefinition.effect.operation !== 'restore_hp'
    || !Number.isFinite(healingPotionDefinition.effect.amount)
    || healingPotionDefinition.effect.amount < 0
  ) {
    throw new Error('回復薬のアイテム定義が不正です');
  }

  const canvas = document.getElementById('battle');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const worldMapCanvas = document.getElementById('worldMap');
  const worldCtx = worldMapCanvas.getContext('2d');
  const W = 600;
  let H = 550;
  const FACING_VECTORS = {
    up: { x: 0, y: -1 },
    right: { x: 1, y: 0 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 }
  };
  const FACING_ARROWS = { up: '↑', right: '→', down: '↓', left: '←' };

  const ui = {
    fieldScreen: document.getElementById('fieldScreen'),
    worldMapWrap: document.querySelector('.world-map-wrap'),
    virtualJoystick: document.getElementById('virtualJoystick'),
    joystickBase: document.querySelector('.joystick-base'),
    joystickKnob: document.getElementById('joystickKnob'),
    mapEntryDialog: document.getElementById('mapEntryDialog'),
    entryMapName: document.getElementById('entryMapName'),
    entryMapDescription: document.getElementById('entryMapDescription'),
    entryMapNotice: document.getElementById('entryMapNotice'),
    enterMapButton: document.getElementById('enterMapButton'),
    cancelMapButton: document.getElementById('cancelMapButton'),
    locationTitle: document.getElementById('locationTitle'),
    fieldMessage: document.getElementById('fieldMessage'),
    battleScreen: document.getElementById('battleScreen'),
    selectedUnitHud: document.getElementById('selectedUnitHud'),
    selectedUnitIconPortrait: document.getElementById('selectedUnitIconPortrait'),
    selectedUnitName: document.getElementById('selectedUnitName'),
    selectedUnitLevel: document.getElementById('selectedUnitLevel'),
    selectedUnitHp: document.getElementById('selectedUnitHp'),
    selectedUnitSp: document.getElementById('selectedUnitSp'),
    selectedUnitAtk: document.getElementById('selectedUnitAtk'),
    selectedUnitMgk: document.getElementById('selectedUnitMgk'),
    selectedUnitDef: document.getElementById('selectedUnitDef'),
    selectedUnitSpd: document.getElementById('selectedUnitSpd'),
    selectedUnitHpBar: document.getElementById('selectedUnitHpBar'),
    selectedUnitExp: document.getElementById('selectedUnitExp'),
    selectedUnitExpBar: document.getElementById('selectedUnitExpBar'),
    turnLabel: document.getElementById('turnLabel'),
    phaseLabel: document.getElementById('phaseLabel'),
    attackBtn: document.getElementById('attackBtn'),
    itemBtn: document.getElementById('itemBtn'),
    skillBtn: document.getElementById('skillBtn'),
    waitBtn: document.getElementById('waitBtn'),
    actionBar: document.querySelector('.action-bar'),
    itemTargetActionBar: document.getElementById('itemTargetActionBar'),
    useItemActionBtn: document.getElementById('useItemActionBtn'),
    backFromItemTargetBtn: document.getElementById('backFromItemTargetBtn'),
    skillTargetActionBar: document.getElementById('skillTargetActionBar'),
    activateSkillBtn: document.getElementById('activateSkillBtn'),
    backFromSkillTargetBtn: document.getElementById('backFromSkillTargetBtn'),
    messageBox: document.getElementById('messageBox'),
    introBanner: document.getElementById('introBanner'),
    levelUpBanner: document.getElementById('levelUpBanner'),
    levelUpTitle: document.getElementById('levelUpTitle'),
    levelUpMessage: document.getElementById('levelUpMessage'),
    levelUpPrompt: document.getElementById('levelUpPrompt'),
    resultScreen: document.getElementById('resultScreen'),
    resultTitle: document.getElementById('resultTitle'),
    resultRows: document.getElementById('resultRows'),
    resultGold: document.getElementById('resultGold'),
    returnFieldBtn: document.getElementById('returnFieldBtn'),
    itemInventoryDialog: document.getElementById('itemInventoryDialog'),
    itemInventoryOwner: document.getElementById('itemInventoryOwner'),
    itemCategoryTabs: document.getElementById('itemCategoryTabs'),
    itemInventoryList: document.getElementById('itemInventoryList'),
    closeItemInventoryBtn: document.getElementById('closeItemInventoryBtn'),
    skillInventoryDialog: document.getElementById('skillInventoryDialog'),
    skillInventoryOwner: document.getElementById('skillInventoryOwner'),
    skillInventoryList: document.getElementById('skillInventoryList'),
    closeSkillInventoryBtn: document.getElementById('closeSkillInventoryBtn'),
    areaScreen: document.getElementById('areaScreen'),
    areaTitle: document.getElementById('areaTitle'),
    areaDescription: document.getElementById('areaDescription'),
    backToWorldButton: document.getElementById('backToWorldButton')
  };

  const fieldMaps = [
    {
      id: 'starter-town',
      name: '始まりの街',
      type: 'town',
      description: '人々が暮らす小さな街。ここでは戦闘は発生しません。',
      encounterOnEntry: false
    },
    {
      id: 'grassland',
      name: '草原の訓練場',
      type: 'battle',
      description: 'ワールドマップ北東にある草原。近づくと戦闘が始まります。',
      encounterOnEntry: true
    },
    {
      id: 'old-cave',
      name: '古びた洞窟の入口',
      type: 'dungeon',
      description: '洞窟へ続く入口。現在は探索準備中で、戦闘は発生しません。',
      encounterOnEntry: false
    }
  ];
  const worldSites = [
    { id: 'town-site', mapId: 'starter-town', x: 104, y: 171, radius: 25, kind: 'town' },
    { id: 'cave-site', mapId: 'old-cave', x: 468, y: 159, radius: 23, kind: 'dungeon' },
    { id: 'grassland-site', mapId: 'grassland', x: 448, y: 418, radius: 25, kind: 'battle' }
  ];
  const gameFlags = new Set();
  let currentMapId = 'starter-town';
  let joystickPointerId = null;
  let joystickOrigin = null;
  let joystickIsDrag = false;
  let joystickVector = { x: 0, y: 0 };
  let joystickTimer = null;
  let worldHeightScale = 1;

  const state = {
    round: 1,
    activeUnitId: null,
    actionMode: null,
    selectedItemCode: null,
    selectedItemTargetId: null,
    selectedSkillId: null,
    skillCenter: null,
    itemCategory: 'healing',
    battleOver: false,
    focusId: null,
    battlePan: null,
    animationLock: true,
    movementConfirmed: false,
    movementOrigin: null,
    movementTiles: new Set(),
    camera: { scale: 2, offsetX: -300, offsetY: -240 },
    pendingBounty: 0,
    gold: 0,
    resultShown: false,
    levelUpPending: false,
    levelUpStage: 0,
    levelUpStats: null,
    levelUpCallback: null,
    combatEffect: null,
    deathEffect: null,
    defeatedUnitIds: new Set(),
    worldPlayer: { x: 82, y: 283 },
    worldContactSiteId: null,
    pendingEntryMapId: null,
    worldTransitionPending: false
  };

  let selected = 'alex';
  const TEST_ENEMY_COUNT = 2;
  const TEST_ENEMY_EXP_REWARD = 50;
  const allyUnits = [
    { id: 'alex', name: 'アレク', team: 'ally', side: 'ally', x: 4, y: 11, facing: 'up', hp: 30, maxHp: 30, sp: 20, maxSp: 20, attack: 10, mgk: 8, defense: 3, speed: 12, moveRange: 3, skills: ['heal', 'heat_magna'], level: 1, exp: 0, battleExp: 0, battleLevels: 0, color: '#9b4c19', hasActed: false },
    { id: 'ally2', name: '仲間', team: 'ally', side: 'ally', x: 11, y: 11, facing: 'up', hp: 24, maxHp: 24, sp: 18, maxSp: 18, attack: 8, mgk: 10, defense: 2, speed: 15, moveRange: 3, skills: ['heal', 'heat_magna'], level: 1, exp: 0, battleExp: 0, battleLevels: 0, color: '#c4a24b', hasActed: false },
    { id: 'ally3', name: 'サラ', team: 'ally', side: 'ally', x: 6, y: 13, facing: 'up', hp: 36, maxHp: 36, sp: 24, maxSp: 24, attack: 7, mgk: 12, defense: 5, speed: 8, moveRange: 3, skills: ['heal', 'heat_magna'], level: 1, exp: 0, battleExp: 0, battleLevels: 0, color: '#4d86b8', hasActed: false }
  ];
  const inventory = new Map(allyUnits.map((unit) => [
    unit.id,
    new Map([...itemDefinitionsByCode.keys()].map((code) => [code, 10]))
  ]));
  const enemyUnits = [
    { id: 'slime', name: 'スライム', team: 'enemy', side: 'enemy', x: 8, y: 4, facing: 'down', hp: 20, maxHp: 20, sp: 12, maxSp: 12, attack: 8, mgk: 6, defense: 2, speed: 10, moveRange: 2, skills: ['heal', 'heat_magna'], expReward: TEST_ENEMY_EXP_REWARD, bounty: 20, color: '#8b713f', hasActed: false },
    { id: 'bat', name: 'コウモリ', team: 'enemy', side: 'enemy', x: 10, y: 6, facing: 'down', hp: 18, maxHp: 18, sp: 12, maxSp: 12, attack: 7, mgk: 7, defense: 1, speed: 13, moveRange: 3, skills: ['heal', 'heat_magna'], expReward: TEST_ENEMY_EXP_REWARD, bounty: 25, color: '#7d5d94', hasActed: false },
    { id: 'goblin', name: 'ゴブリン', team: 'enemy', side: 'enemy', x: 12, y: 3, facing: 'down', hp: 28, maxHp: 28, sp: 14, maxSp: 14, attack: 9, mgk: 8, defense: 3, speed: 7, moveRange: 2, skills: ['heal', 'heat_magna'], expReward: TEST_ENEMY_EXP_REWARD, bounty: 35, color: '#6e8b53', hasActed: false }
  ].slice(0, TEST_ENEMY_COUNT);
  const units = [...allyUnits, ...enemyUnits];
  const initialUnits = units.map((unit) => ({ ...unit }));
  let forestLayerCache = null;
  let battleBgm = null;

  function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function line(x1, y1, x2, y2, c, w = 1) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  function text(t, x, y, size = 16, c = '#eee', font = 'monospace') { ctx.fillStyle = c; ctx.font = `bold ${size}px ${font}`; ctx.fillText(t, x, y); }
  function polygon(points, c) { ctx.fillStyle = c; ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill(); }

  function mapPoint(x, y) {
    const depth = y / MAP_DATA.height;
    const tileWidth = 34 + 6 * depth;
    return {
      x: W / 2 + (x - MAP_DATA.width / 2) * tileWidth,
      y: 125 + (H - 195) * Math.pow(depth, 1.08)
    };
  }

  function unitPoint(x, y) {
    return mapPoint(x + 0.5, y + 0.5);
  }

  function getUnitById(id) {
    return units.find((u) => u.id === id && u.hp > 0) || null;
  }

  function getSelectedUnit() {
    return getUnitById(selected) || getActiveUnit();
  }

  function getActiveUnit() {
    return getUnitById(state.activeUnitId);
  }

  function isInBounds(x, y) {
    return x >= 0 && y >= 0 && x < MAP_DATA.width && y < MAP_DATA.height;
  }

  function isObstacleAt(x, y) {
    return MAP_DATA.obstacles.some((obstacle) =>
      obstacle.type === 'rock' && obstacle.x === x && obstacle.y === y
    );
  }

  function getUnitAt(x, y) {
    return units.find((u) => u.hp > 0 && u.x === x && u.y === y) || null;
  }

  function manhattan(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }

  function getForwardDistance(unit, target) {
    const direction = FACING_VECTORS[unit.facing] || FACING_VECTORS.up;
    const dx = target.x - unit.x;
    const dy = target.y - unit.y;
    const distance = dx * direction.x + dy * direction.y;
    const lateralOffset = dx * direction.y - dy * direction.x;
    return distance > 0 && lateralOffset === 0 ? distance : null;
  }

  function isFacingTarget(unit, target) {
    return getForwardDistance(unit, target) === 1;
  }

  function isBackAttack(attacker, target) {
    if (!attacker || !target) return false;
    const targetBack = FACING_VECTORS[target.facing] || FACING_VECTORS.up;
    return attacker.x - target.x === -targetBack.x
      && attacker.y - target.y === -targetBack.y;
  }

  function normalizeDamage(value, fallback = 1) {
    return Number.isFinite(value) ? Math.max(1, Math.round(value)) : fallback;
  }

  function getFacingTowardCell(unit, cell) {
    if (cell.y > unit.y) return 'down';
    if (cell.y < unit.y) return 'up';
    if (cell.x > unit.x) return 'right';
    if (cell.x < unit.x) return 'left';
    return unit.facing;
  }

  function getLastMovementDirection(
    unit,
    targetX,
    targetY,
    startX = unit.x,
    startY = unit.y,
    maxDistance = unit.moveRange
  ) {
    const path = getMovementPaths(unit, startX, startY, maxDistance).get(`${targetX},${targetY}`);
    if (!path?.length) return unit.facing;
    const previous = path.length > 1 ? path[path.length - 2] : { x: startX, y: startY };
    const last = path[path.length - 1];
    if (last.x > previous.x) return 'right';
    if (last.x < previous.x) return 'left';
    if (last.y > previous.y) return 'down';
    if (last.y < previous.y) return 'up';
    return unit.facing;
  }

  function getForestLayerCache() {
    if (forestLayerCache) return forestLayerCache;
    const layer = document.createElement('canvas');
    layer.width = 5400;
    layer.height = 3600;
    const forest = layer.getContext('2d');
    forest.fillStyle = '#1e3526';
    forest.fillRect(0, 0, layer.width, layer.height);
    for (let worldY = -1500; worldY < 1900; worldY += 62) {
      for (let worldX = -2300 + (Math.floor(worldY / 62) % 2) * 34; worldX < 2900; worldX += 68) {
        const x = worldX + 2400;
        const y = worldY + 1600;
        forest.fillStyle = '#17251c';
        forest.fillRect(x - 3, y - 8, 7, 26);
        forest.fillStyle = '#31563a';
        forest.beginPath();
        forest.moveTo(x - 14, y - 8);
        forest.lineTo(x, y - 28);
        forest.lineTo(x + 14, y - 8);
        forest.closePath();
        forest.fill();
        forest.fillStyle = '#3c6845';
        forest.beginPath();
        forest.moveTo(x - 11, y + 3);
        forest.lineTo(x, y - 16);
        forest.lineTo(x + 11, y + 3);
        forest.closePath();
        forest.fill();
      }
    }
    forestLayerCache = layer;
    return forestLayerCache;
  }

  function drawTile(x, y, terrain) {
    const points = [
      mapPoint(x, y),
      mapPoint(x + 1, y),
      mapPoint(x + 1, y + 1),
      mapPoint(x, y + 1)
    ];
    const colors = { grass: ['#687b43', '#71834a', '#637840', '#6c8046'] };
    const palette = colors[terrain] || colors.grass;
    const color = palette[(x * 7 + y * 11) % palette.length];
    polygon(points.map((point) => [point.x, point.y]), color);
    ctx.strokeStyle = '#4b6137';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
    ctx.closePath();
    ctx.stroke();
  }

  function drawBattleMap() {
    const horizon = ctx.createLinearGradient(0, 80, 0, 180);
    horizon.addColorStop(0, '#263831');
    horizon.addColorStop(1, '#40513a');
    rect(0, 80, W, 100, horizon);
    for (let diagonal = 0; diagonal < MAP_DATA.width + MAP_DATA.height - 1; diagonal += 1) {
      for (let x = 0; x < MAP_DATA.width; x += 1) {
        const y = diagonal - x;
        if (y >= 0 && y < MAP_DATA.height) drawTile(x, y, MAP_DATA.terrain[y][x]);
      }
    }
    for (const obstacle of MAP_DATA.obstacles) {
      if (obstacle.type !== 'rock') continue;
      const center = unitPoint(obstacle.x, obstacle.y);
      ctx.fillStyle = '#0005';
      ctx.beginPath();
      ctx.ellipse(center.x, center.y + 4, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      polygon([
        [center.x - 18, center.y + 2],
        [center.x - 11, center.y - 22],
        [center.x + 10, center.y - 25],
        [center.x + 20, center.y - 5],
        [center.x + 13, center.y + 8]
      ], '#77786f');
      polygon([
        [center.x - 11, center.y - 22],
        [center.x + 10, center.y - 25],
        [center.x + 3, center.y - 8],
        [center.x - 15, center.y - 2]
      ], '#9a9b91');
    }
  }

  function drawShadow(x, y, s) {
    ctx.fillStyle = '#0009';
    ctx.beginPath();
    ctx.ellipse(x, y, 14 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBeast(x, y, facing) {
    rect(x - 13, y - 8, 26, 22, '#9a7742');
    rect(x - 9, y - 14, 18, 12, '#b28b4e');
    polygon([[x - 8, y - 13], [x - 17, y - 28], [x - 14, y - 8]], '#b99a60');
    polygon([[x + 8, y - 13], [x + 17, y - 28], [x + 14, y - 8]], '#b99a60');
    rect(x - 9, y + 12, 6, 7, '#59472f');
    rect(x + 4, y + 12, 6, 7, '#59472f');
    if (facing === 'left') {
      rect(x - 8, y - 7, 3, 3, '#1b1711');
      rect(x - 11, y - 4, 3, 2, '#4b2018');
    } else if (facing === 'right') {
      rect(x + 5, y - 7, 3, 3, '#1b1711');
      rect(x + 8, y - 4, 3, 2, '#4b2018');
    } else {
      const eyeY = facing === 'down' ? y - 3 : y - 7;
      rect(x - 5, eyeY, 3, 3, '#1b1711');
      rect(x + 3, eyeY, 3, 3, '#1b1711');
    }
  }

  function drawHuman(u) {
    const deathEffect = state.deathEffect;
    if (u.hp <= 0 && !state.defeatedUnitIds.has(u.id) && deathEffect?.targetId !== u.id) return;
    if (u.hp <= 0 && deathEffect?.targetId === u.id) {
      const flashFrequency = 3 + deathEffect.progress * 13;
      if (
        deathEffect.progress >= 1
        || Math.floor(deathEffect.progress * flashFrequency) % 2 !== 0
      ) {
        return;
      }
    }
    ensureVisualPosition(u);
    const effect = state.combatEffect;
    let renderX = u.renderX;
    let renderY = u.renderY;
    if (effect?.phase === 'attacking' && effect.attackerId === u.id) {
      const direction = FACING_VECTORS[u.facing] || FACING_VECTORS.up;
      const lungeAmount = effect.effectData?.lunge ?? 0.32;
      const lunge = Math.sin(effect.progress * Math.PI) * lungeAmount;
      renderX += direction.x * lunge;
      renderY += direction.y * lunge;
    }
    const p = unitPoint(renderX, renderY);
    const hitShake = effect?.phase === 'impact' && effect.targetId === u.id
      ? Math.sin(effect.progress * 36) * 2 * (1 - effect.progress)
      : 0;
    const x = p.x + hitShake, y = p.y - 19;
    const isFocused = state.focusId === u.id;

    drawShadow(x, y + 20, 1);
    if (isFocused) {
      ctx.strokeStyle = '#ffe36a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y + 20, 20, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (selected === u.id) {
      ctx.strokeStyle = '#e8d84a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y + 19, 20, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    rect(x - 8, y + 8, 6, 12, '#29251f');
    rect(x + 3, y + 8, 6, 12, '#29251f');
    rect(x - 10, y + 17, 9, 4, '#171717');
    rect(x + 2, y + 17, 10, 4, '#171717');
    rect(x - 10, y - 8, 20, 19, u.color);
    rect(x - 13, y - 5, 5, 13, '#74401f');
    rect(x + 8, y - 5, 5, 13, '#74401f');
    rect(x - 8, y - 12, 16, 9, '#d4a16b');
    rect(x - 9, y - 17, 18, 7, u.id === 'ally2' ? '#68452b' : '#34251d');
    rect(x - 7, y - 20, 14, 5, '#d7a274');
    if (u.facing === 'left') {
      rect(x - 7, y - 10, 2, 2, '#171717');
      rect(x - 8, y - 7, 2, 2, '#8a4c34');
    } else if (u.facing === 'right') {
      rect(x + 5, y - 10, 2, 2, '#171717');
      rect(x + 6, y - 7, 2, 2, '#8a4c34');
    } else {
      const eyeY = u.facing === 'down' ? y - 7 : y - 12;
      rect(x - 4, eyeY, 2, 2, '#171717');
      rect(x + 3, eyeY, 2, 2, '#171717');
      if (u.facing === 'down') rect(x - 1, y - 4, 3, 1, '#8a4c34');
    }
    rect(x - 8, y - 5, 5, 3, '#e1b36b');

    if (u.team === 'enemy') drawBeast(x, y + 2, u.facing);
    if (u.team === 'ally' && u.id === 'alex') {
      const weapon = {
        up: [-8, 3, -18, -12],
        right: [10, 3, 32, 17],
        down: [7, 9, 18, 23],
        left: [-10, 3, -32, 17]
      }[u.facing] || [10, 3, 32, 17];
      line(x + weapon[0], y + weapon[1], x + weapon[2], y + weapon[3], '#c7d0c0', 3);
      line(x + weapon[2] - 2, y + weapon[3] - 2, x + weapon[2] + 6, y + weapon[3] + 2, '#e4e1c6', 2);
    }
    text(FACING_ARROWS[u.facing] || FACING_ARROWS.up, x + 12, y - 6, 10, '#fff2bd');
  }

  function drawCombatEffects() {
    const effect = state.combatEffect;
    if (!effect) return;

    if (effect.phase === 'skill') {
      const center = unitPoint(effect.center.x, effect.center.y);
      const effectData = effect.effectData;
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = effectData?.attackColor || (effect.operation === 'damage_hp' ? '#ff8b49' : '#9dffc0');
      ctx.fillStyle = effectData?.impactColor || (effect.operation === 'damage_hp' ? '#ffb15e' : '#a9ffc7');
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(center.x, center.y - 12, 12 + effect.progress * effect.range * 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1 - effect.progress * 0.55;
      ctx.stroke();
      ctx.restore();
      for (const result of effect.results) {
        const target = units.find((unit) => unit.id === result.id);
        if (!target) continue;
        const point = unitPoint(target.renderX ?? target.x, target.renderY ?? target.y);
        const label = effect.operation === 'restore_hp' ? `+${result.amount}` : `-${result.amount}`;
        text(label, point.x - 12, point.y - 34 - effect.progress * 15, 17,
          effectData?.textColor || (effect.operation === 'restore_hp' ? '#baffcf' : '#fff2bd'));
      }
      return;
    }

    if (effect.phase === 'item_heal') {
      const target = units.find((unit) => unit.id === effect.targetId);
      if (!target) return;
      ensureVisualPosition(target);
      const point = unitPoint(target.renderX, target.renderY);
      ctx.save();
      ctx.globalAlpha = 0.75 * (1 - effect.progress);
      ctx.strokeStyle = effect.effectData?.impactColor || '#a9ffc7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(point.x, point.y - 18, 10 + effect.progress * 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      text(`+${effect.damage}`, point.x - 12, point.y - 34 - effect.progress * 15, 17,
        effect.effectData?.textColor || '#baffcf');
      return;
    }

    const attacker = units.find((unit) => unit.id === effect.attackerId);
    const target = units.find((unit) => unit.id === effect.targetId);
    if (!attacker || !target) return;
    ensureVisualPosition(attacker);
    ensureVisualPosition(target);
    const attackerPoint = unitPoint(attacker.renderX, attacker.renderY);
    const targetPoint = unitPoint(target.renderX, target.renderY);

    if (effect.phase === 'attacking') {
      const centerX = attackerPoint.x + (targetPoint.x - attackerPoint.x) * 0.68;
      const centerY = attackerPoint.y + (targetPoint.y - attackerPoint.y) * 0.68 - 18;
      ctx.save();
      ctx.globalAlpha = 1 - effect.progress * 0.35;
      if (effect.effectData?.type === 'projectile') {
        ctx.fillStyle = effect.effectData.attackColor;
        ctx.shadowColor = effect.effectData.attackColor;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(
          attackerPoint.x + (targetPoint.x - attackerPoint.x) * effect.progress,
          attackerPoint.y - 18 + (targetPoint.y - attackerPoint.y) * effect.progress,
          5 + Math.sin(effect.progress * Math.PI) * 3,
          0,
          Math.PI * 2
        );
        ctx.fill();
      } else {
        const angle = Math.atan2(targetPoint.y - attackerPoint.y, targetPoint.x - attackerPoint.x);
        const perpendicularX = -Math.sin(angle);
        const perpendicularY = Math.cos(angle);
        ctx.strokeStyle = effect.effectData?.attackColor || '#fff2bd';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.shadowColor = effect.effectData?.attackColor || '#f2b83d';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(centerX - perpendicularX * 13, centerY - perpendicularY * 13);
        ctx.lineTo(centerX + perpendicularX * 13, centerY + perpendicularY * 13);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (effect.phase === 'impact') {
      const progress = effect.progress;
      const impactRadius = effect.effectData?.impactRadius ?? 18;
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.strokeStyle = effect.effectData?.impactColor || '#ff6f56';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(targetPoint.x, targetPoint.y - 18, 10 + progress * impactRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      text(`-${effect.damage}`, targetPoint.x - 12, targetPoint.y - 39 - progress * 16, 17,
        effect.effectData?.textColor || '#fff2bd');
    }
  }

  function drawTarget() {
    const u = getSelectedUnit();
    if (!u) return;
    ensureVisualPosition(u);
    const p = unitPoint(u.renderX, u.renderY);
    const x = p.x, y = p.y - 19;
    polygon([[x - 18, y - 39], [x + 18, y - 39], [x + 14, y - 27], [x - 14, y - 27]], '#d5a52b');
    text('▼', x - 5, y - 29, 13, '#7b210d');
  }

  function drawHud() {
    if (ui.battleScreen.hidden) {
      ui.selectedUnitHud.hidden = true;
      return;
    }
    const u = getSelectedUnit() || units[0];
    ui.selectedUnitHud.hidden = false;
    ui.selectedUnitIconPortrait.style.background = u.color;
    ui.selectedUnitName.textContent = u.name;
    ui.selectedUnitLevel.textContent = u.team === 'ally' ? `Lv ${u.level}` : 'Lv --';
    ui.selectedUnitHp.textContent = `HP ${u.hp}/${u.maxHp}`;
    ui.selectedUnitSp.textContent = `SP ${u.sp}/${u.maxSp}`;
    ui.selectedUnitAtk.textContent = `ATK ${u.attack}`;
    ui.selectedUnitMgk.textContent = `MGK ${u.mgk}`;
    ui.selectedUnitDef.textContent = `DEF ${u.defense}`;
    ui.selectedUnitSpd.textContent = `SPD ${u.speed}`;
    ui.selectedUnitHpBar.style.width = `${Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100))}%`;
    const levelExp = u.team === 'ally' ? u.exp - (u.level - 1) * 50 : 0;
    ui.selectedUnitExp.textContent = u.team === 'ally' ? `EXP ${levelExp}/50` : 'EXP --';
    ui.selectedUnitExpBar.style.width = `${u.team === 'ally' ? Math.max(0, Math.min(100, (levelExp / 50) * 100)) : 0}%`;
  }

  function drawActionHints() {
    const active = getActiveUnit();
    if (!active || state.battleOver) return;
    const selectedItem = itemDefinitionsByCode.get(state.selectedItemCode);
    const selectingAttackItem = state.actionMode === 'item'
      && selectedItem?.effect.operation === 'damage_hp';
    const selectingHealingItem = state.actionMode === 'item'
      && selectedItem?.effect.operation === 'restore_hp';
    const selectedSkill = skillDefinitionsById.get(state.selectedSkillId);
    const selectingSkill = state.actionMode === 'skill' && selectedSkill;

    if (active.team === 'ally' && !state.movementConfirmed
      && !selectingAttackItem && !selectingHealingItem && !selectingSkill) {
      for (const cell of state.movementTiles) {
        const [x, y] = cell.split(',').map(Number);
        const points = [
          mapPoint(x, y),
          mapPoint(x + 1, y),
          mapPoint(x + 1, y + 1),
          mapPoint(x, y + 1)
        ];
        polygon(points.map((point) => [point.x, point.y]), 'rgba(255, 234, 120, 0.38)');
      }
      if (state.movementOrigin) {
        const [originX, originY] = state.movementOrigin.split(',').map(Number);
        drawTileOverlay(originX, originY, 'rgba(255, 190, 70, 0.82)');
      }
    }

    if (selectingSkill) {
      for (const cell of getSkillCenterTiles(active, selectedSkill)) {
        const [x, y] = cell.split(',').map(Number);
        drawTileOverlay(x, y, 'rgba(80, 190, 255, 0.4)');
      }
      if (state.skillCenter) {
        for (let x = 0; x < MAP_DATA.width; x += 1) {
          for (let y = 0; y < MAP_DATA.height; y += 1) {
            if (manhattan({ x, y }, state.skillCenter) > selectedSkill.range) continue;
            drawTileOverlay(
              x,
              y,
              selectedSkill.target === 'ally'
                ? 'rgba(90, 225, 145, 0.32)'
                : 'rgba(255, 105, 75, 0.32)'
            );
          }
        }

        if (selectingHealingItem) {
          for (const cell of getItemTargetTiles(active)) {
            const [x, y] = cell.split(',').map(Number);
            drawTileOverlay(x, y, 'rgba(100, 220, 130, 0.32)');
          }
          for (const ally of units) {
            if (ally.hp <= 0 || ally.team !== 'ally' || ally.hp >= ally.maxHp) continue;
            if (!getItemTargetTiles(active).has(`${ally.x},${ally.y}`)) continue;
            drawTileOverlay(ally.x, ally.y, 'rgba(180, 255, 180, 0.48)');
          }
        }
        drawTileOverlay(state.skillCenter.x, state.skillCenter.y, 'rgba(255, 220, 95, 0.62)');
      }
    }

    if (state.actionMode === 'attack') {
      for (const enemy of getAttackTargets(active)) {
        const p = unitPoint(enemy.x, enemy.y);
        ctx.fillStyle = 'rgba(255, 80, 80, 0.22)';
        ctx.fillRect(p.x - 20, p.y - 28, 40, 34);
      }
    }

    function drawTileOverlay(x, y, color) {
      const points = [
        mapPoint(x, y),
        mapPoint(x + 1, y),
        mapPoint(x + 1, y + 1),
        mapPoint(x, y + 1)
      ];
      polygon(points.map((point) => [point.x, point.y]), color);
    }

    if (state.actionMode === 'item') {
      const item = selectedItem;
      if (!item) return;
      if (item.effect.operation === 'damage_hp') {
        const direction = FACING_VECTORS[active.facing] || FACING_VECTORS.up;
        for (let distance = 1; distance <= item.effect.range; distance += 1) {
          const x = active.x + direction.x * distance;
          const y = active.y + direction.y * distance;
          if (!isInBounds(x, y)) continue;
          const points = [
            mapPoint(x, y),
            mapPoint(x + 1, y),
            mapPoint(x + 1, y + 1),
            mapPoint(x, y + 1)
          ];
          const target = getUnitAt(x, y);
          const selectedTarget = target?.id === state.selectedItemTargetId;
          polygon(
            points.map((point) => [point.x, point.y]),
            selectedTarget ? 'rgba(255, 215, 90, 0.52)' : 'rgba(255, 80, 80, 0.24)'
          );
        }
        return;
      }

      for (const target of units) {
        if (target.hp <= 0 || target.team !== item.effect.target) continue;
        if (target.hp >= target.maxHp) continue;
        const p = unitPoint(target.x, target.y);
        ctx.fillStyle = 'rgba(100, 220, 130, 0.22)';
        ctx.fillRect(p.x - 20, p.y - 28, 40, 34);
      }
    }
  }

  function draw() {
    resizeBattleCanvas();
    const camera = getCameraTransform();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    ctx.translate(camera.offsetX, camera.offsetY);
    ctx.scale(camera.scale, camera.scale);
    ctx.drawImage(getForestLayerCache(), -2400, -1600, 5400, 3600);
    drawBattleMap();
    drawActionHints();
    [...units].sort((a, b) => (a.x + a.y) - (b.x + b.y)).forEach(drawHuman);
    drawTarget();
    drawCombatEffects();
    ctx.restore();
    drawHud();
  }

  function getCameraTransform() {
    if (state.camera) return state.camera;
    const scale = state.focusId ? 2 : 2;
    const focused = getUnitById(state.focusId);
    if (!focused) return { scale: 2, offsetX: -W / 2, offsetY: H * 0.58 - (H / 2) * 2 };

    ensureVisualPosition(focused);
    const point = unitPoint(focused.renderX, focused.renderY);
    return {
      scale,
      offsetX: W / 2 - point.x * scale,
      offsetY: H * 0.58 - point.y * scale
    };
  }

  function getCameraAt(x, y, scale) {
    const point = mapPoint(x, y);
    return {
      scale,
      offsetX: W / 2 - point.x * scale,
      offsetY: H * 0.58 - point.y * scale
    };
  }

  function focusUnitInView(unit, scale = 2) {
    if (!unit) return;
    ensureVisualPosition(unit);
    state.focusId = unit.id;
    selected = unit.id;
    state.camera = getCameraAt(unit.renderX + 0.5, unit.renderY + 0.5, scale);
    draw();
  }

  function animateCamera(target, duration) {
    const start = { ...getCameraTransform() };
    const startTime = performance.now();
    let finished = false;
    return new Promise((resolve) => {
      const finish = () => {
        if (finished) return;
        finished = true;
        state.camera = target;
        resolve();
      };
      const timeoutId = setTimeout(finish, Math.max(duration + 1500, 2500));
      const step = (now) => {
        if (finished) return;
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = progress * progress * (3 - 2 * progress);
        state.camera = {
          scale: start.scale + (target.scale - start.scale) * eased,
          offsetX: start.offsetX + (target.offsetX - start.offsetX) * eased,
          offsetY: start.offsetY + (target.offsetY - start.offsetY) * eased
        };
        draw();
        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          clearTimeout(timeoutId);
          finish();
        }
      };
      requestAnimationFrame(step);
    });
  }

  function drawWorldMap() {
    const w = worldMapCanvas.width;
    const h = worldMapCanvas.height;
    const mapY = (y) => y * h / 360;
    const gradient = worldCtx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, '#506a3e');
    gradient.addColorStop(0.52, '#71834b');
    gradient.addColorStop(1, '#3e5a39');
    worldCtx.fillStyle = gradient;
    worldCtx.fillRect(0, 0, w, h);

    worldCtx.fillStyle = '#527d83';
    worldCtx.beginPath();
    worldCtx.moveTo(0, mapY(252));
    worldCtx.bezierCurveTo(125, mapY(210), 165, mapY(310), 285, mapY(250));
    worldCtx.bezierCurveTo(390, mapY(198), 445, mapY(282), 600, mapY(210));
    worldCtx.lineTo(600, mapY(241));
    worldCtx.bezierCurveTo(450, mapY(318), 390, mapY(231), 295, mapY(280));
    worldCtx.bezierCurveTo(165, mapY(345), 120, mapY(242), 0, mapY(286));
    worldCtx.closePath();
    worldCtx.fill();

    worldCtx.strokeStyle = '#b7a56c';
    worldCtx.lineWidth = 18;
    worldCtx.lineCap = 'round';
    worldCtx.beginPath();
    worldCtx.moveTo(104, mapY(112));
    worldCtx.bezierCurveTo(196, mapY(132), 238, mapY(80), 330, mapY(100));
    worldCtx.bezierCurveTo(390, mapY(116), 415, mapY(180), 448, mapY(274));
    worldCtx.stroke();
    worldCtx.beginPath();
    worldCtx.moveTo(330, mapY(100));
    worldCtx.bezierCurveTo(384, mapY(78), 427, mapY(84), 468, mapY(104));
    worldCtx.stroke();
    worldCtx.strokeStyle = '#d7c589';
    worldCtx.lineWidth = 3;
    worldCtx.stroke();

    for (const tree of [
      [46, 92], [178, 95], [258, 70], [548, 95], [540, 217], [356, 485],
      [82, 495], [180, 458], [296, 501], [546, 492], [234, 269], [510, 311]
    ]) {
      worldCtx.fillStyle = '#344b32';
      worldCtx.beginPath();
      worldCtx.arc(tree[0], tree[1] * worldHeightScale, 13, 0, Math.PI * 2);
      worldCtx.fill();
      worldCtx.fillStyle = '#72864a';
      worldCtx.beginPath();
      worldCtx.arc(tree[0] - 3, tree[1] * worldHeightScale - 4, 8, 0, Math.PI * 2);
      worldCtx.fill();
    }

    for (const site of worldSites) {
      const map = fieldMaps.find((entry) => entry.id === site.mapId);
      const cleared = map.peacefulFlag && gameFlags.has(map.peacefulFlag);
      const siteY = site.y * worldHeightScale;
      worldCtx.fillStyle = site.kind === 'battle' && !cleared ? '#a84a3b' : '#e1d18f';
      worldCtx.beginPath();
      worldCtx.arc(site.x, siteY, site.radius, 0, Math.PI * 2);
      worldCtx.fill();
      worldCtx.strokeStyle = '#27291f';
      worldCtx.lineWidth = 3;
      worldCtx.stroke();

      worldCtx.fillStyle = '#28251c';
      worldCtx.textAlign = 'center';
      worldCtx.textBaseline = 'middle';
      worldCtx.font = 'bold 19px system-ui, sans-serif';
      worldCtx.fillText(site.kind === 'town' ? '⌂' : site.kind === 'dungeon' ? '▼' : cleared ? '✓' : '!', site.x, siteY - 1);
      worldCtx.font = 'bold 13px system-ui, sans-serif';
      worldCtx.lineWidth = 4;
      worldCtx.strokeStyle = '#273322';
      worldCtx.strokeText(map.name, site.x, siteY + site.radius + 16);
      worldCtx.fillStyle = '#fff4cc';
      worldCtx.fillText(map.name, site.x, siteY + site.radius + 16);
    }

    worldCtx.fillStyle = '#f6d85b';
    worldCtx.beginPath();
    worldCtx.arc(state.worldPlayer.x, state.worldPlayer.y, 10, 0, Math.PI * 2);
    worldCtx.fill();
    worldCtx.strokeStyle = '#fff6cf';
    worldCtx.lineWidth = 3;
    worldCtx.stroke();
    worldCtx.fillStyle = '#613d25';
    worldCtx.beginPath();
    worldCtx.arc(state.worldPlayer.x, state.worldPlayer.y, 4, 0, Math.PI * 2);
    worldCtx.fill();
  }

  function showWorldSite(site) {
    const map = fieldMaps.find((entry) => entry.id === site.mapId);
    if (!map) return;
    state.pendingEntryMapId = map.id;
    ui.locationTitle.textContent = map.name;
    const cleared = map.peacefulFlag && gameFlags.has(map.peacefulFlag);
    ui.fieldMessage.textContent = map.type === 'town'
      ? '街の入口です。画面をタップして詳細を確認してください。'
      : map.type === 'dungeon'
        ? 'ダンジョンの入口です。画面をタップして詳細を確認してください。'
        : cleared
          ? '平穏になった場所です。画面をタップして詳細を確認してください。'
          : '戦闘地点です。画面をタップして詳細を確認してください。';
  }

  function openMapEntryDialog() {
    const map = fieldMaps.find((entry) => entry.id === state.pendingEntryMapId);
    if (!map || state.worldTransitionPending || !ui.mapEntryDialog.hidden) return;
    const cleared = map.peacefulFlag && gameFlags.has(map.peacefulFlag);
    const willBattle = map.type !== 'town'
      && map.encounterOnEntry !== false
      && !cleared;
    ui.entryMapName.textContent = map.name;
    ui.entryMapDescription.textContent = map.description;
    ui.entryMapNotice.textContent = willBattle
      ? '入ると戦闘が始まります。'
      : 'この場所では戦闘は発生しません。';
    resetJoystick();
    heldWorldDirections.clear();
    if (worldKeyboardTimer !== null) {
      window.clearInterval(worldKeyboardTimer);
      worldKeyboardTimer = null;
    }
    ui.mapEntryDialog.hidden = false;
  }

  function closeMapEntryDialog() {
    ui.mapEntryDialog.hidden = true;
  }

  function enterSelectedMap() {
    const map = fieldMaps.find((entry) => entry.id === state.pendingEntryMapId);
    if (!map || state.worldTransitionPending) return;
    currentMapId = map.id;
    closeMapEntryDialog();

    const cleared = map.peacefulFlag && gameFlags.has(map.peacefulFlag);
    const shouldBattle = map.type !== 'town'
      && map.encounterOnEntry !== false
      && !cleared;
    if (shouldBattle) {
      state.worldTransitionPending = true;
      resetJoystick();
      ui.fieldScreen.hidden = true;
      ui.battleScreen.hidden = false;
      prepareBattleForEntry();
      setMessage(`${map.name} に突入した`);
      draw();
      startBattle();
      state.worldTransitionPending = false;
      return;
    }

    ui.areaTitle.textContent = map.name;
    ui.areaDescription.textContent = map.description;
    ui.fieldScreen.hidden = true;
    ui.areaScreen.hidden = false;
  }

  function moveWorldPlayer(dx, dy) {
    if (ui.fieldScreen.hidden || state.worldTransitionPending || !ui.mapEntryDialog.hidden) return;
    state.worldPlayer.x = Math.max(20, Math.min(worldMapCanvas.width - 20, state.worldPlayer.x + dx));
    state.worldPlayer.y = Math.max(20, Math.min(worldMapCanvas.height - 20, state.worldPlayer.y + dy));
    drawWorldMap();

    const touchedSite = worldSites.find((site) => (
      Math.hypot(state.worldPlayer.x - site.x, state.worldPlayer.y - site.y * worldHeightScale) <= site.radius + 10
    ));
    if (!touchedSite) {
      state.worldContactSiteId = null;
      state.pendingEntryMapId = null;
      ui.locationTitle.textContent = 'ワールドマップ';
      ui.fieldMessage.textContent = 'ワールドマップを移動中です。地点に触れると名称と情報が表示されます。';
      return;
    }
    if (state.worldContactSiteId === touchedSite.id) return;
    state.worldContactSiteId = touchedSite.id;
    showWorldSite(touchedSite);
  }

  function updateJoystick(event) {
    if (!joystickOrigin) return;
    const maxDistance = 42;
    let dx = event.clientX - joystickOrigin.clientX;
    let dy = event.clientY - joystickOrigin.clientY;
    const length = Math.hypot(dx, dy);
    if (length < 8) {
      joystickVector = { x: 0, y: 0 };
      return;
    }
    joystickIsDrag = true;
    ui.virtualJoystick.classList.add('active');
    if (length > maxDistance) {
      dx = dx / length * maxDistance;
      dy = dy / length * maxDistance;
    }
    joystickVector = { x: dx / maxDistance, y: dy / maxDistance };
    ui.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function resetJoystick() {
    if (joystickTimer !== null) {
      window.clearInterval(joystickTimer);
      joystickTimer = null;
    }
    const pointerId = joystickPointerId;
    joystickPointerId = null;
    joystickOrigin = null;
    joystickIsDrag = false;
    joystickVector = { x: 0, y: 0 };
    ui.joystickKnob.style.transform = 'translate(0, 0)';
    ui.virtualJoystick.classList.remove('active');
    ui.joystickBase.style.left = '';
    ui.joystickBase.style.top = '';
    if (pointerId !== null && ui.worldMapWrap.hasPointerCapture(pointerId)) {
      ui.worldMapWrap.releasePointerCapture(pointerId);
    }
  }

  function stopJoystick(event) {
    if (event.pointerId !== joystickPointerId) return;
    updateJoystick(event);
    const shouldOpenEntry = !joystickIsDrag && Boolean(state.pendingEntryMapId);
    resetJoystick();
    if (shouldOpenEntry) openMapEntryDialog();
  }

  function startJoystick(event) {
    if (ui.fieldScreen.hidden || state.worldTransitionPending || !ui.mapEntryDialog.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = ui.worldMapWrap.getBoundingClientRect();
    const scaleX = worldMapCanvas.width / bounds.width;
    const scaleY = worldMapCanvas.height / bounds.height;
    const originX = event.clientX - bounds.left;
    const originY = event.clientY - bounds.top;
    const mapX = originX * scaleX;
    const mapY = originY * scaleY;
    const directSite = worldSites.find((site) => (
      Math.hypot(mapX - site.x, mapY - site.y * worldHeightScale) <= site.radius + 22
    ));
    if (directSite) {
      state.worldPlayer.x = directSite.x;
      state.worldPlayer.y = directSite.y * worldHeightScale;
      state.worldContactSiteId = directSite.id;
      showWorldSite(directSite);
      drawWorldMap();
      openMapEntryDialog();
      return;
    }

    joystickPointerId = event.pointerId;
    joystickOrigin = { clientX: event.clientX, clientY: event.clientY };
    joystickIsDrag = false;
    ui.joystickBase.style.left = `${originX}px`;
    ui.joystickBase.style.top = `${originY}px`;
    ui.worldMapWrap.setPointerCapture(event.pointerId);
    updateJoystick(event);
    joystickTimer = window.setInterval(() => {
      moveWorldPlayer(joystickVector.x * 4 * scaleX, joystickVector.y * 4 * scaleY);
    }, 50);
  }

  function resizeBattleCanvas() {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const nextHeight = Math.max(550, Math.round(W * bounds.height / bounds.width));
    if (canvas.width !== W || canvas.height !== nextHeight) {
      canvas.width = W;
      canvas.height = nextHeight;
      ctx.imageSmoothingEnabled = false;
    }
    H = nextHeight;
  }

  function syncDisplaySize() {
    const battleWasHidden = ui.battleScreen.hidden;
    ui.battleScreen.hidden = false;
    const battleHeight = ui.battleScreen.getBoundingClientRect().height;
    const stageWidth = ui.battleScreen.parentElement.getBoundingClientRect().width;
    ui.battleScreen.hidden = battleWasHidden;
    if (!battleHeight || !stageWidth) return;
    resizeBattleCanvas();

    ui.fieldScreen.style.height = `${battleHeight}px`;
    ui.areaScreen.style.height = `${battleHeight}px`;
    worldMapCanvas.height = Math.round(worldMapCanvas.width * battleHeight / stageWidth);
    const previousHeightScale = worldHeightScale;
    worldHeightScale = worldMapCanvas.height / 550;
    state.worldPlayer.y *= worldHeightScale / previousHeightScale;
    drawWorldMap();
  }

  function startBattle() {
    startBattleBgm();
    const openingView = [
      [3, 3],
      [13, 3],
      [13, 12],
      [3, 12]
    ];
    ui.introBanner.hidden = false;
    ui.introBanner.textContent = '戦闘突入';
    draw();

    setTimeout(async () => {
      ui.introBanner.textContent = 'フィールドを確認中';
      for (const [x, y] of openingView) {
        await animateCamera(getCameraAt(x, y, 2), 700);
      }
      await animateCamera({ scale: 2, offsetX: -W / 2, offsetY: H * 0.58 - (H / 2) * 2 }, 500);
      await new Promise((resolve) => setTimeout(resolve, 300));

      const first = pickNextUnit();
      if (!first) {
        finishBattle('defeat');
        return;
      }
      state.activeUnitId = first.id;
      selected = first.id;
      state.focusId = first.id;
      beginUnitTurn(first);
      updateTurnInfo();
      ui.introBanner.hidden = true;
      state.camera = { scale: 2, offsetX: -W / 2, offsetY: H * 0.58 - (H / 2) * 2 };
      await animateCamera(getCameraAt(first.x + 0.5, first.y + 0.5, 2), 600);
      state.animationLock = first.team === 'enemy';
      updateTurnInfo();
      setMessage(`${first.name} のターンです。移動可能範囲から行動を開始してください`);
      draw();
      if (first.team === 'enemy') setTimeout(() => enemyTakeAction(first), 500);
    }, 1000);
  }

  function updateTurnInfo() {
    const active = getActiveUnit();
    if (active) {
      ui.phaseLabel.textContent = active.team === 'ally' ? '味方のターン' : '敵のターン';
      ui.turnLabel.textContent = `Round ${state.round}`;
    }
    const isPlayerTurn = active && active.team === 'ally' && !state.battleOver;
    const selectedItem = itemDefinitionsByCode.get(state.selectedItemCode);
    const selectingAttackItem = state.actionMode === 'item'
      && selectedItem?.effect.operation === 'damage_hp';
    const selectingSkill = state.actionMode === 'skill' && Boolean(state.selectedSkillId);
    ui.attackBtn.disabled = !isPlayerTurn || state.animationLock;
    ui.itemBtn.disabled = !isPlayerTurn || state.animationLock;
    ui.skillBtn.disabled = !isPlayerTurn || state.animationLock;
    ui.waitBtn.disabled = !isPlayerTurn || state.animationLock;
    ui.useItemActionBtn.disabled = !isPlayerTurn || state.animationLock;
    ui.backFromItemTargetBtn.disabled = !isPlayerTurn || state.animationLock;
    ui.activateSkillBtn.disabled = !isPlayerTurn || state.animationLock || !state.skillCenter;
    ui.backFromSkillTargetBtn.disabled = !isPlayerTurn || state.animationLock;
    ui.actionBar.hidden = Boolean(selectingAttackItem || selectingSkill);
    ui.itemTargetActionBar.hidden = !selectingAttackItem;
    ui.skillTargetActionBar.hidden = !selectingSkill;
    ui.itemBtn.textContent = 'アイテム';
    ui.attackBtn.classList.toggle('active', state.actionMode === 'attack');
    ui.itemBtn.classList.toggle('active', state.actionMode === 'item');
    ui.skillBtn.classList.toggle('active', state.actionMode === 'skill');
    ui.waitBtn.classList.toggle('active', false);
  }

  function getItemCount(unitId, itemCode) {
    return inventory.get(itemCode) ?? 0;
  }

  function resetInventory() {
    for (const itemCode of itemDefinitionsByCode.keys()) {
      inventory.set(itemCode, 10);
    }
  }

  function renderItemInventory() {
    const active = getActiveUnit();
    if (!active || active.team !== 'ally') return;

    ui.itemInventoryOwner.textContent = `${active.name} の所持アイテム`;
    ui.itemCategoryTabs.replaceChildren();
    for (const category of itemCategories) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'item-category-tab';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(state.itemCategory === category.type));
      tab.textContent = category.label;
      tab.addEventListener('click', () => {
        state.itemCategory = category.type;
        renderItemInventory();
      });
      ui.itemCategoryTabs.appendChild(tab);
    }

    ui.itemInventoryList.replaceChildren();
    const items = [...itemDefinitionsByCode.values()].filter((item) => item.type === state.itemCategory);
    if (items.length === 0) {
      const emptyMessage = document.createElement('p');
      emptyMessage.className = 'item-inventory-empty';
      emptyMessage.textContent = 'この種別のアイテムはありません';
      ui.itemInventoryList.appendChild(emptyMessage);
      return;
    }

    for (const item of items) {
      const count = getItemCount(active.id, item.code);
      const unavailable = !item.canUseInBattle || count <= 0;
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'item-option';
      option.disabled = unavailable;
      option.classList.toggle('unusable', unavailable);

      const heading = document.createElement('span');
      heading.className = 'item-option-heading';
      const name = document.createElement('span');
      name.className = 'item-option-name';
      name.textContent = item.name;
      const quantity = document.createElement('span');
      quantity.className = 'item-option-quantity';
      quantity.textContent = `×${count}`;
      heading.append(name, quantity);
      option.appendChild(heading);

      const description = document.createElement('span');
      description.className = 'item-option-description';
      description.textContent = item.description;
      option.appendChild(description);
      option.addEventListener('click', () => selectItemForUse(item));
      ui.itemInventoryList.appendChild(option);
    }
  }

  function openItemInventory() {
    const active = getActiveUnit();
    if (!active || active.team !== 'ally' || state.animationLock || state.battleOver) return;
    state.actionMode = null;
    state.selectedItemCode = null;
    state.selectedItemTargetId = null;
    state.selectedSkillId = null;
    state.skillCenter = null;
    ui.skillInventoryDialog.hidden = true;
    ui.itemInventoryDialog.hidden = false;
    renderItemInventory();
    updateTurnInfo();
  }

  function closeItemInventory() {
    ui.itemInventoryDialog.hidden = true;
    state.actionMode = null;
    state.selectedItemCode = null;
    state.selectedItemTargetId = null;
    updateTurnInfo();
    draw();
  }

  function renderSkillInventory() {
    const active = getActiveUnit();
    if (!active || active.team !== 'ally') return;

    ui.skillInventoryOwner.textContent = `${active.name}　SP ${active.sp}/${active.maxSp}`;
    ui.skillInventoryList.replaceChildren();
    const skills = (active.skills || [])
      .map((id) => skillDefinitionsById.get(id))
      .filter(Boolean);
    for (const skill of skills) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'item-option';
      option.disabled = active.sp < skill.spCost;
      option.classList.toggle('unusable', option.disabled);

      const heading = document.createElement('span');
      heading.className = 'item-option-heading';
      const name = document.createElement('span');
      name.className = 'item-option-name';
      name.textContent = skill.name;
      const cost = document.createElement('span');
      cost.className = 'item-option-quantity';
      cost.textContent = `SP ${skill.spCost}`;
      heading.append(name, cost);
      option.appendChild(heading);

      const description = document.createElement('span');
      description.className = 'item-option-description';
      description.textContent = `${skill.description}（中心点: 行動範囲${skill.centerRange}マス、効果範囲: 周囲${skill.range}マス）`;
      option.appendChild(description);
      option.addEventListener('click', () => selectSkillForUse(skill));
      ui.skillInventoryList.appendChild(option);
    }

    if (skills.length === 0) {
      const emptyMessage = document.createElement('p');
      emptyMessage.className = 'item-inventory-empty';
      emptyMessage.textContent = '習得しているスキルはありません';
      ui.skillInventoryList.appendChild(emptyMessage);
    }
  }

  function openSkillInventory() {
    const active = getActiveUnit();
    if (!active || active.team !== 'ally' || state.animationLock || state.battleOver) return;
    state.actionMode = null;
    state.selectedItemCode = null;
    state.selectedItemTargetId = null;
    state.selectedSkillId = null;
    state.skillCenter = null;
    ui.itemInventoryDialog.hidden = true;
    ui.skillInventoryDialog.hidden = false;
    renderSkillInventory();
    updateTurnInfo();
  }

  function closeSkillInventory() {
    ui.skillInventoryDialog.hidden = true;
    state.actionMode = null;
    state.selectedSkillId = null;
    state.skillCenter = null;
    updateTurnInfo();
    draw();
  }

  function selectSkillForUse(skill) {
    const active = getActiveUnit();
    if (!active || !skill || !(active.skills || []).includes(skill.id)) return;
    if (active.sp < skill.spCost) {
      setMessage(`${skill.name}を使うにはSPが足りません`);
      return;
    }
    state.selectedSkillId = skill.id;
    state.skillCenter = null;
    state.actionMode = 'skill';
    ui.skillInventoryDialog.hidden = true;
    setMessage(`${skill.name}の中心点を青い範囲から選択してください`);
    focusUnitInView(active);
    updateTurnInfo();
    draw();
  }

  function returnToSkillInventory() {
    state.actionMode = null;
    state.skillCenter = null;
    ui.skillInventoryDialog.hidden = false;
    renderSkillInventory();
    updateTurnInfo();
    draw();
  }

  function selectItemForUse(item) {
    const active = getActiveUnit();
    if (!active || !item.canUseInBattle || getItemCount(active.id, item.code) <= 0) return;
    if (!['restore_hp', 'damage_hp'].includes(item.effect.operation)
      || !['ally', 'enemy'].includes(item.effect.target)) {
      setMessage(`${item.name} の効果はまだ実装されていません`);
      return;
    }

    state.selectedItemCode = item.code;
    state.selectedItemTargetId = null;
    state.actionMode = 'item';
    ui.itemInventoryDialog.hidden = true;
    focusUnitInView(active);
    if (item.effect.operation === 'damage_hp') {
      const direction = FACING_VECTORS[active.facing] || FACING_VECTORS.up;
      const targets = [];
      for (let distance = 1; distance <= item.effect.range; distance += 1) {
        const x = active.x + direction.x * distance;
        const y = active.y + direction.y * distance;
        if (!isInBounds(x, y) || isObstacleAt(x, y)) break;
        const target = getUnitAt(x, y);
        if (target && target.team === item.effect.target) targets.push(target);
      }
      if (targets.length === 1) {
        state.selectedItemTargetId = targets[0].id;
        setMessage(`${targets[0].name}を使用対象に選択しました。「使用」で確定します`);
      } else if (targets.length > 1) {
        state.selectedItemTargetId = null;
        setMessage(`${item.name} の正面に攻撃範囲内の敵が複数います。対象を選び「使用」を押してください`);
      } else {
        state.selectedItemTargetId = null;
        setMessage(`${item.name} の正面に攻撃範囲内の敵がいません`);
      }
      updateTurnInfo();
      draw();
      return;
    }

    const targetName = item.effect.target === 'ally' ? '味方' : '敵';
    setMessage(`${targetName}の対象を選択してください`);
    updateTurnInfo();
    draw();
  }

  function returnToItemInventory() {
    const item = itemDefinitionsByCode.get(state.selectedItemCode);
    if (item) state.itemCategory = item.type;
    state.actionMode = null;
    state.selectedItemCode = null;
    state.selectedItemTargetId = null;
    ui.itemInventoryDialog.hidden = false;
    renderItemInventory();
    updateTurnInfo();
    draw();
  }

  function setMessage(msg) {
    ui.messageBox.textContent = msg;
  }

  function startBattleBgm() {
    if (battleBgm?.source) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const context = battleBgm?.context || new AudioContext();
    const gain = battleBgm?.gain || context.createGain();
    gain.gain.value = 0.35;
    const start = async () => {
      try {
        if (context.state === 'suspended') await context.resume();
        let buffer = battleBgm?.buffer;
        if (!buffer) {
          const response = await fetch('./assets/audio/battle_bgm.mp3');
          const data = await response.arrayBuffer();
          buffer = await context.decodeAudioData(data);
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = 0;
        source.loopEnd = buffer.duration;
        source.connect(gain);
        gain.connect(context.destination);
        let offset = battleBgm?.offset || 0;
        if (!offset) {
          const savedOffset = Number(localStorage.getItem('battle_bgm_offset'));
          if (Number.isFinite(savedOffset) && savedOffset > 0) offset = savedOffset;
        }
        battleBgm = { context, gain, source, buffer, offset, startedAt: context.currentTime };
        source.start(0, offset % buffer.duration);
      } catch (_) {}
    };
    battleBgm = { context, gain, source: null };
    start();
  }

  function stopBattleBgm() {
    if (!battleBgm) return;
    try {
      if (battleBgm.source) {
        if (battleBgm.buffer && Number.isFinite(battleBgm.startedAt)) {
          battleBgm.offset = ((battleBgm.offset || 0)
            + Math.max(0, battleBgm.context.currentTime - battleBgm.startedAt))
            % battleBgm.buffer.duration;
          localStorage.setItem('battle_bgm_offset', String(battleBgm.offset));
        }
        battleBgm.source.stop();
        battleBgm.source = null;
      }
    } catch (_) {}
  }

  function ensureVisualPosition(unit) {
    if (unit.renderX === undefined) unit.renderX = unit.x;
    if (unit.renderY === undefined) unit.renderY = unit.y;
  }

  function animateUnitMove(unit, targetX, targetY, onComplete, fixedPath = null) {
    if (!unit) return;
    ensureVisualPosition(unit);
    const path = fixedPath || findUnitMovementPath(unit, targetX, targetY);
    if (!path) {
      setMessage('移動可能範囲内の経路がありません');
      if (onComplete) onComplete();
      return;
    }
    const steps = path.map((cell) => ({ x: cell.x, y: cell.y }));
    let stepIndex = 0;
    const runNextStep = () => {
      if (stepIndex >= steps.length) {
        unit.x = targetX;
        unit.y = targetY;
        unit.renderX = targetX;
        unit.renderY = targetY;
        if (onComplete) onComplete();
        return;
      }
      const next = steps[stepIndex];
      const previous = stepIndex === 0
        ? { x: unit.x, y: unit.y }
        : steps[stepIndex - 1];
      const facing = getFacingTowardCell(previous, next);
      unit.facing = facing;
      const fromX = unit.renderX;
      const fromY = unit.renderY;
      const startTime = performance.now();
      const duration = 220;
      const animate = (now) => {
        const t = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        unit.renderX = fromX + (next.x - fromX) * eased;
        unit.renderY = fromY + (next.y - fromY) * eased;
        draw();
        if (t < 1) {
          requestAnimationFrame(animate);
        } else {
          unit.renderX = next.x;
          unit.renderY = next.y;
          stepIndex += 1;
          draw();
          runNextStep();
        }
      };
      requestAnimationFrame(animate);
    };
    runNextStep();
  }

  function pickNextUnit() {
    const alive = units.filter((u) => u.hp > 0);
    if (!alive.length) return null;
    const ordered = [...alive].sort((a, b) => b.speed - a.speed || a.name.localeCompare(b.name));
    const ready = ordered.find((u) => !u.hasActed);
    return ready || ordered[0];
  }

  function advanceTurn() {
    if (state.battleOver) return;
    const current = getActiveUnit();
    if (current) current.hasActed = true;

    const alive = units.filter((u) => u.hp > 0);
    let next = [...alive].filter((u) => !u.hasActed).sort((a, b) => b.speed - a.speed || a.name.localeCompare(b.name))[0];

    if (!next) {
      alive.forEach((u) => { u.hasActed = false; });
      state.round += 1;
      next = [...alive].sort((a, b) => b.speed - a.speed || a.name.localeCompare(b.name))[0];
    }

    if (!next) {
      checkBattleOver();
      return;
    }

    state.activeUnitId = next.id;
    state.focusId = next.id;
    state.actionMode = null;
    state.selectedItemCode = null;
    state.selectedItemTargetId = null;
    state.selectedSkillId = null;
    state.skillCenter = null;
    ui.itemInventoryDialog.hidden = true;
    ui.skillInventoryDialog.hidden = true;
    beginUnitTurn(next);
    selected = next.id;
    state.animationLock = next.team === 'enemy';
    updateTurnInfo();
    draw();
    const focusScale = 2;
    animateCamera(getCameraAt(next.x + 0.5, next.y + 0.5, focusScale), 650);

    if (next.team === 'ally') {
      setMessage(`${next.name} のターンです。移動可能範囲から行動を開始してください`);
    } else {
      setMessage(`${next.name} が行動を開始した`);
      setTimeout(() => enemyTakeAction(next), 500);
    }

  }

  function beginUnitTurn(unit) {
    state.movementConfirmed = unit.team !== 'ally';
    state.movementOrigin = unit.team === 'ally' ? `${unit.x},${unit.y}` : null;
    state.movementTiles = unit.team === 'ally' ? getReachableTiles(unit) : new Set();
  }

  function checkBattleOver() {
    if (state.battleOver) return true;
    const allies = units.filter((u) => u.hp > 0 && u.team === 'ally');
    const enemies = units.filter((u) => u.hp > 0 && u.team === 'enemy');
    if (!allies.length) {
      finishBattle('defeat');
      return true;
    }
    if (!enemies.length) {
      finishBattle('victory');
      return true;
    }
    return false;
  }

  function finishBattle(outcome) {
    if (state.resultShown) return;
    state.resultShown = true;
    state.battleOver = true;
    state.animationLock = true;
    state.movementConfirmed = true;
    state.actionMode = null;
    state.selectedItemCode = null;
    state.selectedItemTargetId = null;
    state.selectedSkillId = null;
    state.skillCenter = null;
    ui.itemInventoryDialog.hidden = true;
    ui.skillInventoryDialog.hidden = true;
    state.gold += state.pendingBounty;
    const map = fieldMaps.find((entry) => entry.id === currentMapId);
    if (outcome === 'victory' && map?.peacefulFlag) {
      gameFlags.add(map.peacefulFlag);
    }

    ui.resultTitle.textContent = outcome === 'victory' ? '戦闘勝利' : '戦闘敗北';
    ui.resultRows.replaceChildren();
    for (const unit of units.filter((entry) => entry.team === 'ally')) {
      const row = document.createElement('tr');
      for (const value of [
        unit.name,
        `${unit.battleExp} EXP`,
        `${unit.battleLevels} レベル`,
        `Lv ${unit.level}`
      ]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      }
      ui.resultRows.appendChild(row);
    }
    ui.resultGold.textContent = `今回の獲得賞金：${state.pendingBounty} G　／　所持金：${state.gold} G`;
    ui.resultScreen.hidden = false;
    updateTurnInfo();
    ui.phaseLabel.textContent = outcome === 'victory' ? '勝利' : '敗北';
    draw();
  }

  function prepareBattleForEntry() {
    for (const unit of units) {
      const initial = initialUnits.find((entry) => entry.id === unit.id);
      unit.x = initial.x;
      unit.y = initial.y;
      unit.hp = unit.team === 'ally' ? unit.maxHp : initial.maxHp;
      unit.sp = unit.team === 'ally' ? unit.maxSp : initial.maxSp;
      if (unit.team === 'enemy') {
        unit.maxHp = initial.maxHp;
        unit.attack = initial.attack;
        unit.maxSp = initial.maxSp;
        unit.mgk = initial.mgk;
        unit.defense = initial.defense;
      }
      unit.hasActed = false;
      unit.renderX = initial.x;
      unit.renderY = initial.y;
      if (unit.team === 'ally') {
        unit.battleExp = 0;
        unit.battleLevels = 0;
      }
      unit.facing = initial.facing;
    }

    resetInventory();
    state.round = 1;
    state.activeUnitId = null;
    state.actionMode = null;
    state.selectedItemCode = null;
    state.selectedItemTargetId = null;
    state.selectedSkillId = null;
    state.skillCenter = null;
    state.battleOver = false;
    state.focusId = null;
    state.animationLock = true;
    state.movementConfirmed = false;
    state.movementOrigin = null;
    state.movementTiles = new Set();
    state.camera = { scale: 2, offsetX: -W / 2, offsetY: H * 0.58 - (H / 2) * 2 };
    state.pendingBounty = 0;
    state.combatEffect = null;
    state.deathEffect = null;
    state.defeatedUnitIds = new Set();
    state.resultShown = false;
    selected = null;
    ui.resultScreen.hidden = true;
    ui.levelUpBanner.hidden = true;
    state.levelUpPending = false;
    state.levelUpStage = 0;
    state.levelUpStats = null;
    state.levelUpCallback = null;
    ui.itemInventoryDialog.hidden = true;
    ui.skillInventoryDialog.hidden = true;
    updateTurnInfo();
    setMessage('戦闘に突入します');
    draw();
  }

  function returnToField() {
    stopBattleBgm();
    ui.resultScreen.hidden = true;
    ui.battleScreen.hidden = true;
    ui.fieldScreen.hidden = false;
    const map = fieldMaps.find((entry) => entry.id === currentMapId);
    if (!map) return;
    ui.locationTitle.textContent = map.name;
    ui.fieldMessage.textContent = state.battleOver && gameFlags.has(map.peacefulFlag)
      ? '戦闘に勝利し、この場所は平穏になりました。'
      : '戦闘が終了しました。ワールドマップを移動できます。';
    drawWorldMap();
  }

  function returnToWorldMap() {
    ui.areaScreen.hidden = true;
    ui.fieldScreen.hidden = false;
    drawWorldMap();
  }

  function getReachableTiles(unit) {
    const found = buildSimpleMovementMap(unit, unit.x, unit.y, unit.moveRange);
    found.delete(`${unit.x},${unit.y}`);
    return new Set(found.keys());
  }

  function findUnitMovementPath(unit, targetX, targetY, startX = unit.x, startY = unit.y, allowedTiles = null) {
    if (!unit || !isInBounds(targetX, targetY)) return null;
    if (isObstacleAt(targetX, targetY)) return null;
    if (getUnitAt(targetX, targetY) && getUnitAt(targetX, targetY).id !== unit.id) return null;

    const fixedReachable = allowedTiles || buildSimpleMovementMap(unit, startX, startY, unit.moveRange);
    const fixedStartKey = `${startX},${startY}`;
    if (!fixedReachable.has(fixedStartKey) && fixedStartKey !== `${unit.x},${unit.y}`) {
      return null;
    }
    const targetKey = `${targetX},${targetY}`;
    if (!fixedReachable.has(targetKey)) return null;

    const buildRoute = (xFirst) => {
      const route = [];
      let x = startX;
      let y = startY;
      const moveAxis = (axis) => {
        while ((axis === 'x' ? x : y) !== (axis === 'x' ? targetX : targetY)) {
          const nextX = axis === 'x' ? x + (targetX > x ? 1 : -1) : x;
          const nextY = axis === 'y' ? y + (targetY > y ? 1 : -1) : y;
          const nextKey = `${nextX},${nextY}`;
          if (!fixedReachable.has(nextKey)) return false;
          if (isObstacleAt(nextX, nextY)) return false;
          const occupant = getUnitAt(nextX, nextY);
          if (occupant && occupant.id !== unit.id) return false;
          route.push({ x: nextX, y: nextY });
          x = nextX;
          y = nextY;
        }
        return true;
      };

      if (xFirst) {
        if (!moveAxis('x')) return null;
        if (!moveAxis('y')) return null;
      } else {
        if (!moveAxis('y')) return null;
        if (!moveAxis('x')) return null;
      }
      return route;
    };

    const directRoute = buildRoute(true) || buildRoute(false);
    if (directRoute) return directRoute;

    const bfsStartKey = `${startX},${startY}`;
    const bfsQueue = [{ x: startX, y: startY, path: [] }];
    const bfsVisited = new Set([bfsStartKey]);
    const bfsDirections = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 }
    ];

    while (bfsQueue.length) {
      const current = bfsQueue.shift();
      if (current.x === targetX && current.y === targetY) return current.path;

      for (const direction of bfsDirections) {
        const x = current.x + direction.x;
        const y = current.y + direction.y;
        const key = `${x},${y}`;
        if (!isInBounds(x, y) || bfsVisited.has(key)) continue;
        if (!fixedReachable.has(key)) continue;
        if (isObstacleAt(x, y)) continue;
        const occupant = getUnitAt(x, y);
        if (occupant && occupant.id !== unit.id) continue;
        bfsVisited.add(key);
        bfsQueue.push({ x, y, path: [...current.path, { x, y }] });
      }
    }
    return null;
  }

  function getItemTargetTiles(unit) {
    const tiles = new Set([`${unit.x},${unit.y}`]);
    for (let y = 0; y < MAP_DATA.height; y += 1) {
      for (let x = 0; x < MAP_DATA.width; x += 1) {
        if (manhattan(unit, { x, y }) <= unit.moveRange) {
          tiles.add(`${x},${y}`);
        }
      }
    }
    return tiles;
  }

  function getSkillCenterTiles(unit, skill) {
    const centerTiles = new Set();
    for (let y = 0; y < MAP_DATA.height; y += 1) {
      for (let x = 0; x < MAP_DATA.width; x += 1) {
        if (manhattan({ x: unit.x, y: unit.y }, { x, y }) <= skill.centerRange) {
          centerTiles.add(`${x},${y}`);
        }
      }
    }
    return centerTiles;
  }

  function getMovementPaths(unit, startX = unit.x, startY = unit.y, maxDistance = unit.moveRange, ignoreUnits = false) {
    const found = buildSimpleMovementMap(unit, startX, startY, maxDistance, ignoreUnits);
    const paths = new Map();
    for (const [key, data] of found) {
      paths.set(key, data.path);
    }
    return paths;
  }

  function buildSimpleMovementMap(unit, startX = unit.x, startY = unit.y, maxDistance = unit.moveRange, ignoreUnits = false) {
    const startKey = `${startX},${startY}`;
    const found = new Map([[startKey, { distance: 0, parent: null, path: [] }]]);
    const queue = [{ x: startX, y: startY }];
    const directions = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 }
    ];

    while (queue.length) {
      const current = queue.shift();
      const currentKey = `${current.x},${current.y}`;
      const currentData = found.get(currentKey);
      if (!currentData || currentData.distance >= maxDistance) continue;

      for (const direction of directions) {
        const x = current.x + direction.x;
        const y = current.y + direction.y;
        if (!isInBounds(x, y)) continue;
        const key = `${x},${y}`;
        if (found.has(key)) continue;
        if (!ignoreUnits && isObstacleAt(x, y)) continue;
        const occupant = getUnitAt(x, y);
        if (!ignoreUnits && occupant && occupant.id !== unit.id) continue;
        found.set(key, {
          distance: currentData.distance + 1,
          parent: currentKey,
          path: [...currentData.path, { x, y }]
        });
        queue.push({ x, y });
      }
    }

    return found;
  }

  function getAttackTargets(unit) {
    return units.filter((u) => u.hp > 0 && u.team !== unit.team && isFacingTarget(unit, u));
  }

  function animateCombatEffect(duration) {
    const effect = state.combatEffect;
    const startTime = performance.now();
    return new Promise((resolve) => {
      const step = (now) => {
        if (state.combatEffect !== effect) {
          resolve();
          return;
        }
        effect.progress = Math.min((now - startTime) / duration, 1);
        draw();
        if (effect.progress < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  function animateDeathEffect(target, duration = 2000) {
    const effect = { targetId: target.id, progress: 0 };
    state.deathEffect = effect;
    const startTime = performance.now();
    return new Promise((resolve) => {
      const step = (now) => {
        if (state.deathEffect !== effect) {
          resolve();
          return;
        }
        effect.progress = Math.min((now - startTime) / duration, 1);
        draw();
        if (effect.progress < 1) {
          requestAnimationFrame(step);
        } else {
          state.deathEffect = null;
          state.defeatedUnitIds.delete(target.id);
          draw();
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  function wait(duration) {
    return new Promise((resolve) => setTimeout(resolve, duration));
  }

  function performDamageAction(attacker, target, damage, actionLabel, effectId, onComplete) {
    damage = normalizeDamage(damage);
    const cameraBeforeAttack = { ...getCameraTransform() };
    const focusX = (attacker.x + target.x + 1) / 2;
    const focusY = (attacker.y + target.y + 1) / 2;
    const zoom = Math.max(cameraBeforeAttack.scale * 1.35, 1.7);
    const effectData = effectDefinitionsById.get(effectId) || effectDefinitionsById.get('normal_slash');
    const attackDuration = effectData?.attackDuration ?? 280;
    const impactDuration = effectData?.impactDuration ?? 1000;
    state.animationLock = true;
    setMessage(actionLabel);
    updateTurnInfo();

    const run = async () => {
      await animateCamera(getCameraAt(focusX, focusY, zoom), 300);
      state.combatEffect = {
        attackerId: attacker.id,
        targetId: target.id,
        phase: 'attacking',
        progress: 0,
        damage: 0,
        effectData
      };
      await animateCombatEffect(attackDuration);

      const dealt = Math.min(damage, target.hp);
      target.hp = Math.max(0, target.hp - dealt);
      const defeatedEnemy = target.hp <= 0 && target.team === 'enemy';
      if (target.hp <= 0 && target.team === 'enemy') {
        state.defeatedUnitIds.add(target.id);
        state.pendingBounty += target.bounty;
      } else {
        setMessage(`${actionLabel} ${target.name}に ${dealt} ダメージ`);
      }

      state.combatEffect = {
        attackerId: attacker.id,
        targetId: target.id,
        phase: 'impact',
        progress: 0,
        damage: dealt,
        effectData
      };
      updateTurnInfo();
      draw();
      await animateCombatEffect(impactDuration);

      state.combatEffect = null;
      draw();
      if (defeatedEnemy) {
        state.focusId = target.id;
        await animateCamera(getCameraAt(target.x + 0.5, target.y + 0.5, 1.7), 300);
        setMessage(`${target.name} を倒した！`);
        await animateDeathEffect(target, 2000);

        const levelUp = grantExperience(attacker, target.expReward);
        setMessage(`${attacker.name} は ${target.expReward} EXPを獲得`);
        if (levelUp.levelsGained > 0) {
          state.focusId = attacker.id;
          await animateCamera(getCameraAt(attacker.x + 0.5, attacker.y + 0.5, 1.7), 300);
          showLevelUp(attacker, levelUp, onComplete);
          return;
        }
      }

      await animateCamera(cameraBeforeAttack, 300);
      state.camera = cameraBeforeAttack;
      draw();
      await wait(300);
      if (onComplete) onComplete();
    };
    run();
  }

  function performAreaSkill(user, skill, center, onComplete) {
    if (user.sp < skill.spCost) {
      setMessage(`${skill.name}を使うにはSPが足りません`);
      return false;
    }
    const centerX = Number.isFinite(center?.x) ? Math.round(center.x) : -1;
    const centerY = Number.isFinite(center?.y) ? Math.round(center.y) : -1;
    const targets = units.filter((unit) => (
      unit.hp > 0
      && unit.team === skill.target
      && manhattan(unit, { x: centerX, y: centerY }) <= skill.range
      && (skill.operation !== 'restore_hp' || unit.hp < unit.maxHp)
    ));
    if (!targets.length) {
      setMessage('スキル範囲内に対象がいません');
      return false;
    }

    user.sp -= skill.spCost;
    const results = targets.map((target) => {
      let amount = window.GAME_SKILL_COMMON.calculateAmount(user, skill, target);
      if (skill.operation === 'damage_hp' && isBackAttack(user, target)) {
        amount = Math.max(1, Math.round(amount * 1.5));
      }
      amount = normalizeDamage(amount);
      return { id: target.id, amount };
    });
    const cameraBeforeSkill = { ...getCameraTransform() };
    const zoom = Math.max(cameraBeforeSkill.scale * 1.35, 1.7);
    state.animationLock = true;
    updateTurnInfo();
    setMessage(`${user.name} は ${skill.name}を唱えた！`);

    const run = async () => {
      await animateCamera(getCameraAt(center.x + 0.5, center.y + 0.5, zoom), 300);
      await wait(240);
      let totalExp = 0;
      const defeatedEnemies = [];
      for (const result of results) {
        const target = units.find((unit) => unit.id === result.id);
        if (!target) continue;
        if (skill.operation === 'restore_hp') {
          target.hp = Math.min(target.maxHp, target.hp + result.amount);
        } else {
          target.hp = Math.max(0, target.hp - result.amount);
          if (target.hp <= 0 && target.team === 'enemy') {
            state.defeatedUnitIds.add(target.id);
            state.pendingBounty += target.bounty;
            totalExp += target.expReward;
            defeatedEnemies.push(target);
          }
        }
      }

      if (totalExp <= 0) {
        const totalAmount = results.reduce((sum, result) => sum + result.amount, 0);
        setMessage(skill.operation === 'restore_hp'
          ? `${skill.name}！ 味方のHPが合計${totalAmount}回復`
          : `${skill.name}！ 敵に合計${totalAmount}ダメージ`);
      }

      state.combatEffect = {
        phase: 'skill',
        operation: skill.operation,
        center,
        range: skill.range,
        results,
        effectData: effectDefinitionsById.get(skill.effectId),
        progress: 0
      };
      updateTurnInfo();
      draw();
      await animateCombatEffect(effectDefinitionsById.get(skill.effectId)?.attackDuration ?? 1000);
      state.combatEffect = null;
      draw();

      for (const defeated of defeatedEnemies) {
        state.focusId = defeated.id;
        await animateCamera(getCameraAt(defeated.x + 0.5, defeated.y + 0.5, 1.7), 300);
        setMessage(`${defeated.name} を倒した！`);
        await animateDeathEffect(defeated, 2000);
      }

      let levelUp = null;
      if (totalExp > 0) {
        levelUp = grantExperience(user, totalExp);
        setMessage(`${skill.name}で敵を倒した！ ${user.name} は ${totalExp} EXPを獲得`);
      }

      if (levelUp?.levelsGained > 0) {
        state.focusId = user.id;
        await animateCamera(getCameraAt(user.x + 0.5, user.y + 0.5, 1.7), 300);
        showLevelUp(user, levelUp, onComplete);
        return;
      }

      await animateCamera(cameraBeforeSkill, 300);
      state.camera = cameraBeforeSkill;
      draw();
      await wait(300);
      if (onComplete) onComplete();
    };
    run();
    return true;
  }

  function performAttack(attacker, target, onComplete) {
    if (
      !attacker
      || !target
      || attacker.hp <= 0
      || target.hp <= 0
      || attacker.team === target.team
      || !isFacingTarget(attacker, target)
    ) {
      if (onComplete) onComplete();
      return;
    }
    const baseDamage = attacker.attack - target.defense;
    const variance = Math.floor(Math.random() * 5) - 2;
    let damage = Math.max(1, baseDamage + variance);
    if (isBackAttack(attacker, target)) damage = Math.max(1, Math.round(damage * 1.5));
    damage = normalizeDamage(damage);
    performDamageAction(
      attacker,
      target,
      damage,
      `${attacker.name} の攻撃！`,
      'normal_slash',
      onComplete
    );
  }

  function grantExperience(unit, amount) {
    unit.exp += amount;
    unit.battleExp += amount;
    let levelsGained = 0;
    const before = getLevelUpStats(unit);
    while (unit.exp >= unit.level * 50) {
      unit.level += 1;
      unit.battleLevels += 1;
      unit.maxHp += 5;
      unit.hp = Math.min(unit.maxHp, unit.hp + 5);
      unit.attack += 1;
      unit.mgk += 1;
      unit.defense += 1;
      levelsGained += 1;
    }
    return {
      levelsGained,
      before,
      after: getLevelUpStats(unit)
    };
  }

  function getLevelUpStats(unit) {
    return {
      level: unit.level,
      hp: unit.hp,
      maxHp: unit.maxHp,
      attack: unit.attack,
      mgk: unit.mgk,
      defense: unit.defense,
      speed: unit.speed
    };
  }

  function renderLevelUpStats(stats, comparisonStats = null) {
    const rows = [
      ['レベル', 'level'],
      ['HP', 'hp'],
      ['最大HP', 'maxHp'],
      ['攻撃', 'attack'],
      ['MGK', 'mgk'],
      ['防御', 'defense'],
      ['素早さ', 'speed']
    ];
    const list = document.createElement('div');
    list.className = comparisonStats ? 'level-up-stats comparison' : 'level-up-stats';
    if (comparisonStats) {
      const header = document.createElement('div');
      header.className = 'level-up-row level-up-header';
      for (const value of ['項目', '現在', '上昇', '上昇後']) {
        const cell = document.createElement('span');
        cell.textContent = value;
        header.appendChild(cell);
      }
      list.appendChild(header);
    }

    for (const [label, key] of rows) {
      const row = document.createElement('div');
      row.className = 'level-up-row';
      const title = document.createElement('span');
      title.textContent = label;
      row.appendChild(title);
      const current = document.createElement('span');
      current.textContent = String(stats[key]);
      row.appendChild(current);
      if (comparisonStats) {
        const difference = comparisonStats[key] - stats[key];
        const delta = document.createElement('span');
        delta.textContent = `${difference >= 0 ? '+' : ''}${difference}`;
        row.appendChild(delta);
        const updated = document.createElement('span');
        updated.textContent = String(comparisonStats[key]);
        row.appendChild(updated);
      }
      list.appendChild(row);
    }
    ui.levelUpMessage.replaceChildren(list);
  }

  function showLevelUp(unit, levelUp, onComplete) {
    state.levelUpStats = levelUp;
    state.levelUpStage = 1;
    ui.levelUpMessage.textContent = '';
    renderLevelUpStats(levelUp.before);
    ui.levelUpPrompt.textContent = 'タップしてステータス上昇を確認';
    ui.levelUpTitle.textContent = `${unit.name}　レベルアップ！`;
    state.levelUpPending = true;
    state.levelUpCallback = onComplete;
    ui.levelUpBanner.hidden = false;
    ui.levelUpBanner.classList.remove('show');
    requestAnimationFrame(() => ui.levelUpBanner.classList.add('show'));
  }

  function continueAfterLevelUp(event) {
    if (!state.levelUpPending) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (state.levelUpStage === 1) {
      renderLevelUpStats(state.levelUpStats.before, state.levelUpStats.after);
      ui.levelUpPrompt.textContent = 'タップして閉じる';
      state.levelUpStage = 2;
      return;
    }

    state.levelUpPending = false;
    state.levelUpStage = 0;
    state.levelUpStats = null;
    ui.levelUpBanner.classList.remove('show');
    ui.levelUpBanner.hidden = true;
    state.camera = getCameraTransform();
    draw();
    const onComplete = state.levelUpCallback;
    state.levelUpCallback = null;
    if (onComplete) onComplete();
  }

  function useBattleItem(user, target, item, onComplete) {
    const count = inventory.get(item.code) ?? 0;
    if (!item.canUseInBattle || count <= 0) {
      setMessage(`${item.name}を持っていません`);
      return false;
    }

    if (item.effect.operation === 'restore_hp') {
      if (target.hp >= target.maxHp) {
        setMessage(`${target.name} のHPは満タンです`);
        return false;
      }
      const restored = Math.min(item.effect.amount, target.maxHp - target.hp);
      target.hp += restored;
      inventory.set(item.code, count - 1);
      setMessage(`${user.name} は ${target.name} に${item.name}を使った（HP ${restored} 回復）`);
      state.combatEffect = {
        phase: 'item_heal',
        attackerId: user.id,
        targetId: target.id,
        operation: 'restore_hp',
        damage: restored,
        progress: 0,
        effectData: {
          type: 'heal',
          textColor: '#baffcf',
          impactColor: '#a9ffc7',
          attackColor: '#9dffc0',
          impactRadius: 18
        }
      };
      updateTurnInfo();
      draw();
    } else if (item.effect.operation === 'damage_hp') {
      inventory.set(item.code, count - 1);
      const variance = Math.floor(item.effect.amount * (Math.random() * 0.4 - 0.2));
      let variedDamage = Math.max(1, item.effect.amount + variance);
      if (isBackAttack(user, target)) variedDamage = Math.max(1, Math.round(variedDamage * 1.5));
      variedDamage = normalizeDamage(variedDamage);
      performDamageAction(
        user,
        target,
        variedDamage,
        `${user.name} は ${item.name}を使った！`,
        item.effect.damageEffectId,
        onComplete
      );
      return true;
    } else {
      throw new Error(`未対応のアイテム効果です: ${item.effect.operation}`);
    }

    updateTurnInfo();
    draw();
    const run = async () => {
      await animateCombatEffect(1000);
      state.combatEffect = null;
      draw();
      await wait(300);
      if (onComplete) onComplete();
    };
    run();
    return true;
  }

  function confirmSelectedAttackItem() {
    const active = getActiveUnit();
    const item = itemDefinitionsByCode.get(state.selectedItemCode);
    const target = units.find((unit) => unit.id === state.selectedItemTargetId && unit.hp > 0);
    if (!active || active.team !== 'ally' || !item || item.effect.operation !== 'damage_hp') return;
    const targetDistance = target ? getForwardDistance(active, target) : null;
    if (
      !target
      || target.team !== item.effect.target
      || targetDistance === null
      || targetDistance > item.effect.range
    ) {
      state.selectedItemTargetId = null;
      setMessage('使用対象がいません');
      draw();
      return;
    }

    state.movementConfirmed = true;
    state.animationLock = true;
    state.actionMode = null;
    state.selectedItemCode = null;
    state.selectedItemTargetId = null;
    updateTurnInfo();
    const onComplete = () => {
      state.animationLock = false;
      updateTurnInfo();
      if (!checkBattleOver()) advanceTurn();
    };
    if (useBattleItem(active, target, item, onComplete)) {
      draw();
      return;
    }

    state.animationLock = false;
    state.movementConfirmed = false;
    state.actionMode = 'item';
    state.selectedItemCode = item.code;
    state.selectedItemTargetId = target.id;
    updateTurnInfo();
    draw();
  }

  function confirmSelectedSkill() {
    const active = getActiveUnit();
    const skill = skillDefinitionsById.get(state.selectedSkillId);
    const center = state.skillCenter;
    if (!active || active.team !== 'ally' || !skill || !center) return;
    if (!getSkillCenterTiles(active, skill).has(`${center.x},${center.y}`)) {
      state.skillCenter = null;
      setMessage('スキルの中心点を青い範囲から選択してください');
      updateTurnInfo();
      draw();
      return;
    }

    state.movementConfirmed = true;
    state.animationLock = true;
    state.actionMode = null;
    state.selectedSkillId = null;
    state.skillCenter = null;
    updateTurnInfo();
    const onComplete = () => {
      state.animationLock = false;
      updateTurnInfo();
      if (!checkBattleOver()) advanceTurn();
    };
    if (performAreaSkill(active, skill, center, onComplete)) {
      draw();
      return;
    }

    state.animationLock = false;
    state.movementConfirmed = false;
    state.actionMode = 'skill';
    state.selectedSkillId = skill.id;
    state.skillCenter = center;
    updateTurnInfo();
    draw();
  }

  function chooseBestMoveTile(unit, allies) {
    const reachable = getReachableTiles(unit);
    if (!reachable.size) return null;
    const target = [...allies].sort((a, b) =>
      manhattan(unit, a) - manhattan(unit, b)
      || a.hp - b.hp
      || b.speed - a.speed
    )[0];
    let best = null;
    for (const cell of reachable) {
      const [x, y] = cell.split(',').map(Number);
      if (isObstacleAt(x, y) || getUnitAt(x, y)) continue;
      const value = Math.abs(x - target.x) + Math.abs(y - target.y);
      if (!best || value < best.value
        || (value === best.value && manhattan({ x, y }, target) < manhattan(best, target))) {
        best = { x, y, value };
      }
    }
    return best;
  }

  function enemyTakeAction(unit) {
    if (!unit || state.battleOver) return;
    const allies = units.filter((u) => u.hp > 0 && u.team === 'ally');
    if (!allies.length) {
      checkBattleOver();
      return;
    }

    state.animationLock = true;
    updateTurnInfo();
    setMessage(`${unit.name} の一手を待機中...`);
    draw();

    setTimeout(() => {
      const adjacentTargets = allies
        .filter((ally) => manhattan(unit, ally) === 1)
        .sort((a, b) => a.hp - b.hp || b.speed - a.speed);
      if (adjacentTargets.length) {
        const target = adjacentTargets[0];
        unit.facing = getFacingTowardCell(unit, target);
        setTimeout(() => {
          performAttack(unit, target, () => {
            state.animationLock = false;
            if (!checkBattleOver()) advanceTurn();
          });
        }, 180);
        return;
      }

      const moveTarget = chooseBestMoveTile(unit, allies);
      if (moveTarget) {
        const occupied = getUnitAt(moveTarget.x, moveTarget.y);
        if (!occupied && !isObstacleAt(moveTarget.x, moveTarget.y)) {
          setMessage(`${unit.name} は ${moveTarget.x},${moveTarget.y} へ移動した`);
          const fixedPath = findUnitMovementPath(unit, moveTarget.x, moveTarget.y);
          if (!fixedPath) {
            state.animationLock = false;
            setMessage('移動可能範囲内の経路がありません');
            updateTurnInfo();
            if (!checkBattleOver()) advanceTurn();
            return;
          }
          animateUnitMove(unit, moveTarget.x, moveTarget.y, () => {
            const adjacencies = allies
              .filter((ally) => manhattan(unit, ally) === 1)
              .sort((a, b) => a.hp - b.hp || b.speed - a.speed);
            if (adjacencies.length) {
              const target = adjacencies[0];
              unit.facing = getFacingTowardCell(unit, target);
              setTimeout(() => {
                setTimeout(() => {
                  performAttack(unit, target, () => {
                    state.animationLock = false;
                    if (!checkBattleOver()) advanceTurn();
                  });
                }, 180);
              }, 160);
              return;
            }

            setMessage(`${unit.name} は位置を取り直した`);
            state.animationLock = false;
            if (!checkBattleOver()) advanceTurn();
          }, fixedPath);
          return;
        }
      }

      const attackTargets = getAttackTargets(unit);
      if (attackTargets.length) {
        const target = attackTargets.sort((a, b) => a.hp - b.hp)[0];
        setTimeout(() => {
          performAttack(unit, target, () => {
            state.animationLock = false;
            if (!checkBattleOver()) advanceTurn();
          });
        }, 180);
        return;
      }

      setMessage(`${unit.name} は待機した`);
      state.animationLock = false;
      updateTurnInfo();
      if (!checkBattleOver()) advanceTurn();
    }, 480);
  }

  function tryMoveActiveUnit(x, y) {
    const active = getActiveUnit();
    if (!active || active.team !== 'ally' || state.movementConfirmed || state.actionMode) return;
    const key = `${x},${y}`;
    if (!isInBounds(x, y)) {
      setMessage('その位置には移動できません');
      return;
    }
    if (!state.movementTiles.has(key) && key !== state.movementOrigin) {
      setMessage('移動可能範囲外です');
      return;
    }
    if (isObstacleAt(x, y)) {
      setMessage('岩には移動できません');
      return;
    }
    const occupied = getUnitAt(x, y);
    if (occupied && occupied.id !== active.id) {
      setMessage('すでにユニットがいます');
      return;
    }
    if (occupied && key !== state.movementOrigin) return;

    state.animationLock = true;
    updateTurnInfo();
    setMessage(`${active.name} の移動位置を変更中...`);
    draw();
    const [originX, originY] = state.movementOrigin.split(',').map(Number);
    const fixedMovementTiles = new Set(state.movementTiles);
    fixedMovementTiles.add(`${originX},${originY}`);
    const fixedPath = findUnitMovementPath(active, x, y, active.x, active.y, fixedMovementTiles);
    if (!fixedPath) {
      state.animationLock = false;
      setMessage('移動可能範囲内の経路がありません');
      updateTurnInfo();
      draw();
      return;
    }
    animateUnitMove(active, x, y, () => {
      selected = active.id;
      state.animationLock = false;
      setMessage('');
      updateTurnInfo();
      draw();
    }, fixedPath);
  }

  function getGridFromPointer(px, py) {
    const camera = getCameraTransform();
    const worldX = (px - camera.offsetX) / camera.scale;
    const worldY = (py - camera.offsetY) / camera.scale;
    let best = null;
    let bestDistance = Infinity;
    for (let x = 0; x < MAP_DATA.width; x += 1) {
      for (let y = 0; y < MAP_DATA.height; y += 1) {
        const points = [
          mapPoint(x, y),
          mapPoint(x + 1, y),
          mapPoint(x + 1, y + 1),
          mapPoint(x, y + 1)
        ];
        if (!isPointInPolygon(worldX, worldY, points)) continue;
        const center = unitPoint(x, y);
        const distance = Math.hypot(worldX - center.x, worldY - center.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = { x, y };
        }
      }
    }
    return best;
  }

  function isPointInPolygon(x, y, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const a = points[i];
      const b = points[j];
      const crosses = (a.y > y) !== (b.y > y)
        && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x;
      if (crosses) inside = !inside;
    }
    return inside;
  }

  function handleUnitSelection(unit) {
    if (state.animationLock || state.battleOver) return;
    if (!unit || unit.hp <= 0) return;
    selected = unit.id;

    if (state.actionMode === 'attack') {
      const active = getActiveUnit();
      if (!active || active.team !== 'ally' || unit.team !== 'enemy') {
        setMessage('向いている方向にいる敵のマスを選択してください');
        draw();
        return;
      }
      if (!isFacingTarget(active, unit)) {
        setMessage('向いている方向に隣接する敵を選択してください');
        draw();
        return;
      }

      state.movementConfirmed = true;
      state.animationLock = true;
      state.actionMode = null;
      updateTurnInfo();
      performAttack(active, unit, () => {
        state.animationLock = false;
        updateTurnInfo();
        if (!checkBattleOver()) advanceTurn();
      });
      draw();
      return;
    }

    if (state.actionMode === 'item') {
      const active = getActiveUnit();
      const item = itemDefinitionsByCode.get(state.selectedItemCode);
      if (!active || active.team !== 'ally' || !item) {
        setMessage('使用するアイテムを選択してください');
        draw();
        return;
      }
      if (item.effect.operation === 'damage_hp') {
        if (unit.team !== item.effect.target) {
          state.selectedItemTargetId = null;
          setMessage('攻撃範囲内の敵を選択してください');
          draw();
          return;
        }
        const distance = getForwardDistance(active, unit);
        if (distance === null || distance > item.effect.range) {
          state.selectedItemTargetId = null;
          setMessage('アイテムの攻撃範囲外です');
          draw();
          return;
        }
        state.selectedItemTargetId = unit.id;
        setMessage(`${unit.name}を使用対象に選択しました。「使用」で確定します`);
        draw();
        return;
      }

      if (unit.team !== item.effect.target) {
        setMessage(`${item.effect.target === 'ally' ? '味方' : '敵'}を選択してください`);
        draw();
        return;
      }
      if (item.effect.operation === 'restore_hp'
        && !getItemTargetTiles(active).has(`${unit.x},${unit.y}`)) {
        setMessage('アイテムの射程外です');
        draw();
        return;
      }
      if (item.effect.operation === 'restore_hp' && unit.hp >= unit.maxHp) {
        setMessage(`${unit.name} のHPは満タンです`);
        draw();
        return;
      }

      state.movementConfirmed = true;
      state.animationLock = true;
      state.actionMode = null;
      state.selectedItemCode = null;
      state.selectedItemTargetId = null;
      updateTurnInfo();
      if (useBattleItem(active, unit, item, () => {
        setTimeout(() => {
          state.animationLock = false;
          updateTurnInfo();
          if (!checkBattleOver()) advanceTurn();
        }, 350);
      })) {
        draw();
      } else {
        state.animationLock = false;
        state.movementConfirmed = false;
        state.actionMode = 'item';
        state.selectedItemCode = item.code;
        updateTurnInfo();
        draw();
      }
      return;
    }

    if (unit.team === 'ally' && unit.id === state.activeUnitId && !state.movementConfirmed && !state.actionMode) {
      setMessage(`${unit.name} のマスです。移動可能マスを選択するか、待機してください`);
      draw();
      return;
    }

    setMessage(`${unit.name} を確認中`);
    draw();
  }

  function pointer(e) {
    if (state.battleOver || state.animationLock) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * W / rect.width;
    const y = (e.clientY - rect.top) * H / rect.height;
    if (y >= H) return;

    const cell = getGridFromPointer(x, y);
    const active = getActiveUnit();
    if (!cell) return;

    if (state.actionMode === 'skill') {
      const skill = skillDefinitionsById.get(state.selectedSkillId);
      if (!active || !skill) return;
      const cellKey = `${cell.x},${cell.y}`;
      if (getSkillCenterTiles(active, skill).has(cellKey)) {
        state.skillCenter = { x: cell.x, y: cell.y };
        setMessage(`${skill.name}の中心点を選択しました。効果範囲を確認して「発動」を押してください`);
      } else if (!state.skillCenter) {
        setMessage('青い範囲からスキルの中心点を選択してください');
      } else {
        setMessage('選択した中心点の範囲を確認して「発動」を押してください');
      }
      updateTurnInfo();
      draw();
      return;
    }

    const cellKey = `${cell.x},${cell.y}`;
    const choosingMove = active
      && active.team === 'ally'
      && !state.movementConfirmed
      && !state.actionMode;

    const occupant = getUnitAt(cell.x, cell.y);
    if (occupant) {
      handleUnitSelection(occupant);
      return;
    }

    if (active && active.team === 'ally' && !state.movementConfirmed && !state.actionMode) {
      tryMoveActiveUnit(cell.x, cell.y);
      return;
    }

    if (state.actionMode === 'attack') setMessage('向いている方向にいる敵のマスを選択してください');
    else if (state.actionMode === 'item') {
      const item = itemDefinitionsByCode.get(state.selectedItemCode);
      setMessage(`${item?.effect.target === 'ally' ? '味方' : '敵'}を選択してください`);
    }
  }

  function battlePointerDown(e) {
    if (state.battleOver) return;
    const rect = canvas.getBoundingClientRect();
    e.preventDefault();
    if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    const baseCamera = getCameraTransform();
    state.battlePan = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      rect,
      baseCamera,
      dragged: false,
      targetOffsetX: baseCamera.offsetX,
      targetOffsetY: baseCamera.offsetY,
      currentOffsetX: baseCamera.offsetX,
      currentOffsetY: baseCamera.offsetY,
      raf: null
    };
  }

  function battlePointerMove(e) {
    const pan = state.battlePan;
    if (!pan || pan.pointerId !== e.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - pan.startX;
    const dy = e.clientY - pan.startY;
    if (!pan.dragged && Math.hypot(dx, dy) < 3) return;
    pan.dragged = true;
    const rawOffsetX = pan.baseCamera.offsetX + dx * W / pan.rect.width;
    const rawOffsetY = pan.baseCamera.offsetY + dy * H / pan.rect.height;
    const scale = pan.baseCamera.scale;
    const worldLeft = mapPoint(0, 0).x;
    const worldRight = mapPoint(MAP_DATA.width, MAP_DATA.height).x;
    const worldTop = mapPoint(0, 0).y - 180;
    const worldBottom = mapPoint(MAP_DATA.width, MAP_DATA.height).y + 180;
    const horizontalExtra = W * 2;
    const minOffsetX = W - worldRight * scale - horizontalExtra;
    const maxOffsetX = -worldLeft * scale + horizontalExtra;
    const minOffsetY = H - worldBottom * scale;
    const maxOffsetY = -worldTop * scale;
    pan.targetOffsetX = Math.max(minOffsetX, Math.min(maxOffsetX, rawOffsetX));
    pan.targetOffsetY = Math.max(minOffsetY, Math.min(maxOffsetY, rawOffsetY));
    pan.currentOffsetX = pan.targetOffsetX;
    pan.currentOffsetY = pan.targetOffsetY;
    state.camera = {
      scale: pan.baseCamera.scale,
      offsetX: pan.currentOffsetX,
      offsetY: pan.currentOffsetY
    };
    draw();
  }

  function battlePointerUp(e) {
    const pan = state.battlePan;
    if (!pan || pan.pointerId !== e.pointerId) return;
    state.battlePan = null;
    if (!pan.dragged) pointer(e);
  }

  function handleButtonClick(mode) {
    const active = getActiveUnit();
    if (!active || active.team !== 'ally' || state.battleOver || state.animationLock) return;
    if (mode === 'attack') {
      const frontTargets = getAttackTargets(active);
      if (frontTargets.length) {
        const target = frontTargets.sort((a, b) => a.hp - b.hp || b.speed - a.speed)[0];
        state.movementConfirmed = true;
        state.animationLock = true;
        state.actionMode = null;
        updateTurnInfo();
        performAttack(active, target, () => {
          state.animationLock = false;
          updateTurnInfo();
          if (!checkBattleOver()) advanceTurn();
        });
        draw();
        return;
      }
    }
    state.actionMode = state.actionMode === mode ? null : mode;
    if (state.actionMode === 'attack') {
      setMessage(`${active.name} の正面にいる敵を選択してください`);
      focusUnitInView(active);
    } else {
      setMessage(`${active.name} の行動を選択してください`);
    }
    updateTurnInfo();
    draw();
  }

  ui.attackBtn.addEventListener('click', () => handleButtonClick('attack'));
  ui.itemBtn.addEventListener('click', openItemInventory);
  ui.skillBtn.addEventListener('click', openSkillInventory);
  ui.useItemActionBtn.addEventListener('click', confirmSelectedAttackItem);
  ui.backFromItemTargetBtn.addEventListener('click', returnToItemInventory);
  ui.activateSkillBtn.addEventListener('click', confirmSelectedSkill);
  ui.backFromSkillTargetBtn.addEventListener('click', returnToSkillInventory);
  ui.closeItemInventoryBtn.addEventListener('click', closeItemInventory);
  ui.closeSkillInventoryBtn.addEventListener('click', closeSkillInventory);
  ui.itemInventoryDialog.addEventListener('click', (event) => {
    if (event.target === ui.itemInventoryDialog) closeItemInventory();
  });
  ui.skillInventoryDialog.addEventListener('click', (event) => {
    if (event.target === ui.skillInventoryDialog) closeSkillInventory();
  });
  ui.waitBtn.addEventListener('click', () => {
    const active = getActiveUnit();
    if (!active || active.team !== 'ally' || state.battleOver || state.animationLock) return;
    state.movementConfirmed = true;
    state.actionMode = null;
    setMessage(`${active.name} は待機した`);
    advanceTurn();
  });
  ui.returnFieldBtn.addEventListener('click', returnToField);
  ui.backToWorldButton.addEventListener('click', returnToWorldMap);
  ui.worldMapWrap.addEventListener('pointerdown', startJoystick);
  ui.worldMapWrap.addEventListener('pointermove', (event) => {
    if (event.pointerId === joystickPointerId) updateJoystick(event);
  });
  ui.worldMapWrap.addEventListener('pointerup', stopJoystick);
  ui.worldMapWrap.addEventListener('pointercancel', stopJoystick);
  ui.worldMapWrap.addEventListener('lostpointercapture', stopJoystick);
  ui.fieldScreen.addEventListener('pointerdown', (event) => {
    if (ui.mapEntryDialog.hidden && state.pendingEntryMapId && !ui.virtualJoystick.contains(event.target)) {
      openMapEntryDialog();
    }
  });
  ui.enterMapButton.addEventListener('click', enterSelectedMap);
  ui.cancelMapButton.addEventListener('click', closeMapEntryDialog);
  document.addEventListener('pointerdown', continueAfterLevelUp, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (battleBgm) stopBattleBgm();
    } else if (!ui.battleScreen.hidden) {
      startBattleBgm();
    }
  });
  window.addEventListener('pagehide', stopBattleBgm);
  window.addEventListener('beforeunload', stopBattleBgm);
  canvas.addEventListener('pointerdown', battlePointerDown);
  canvas.addEventListener('pointermove', battlePointerMove);
  canvas.addEventListener('pointerup', battlePointerUp);
  canvas.addEventListener('pointercancel', (e) => {
    const pan = state.battlePan;
    if (pan?.raf !== null) cancelAnimationFrame(pan.raf);
    state.battlePan = null;
  });
  const worldKeys = {
    arrowup: 'up',
    w: 'up',
    arrowdown: 'down',
    s: 'down',
    arrowleft: 'left',
    a: 'left',
    arrowright: 'right',
    d: 'right'
  };
  const worldDirectionDeltas = {
    up: [0, -6],
    down: [0, 6],
    left: [-6, 0],
    right: [6, 0]
  };
  const heldWorldDirections = new Set();
  let worldKeyboardTimer = null;
  const moveWithHeldKeys = () => {
    let dx = 0;
    let dy = 0;
    for (const direction of heldWorldDirections) {
      dx += worldDirectionDeltas[direction][0];
      dy += worldDirectionDeltas[direction][1];
    }
    if (dx && dy) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    moveWorldPlayer(dx, dy);
  };
  document.addEventListener('keydown', (event) => {
    const direction = worldKeys[event.key.toLowerCase()];
    if (!direction || ui.fieldScreen.hidden) return;
    event.preventDefault();
    if (event.repeat) return;
    heldWorldDirections.add(direction);
    moveWithHeldKeys();
    if (worldKeyboardTimer === null) {
      worldKeyboardTimer = window.setInterval(moveWithHeldKeys, 70);
    }
  });
  const stopWorldKeyboardMove = (event) => {
    const direction = worldKeys[event.key.toLowerCase()];
    if (!direction) return;
    heldWorldDirections.delete(direction);
    if (heldWorldDirections.size === 0 && worldKeyboardTimer !== null) {
      window.clearInterval(worldKeyboardTimer);
      worldKeyboardTimer = null;
    }
  };
  document.addEventListener('keyup', stopWorldKeyboardMove);
  window.addEventListener('resize', syncDisplaySize);
  window.addEventListener('blur', () => {
    heldWorldDirections.clear();
    if (worldKeyboardTimer !== null) {
      window.clearInterval(worldKeyboardTimer);
      worldKeyboardTimer = null;
    }
  });

  for (const unit of units) {
    unit.side = unit.team;
    unit.hasActed = false;
  }

  state.activeUnitId = null;
  state.focusId = null;
  selected = null;
  ui.battleScreen.hidden = true;
  ui.fieldScreen.hidden = false;
  syncDisplaySize();
  updateTurnInfo();
  draw();
  drawWorldMap();
})();