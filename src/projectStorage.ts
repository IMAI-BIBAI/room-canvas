import { parsePlan, STORAGE_KEY, type Plan } from './model';

export type SavedProject={id:string;plan:Plan;savedAt:number};
const databaseName='room-canvas.projects';
const storeName='projects';
let opening:Promise<IDBDatabase>|undefined;

function database(){
  if(!opening){
    opening=new Promise<IDBDatabase>((resolve,reject)=>{
      const request=indexedDB.open(databaseName,1);
      request.onupgradeneeded=()=>request.result.createObjectStore(storeName,{keyPath:'id'});
      request.onsuccess=()=>{
        const db=request.result;
        db.onversionchange=()=>{db.close();opening=undefined;};
        resolve(db);
      };
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(Error('別のタブが保存領域を使用しています。'));
    }).catch(error=>{opening=undefined;throw error;});
  }
  return opening;
}

async function transact<T>(mode:IDBTransactionMode,create:(store:IDBObjectStore)=>IDBRequest<T>){
  const db=await database();
  return new Promise<T>((resolve,reject)=>{
    const transaction=db.transaction(storeName,mode);
    const request=create(transaction.objectStore(storeName));
    transaction.oncomplete=()=>resolve(request.result);
    transaction.onabort=()=>reject(transaction.error??request.error??Error('保存処理が中断されました。'));
    transaction.onerror=()=>reject(transaction.error??request.error);
  });
}

export const writeProject=(record:SavedProject)=>transact('readwrite',store=>store.put(record));
// 保存先の記録が、こちらが読み込んだ版（expected。新規なら undefined）のままのときだけ書き込む。
// 別のタブが先に保存・削除していれば書き込まずに 'conflict' を返す。読み取りと書き込みは同じ処理単位で行う。
export async function writeProjectIf(record:SavedProject,expected:number|undefined){
  const db=await database();
  return new Promise<'saved'|'conflict'>((resolve,reject)=>{
    const transaction=db.transaction(storeName,'readwrite');
    const store=transaction.objectStore(storeName);
    let outcome:'saved'|'conflict'='saved';
    const read=store.get(record.id);
    read.onsuccess=()=>{
      const current=read.result as SavedProject|undefined;
      if(current?.savedAt!==expected){outcome='conflict';return;}
      store.put(record);
    };
    transaction.oncomplete=()=>resolve(outcome);
    transaction.onabort=()=>reject(transaction.error??Error('保存処理が中断されました。'));
    transaction.onerror=()=>reject(transaction.error);
  });
}
export const deleteProject=(id:string)=>transact('readwrite',store=>store.delete(id));
export async function listProjects(){
  const records:SavedProject[]=await transact('readonly',store=>store.getAll());
  const valid=records.flatMap(record=>{
    try { const plan=parsePlan(record.plan);return typeof record.savedAt==='number'&&record.id===plan.id?[record]:[]; }
    catch { return []; }
  });
  return {records:valid,invalid:records.length-valid.length};
}

export async function migrateLegacy(){
  let raw:string|null;
  try{raw=localStorage.getItem(STORAGE_KEY);}catch{return false;}
  if(!raw)return false;
  const plan=parsePlan(JSON.parse(raw));
  const {records}=await listProjects();
  if(!records.some(record=>record.id===plan.id))await writeProject({id:plan.id,plan,savedAt:Date.now()});
  // Only clear after confirmation from the IndexedDB transaction.
  try{localStorage.removeItem(STORAGE_KEY);}catch{/* A later open safely skips a migrated ID. */}
  return true;
}
