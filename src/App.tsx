import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Armchair, BedDouble, CircleAlert, CircleHelp, Info, Pencil, Lock, Unlock, Box, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Database, Grid3X3, Hand, Layers3, Magnet, Maximize, Minus, MousePointer2, Moon, Sun, Plus, Redo2, Ruler, Save, Square, Table2, Trash2, Tv, Undo2 } from 'lucide-react';
import { catalog, clampCoordinate, furniture, gridInterval, itemLimit, newId, newPlan, rotation, snapPoint, type Catalog, type Item, type Plan, type Point } from './model';
import { usePlan } from './store';
import { EditorCanvas } from './EditorCanvas';
import { categories, getCatalog, materials, type MaterialId } from './catalog';
import { detectOverlaps, footprint, furnitureGap, overlaps as intersect } from './geometry';
import { FloorplanPanel } from './FloorplanPanel';
import { bounds, carryOpenings, floorArea, wallLength, missingOpenings, pointInside, polygonArea, planBounds, roomOverlap, roomsOf, validPolygon, wallFootprint, wallIntervals, wallsOf, type Room } from './floorplan';
import { floorSurfaces, wallSurfaces, type FloorSurface, type WallSurface } from './surfaces';
import { ProjectHome } from './ProjectHome';
import { ExportDialog } from './ExportDialog';
import { importPlan } from './output';
import { applyTheme, furnitureColor, readTheme, themes } from './theme';
import { createTutorialRoom } from './tutorialRoom';
const Viewer3D = lazy(() => import('./Viewer3D'));
import type { ViewerGuide } from './Viewer3D';
import type { WalkProgress } from './WalkControls';

// 「次からは確認しない」を選んだときだけ保存する。保存がなければ、サイトを開くたびに確認する。
const tutorialAskOffKey = 'room-canvas-tutorial-ask-off';

// チュートリアルの手順。title は手順名、steps はその手順ですることを順に並べたもの。
const guideSteps = {
  create: {title:'間取りを作る',steps:['「新規作成」を押して、空の部屋を作ります。']},
  resize: {title:'部屋の広さを変える',steps:['設定パネルの「部屋の内寸」の「幅」に 4800 と入力します。','Enter キーを押すか、入力欄の外をタップして確定します。']},
  window: {title:'窓を付ける',steps:['設定パネルの「対象の壁」で、窓を付ける壁を選びます。図面で赤く光っている壁を押しても選べます。','「窓・ドアを追加・編集」を押して開きます。','「種類」を「窓」にします。','「開口部を追加」を押します。']},
  add: {title:'家具を置く',steps:['家具ライブラリで、矢印の付いた家具を順に押します。','ソファ → ローテーブル → 収納棚 → 椅子 の4点を置きます。','置いた家具は、図面の上でドラッグして動かせます。']},
  rotate: {title:'家具の向きを変える',steps:['最後に置いた椅子は、テーブルに背を向けています。','設定パネルの「回転角度」に 180 と入力し、Enter キーを押します。','椅子がテーブルの方を向きます。']},
  view: {title:'3Dで確かめる',steps:['上の「3D」を押して、置いた家具を立体で見ます。']},
  walk: {title:'室内を歩く（人の目線）',steps:['右下の「室内を歩く」を押します。','W キー（または ↑ キー）を押して前に進みます。スマートフォンでは、左下の丸い操作盤を指で上に動かします。','画面をドラッグ（スマートフォンではスワイプ）して、周りを見回します。']},
  back: {title:'元の画面に戻る',steps:['右下の「俯瞰に戻る」を押して、部屋全体の表示に戻ります。','上の「2D」を押して、編集の画面に戻ります。']},
  done: {title:'完了',steps:['おつかれさまでした。これでチュートリアルは終わりです。','「作った部屋を歩く」で、いま作った部屋をもう一度人の目線で歩けます。家具付きの「見学用の部屋」も歩いてみられます。']},
} as const;
type GuideStep = keyof typeof guideSteps;
const guideOrder: GuideStep[] = ['create','resize','window','add','rotate','view','walk','back'];
// 家具を置く手順で、矢印を付ける家具の順番。
const guideFurniture = ['sofa','coffee','shelf','chair'] as const;

const icons = {sofa:Armchair,table:Table2,chair:Armchair,bed:BedDouble,tv:Tv,shelf:Box,desk:Table2};
const fmt=(value:number)=>value.toLocaleString('ja-JP');
const zero={x:0,y:0};

function Numeric({label,value,min,max,onCommit,step=1,unit='mm',disabled=false,guideTarget=false}:{label:string;value:number;min:number;max:number;onCommit:(v:number)=>void;step?:number|string;unit?:string;disabled?:boolean;guideTarget?:boolean}) {
  const [draft,setDraft]=useState(String(value));
  // 反映された値が変わったときだけでなく、変更が受け付けられなかったときも表示を実際の値に戻す。
  useLayoutEffect(()=>setDraft(String(value)),[value]);
  return <label className="number-label" data-guide-target={guideTarget||undefined}>{label}<span className="number-shell"><input disabled={disabled} type="number" min={min} max={max} step={step} value={draft}
    onChange={event=>setDraft(event.target.value)}
    onBlur={event=>{
      const input=event.currentTarget;
      if (!input.value || !input.validity.valid) {setDraft(String(value));return;}
      const next=input.valueAsNumber;
      if(next!==value) onCommit(next);
      // 反映されれば、新しい value で上の処理が表示を更新する。
      setDraft(String(value));
    }}
    onKeyDown={event=>{if(event.key==='Enter') event.currentTarget.blur();if(event.key==='Escape') setDraft(String(value));}}/><span>{unit}</span></span></label>;
}

function Tool({label,children,onClick,active=false,disabled=false,guideTarget=false}:{label:string;children:ReactNode;onClick:()=>void;active?:boolean;disabled?:boolean;guideTarget?:boolean}) {
  return <button data-guide-target={guideTarget||undefined} className={'tool'+(active?' active':'')} title={label} aria-label={label} onClick={onClick} disabled={disabled}>{children}</button>;
}

export function App() {
  const [themeName,setTheme]=useState(readTheme);
  const theme=themes[themeName];
  useLayoutEffect(()=>applyTheme(themeName),[themeName]);
  const switchTheme=()=>setTheme(current=>current==='light'?'dark':'light');
  const themeLabel=themeName==='light'?'モダンダークに切り替え':'ホワイト＆ネイビーに切り替え';
  const themeToggle=<Tool label={themeLabel} onClick={switchTheme}>{themeName==='light'?<Moon size={17}/>:<Sun size={17}/>}</Tool>;
  const {plan,projects,ready,past,future,status,initialize,refresh,open,commit,undo,redo,save,remove:deleteProject,duplicate:duplicateProject}=usePlan();
  const [screen,setScreen]=useState<'home'|'editor'>('home');
  const [message,setMessage]=useState('');
  const [capture3D,setCapture3D]=useState<null|(()=>Promise<Blob>)>(null);
  const setCapture=useCallback((capture:null|(()=>Promise<Blob>))=>setCapture3D(()=>capture),[]);
  const sample=useMemo(()=>newPlan(true),[]);
  const help=useRef<HTMLDialogElement>(null);
  const offeredTutorial=useRef(false);
  const [welcomeTutorial,setWelcomeTutorial]=useState(false);
  const [askOff,setAskOff]=useState(()=>{
    try { return !!localStorage.getItem(tutorialAskOffKey); } catch { return false; }
  });
  const changeAskOff=(value:boolean)=>{
    setAskOff(value);
    try { if(value) localStorage.setItem(tutorialAskOffKey,'1'); else localStorage.removeItem(tutorialAskOffKey); } catch { /* このタブの間だけ反映する。 */ }
  };
  // サイトを開いてホームが出たら、1回だけチュートリアルを始めるか確認する。
  useEffect(()=>{
    const dialog=help.current;
    if(!ready||screen!=='home'||offeredTutorial.current||!dialog||dialog.open) return;
    offeredTutorial.current=true;
    if(askOff) return;
    setWelcomeTutorial(true);
    dialog.showModal();
  },[ready,screen,askOff]);
  const [tour,setTour]=useState<Plan|null>(null);
  const tourBounds=tour?planBounds(tour):null;
  const [guide,setGuide]=useState<GuideStep|null>(null);
  // 案内をたたんで手順名だけにする（図面や設定が隠れたとき用）。手順が進むと開き直す。
  const [guideCollapsed,setGuideCollapsed]=useState(false);
  // 「窓を付ける」手順の中の、いまの段階（設定パネルから知らせてもらう）。
  const [windowStage,setWindowStage]=useState(0);
  // 3Dで歩いているか、前に進んだか・見回したか（3D表示から知らせてもらう）。歩き始めるたびに数え直す。
  const [walking,setWalking]=useState(false);
  const [walkProgress,setWalkProgress]=useState<WalkProgress>({moved:false,looked:false});
  const onWalkChange=useCallback((value:boolean)=>{
    setWalking(value);
    if(value)setWalkProgress({moved:false,looked:false});
  },[]);
  useEffect(()=>setGuideCollapsed(false),[guide]);
  const guideStatus=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    if(guide==='create'||guide==='done') guideStatus.current?.focus();
  },[guide]);

  function startTutorial(){
    setTour(null);
    help.current?.close();
    setMessage('');
    setScreen('home');
    setGuide('create');
  }
  const rename=useRef<HTMLDialogElement>(null);
  const importer=useRef<HTMLInputElement>(null);
  const [nameDraft,setNameDraft]=useState('');
  useEffect(()=>{void initialize();},[initialize]);
  // ホームを表示したときと、ウィンドウに戻ってきたときに一覧を読み直す（別のタブでの変更を反映する）。
  useEffect(()=>{
    if(!ready||screen!=='home')return;
    void refresh();
    const onFocus=()=>{void refresh();};
    window.addEventListener('focus',onFocus);
    return ()=>window.removeEventListener('focus',onFocus);
  },[ready,screen,refresh]);
  const [selected,setSelected]=useState<string|null>(null);
  const [roomId,setRoomId]=useState<string|null>(null);
  const [wallId,setWallId]=useState('');
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('');
  const [measureId,setMeasureId]=useState('');
  const credits=useRef<HTMLDialogElement>(null);
  const [view,setView]=useState<'2d'|'3d'>('2d');
  // 完了画面の「作った部屋をもう一度歩く」から3Dを開いたときだけ、歩く画面で始める。2Dに戻ったら元に戻す。
  const [walkAgain,setWalkAgain]=useState(false);
  useEffect(()=>{if(view==='2d')setWalkAgain(false);},[view]);
  // 歩く手順は、前に進んで見回したら「元の画面に戻る」へ。戻る手順は、2Dに戻ったら完了へ。
  useEffect(()=>{
    if(guide==='walk'&&walking&&walkProgress.moved&&walkProgress.looked)setGuide('back');
    else if(guide==='back'&&view==='2d')setGuide('done');
  },[guide,walking,walkProgress,view]);
  const [zoom,setZoom]=useState(1);
  const [pan,setPan]=useState<Point>(zero);
  const [fitRevision,setFitRevision]=useState(0);
  const [panTool,setPanTool]=useState(false);
  const [mobile,setMobile]=useState<'canvas'|'library'|'settings'>('canvas');
  const [library,setLibrary]=useState(true);
  const [inspector,setInspector]=useState(true);
  useEffect(()=>{
    if(!guide) return;
    const workspace=document.querySelector('.app')??document.querySelector('.home');
    const target=[...(workspace?.querySelectorAll<HTMLElement>('[data-guide-target]')??[])]
      .find(element=>element.getClientRects().length>0);
    target?.scrollIntoView({block:'center',inline:'nearest'});
  },[guide,mobile,wallId,library,inspector,plan.items.length,selected]);
  const item=plan.items.find(entry=>entry.id===selected);
  // 向きを変える手順は、最後に置いた家具が椅子かどうかと、家具を選んでいるかどうかで案内を変える。
  const lastPlaced=plan.items.at(-1);
  const rotatingChair=lastPlaced?.catalogId==='chair';
  const guideTexts:readonly string[]=!guide?[]:guide==='walk'&&view==='2d'?['上の「3D」を押して、3D表示に戻ります。']:guide!=='rotate'?guideSteps[guide].steps:
    rotatingChair?(selected===lastPlaced?.id?guideSteps.rotate.steps:['図面で、最後に置いた椅子を押して選びます。',guideSteps.rotate.steps[1]]):
    [selected?'設定パネルの「回転角度」に 90 と入力し、Enter キーを押します。':'図面で、向きを変えたい家具を押して選びます。','家具が右回りに90°回ります。'];
  // 段階のある手順で、それぞれの段階が済んだかどうか。最初の済んでいない段階が「いまここ」。
  const guideDone:boolean[]|undefined=guide==='window'?[0,1,2,3].map(index=>index<windowStage):
    guide==='walk'&&view==='3d'?[walking,walking&&walkProgress.moved,walking&&walkProgress.looked]:
    guide==='back'?[!walking,view==='2d']:undefined;
  const guideCurrent=guideDone?guideDone.indexOf(false):-1;
  // 3D表示の中で矢印や説明を出す場所。
  const viewerGuide:ViewerGuide=guide==='walk'?(!walking?'switch':!walkProgress.moved?'move':!walkProgress.looked?'look':null):
    guide==='back'&&walking?'switch':null;
  const specification=item&&catalog.find(entry=>entry.id===item.catalogId);
  const displayColor=item&&specification?furnitureColor(specification,theme,item.color):item?.color;
  const activeRoom=roomsOf(plan).find(room=>room.id===roomId)??plan.room;
  const room=bounds(activeRoom.vertices);
  const [roomMessage,setRoomMessage]=useState('');
  // 「窓を付ける」手順で壁をまだ選んでいないとき、図面で光らせる壁（選んでいる部屋の上の壁のうち、いちばん長いもの）。
  const guideWallId=guide==='window'&&!wallsOf(plan).some(wall=>wall.id===wallId)?wallsOf(plan)
    .filter(wall=>!wall.partition&&wall.start.y===room.minY&&wall.end.y===room.minY&&wall.start.x>=room.minX&&wall.end.x<=room.maxX)
    .sort((a,b)=>wallLength(b)-wallLength(a))[0]?.id:undefined;
  const wallConflicts=useMemo(()=>{
    const walls=wallsOf(plan).flatMap(wall=>wallIntervals(wall,plan.openings??[],true)
      .filter(interval=>!interval.opening).map(interval=>wallFootprint(wall,interval.from,interval.to)));
    return new Set(plan.items.filter(item=>{
      const outline=footprint(item);
      return walls.some(wall=>intersect(outline,wall));
    }).map(item=>item.id));
  },[plan]);
  function selectRoom(id:string){setRoomId(id);setSelected(null);setRoomMessage('');}
  function updateRoom(next:Room){
    if(!validPolygon(next.vertices)||roomsOf(plan).some(room=>room.id!==next.id&&roomOverlap(room.vertices,next.vertices))){
      setRoomMessage('部屋が重なるか、形状が無効です。頂点または寸法を見直してください。');return false;
    }
    const candidate=carryOpenings(plan,{...plan,room:plan.room.id===next.id?next:plan.room,rooms:plan.rooms?.map(room=>room.id===next.id?next:room)});
    const invalid=new Set(missingOpenings(candidate).map(opening=>opening.id));
    if(invalid.size&&!confirm('寸法変更で配置できなくなる窓・ドアを削除しますか？'))return false;
    commit(invalid.size?{...candidate,openings:candidate.openings?.filter(item=>!invalid.has(item.id))}:candidate);
    setRoomMessage('');
    return true;
  }
  const surfaceFields=<div className="surface-fields">
    <label className="inspector-select">床材<select value={activeRoom.floorMaterial??'oak'} onChange={event=>updateRoom({...activeRoom,floorMaterial:event.target.value as FloorSurface})}>
      {Object.entries(floorSurfaces).map(([id,style])=><option key={id} value={id}>{style.name}</option>)}
    </select></label>
    <label className="inspector-select">壁紙・壁材<select value={activeRoom.wallMaterial??'white'} onChange={event=>updateRoom({...activeRoom,wallMaterial:event.target.value as WallSurface})}>
      {Object.entries(wallSurfaces).map(([id,style])=><option key={id} value={id}>{style.name}</option>)}
    </select></label>
  </div>;
  function resizeRoom(width:number,depth:number){
    const changed=updateRoom({...activeRoom,vertices:activeRoom.vertices.map(point=>({
      x:Math.round(room.minX+(point.x-room.minX)*width/room.width),
      y:Math.round(room.minY+(point.y-room.minY)*depth/room.depth)
    }))});
    if(changed&&guide==='resize') setGuide('window');
  }
  const fold=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,char=>String.fromCharCode(char.charCodeAt(0)-96));
  const tokens=fold(query.trim()).split(/\s+/).filter(Boolean);
  const matching=catalog.filter(entry=>(!category||entry.category===category)&&
    tokens.every(token=>fold(entry.name+' '+entry.category+' '+entry.keywords).includes(token)));
  const overlaps=useMemo(()=>detectOverlaps(plan.items),[plan.items]);
  const target=plan.items.find(entry=>entry.id===measureId&&entry.id!==item?.id);
  const gap=item&&target?furnitureGap(footprint(item),footprint(target)):null;

  function changeItem(id:string,change:Partial<Item>) {
    const original=plan.items.find(entry=>entry.id===id);
    if(!original || (original.locked && change.locked===undefined) || Object.entries(change).every(([key,value])=>original[key as keyof Item]===value)) return;
    commit({...plan,items:plan.items.map(entry=>entry.id===id?{...entry,...change}:entry)});
  }
  // チュートリアルで置く位置。上の壁にソファと収納棚の背を付け、ソファの前にローテーブル、その向こうに椅子を置く。
  // 椅子は回転0°だとテーブルに背を向けるので、次の手順で180°回してテーブルに向ける。
  function tutorialPosition(entry:Catalog,index:number):Point {
    const wall=activeRoom.wallThickness/2+50;
    const top=room.minY+wall;
    const x=room.minX+room.width*.4;
    const candidates=[
      {x,y:top+entry.depth/2},
      {x,y:top+1300+entry.depth/2},
      {x:room.maxX-wall-300-entry.width/2,y:top+entry.depth/2},
      {x,y:top+2200+entry.depth/2},
    ];
    const point=candidates[Math.min(index,candidates.length-1)];
    // 部屋が狭いときは、部屋からはみ出さない位置に寄せる。
    const fit=(value:number,min:number,max:number)=>min>max?(min+max)/2:Math.min(max,Math.max(min,value));
    return {
      x:Math.round(fit(point.x,room.minX+wall+entry.width/2,room.maxX-wall-entry.width/2)),
      y:Math.round(fit(point.y,room.minY+wall+entry.depth/2,room.maxY-wall-entry.depth/2)),
    };
  }
  function add(entry:Catalog) {
    if(plan.items.length>=500){setMessage('家具は500点まで配置できます。');return;}
    const middle={x:Math.round(room.minX+room.width/2),y:Math.round(room.minY+room.depth/2)};
    const center=pointInside(middle,activeRoom.vertices)?middle:{x:Math.round((activeRoom.vertices[0].x+activeRoom.vertices[1].x)/2),y:Math.round((activeRoom.vertices[0].y+activeRoom.vertices[1].y)/2)};
    const position=guide==='add'?tutorialPosition(entry,plan.items.length):center;
    const newItem=furniture(entry,plan.snap?snapPoint(position):position);
    commit({...plan,items:[...plan.items,newItem]});setSelected(newItem.id);setMobile('canvas');
    if(guide==='add'&&plan.items.length+1>=4) setGuide('rotate');
  }
  function remove(id:string) {
    if(plan.items.find(entry=>entry.id===id)?.locked)return;
    commit({...plan,items:plan.items.filter(entry=>entry.id!==id)});setSelected(null);
  }
  function duplicate(original:Item) {
    if(plan.items.length>=500){setMessage('家具は500点まで配置できます。');return;}
    const duplicate={...original,id:newId(),locked:false,x:clampCoordinate(original.x+gridInterval),y:clampCoordinate(original.y+gridInterval)};
    commit({...plan,items:[...plan.items,duplicate]});setSelected(duplicate.id);
  }
  // 「全体を表示」：部屋の外にある家具も含めて画面に収め直す。
  function resetView() {setZoom(1);setPan(zero);setFitRevision(value=>value+1);}
  function endTour(){
    setTour(null);
    setView('2d');
    setMobile('canvas');
  }
  function startBlank(reset:boolean) {
    if (!confirm(reset?'この間取りを初期化しますか？':'新しい間取りを作成しますか？')) return;
    if(reset)commit({...newPlan(),id:plan.id,name:plan.name});else openProject(newPlan());
    setSelected(null);setRoomId(null);setMobile('canvas');setView('2d');resetView();
  }
  function openProject(next:Plan){
    setTour(null);
    setGuide(null);
    if(next.id!==plan.id)open(next);
    setSelected(null);setRoomId(null);setWallId('');setMeasureId('');
    setView('2d');setMobile('canvas');resetView();setScreen('editor');
  }
  async function readFile(file:File){
    try{
      const imported=await importPlan(file);
      const copy={...imported,id:newId()};
      openProject(copy);
      await save();
      setMessage('JSONから間取りを読み込みました。');
    }catch(error){setMessage(error instanceof Error?error.message:'JSONを読み込めませんでした。');}
  }
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if (help.current?.open||tour) return;
      const key=event.key.toLowerCase();
      // 保存は入力欄の中でも受け付け、ブラウザーの「名前を付けて保存」を開かせない。
      if ((event.ctrlKey||event.metaKey)&&key==='s') {
        event.preventDefault();
        // 入力途中の数値を先に確定させてから保存する。
        const field=(event.target as HTMLElement|null)?.closest<HTMLElement>('input,textarea,select');
        field?.blur();
        void save();
        return;
      }
      if ((event.target as HTMLElement|null)?.closest('input,textarea,select,[contenteditable]')) return;
      if ((event.ctrlKey||event.metaKey)&&['z','y'].includes(key)) {
        event.preventDefault();
        if(key==='y'||event.shiftKey) redo(); else undo();
      } else if(event.key==='Delete'&&item&&view==='2d') {event.preventDefault();remove(item.id);}
      else if(event.key==='Escape') setSelected(null);
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  });
  return <>
    <input ref={importer} type="file" accept=".json,application/json" hidden onChange={event=>{
      const file=event.currentTarget.files?.[0];event.currentTarget.value='';
      if(file)void readFile(file);
    }}/>
    <dialog className="credits-dialog tutorial-dialog" ref={help} aria-labelledby="help-title" onClose={()=>setWelcomeTutorial(false)}>
      <div className="tutorial-header">
        <h2 id="help-title">{welcomeTutorial?'チュートリアルを始めますか？':'チュートリアル'}</h2>
        {!welcomeTutorial&&<form method="dialog"><button className="soft">閉じる</button></form>}
      </div>
      {welcomeTutorial&&<p>初めての方や、操作を確かめたい方におすすめです。あとからでも、上の「？」ボタンから始められます。</p>}
      <p>8つの手順で基本の操作を覚えます。間取りを作り、部屋の広さを変え、窓と家具4点を置き、椅子の向きを変えます。そのあと3Dで確かめ、人の目線で室内を歩いて、元の編集画面に戻ります。赤い矢印の付いた場所を押して進めてください。</p>
      {welcomeTutorial?<>
        <div className="tutorial-actions">
          <button className="primary" onClick={startTutorial}>はい、始める</button>
          <form method="dialog"><button className="soft">いいえ、始めない</button></form>
        </div>
        <label className="tutorial-ask-off"><input type="checkbox" checked={askOff} onChange={event=>changeAskOff(event.currentTarget.checked)}/>次からは確認しない</label>
      </>:<>
        <button className="primary" onClick={startTutorial}>チュートリアルを始める</button>
        <label className="tutorial-ask-off"><input type="checkbox" checked={!askOff} onChange={event=>changeAskOff(!event.currentTarget.checked)}/>サイトを開いたときに、チュートリアルを始めるか確認する</label>
      </>}
      <details>
        <summary>プライバシー</summary>
        <p>間取りは同じブラウザーのIndexedDBに保存されます。サイトのデータを削除すると保存内容も消えます。編集内容の外部送信やアカウント登録はありません。</p>
      </details>
    </dialog>
    {guide&&<section className="guide-banner" data-view={view} data-screen={screen} data-library={library} data-inspector={inspector}
      data-step={guide} data-collapsed={guideCollapsed} aria-label="チュートリアル">
      <div ref={guideStatus} tabIndex={-1} role="status" className="guide-body">
        <div className="guide-head">
          <span className="guide-count">{guide==='done'?'完了':'手順 '+(guideOrder.indexOf(guide)+1)+' / '+guideOrder.length}</span>
          <strong>{guideSteps[guide].title}</strong>
          <button type="button" className="guide-toggle" aria-expanded={!guideCollapsed}
            title={guideCollapsed?'案内を開く':'案内をたたむ'} aria-label={guideCollapsed?'案内を開く':'案内をたたむ'}
            onClick={()=>setGuideCollapsed(value=>!value)}>{guideCollapsed?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button>
        </div>
        <ol className="guide-progress" aria-hidden="true" style={{gridTemplateColumns:'repeat('+guideOrder.length+',1fr)'}}>{guideOrder.map((step,index)=>
          <li key={step} data-state={guide==='done'||index<guideOrder.indexOf(guide)?'done':step===guide?'current':'todo'}/>)}</ol>
        <ol className="guide-steps">{guideTexts.map((text,index)=>{
          const state=!guideDone?undefined:guideDone[index]?'done':index===guideCurrent?'current':'todo';
          return <li key={text} data-state={state}>{text}{state==='current'&&<span className="guide-here">いまここ</span>}</li>;
        })}</ol>
        {guide==='add'&&<p className="guide-note">置いた家具 <strong>{Math.min(plan.items.length,4)} / 4 点</strong>{plan.items.length<4&&<>・次は「{getCatalog(guideFurniture[plan.items.length])?.name}」</>}</p>}
        {guide==='create'&&<p className="guide-note">赤い矢印の付いた場所を押して進めます。</p>}
      </div>
      <div className="guide-actions">
      {guide==='done'?<>
        <button className="soft" onClick={()=>{
          setWalkAgain(true);
          setView('3d');
          setMobile('canvas');
          setGuide(null);
        }}>作った部屋を歩く</button>
        <button className="soft" onClick={()=>{
          setTour(createTutorialRoom());
          setView('3d');
          setMobile('canvas');
          setGuide(null);
        }}>見学用の部屋を歩く</button>
        <button className="primary" data-guide-target onClick={()=>setGuide(null)}>チュートリアルを終える</button>
      </>:<button className="soft" onClick={()=>setGuide(null)}>案内を終了</button>}
      </div>
    </section>}
    {screen==='home'?<ProjectHome projects={projects} ready={ready} current={plan} sample={sample} message={message||status}
      guideNew={guide==='create'} onOpen={openProject} onNew={()=>{
        openProject(newPlan());
        if(guide==='create'){
          setQuery('');
          setCategory('');
          setLibrary(true);
          setInspector(true);
          setGuide('resize');
        }
      }} onSample={()=>openProject({...sample,id:newId()})}
      theme={theme} themeToggle={themeToggle}
      onImport={()=>importer.current?.click()} onHelp={()=>help.current?.showModal()}
      onDuplicate={async source=>{const copy=await duplicateProject(source);setMessage(copy?'間取りを複製しました。':'複製できませんでした。');}}
      onDelete={async record=>{if(confirm('「'+record.plan.name+'」を削除しますか？'))setMessage(await deleteProject(record.id)?'間取りを削除しました。':'削除できませんでした。');}}/>:
    <div className="app" data-guide={guide?'on':undefined}>
    <header className="topbar">
      <a href="./" className="brand" onClick={event=>{event.preventDefault();setMessage('');setTour(null);setGuide(null);setScreen('home');}}><span className="brand-icon"><Layers3 size={20}/></span><span>Room Canvas<small>間取りエディター</small></span></a>
      <button className="project-title rename-trigger" title="間取り名を変更" aria-label="間取り名を変更" onClick={()=>{setNameDraft(plan.name);rename.current?.showModal();}}>
        {plan.name}<Pencil size={14}/></button>
      <div className="header-actions">
        <button className="soft new-button" onClick={()=>startBlank(false)}><Plus size={16}/>新規作成</button>
        <div className="joined"><Tool label="元に戻す" onClick={undo} disabled={!past.length}><Undo2 size={18}/></Tool><Tool label="やり直す" onClick={redo} disabled={!future.length}><Redo2 size={18}/></Tool></div>
        <Tool label="間取り一覧" onClick={()=>{setMessage('');setTour(null);setGuide(null);setScreen('home');}}><Database size={17}/></Tool>
        <Tool label="チュートリアル" onClick={()=>help.current?.showModal()}><CircleHelp size={17}/></Tool>
        <Tool label="素材・ライセンス" onClick={()=>credits.current?.showModal()}><Info size={17}/></Tool>
        <span className="theme-desktop">{themeToggle}</span>
        <ExportDialog plan={plan} theme={theme} capture3D={view==='3d'&&!tour?capture3D:null}/>
        <button className="primary" onClick={save}><Save size={16}/>保存</button>
      </div>
    </header>
    <main className="workspace" data-mobile={mobile} data-library={library} data-inspector={inspector}>
      <aside className="library panel">
        <div className="panel-top"><span className="panel-symbol"><Box size={17}/></span><h2>家具ライブラリ</h2><Tool label="家具パネルを折りたたむ" onClick={()=>setLibrary(false)}><ChevronLeft size={17}/></Tool></div>
        <div className="panel-scroll"><p className="helper">家具を選ぶと部屋に追加されます。</p>
          <div className="catalog-filters">
            <label>家具を検索<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="例：ベッド、机"/></label>
            <label>カテゴリー<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">すべて</option>{categories.map(value=><option key={value}>{value}</option>)}</select></label>
          </div>
          <p className="catalog-count" role="status">{matching.length} 件</p>
          <div className="catalog">{matching.map(entry=>{
            const Icon=icons[entry.shape as keyof typeof icons]??Box;
            return <button className="catalog-card" data-guide-target={guide==='add'&&entry===(matching.find(candidate=>candidate.id===guideFurniture[plan.items.length])??matching[0])||undefined} key={entry.id} onClick={()=>add(entry)} disabled={view==='3d'}>
              <span className="catalog-art" style={{backgroundColor:furnitureColor(entry,theme)+'35'}}><Icon size={28} strokeWidth={1.35}/><Plus className="catalog-plus" size={14}/></span>
              <strong>{entry.name}</strong><small>{fmt(entry.width)} × {fmt(entry.depth)}</small>
            </button>;
          })}</div>
        </div>
      </aside>
      <section className="editor" data-tour={!!tour} aria-label="間取りの編集">
        <div className="editor-top">
          <div className="editor-heading">{!library&&<Tool guideTarget={guide==='add'} label="家具パネルを開く" onClick={()=>setLibrary(true)}><ChevronRight size={17}/></Tool>}<h1>間取り</h1></div>
          <div className="view-choice" aria-label="表示切替">
            <button type="button" aria-pressed={view==='2d'} data-guide-target={guide==='back'&&!walking&&view==='3d'||undefined} onClick={()=>{
              endTour();
            }}><Square size={13}/> 2D</button>
            <button type="button" aria-pressed={view==='3d'} data-guide-target={guide==='view'||guide==='walk'&&view==='2d'||undefined} onClick={()=>{
              setView('3d');
              if(guide==='view') setGuide('walk');
            }}><Box size={14}/> 3D</button>
          </div>
          <span className="theme-mobile">{themeToggle}</span>
          {!inspector&&<Tool guideTarget={guide==='resize'||guide==='window'||guide==='rotate'} label="設定パネルを開く" onClick={()=>setInspector(true)}><ChevronLeft size={17}/></Tool>}
        </div>
        <div className="paper">{view==='3d'?<Suspense fallback={<div className="viewer-message" role="status">3Dを読み込み中です。</div>}><Viewer3D key={(tour?.id??plan.id)+(walkAgain?':walk':'')} startWalking={!!tour||walkAgain} theme={theme} plan={tour??plan} registerCapture={setCapture}
          guide={tour?null:viewerGuide} onWalkChange={tour?undefined:onWalkChange} onWalkProgress={tour?undefined:setWalkProgress}/></Suspense>:<>
          <EditorCanvas theme={theme} plan={plan} selected={item?.id??null} select={setSelected} move={(id,point)=>changeItem(id,point)} zoom={zoom} setZoom={setZoom} pan={pan} setPan={setPan} panTool={panTool} fitRevision={fitRevision} warnings={new Set([...overlaps,...wallConflicts])} gap={gap} roomId={activeRoom.id} selectRoom={selectRoom} wallId={wallId} selectWall={id=>{setSelected(null);setWallId(id);}} guideWallId={guideWallId}/>
          <div className="floating tools-left"><Tool label="選択" active={!panTool} onClick={()=>setPanTool(false)}><MousePointer2 size={17}/></Tool><Tool label="キャンバスを移動" active={panTool} onClick={()=>setPanTool(true)}><Hand size={17}/></Tool></div>
          <div className="floating tools-bottom"><Tool label="縮小" onClick={()=>setZoom(Math.max(.3,zoom-.1))}><Minus size={17}/></Tool><span>{Math.round(zoom*100)}%</span><Tool label="拡大" onClick={()=>setZoom(Math.min(3,zoom+.1))}><Plus size={17}/></Tool><Tool label="全体を表示" onClick={resetView}><Maximize size={16}/></Tool></div></>}
        </div>
        {tour&&<div className="tour-bar">
          <strong>見学用の部屋</strong>
          <button className="soft" onClick={endTour}>練習した間取りに戻る</button>
        </div>}
        <div className="canvas-footer">{tourBounds?<span><Ruler size={15}/>{fmt(tourBounds.width)} × {fmt(tourBounds.depth)} mm</span>:<>{overlaps.size>0&&<span className="overlap-notice" role="status"><CircleAlert size={15}/>重なり {overlaps.size} 点</span>}<span><Ruler size={15}/>{fmt(room.width)} × {fmt(room.depth)} mm</span><span>{view==='3d'?'3Dは確認用 · 編集は2D':'内寸'}</span></>}</div>
      </section>
      <aside className="inspector panel">
        <div className="panel-top"><span className="panel-symbol"><Ruler size={17}/></span><h2>{view==='3d'?'3D表示':item?'家具設定':'部屋設定'}</h2><Tool label="設定パネルを折りたたむ" onClick={()=>setInspector(false)}><ChevronRight size={17}/></Tool></div>
        <div className="panel-scroll inspector-body">
          {tour ? <section><h3>見学用の部屋</h3><p className="helper">WASD・方向キー、または左下の操作盤で移動します。画面をドラッグして見回し、ドアを通って寝室や個室に入れます。</p></section> :
          view==='3d' ? <section className="viewer-guide">
            <h3>間取りを立体で確認</h3>
            <p className="helper">ドラッグで視点を回転し、ホイールや拡大・縮小ボタンで距離を変えられます。</p>
                        <label className="inspector-select">表示中の部屋の素材<select value={activeRoom.id} onChange={event=>selectRoom(event.target.value)}>
              {roomsOf(plan).map((room,index)=><option value={room.id} key={room.id}>{room.name??'部屋 '+(index+1)}</option>)}
            </select></label>
            {surfaceFields}
            <p className="helper">天井高さ {fmt(activeRoom.ceilingHeight)} mm</p>
            <button type="button" className="soft" onClick={()=>{setView('2d');setMobile('canvas');}}>2D編集に戻る</button>
          </section> : item ? <div key={item.id}>
            <section><h3>{specification?.name}</h3><div className="fields">{(['width','depth','height'] as const).map((key,index)=>
              <Numeric key={key} disabled={item.locked} label={['幅','奥行','高さ'][index]} value={item[key]} min={1} max={20000} onCommit={value=>changeItem(item.id,{[key]:value})}/>)}</div></section>
            <section><h3>位置と向き</h3><div className="fields">
              <Numeric disabled={item.locked} label="X 座標" value={item.x} min={-itemLimit} max={itemLimit} onCommit={value=>changeItem(item.id,{x:value})}/>
              <Numeric disabled={item.locked} label="Y 座標" value={item.y} min={-itemLimit} max={itemLimit} onCommit={value=>changeItem(item.id,{y:value})}/>
              <Numeric disabled={item.locked} label="床からの高さ" value={item.elevation??0} min={0} max={20000} onCommit={value=>changeItem(item.id,{elevation:value})}/>
              <Numeric guideTarget={guide==='rotate'} disabled={item.locked} label="回転角度" value={item.rotation} min={-360000} max={360000} unit="°" step="any" onCommit={value=>{
                const angle=rotation(value);
                if(angle===item.rotation) return;
                changeItem(item.id,{rotation:angle});
                if(guide==='rotate') setGuide('view');
              }}/>
            </div></section>
            <section><h3>色</h3><label className="color-entry"><input type="color" disabled={item.locked} aria-label="家具の色" value={displayColor??item.color} onChange={event=>changeItem(item.id,{color:event.target.value})}/><span>{(displayColor??item.color).toUpperCase()}</span></label></section>
            <section><h3>素材</h3>
              <label className="inspector-select">仕上げ<select disabled={item.locked} value={item.material??'standard'} onChange={e=>changeItem(item.id,{material:e.target.value as MaterialId})}>
                {Object.entries(materials).map(([key,style])=><option key={key} value={key}>{style.label}</option>)}
              </select></label>
            </section>
            <section><h3>家具間の距離</h3>
              <label className="inspector-select">測定先<select value={target?.id??''} onChange={e=>setMeasureId(e.target.value)}>
                <option value="">家具を選択</option>{plan.items.map((entry,index)=>entry.id!==item.id&&<option key={entry.id} value={entry.id}>{index+1}. {getCatalog(entry.catalogId)?.name}</option>)}
              </select></label>
              {gap&&<p className="measurement-value" role="status">最短距離 <strong>{fmt(Math.round(gap.distance))} mm</strong></p>}
              {wallConflicts.has(item.id)&&<p className="overlap-notice"><CircleAlert size={15}/>壁と重なっています。</p>}
              {overlaps.has(item.id)&&<p className="overlap-notice"><CircleAlert size={15}/>ほかの家具と重なっています。</p>}
            </section>
            <button className="soft lock-button" onClick={()=>changeItem(item.id,{locked:!item.locked})}>
              {item.locked?<Unlock size={16}/>:<Lock size={16}/>} {item.locked?'固定を解除':'家具を固定'}
            </button>
            <div className="item-actions"><button className="soft" onClick={()=>duplicate(item)}><Copy size={16}/>複製</button><button className="soft danger" disabled={item.locked} onClick={()=>remove(item.id)}><Trash2 size={16}/>削除</button></div>
            <button className="link-button" onClick={()=>setSelected(null)}>部屋設定に戻る</button>
          </div> : <>
            <section><h3>部屋の内寸</h3><div className="fields">
              <Numeric guideTarget={guide==='resize'} label="幅" value={room.width} min={500} max={20000} onCommit={width=>resizeRoom(width,room.depth)}/>
              <Numeric label="奥行" value={room.depth} min={500} max={20000} onCommit={depth=>resizeRoom(room.width,depth)}/>
              <Numeric label="天井高さ" value={activeRoom.ceilingHeight} min={500} max={20000} onCommit={ceilingHeight=>updateRoom({...activeRoom,ceilingHeight})}/>
            </div><div className="area-card"><span>部屋の面積</span><strong>{(polygonArea(activeRoom.vertices)/1e6).toLocaleString('ja-JP',{maximumFractionDigits:2})} <small>㎡</small></strong></div></section>
            <section><h3>配置の補助</h3>
              <label className="toggle"><Grid3X3 size={17}/><span>グリッド</span><input type="checkbox" role="switch" checked={plan.grid} onChange={e=>commit({...plan,grid:e.target.checked})}/></label>
              <label className="toggle"><Magnet size={17}/><span>100 mm スナップ</span><input type="checkbox" role="switch" checked={plan.snap} onChange={e=>commit({...plan,snap:e.target.checked})}/></label>
            </section>
            {roomMessage&&<p role="status" className="overlap-notice">{roomMessage}</p>}
            <section><h3>部屋の素材</h3>{surfaceFields}</section>
            <FloorplanPanel plan={plan} room={activeRoom} selectRoom={selectRoom} commit={commit} wallId={wallId} setWallId={setWallId}
              guideWindow={guide==='window'} onGuideStage={setWindowStage} onWindowAdded={()=>{
                if(guide==='window'){
                  setLibrary(true);
                  setMobile('canvas');
                  setGuide('add');
                }
              }}/>
            <button className="link-button danger" onClick={()=>startBlank(true)}>間取りを初期化</button>
          </>}
        </div>
      </aside>
    </main>
    <nav className="mobile-tabs" aria-label="編集パネル">
      <button data-guide-target={guide==='add'&&mobile!=='library'||undefined} aria-pressed={mobile==='library'} onClick={()=>{setLibrary(true);setMobile('library');}}>家具</button>
      <button data-guide-target={(guide==='view'||guide==='walk'||guide==='back'||guide==='rotate'&&!item)&&mobile!=='canvas'||undefined} aria-pressed={mobile==='canvas'} onClick={()=>setMobile('canvas')}>間取り</button>
      <button data-guide-target={(guide==='resize'||guide==='window'||guide==='rotate'&&item)&&mobile!=='settings'||undefined} aria-pressed={mobile==='settings'} onClick={()=>{setInspector(true);setMobile('settings');}}>設定</button>
    </nav>
    <dialog ref={credits} className="credits-dialog" aria-labelledby="credits-title">
      <h2 id="credits-title">素材・ライセンス</h2>
      <p>家具の3DモデルはRoom Canvas用に作成した17種類のGLBです。外部の家具写真やテクスチャは使用していません。</p>
      <a href={import.meta.env.BASE_URL+'licenses/dependencies.txt'} target="_blank" rel="noopener noreferrer">ライブラリのライセンス</a>
      <form method="dialog"><button className="soft">閉じる</button></form>
    </dialog>
    <footer className="statusbar"><span><Check size={15}/><span role="status">{message||status}</span></span><span>{plan.items.length} 個の家具</span><span className="status-detail">{Math.round(zoom*100)}% · グリッド {plan.grid?'100 mm':'OFF'} · スナップ {plan.snap?'ON':'OFF'}</span><span>床面積 {floorArea(plan).toLocaleString('ja-JP',{maximumFractionDigits:2})} ㎡</span></footer>
    <dialog className="credits-dialog" ref={rename} aria-labelledby="rename-title">
      <h2 id="rename-title">間取り名を変更</h2>
      <form className="floor-form" onSubmit={event=>{event.preventDefault();const name=nameDraft.trim();if(name){if(name!==plan.name)commit({...plan,name});rename.current?.close();}}}>
        <label>間取り名<input value={nameDraft} required maxLength={80} onChange={event=>setNameDraft(event.target.value)}/></label>
        <div className="home-actions"><button className="primary">変更を反映</button><button type="button" className="soft" onClick={()=>rename.current?.close()}>キャンセル</button></div>
      </form>
    </dialog>
    </div>}
  </>;
}
