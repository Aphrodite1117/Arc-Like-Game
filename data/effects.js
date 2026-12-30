window.GAME_EFFECT_COMMON = (() => {
  function parseIndex(text) {
    let entries;
    try {
      entries = JSON.parse(String(text)
        .replace(/^\uFEFF/, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .trim());
    } catch (error) {
      throw new Error(`エフェクトインデックスを解析できません: ${error.message}`);
    }
    if (!Array.isArray(entries)) {
      throw new Error('エフェクトインデックスは配列である必要があります');
    }

    const ids = new Set();
    for (const entry of entries) {
      if (!entry || typeof entry.id !== 'string' || !entry.id
        || typeof entry.file !== 'string' || !entry.file
        || !/^[-a-zA-Z0-9_]+\.json$/.test(entry.file)) {
        throw new Error(`エフェクトインデックスが不正です: ${entry?.id || '(idなし)'}`);
      }
      if (ids.has(entry.id)) {
        throw new Error(`エフェクトIDが重複しています: ${entry.id}`);
      }
      ids.add(entry.id);
    }
    return entries;
  }

  function parseDefinition(text, expectedId) {
    let definition;
    try {
      definition = JSON.parse(String(text).replace(/^\uFEFF/, '').trim());
    } catch (error) {
      throw new Error(`エフェクト定義を解析できません: ${error.message}`);
    }
    if (!definition || definition.id !== expectedId
      || !['slash', 'projectile', 'ring', 'heal'].includes(definition.type)
      || typeof definition.attackColor !== 'string'
      || typeof definition.impactColor !== 'string'
      || typeof definition.textColor !== 'string'
      || !Number.isFinite(definition.attackDuration)
      || definition.attackDuration < 100
      || !Number.isFinite(definition.impactDuration)
      || definition.impactDuration < 100) {
      throw new Error(`エフェクト定義が不正です: ${expectedId}`);
    }
    return definition;
  }

  return { parseIndex, parseDefinition };
})();
