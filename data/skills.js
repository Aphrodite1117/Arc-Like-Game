window.GAME_SKILL_DEFINITIONS = [
  {
    id: 'heal',
    name: 'ヒール',
    description: '範囲内の味方のHPを少量回復する。回復量はMGKを参照。',
    target: 'ally',
    operation: 'restore_hp',
    range: 2,
    centerRange: 3,
    spCost: 3,
    mgkMultiplier: 0.5
  },
  {
    id: 'heat_magna',
    name: 'ヒートマグナ',
    description: '範囲内の敵に火属性の魔法攻撃を行う。威力はMGKを参照。',
    target: 'enemy',
    operation: 'damage_hp',
    range: 3,
    centerRange: 3,
    spCost: 5,
    mgkMultiplier: 1
  }
];
