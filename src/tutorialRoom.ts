import { getCatalog } from './catalog';
import { rectangle, wallsOf, type Opening, type Room } from './floorplan';
import { furniture, newId, newPlan, type Plan, type Point } from './model';

export function createTutorialRoom(): Plan {
  const plan=newPlan();
  const room=(name:string,x:number,y:number,width:number,depth:number):Room=>({
    ...plan.room,id:newId(),name,vertices:rectangle(x,y,width,depth),floorMaterial:'oak',
  });
  const opening=(type:Opening['type'],wallId:string,offset:number,width:number):Opening=>({
    id:newId(),wallId,type,offset,width,height:type==='door'?2100:1250,
    sill:type==='door'?0:850,hinge:'start',swing:'left',
  });
  // 壁のIDの書式に頼らず、両端の座標から壁を探す。
  const same=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
  const wallAt=(layout:Plan,a:Point,b:Point)=>{
    const wall=wallsOf(layout).find(item=>same(item.start,a)&&same(item.end,b)||same(item.start,b)&&same(item.end,a));
    if(!wall)throw Error('見学用の部屋の壁が見つかりません。');
    return wall.id;
  };
  // 家具の正面は、回転0°で画面の下（+Y）を向く。90°で左、180°で上、270°で右を向く。
  const pieces:Array<[string,number,number,number]>=[
    // ソファは右のテレビ台に向け（270°）、テレビ台は左のソファに向ける（90°）。
    ['sofa-large',1150,3340,270],['coffee',2100,3330,90],['tv',3040,3380,90],
    ['rug',2000,3450,90],['plant',590,4890,0],['floor-light',570,2020,0],
    // ダイニングの椅子はテーブルの下側にあるので、上のテーブルに向ける（180°）。
    ['dining',3260,1160,0],['chair',2690,1850,180],['chair',3790,1850,180],
    ['work-console',2250,390,0],['cabinet',1190,390,0],['fridge',390,390,0],
    // ドレッサーは下の壁に背を付けて、部屋の内側に向ける（180°）。
    // 寝室：ダブルベッドは右の壁に頭を付けて左に向け（90°）、ドアが開く範囲（下側）を空ける。
    // ナイトテーブルは枕元、ドレッサーは下の壁に背を付けて部屋の内側に向ける（180°）。
    ['double-bed',6615,720,90],['nightstand',7400,1650,90],['dresser',6780,2510,180],
    // 個室：ベッドは右の壁に頭を付けて上側に置き（90°）、デスクは下の壁に背を付けて上に向ける（180°）。
    // 椅子はデスクの上側から下のデスクに向ける（0°）。どれもドアが開く範囲には置かない。
    ['single-bed',6615,3245,90],['desk',6900,5190,180],['chair',6900,4590,0],
  ];
  const layout:Plan={
    ...plan,
    name:'見学用の部屋',
    room:room('リビング・ダイニングキッチン',0,0,5100,5500),
    rooms:[
      room('寝室',5100,0,2500,2750),
      room('個室',5100,2750,2500,2750),
    ],
    items:pieces.map(([id,x,y,rotation])=>({...furniture(getCatalog(id)!,{x,y}),rotation})),
  };
  const wall=(x1:number,y1:number,x2:number,y2:number)=>wallAt(layout,{x:x1,y:y1},{x:x2,y:y2});
  return {
    ...layout,
    openings:[
      opening('door',wall(5100,0,5100,2750),1500,1150),
      opening('door',wall(5100,2750,5100,5500),1025,1150),
      opening('window',wall(0,0,0,5500),900,1150),
      opening('window',wall(0,5500,5100,5500),1500,2050),
      opening('window',wall(5100,0,7600,0),600,1500),
      opening('window',wall(7600,2750,7600,5500),750,1450),
    ],
  };
}
