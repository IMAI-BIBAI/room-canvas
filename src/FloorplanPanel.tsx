import { useEffect, useRef, useState, type FormEvent } from 'react';
import { newId, type Plan, type Point } from './model';
import { bounds, carryOpenings, floorArea, missingOpenings, polygonArea, rectangle, roomOverlap, roomsOf, templates, validOpening, validPolygon, validWall, wallLength, wallsOf, type Opening, type Room, type Wall } from './floorplan';

const line=(p:Point)=>p.x+', '+p.y;
const formatted=(value:number)=>value.toLocaleString('ja-JP',{maximumFractionDigits:2});
const formNumbers=(form:FormData, keys:string[])=>Object.fromEntries(keys.map(key=>[key,Number(form.get(key))]));

type Side='right'|'left'|'top'|'bottom';
const sides:Side[]=['top','left','right','bottom'];
const sideNames:Record<Side,string>={right:'右',left:'左',top:'上',bottom:'下'};

// 対象の部屋の指定した側に、壁を共有して新しい部屋を置く。ほかの部屋と重なるときは、その向きにずらして空いた場所を探す。
export function placeRoom(shape:'rectangle'|'l',side:Side,target:{minX:number;minY:number;maxX:number;maxY:number},others:Point[][]):Point[]|null{
  const [w,h]=shape==='rectangle'?[3600,3000]:[4200,3200];
  const make=(x:number,y:number)=>shape==='rectangle'?rectangle(x,y,w,h):
    [{x,y},{x:x+w,y},{x:x+w,y:y+1600},{x:x+2300,y:y+1600},{x:x+2300,y:y+h},{x,y:y+h}];
  let x=side==='right'?target.maxX:side==='left'?target.minX-w:target.minX;
  let y=side==='bottom'?target.maxY:side==='top'?target.minY-h:target.minY;
  for(let i=0;i<=others.length;i++){
    const points=make(x,y);
    if(points.some(p=>Math.abs(p.x)>100000||Math.abs(p.y)>100000))return null;
    const hit=others.find(vertices=>roomOverlap(points,vertices));
    if(!hit)return points;
    const box=bounds(hit);
    if(side==='right')x=box.maxX; else if(side==='left')x=box.minX-w;
    else if(side==='bottom')y=box.maxY; else y=box.minY-h;
  }
  return null;
}

export function FloorplanPanel({plan,room,selectRoom,commit,wallId,setWallId,guideWindow=false,onWindowAdded,onGuideStage}:{plan:Plan;room:Room;selectRoom:(id:string)=>void;commit:(plan:Plan)=>void;wallId:string;setWallId:(id:string)=>void;guideWindow?:boolean;onWindowAdded?:()=>void;onGuideStage?:(stage:number)=>void}){
  const guideOpening=useRef<HTMLDetailsElement>(null);
  const [openingDetails,setOpeningDetails]=useState(false);
  // 新しい部屋を、対象の部屋のどちら側に付けるか。
  const [side,setSide]=useState<Side>('right');
  const [openingId,setOpeningId]=useState('');
  const [kind,setKind]=useState<'door'|'window'>('door');
  const [template,setTemplate]=useState<keyof typeof templates>('1LDK');
  const [message,setMessage]=useState('');
  const rooms=roomsOf(plan);
  const walls=wallsOf(plan);
  const wall=walls.find(item=>item.id===wallId);
  const openings=(plan.openings??[]).filter(item=>item.wallId===wall?.id);
  const opening=openings.find(item=>item.id===openingId);
  const roomData=bounds(room.vertices);
  // チュートリアルの「窓を付ける」で、いまどの段階か（0:壁を選ぶ 1:欄を開く 2:種類を窓にする 3:追加を押す）。
  const guideStage=!wall?0:!openingDetails?1:kind!=='window'?2:3;
  useEffect(()=>{if(guideWindow)onGuideStage?.(guideStage);},[guideWindow,guideStage,onGuideStage]);
  useEffect(()=>{
    if(guideWindow&&wall&&openingDetails){
      guideOpening.current?.querySelector('[data-guide-target]')?.scrollIntoView({block:'center',inline:'nearest'});
    }
  },[guideWindow,wall?.id,openingDetails,kind]);

  function save(changed:Plan,messageText='変更を反映しました。'){
    const next=carryOpenings(plan,changed);
    const invalid=missingOpenings(next);
    if(invalid.length&&!window.confirm('この変更で配置できなくなる窓・ドアを'+invalid.length+'件削除しますか？'))return false;
    const ids=new Set(invalid.map(item=>item.id));
    commit(ids.size?{...next,openings:next.openings?.filter(item=>!ids.has(item.id))}:next);
    setMessage(messageText);
    return true;
  }

  function saveRoom(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const text=String(form.get('vertices')).trim();
    const points=text.split(/\r?\n/).map(row=>{
      const match=row.trim().match(/^(-?\d+)\s*[,，]\s*(-?\d+)$/);
      return {x:match?Number(match[1]):NaN,y:match?Number(match[2]):NaN};
    });
    if(!validPolygon(points)){setMessage('頂点を順番に入力してください。自己交差、重複、または無効な面積があります。');return;}
    if(rooms.some(other=>other.id!==room.id&&roomOverlap(points,other.vertices))){
      setMessage('ほかの部屋と床面が重なります。壁を共有する位置には配置できます。');return;
    }
    const name=String(form.get('name')).trim();
    if(!name){setMessage('部屋名を入力してください。');return;}
    const next={...room,name,vertices:points,wallThickness:Number(form.get('thickness'))};
    save({...plan,room:plan.room.id===next.id?next:plan.room,rooms:plan.rooms?.map(value=>value.id===next.id?next:value)});
  }

  function addRoom(shape:'rectangle'|'l'){
    if(rooms.length>=20){setMessage('部屋は20室まで追加できます。');return;}
    const points=placeRoom(shape,side,roomData,rooms.map(other=>other.vertices));
    if(!points){setMessage('この向きには部屋を追加できる場所がありません。別の向きを選んでください。');return;}
    const added:Room={id:newId(),name:'部屋 '+(rooms.length+1),vertices:points,ceilingHeight:2400,wallThickness:100};
    if(save({...plan,rooms:[...(plan.rooms??[]),added]},sideNames[side]+'に部屋を追加しました。'))selectRoom(added.id);
  }

  function useTemplate(){
    if(!window.confirm('現在の部屋・壁・窓・ドア・家具をテンプレートに置き換えますか？ Undoで戻せます。'))return;
    const [first,...other]=templates[template].map(([name,x,y,w,d])=>({
      id:newId(),name:String(name),vertices:rectangle(Number(x),Number(y),Number(w),Number(d)),ceilingHeight:2400,wallThickness:100
    }));
    if(save({...plan,room:first,rooms:other,walls:[],openings:[],items:[]},template+' のテンプレートを適用しました。')){
      selectRoom(first.id);setWallId('');setOpeningId('');
    }
  }

  function addOrEditWall(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const {x1,y1,x2,y2,thickness,height}=formNumbers(form,['x1','y1','x2','y2','thickness','height']);
    const candidate:Wall={id:wall?.partition?wall.id:newId(),partition:true,start:{x:x1,y:y1},end:{x:x2,y:y2},thickness,height};
    if(!validWall(candidate)){setMessage('壁の長さは100mm以上にしてください。');return;}
    const next=[...(plan.walls??[]).filter(item=>item.id!==candidate.id),candidate];
    if(save({...plan,walls:next})){setWallId(candidate.id);setOpeningId('');}
  }

  function saveOpening(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!wall)return;
    const form=new FormData(event.currentTarget);
    const {offset,width,height,sill}=formNumbers(form,['offset','width','height','sill']);
    const candidate:Opening={id:opening?.id??newId(),wallId:wall.id,type:kind,offset,width,height,sill:kind==='window'?sill:0,
      hinge:form.get('hinge')==='end'?'end':'start',swing:form.get('swing')==='right'?'right':'left'};
    if(!validOpening(candidate,wall,plan.openings??[])){
      setMessage('窓・ドアは壁の長さと高さに収め、ほかの開口部と重ならないようにしてください。');return;
    }
    const exists=plan.openings?.some(item=>item.id===candidate.id);
    const list=exists?plan.openings!.map(item=>item.id===candidate.id?candidate:item):[...(plan.openings??[]),candidate];
    if(save({...plan,openings:list})){
      setOpeningId(candidate.id);
      if(!exists&&kind==='window') onWindowAdded?.();
    }
  }

  const origin=wall?.partition?wall.start:{x:roomData.minX+300,y:roomData.minY+300};
  const end=wall?.partition?wall.end:{x:origin.x+Math.min(1200,roomData.width-200),y:origin.y};
  const roomKey=room.id+':'+room.name+':'+room.wallThickness+':'+room.vertices.map(line).join(';');
  return <div className="floorplan-panel">
    <section>
      <h3>部屋・間取り</h3>
      <label className="inspector-select">対象の部屋<select value={room.id} onChange={event=>{selectRoom(event.target.value);setMessage('');}}>
        {rooms.map((item,index)=><option key={item.id} value={item.id}>{item.name??'部屋 '+(index+1)}</option>)}
      </select></label>
      <p className="floor-info">{rooms.length}室 · 合計 {formatted(floorArea(plan))} ㎡</p>
      <div className="side-choice" role="group" aria-label="部屋を追加する位置">
        <span>追加する位置（{room.name??'対象の部屋'}の）</span>
        <div>{sides.map(value=><button key={value} type="button" aria-pressed={side===value} onClick={()=>setSide(value)}>{sideNames[value]}</button>)}</div>
      </div>
      <div className="item-actions"><button className="soft" onClick={()=>addRoom('rectangle')}>長方形を追加</button>
        <button className="soft" onClick={()=>addRoom('l')}>L字型を追加</button></div>
      <details><summary>部屋名・頂点・壁厚を編集</summary>
        <form key={roomKey} onSubmit={saveRoom} className="floor-form">
          <label>部屋名<input name="name" defaultValue={room.name??'部屋 '+(rooms.indexOf(room)+1)} required maxLength={40}/></label>
          <label>頂点の座標（mm）<textarea name="vertices" rows={Math.min(7,room.vertices.length+1)} required defaultValue={room.vertices.map(line).join('\n')}/></label>
          <p className="helper">1行に「X, Y」を入力します。外周に沿って並べ、最初の頂点は繰り返しません。</p>
          <label>外周の壁厚（mm）<input name="thickness" type="number" min={30} max={800} required defaultValue={room.wallThickness}/></label>
          <button className="soft">部屋の変更を反映</button>
        </form>
      </details>
      {rooms.length>1&&<button className="link-button danger" onClick={()=>{
        if(!window.confirm('選択した部屋を削除しますか？ 家具は現在の位置に残ります。'))return;
        const rest=rooms.filter(item=>item.id!==room.id);
        if(save({...plan,room:rest[0],rooms:rest.slice(1)},'部屋を削除しました。'))selectRoom(rest[0].id);
      }}>部屋を削除</button>}
      <details><summary>間取りテンプレート</summary>
        <div className="floor-form"><select aria-label="テンプレート" value={template} onChange={event=>setTemplate(event.target.value as keyof typeof templates)}>
          {Object.keys(templates).map(name=><option key={name}>{name}</option>)}
        </select><button className="soft" onClick={useTemplate}>適用</button></div>
      </details>
    </section>
    <section>
      <h3>壁・窓・ドア</h3>
      <label className="inspector-select" data-guide-target={guideWindow&&!wall||undefined}>対象の壁<select value={wall?.id??''} onChange={event=>{setWallId(event.target.value);setOpeningId('');}}>
        <option value="">壁を選択</option>{walls.map((item,index)=><option key={item.id} value={item.id}>
          {item.partition?'間仕切り':'部屋の壁'} {index+1} · {Math.round(wallLength(item))} mm
        </option>)}
      </select></label>
      {wall&&<p className="floor-info">({line(wall.start)}) → ({line(wall.end)})</p>}
      <details><summary>{wall?.partition?'間仕切りの移動・編集':'間仕切りを追加'}</summary>
        <form key={wall?.id??'new'} className="floor-form" onSubmit={addOrEditWall}>
          <div className="fields">
            {([['x1','始点 X',origin.x],['y1','始点 Y',origin.y],['x2','終点 X',end.x],['y2','終点 Y',end.y],['thickness','厚さ',wall?.partition?wall.thickness:100],['height','高さ',wall?.partition?wall.height:room.ceilingHeight]] as const).map(([key,label,value])=>
              <label key={key}>{label}（mm）<input type="number" name={key} required min={key==='thickness'?30:key==='height'?500:-100000} max={key==='thickness'?800:key==='height'?20000:100000} defaultValue={value}/></label>)}
          </div><button className="soft">{wall?.partition?'変更を反映':'間仕切りを追加'}</button>
        </form>
        {wall?.partition&&<button className="link-button danger" onClick={()=>{
          if(!window.confirm('この間仕切りを削除しますか？'))return;
          if(save({...plan,walls:(plan.walls??[]).filter(item=>item.id!==wall.id)}))setWallId('');
        }}>間仕切りを削除</button>}
      </details>
      {wall&&<details ref={guideOpening} onToggle={event=>setOpeningDetails(event.currentTarget.open)}><summary data-guide-target={guideWindow&&!openingDetails||undefined}>窓・ドアを追加・編集</summary>
        <label className="inspector-select">開口部<select value={opening?.id??''} onChange={event=>{
          const chosen=openings.find(item=>item.id===event.target.value);setOpeningId(chosen?.id??'');if(chosen)setKind(chosen.type);
        }}><option value="">新規作成</option>{openings.map(item=><option value={item.id} key={item.id}>{item.type==='door'?'ドア':'窓'} · {item.offset} mm</option>)}</select></label>
        <form key={wall.id+':'+(opening?.id??'new')+':'+kind} className="floor-form" onSubmit={saveOpening}>
          <label data-guide-target={guideWindow&&openingDetails&&kind!=='window'||undefined}>種類<select value={kind} onChange={event=>setKind(event.target.value as 'door'|'window')}><option value="door">ドア</option><option value="window">窓</option></select></label>
          <div className="fields">
            <label>始点から（mm）<input name="offset" type="number" min={0} required defaultValue={opening?.offset??100}/></label>
            <label>幅（mm）<input name="width" type="number" min={100} required defaultValue={opening?.width??800}/></label>
            <label>高さ（mm）<input name="height" type="number" min={100} required defaultValue={opening?.height??(kind==='door'?2000:1000)}/></label>
            {kind==='window'?<label>床から（mm）<input name="sill" type="number" min={0} required defaultValue={opening?.sill??850}/></label>:
              <><label>蝶番<select name="hinge" defaultValue={opening?.hinge??'start'}><option value="start">始点側</option><option value="end">終点側</option></select></label>
              <label>開閉方向<select name="swing" defaultValue={opening?.swing??'left'}><option value="left">左側へ開く</option><option value="right">右側へ開く</option></select></label></>}
          </div><button className="soft" data-guide-target={guideWindow&&openingDetails&&kind==='window'||undefined}>{opening?'変更を反映':'開口部を追加'}</button>
        </form>
        {opening&&<button className="link-button danger" onClick={()=>{
          if(!window.confirm('この窓・ドアを削除しますか？'))return;
          save({...plan,openings:(plan.openings??[]).filter(item=>item.id!==opening.id)});setOpeningId('');
        }}>開口部を削除</button>}
      </details>}
    </section>
    <p className="floor-info" role="status">{message || '選択した部屋 '+formatted(polygonArea(room.vertices)/1e6)+' ㎡'}</p>
  </div>;
}
