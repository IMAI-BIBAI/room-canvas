import type { ReactNode } from 'react';
import { getCatalog } from './catalog';
import { floorColor, furnitureColor, type Theme } from './theme';
import { ArrowUpRight, Box, Copy, FileUp, Layers3, Plus, Trash2 } from 'lucide-react';
import { contentBounds, floorArea, roomsOf } from './floorplan';
import type { Plan } from './model';
import type { SavedProject } from './projectStorage';

function PlanThumbnail({plan,theme}:{plan:Plan;theme:Theme}){
  const {minX,minY,width,depth}=contentBounds(plan);
  const scale=100/Math.max(width,depth,1);
  const left=(100-width*scale)/2-minX*scale,top=(100-depth*scale)/2-minY*scale;
  const x=(position:number)=>left+position*scale;
  const y=(position:number)=>top+position*scale;
  return <div className="plan-thumbnail" aria-hidden="true">
    {roomsOf(plan).map(room=><div key={room.id} className="thumbnail-floor" style={{background:floorColor(room,theme),clipPath:'polygon('+room.vertices.map(point=>
      x(point.x)+'% '+y(point.y)+'%').join(',')+')'}}/>)}
    {plan.items.map(item=><div className="thumbnail-item" key={item.id} style={{
      left:x(item.x)+'%',top:y(item.y)+'%',width:item.width*scale+'%',height:item.depth*scale+'%',
      background:furnitureColor(getCatalog(item.catalogId)!,theme,item.color),transform:'translate(-50%, -50%) rotate('+item.rotation+'deg)'
    }}/>)}
  </div>;
}
type Props={
  projects:SavedProject[];ready:boolean;current:Plan;sample:Plan;message:string;
  onOpen:(plan:Plan)=>void;onNew:()=>void;onSample:()=>void;onImport:()=>void;
  onDuplicate:(plan:Plan)=>void;onDelete:(project:SavedProject)=>void;onHelp:()=>void;guideNew:boolean;theme:Theme;themeToggle:ReactNode;
};
export function ProjectHome({projects,ready,current,sample,message,onOpen,onNew,onSample,onImport,onDuplicate,onDelete,onHelp,guideNew,theme,themeToggle}:Props){
  return <div className="home">
    <header className="home-header"><div className="home-width">
      <span className="brand"><span className="brand-icon"><Layers3 size={20}/></span><span>Room Canvas<small>間取りエディター</small></span></span>
      <div className="home-header-actions">{themeToggle}<button className="soft" onClick={onHelp}>チュートリアル</button></div>
    </div></header>
    <main className="home-width">
      <section className="home-hero">
        <div><h1>部屋を描いて、<br/>暮らしを考える。</h1>
          <p>家具の配置を2Dで組み立て、同じ間取りを3Dで確認できます。</p>
          <div className="home-actions">
            <button className="primary" data-guide-target={guideNew||undefined} onClick={onNew}><Plus size={17}/>新規作成</button>
            <button className="soft" onClick={onImport}><FileUp size={17}/>JSON読み込み</button>
          </div>
        </div>
        <button className="home-sample" onClick={onSample}><PlanThumbnail theme={theme} plan={sample}/><span><Box size={16}/>サンプルを開く<ArrowUpRight size={16}/></span></button>
      </section>
      <section className="home-projects" aria-labelledby="saved-title">
        <div className="section-title"><h2 id="saved-title">保存した間取り</h2><button className="soft" onClick={()=>onOpen(current)}>編集に戻る</button></div>
        <p role="status" className="home-message">{message}</p>
        {projects.length?<div className="home-grid">
          {projects.map(record=><article className="home-card" key={record.id}>
            <button className="home-card-open" onClick={()=>onOpen(record.plan)}>
              <PlanThumbnail theme={theme} plan={record.plan}/><strong>{record.plan.name}</strong>
              <span>{floorArea(record.plan).toLocaleString('ja-JP',{maximumFractionDigits:2})} ㎡ · 家具 {record.plan.items.length} 点</span>
              <small>保存 {new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeStyle:'short'}).format(record.savedAt)}</small>
            </button>
            <div className="home-card-actions">
              <button className="soft" onClick={()=>onDuplicate(record.plan)}><Copy size={15}/>複製</button>
              <button className="soft danger" onClick={()=>onDelete(record)}><Trash2 size={15}/>削除</button>
            </div>
          </article>)}
        </div>:<div className="home-empty">{ready?'保存した間取りはまだありません。編集するとこのブラウザーに自動保存されます。':'保存した間取りを読み込み中です。'}</div>}
      </section>
    </main>
  </div>;
}
