window.GAME_ITEM_COMMON = (() => {
  const types = new Set([
    'healing',
    'battle_use',
    'weapon',
    'head_armor',
    'body_armor',
    'accessory'
  ]);

  function parseImport(text) {
    let definitions;
    try {
      definitions = JSON.parse(String(text)
        .replace(/^\uFEFF/, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .trim());
    } catch (error) {
      throw new Error(`アイテムインポートを解析できません: ${error.message}`);
    }
    if (!Array.isArray(definitions)) {
      throw new Error('アイテムインポートは配列である必要があります');
    }
    validate(definitions);
    return definitions;
  }

  function validate(definitions) {
    const codes = new Set();
    for (const item of definitions) {
      const effect = item?.effect;
      const validEffect = effect
        && typeof effect === 'object'
        && !Array.isArray(effect)
        && typeof effect.operation === 'string'
        && effect.operation.length > 0;
      const validEffectValues = effect?.operation === 'restore_hp'
        ? effect.target === 'ally'
          && Number.isFinite(effect.amount)
          && effect.amount > 0
          && (!effect.range || (Number.isInteger(effect.range) && effect.range > 0))
        : effect?.operation === 'damage_hp'
          ? effect.target === 'enemy'
            && Number.isFinite(effect.amount)
            && effect.amount > 0
            && Number.isInteger(effect.range)
            && effect.range > 0
            && typeof effect.damageEffectId === 'string'
            && effect.damageEffectId.length > 0
          : true;

      if (
        !item
        || typeof item.code !== 'string'
        || item.code.length === 0
        || typeof item.name !== 'string'
        || item.name.length === 0
        || !types.has(item.type)
        || typeof item.canUseInBattle !== 'boolean'
        || !validEffect
        || !validEffectValues
        || typeof item.description !== 'string'
        || !Number.isInteger(item.purchasePrice)
        || item.purchasePrice < 0
        || !Number.isInteger(item.sellPrice)
        || item.sellPrice < 0
      ) {
        throw new Error(`アイテム定義が不正です: ${item?.code || '(codeなし)'}`);
      }
      if (codes.has(item.code)) {
        throw new Error(`アイテムコードが重複しています: ${item.code}`);
      }
      codes.add(item.code);
    }
  }

  function buildMap(definitions) {
    return new Map(definitions.map((item) => [item.code, item]));
  }

  function getEffectAmount(item) {
    return item?.effect && Number.isFinite(item.effect.amount) ? item.effect.amount : 0;
  }

  return { types, parseImport, validate, buildMap, getEffectAmount };
})();
