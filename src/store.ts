import { create } from 'zustand';
import { newId, newPlan, type Plan } from './model';
import { deleteProject, listProjects, migrateLegacy, writeProjectIf, type SavedProject } from './projectStorage';

const queued=new Map<string,ReturnType<typeof setTimeout>>();
const serial=new Map<string,Promise<unknown>>();
// このタブが元にしている保存版（間取りID → savedAt）。別のタブの上書きを見つけるために使う。
const known=new Map<string,number>();
// 競合したため別のIDで保存し直した間取り（元のID → 新しいID）。
const moved=new Map<string,string>();
function inOrder<T>(id:string,operation:()=>Promise<T>){
  const next=(serial.get(id)??Promise.resolve()).catch(()=>{}).then(operation);
  serial.set(id,next);
  void next.finally(()=>{if(serial.get(id)===next)serial.delete(id);}).catch(()=>{});
  return next;
}
function cancel(id:string){
  const timer=queued.get(id);
  if(timer!==undefined){clearTimeout(timer);queued.delete(id);}
}
function ranked(list:SavedProject[]) {return list.sort((a,b)=>b.savedAt-a.savedAt);}
function redirect(plan:Plan):Plan{
  let id=plan.id;
  while(moved.has(id))id=moved.get(id)!;
  return id===plan.id?plan:{...plan,id};
}
const conflictSuffix='（別のタブと競合）';

type State = {
  plan:Plan; projects:SavedProject[]; past:Plan[]; future:Plan[]; status:string; ready:boolean;
  initialize:()=>Promise<void>; refresh:()=>Promise<void>; open:(plan:Plan)=>void; commit:(plan:Plan)=>void;
  undo:()=>void; redo:()=>void; save:()=>Promise<void>; remove:(id:string)=>Promise<boolean>;
  duplicate:(plan:Plan)=>Promise<Plan|null>;
};

export const usePlan=create<State>((set,get)=>{
  // 一覧を読み直す。開いている間取りの元の版（known）は、競合を見つけるために変えない。
  async function reload(){
    const result=await listProjects();
    const openId=get().plan.id;
    for(const record of result.records)if(record.id!==openId||!known.has(openId))known.set(record.id,record.savedAt);
    set({projects:ranked(result.records)});
    return result;
  }
  // 別のタブが先に保存・削除していたときは上書きせず、複製として保存して両方を残す。
  async function keepBoth(plan:Plan,original:Plan){
    const copy={...plan,id:newId(),name:plan.name.slice(0,80-conflictSuffix.length)+conflictSuffix};
    const record={id:copy.id,plan:copy,savedAt:Date.now()};
    if(await writeProjectIf(record,undefined)!=='saved')throw Error('保存できませんでした。');
    known.set(copy.id,record.savedAt);
    moved.set(plan.id,copy.id);
    cancel(plan.id);
    const state=get();
    if(state.plan.id===plan.id){
      const remap=(item:Plan)=>item.id===plan.id?{...item,id:copy.id}:item;
      const current={...state.plan,id:copy.id,name:copy.name};
      set({plan:current,past:state.past.map(remap),future:state.future.map(remap),
        status:'別のタブでこの間取りが変更されていたため、上書きせずに「'+copy.name+'」として保存しました。'});
      // 保存中にさらに編集されていれば、その内容も新しいIDで保存する。
      if(state.plan!==original)schedule(current);
    }
    await reload().catch(()=>{});
    return true;
  }
  async function persist(original:Plan){
    cancel(original.id);
    try {
      return await inOrder(redirect(original).id,async ()=>{
        const plan=redirect(original);
        const record={id:plan.id,plan,savedAt:Date.now()};
        if(await writeProjectIf(record,known.get(plan.id))==='conflict')return await keepBoth(plan,original);
        known.set(plan.id,record.savedAt);
        set(state=>({
          projects:ranked([record,...state.projects.filter(item=>item.id!==record.id)]),
          status:state.plan===original?'ブラウザーに保存しました':state.status
        }));
        return true;
      });
    } catch {
      set({status:'保存できませんでした。JSONに出力して保管できます。'});
      return false;
    }
  }
  function schedule(plan:Plan){
    cancel(plan.id);
    queued.set(plan.id,setTimeout(()=>{void persist(plan);},650));
  }
  function apply(next:Plan,past:Plan[],future:Plan[]){
    set({plan:next,past,future,status:'保存待ち'});
    schedule(next);
  }

  return {
    plan:newPlan(true),projects:[],past:[],future:[],status:'保存データを確認中',ready:false,
    initialize:async ()=>{
      try {
        let migrationWarning=false;
        try{await migrateLegacy();}catch{migrationWarning=true;}
        const {invalid}=await reload();
        set({ready:true,status:migrationWarning||invalid?'一部の保存データを読み込めませんでした':'未保存'});
      } catch {set({ready:true,status:'ブラウザーの保存領域にアクセスできません。'});}
    },
    refresh:async ()=>{await reload().catch(()=>{});},
    open:plan=>{
      const record=get().projects.find(item=>item.id===plan.id);
      if(record)known.set(record.id,record.savedAt);
      set({plan,past:[],future:[],status:record?'保存済みの間取りを開きました':'未保存'});
    },
    commit:plan=>{
      const state=get();
      if(state.plan!==plan)apply(plan,[...state.past.slice(-99),state.plan],[]);
    },
    undo:()=>{
      const state=get(),previous=state.past.at(-1);
      if(previous)apply(previous,state.past.slice(0,-1),[state.plan,...state.future]);
    },
    redo:()=>{
      const state=get(),next=state.future[0];
      if(next)apply(next,[...state.past,state.plan],state.future.slice(1));
    },
    save:async()=>{await persist(get().plan);},
    remove:async id=>{
      cancel(id);
      try{
        await inOrder(id,()=>deleteProject(id));
        known.delete(id);
        set(state=>({
          projects:state.projects.filter(record=>record.id!==id),
          ...(state.plan.id===id?{plan:newPlan(),past:[],future:[]}:{}),
          status:'保存データを削除しました'
        }));
        return true;
      }catch{set({status:'保存データを削除できませんでした。'});return false;}
    },
    duplicate:async plan=>{
      const copy={...plan,id:newId(),name:plan.name.slice(0,76)+' の複製'};
      return await persist(copy)?copy:null;
    }
  };
});
