window.GAME_ITEM_DEFINITIONS = [
  {
    code: 'healing_potion',
    name: '回復薬',
    type: 'healing',
    canUseInBattle: true,
    effect: {
      operation: 'restore_hp',
      target: 'ally',
      amount: 10
    },
    description: '味方1人のHPを10回復する。',
    purchasePrice: 100,
    sellPrice: 50
  },
  {
    code: '2',
    name: '攻撃玉',
    type: 'battle_use',
    canUseInBattle: true,
    effect: {
      operation: 'damage_hp',
      target: 'enemy',
      amount: 10,
      range: 1
    },
    description: '正面の敵に10ダメージを与える',
    purchasePrice: 100,
    sellPrice: 50
  },
  {
    code: '3',
    name: '吹き矢',
    type: 'battle_use',
    canUseInBattle: true,
    effect: {
      operation: 'damage_hp',
      target: 'enemy',
      amount: 5,
      range: 3
    },
    description: '正面3マス以内の敵に5ダメージを与える',
    purchasePrice: 100,
    sellPrice: 50
  }
];
