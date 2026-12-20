export const categories = ['リビング','寝室','ダイニング','書斎','収納','家電','インテリア'] as const;
export type Category = typeof categories[number];
export type Shape = 'sofa'|'table'|'chair'|'bed'|'tv'|'shelf'|'desk'|'cabinet'|'round'|'screen'|'appliance'|'washer'|'plant'|'rug'|'lamp'|'bin'|'ottoman';
export type Catalog = {id:string;name:string; category:Category;width:number;depth:number;height:number;color:string;shape:Shape;keywords:string};
export const catalog: readonly Catalog[] = [
  {id:'sofa',name:'2人掛けソファ',category:'リビング',width:1600,depth:800,height:800,color:'#98a895',shape:'sofa',keywords:'ソファ'},
  {id:'sofa-large',name:'3人掛けソファ',category:'リビング',width:2000,depth:850,height:850,color:'#b4aa96',shape:'sofa',keywords:'ソファ'},
  {id:'coffee',name:'ローテーブル',category:'リビング',width:1000,depth:500,height:400,color:'#c8a782',shape:'table',keywords:'テーブル'},
  {id:'dining',name:'ダイニングテーブル',category:'ダイニング',width:1400,depth:800,height:720,color:'#bda285',shape:'table',keywords:'食卓'},
  {id:'chair',name:'椅子',category:'ダイニング',width:450,depth:500,height:850,color:'#c5aa90',shape:'chair',keywords:'いす チェア'},
  {id:'single-bed',name:'シングルベッド',category:'寝室',width:970,depth:1950,height:450,color:'#dcd4c4',shape:'bed',keywords:'ベッド'},
  {id:'double-bed',name:'ダブルベッド',category:'寝室',width:1400,depth:1950,height:450,color:'#dcd4c4',shape:'bed',keywords:'ベッド'},
  {id:'tv',name:'テレビ台',category:'リビング',width:1500,depth:400,height:450,color:'#8e7c68',shape:'tv',keywords:'テレビボード'},
  {id:'shelf',name:'収納棚',category:'収納',width:900,depth:400,height:1800,color:'#c9ae8c',shape:'shelf',keywords:'ラック'},
  {id:'desk',name:'デスク',category:'書斎',width:1200,depth:600,height:720,color:'#ad9b86',shape:'desk',keywords:'机'},
  {id:'armchair',name:'1人掛けソファ',category:'リビング',width:800,depth:850,height:850,color:'#b2baaa',shape:'sofa',keywords:'アームチェア'},
  {id:'side-table',name:'サイドテーブル',category:'リビング',width:450,depth:450,height:500,color:'#bd9f76',shape:'table',keywords:'テーブル'},
  {id:'semi-bed',name:'セミダブルベッド',category:'寝室',width:1200,depth:1950,height:450,color:'#d5ccb7',shape:'bed',keywords:'ベッド'},
  {id:'queen-bed',name:'クイーンベッド',category:'寝室',width:1600,depth:1950,height:480,color:'#d5ccb7',shape:'bed',keywords:'ベッド'},
  {id:'nightstand',name:'ナイトテーブル',category:'寝室',width:430,depth:380,height:510,color:'#b4a084',shape:'cabinet',keywords:'ベッドサイド'},
  {id:'dresser',name:'ドレッサー',category:'寝室',width:850,depth:440,height:1200,color:'#ccc0ac',shape:'desk',keywords:'化粧台'},
  {id:'round-table',name:'丸型テーブル',category:'ダイニング',width:950,depth:950,height:720,color:'#c5a97f',shape:'round',keywords:'食卓 円形'},
  {id:'bench',name:'ベンチ',category:'ダイニング',width:1050,depth:400,height:440,color:'#ac976f',shape:'table',keywords:'長椅子'},
  {id:'dish-cupboard',name:'食器棚',category:'ダイニング',width:920,depth:450,height:1750,color:'#c6ba9f',shape:'cabinet',keywords:'収納'},
  {id:'office-chair',name:'オフィスチェア',category:'書斎',width:620,depth:650,height:1020,color:'#788681',shape:'chair',keywords:'いす 椅子'},
  {id:'bookcase',name:'本棚',category:'書斎',width:850,depth:320,height:1700,color:'#ae8765',shape:'shelf',keywords:'書棚'},
  {id:'monitor',name:'モニター',category:'書斎',width:570,depth:220,height:440,color:'#75827d',shape:'screen',keywords:'ディスプレイ'},
  {id:'chest',name:'タンス',category:'収納',width:950,depth:460,height:900,color:'#ad8e72',shape:'cabinet',keywords:'チェスト'},
  {id:'closet',name:'クローゼット',category:'収納',width:1200,depth:590,height:2000,color:'#b4a189',shape:'cabinet',keywords:'衣類収納'},
  {id:'cabinet',name:'キャビネット',category:'収納',width:850,depth:390,height:920,color:'#9eaf97',shape:'cabinet',keywords:'戸棚'},
  {id:'shoe-box',name:'シューズボックス',category:'収納',width:750,depth:360,height:1050,color:'#a89883',shape:'cabinet',keywords:'靴箱'},
  {id:'fridge',name:'冷蔵庫',category:'家電',width:620,depth:680,height:1760,color:'#c6cbc1',shape:'appliance',keywords:'れいぞうこ'},
  {id:'washer',name:'洗濯機',category:'家電',width:600,depth:640,height:1000,color:'#d5d8cf',shape:'washer',keywords:'せんたくき'},
  {id:'screen',name:'テレビ',category:'家電',width:1080,depth:300,height:690,color:'#77827b',shape:'screen',keywords:'TV'},
  {id:'microwave',name:'電子レンジ',category:'家電',width:490,depth:380,height:305,color:'#9da6a0',shape:'appliance',keywords:'レンジ'},
  {id:'plant',name:'観葉植物',category:'インテリア',width:430,depth:430,height:1050,color:'#7a956e',shape:'plant',keywords:'植木 鉢植え'},
  {id:'rug',name:'ラグ',category:'インテリア',width:1600,depth:2100,height:15,color:'#c0a995',shape:'rug',keywords:'カーペット 敷物'},
  {id:'floor-light',name:'フロアライト',category:'インテリア',width:380,depth:380,height:1450,color:'#d2be92',shape:'lamp',keywords:'照明 ランプ'},
  {id:'bin',name:'ゴミ箱',category:'インテリア',width:310,depth:310,height:500,color:'#9da89a',shape:'bin',keywords:'ごみ箱'},
  {id:'ottoman',name:'オットマン',category:'リビング',width:590,depth:530,height:440,color:'#a3afa0',shape:'ottoman',keywords:'足置き スツール'},
  {id:'work-console',name:'コンソールテーブル',category:'リビング',width:1050,depth:355,height:790,color:'#bd9b77',shape:'desk',keywords:'飾り台'},
];
export const getCatalog = (id:string) => catalog.find(entry=>entry.id===id);
export const materials = {
  standard:{label:'標準',roughness:.82,metalness:0},
  wood:{label:'木材',roughness:.62,metalness:0},
  fabric:{label:'布',roughness:1,metalness:0},
  leather:{label:'革調',roughness:.43,metalness:0},
  metal:{label:'金属',roughness:.37,metalness:.62},
} as const;
export type MaterialId = keyof typeof materials;
