window.GAME_SKILL_COMMON = (() => {
  function parseImport(text) {
    let definitions;
    try {
      definitions = JSON.parse(String(text).replace(/^\uFEFF/, '').trim());
    } catch (error) {
      throw new Error(`スキルインポートを解析できません: ${error.message}`);
    }
    if (!Array.isArray(definitions)) {
      throw new Error('スキルインポートは配列である必要があります');
    }
    validate(definitions);
    return definitions;
  }

  function validate(definitions) {
    const ids = new Set();
    for (const skill of definitions) {
      if (
        !skill
        || typeof skill.id !== 'string'
        || !skill.id
        || typeof skill.name !== 'string'
        || !skill.name
        || typeof skill.description !== 'string'
        || !['ally', 'enemy'].includes(skill.target)
        || !['restore_hp', 'damage_hp'].includes(skill.operation)
        || !Number.isInteger(skill.range)
        || skill.range < 1
        || !Number.isInteger(skill.centerRange)
        || skill.centerRange < 0
        || !Number.isInteger(skill.spCost)
        || skill.spCost < 1
        || !Number.isFinite(skill.mgkMultiplier)
        || skill.mgkMultiplier <= 0
        || typeof skill.effectId !== 'string'
        || skill.effectId.length === 0
      ) {
        throw new Error(`スキル定義が不正です: ${skill?.id || '(idなし)'}`);
      }
      if (ids.has(skill.id)) {
        throw new Error(`スキルIDが重複しています: ${skill.id}`);
      }
      ids.add(skill.id);
    }

    for (const requiredSkillId of ['heal', 'heat_magna']) {
      if (!ids.has(requiredSkillId)) {
        throw new Error(`必要なスキル定義がありません: ${requiredSkillId}`);
      }
    }
  }

  function buildMap(definitions) {
    return new Map(definitions.map((skill) => [skill.id, skill]));
  }

  function calculateAmount(user, skill, target) {
    const power = Math.max(1, Math.floor(user.mgk * skill.mgkMultiplier));
    return skill.operation === 'restore_hp'
      ? Math.min(power, target.maxHp - target.hp)
      : Math.min(power, target.hp);
  }

  return { parseImport, validate, buildMap, calculateAmount };
})();
