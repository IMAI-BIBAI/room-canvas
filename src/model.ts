import { floorSurfaces, wallSurfaces } from './surfaces';
import { bounds, missingOpenings, roomOverlap, validPolygon, validWall, type Opening, type Room, type Wall } from './floorplan';
import { catalog, materials, type Catalog, type MaterialId } from './catalog';
export { catalog, type Catalog } from './catalog';
export type Point = { x: number; y: number };
export type Item = Point & { id: string; catalogId: string; width: number; depth: number; height: number; rotation: number; color: string; material?: MaterialId; locked?: boolean; elevation?: number };
export type Plan = { schemaVersion: 1; id: string; name: string; room: Room; rooms?: Room[]; walls?: Wall[]; openings?: Opening[]; items: Item[]; grid: boolean; snap: boolean };
export const gridInterval = 100;
// 画面で家具を置ける座標の範囲（部屋・壁と同じ ±100,000mm）。以前の保存データは読み込み時に ±1,000,000mm まで受け付ける。
export const itemLimit = 100000;
export const clampCoordinate = (value: number) => Math.min(itemLimit, Math.max(-itemLimit, value));
export const vertices = (w: number, d: number): Plan['room']['vertices'] => [{x:0,y:0},{x:w,y:0},{x:w,y:d},{x:0,y:d}];
export const dimensions = (plan: Plan) => bounds(plan.room.vertices);
export const area = ({width,depth}: ReturnType<typeof dimensions>) => width*depth/1_000_000;
export const snapPoint = (point: Point) => ({x:Math.round(point.x/gridInterval)*gridInterval,y:Math.round(point.y/gridInterval)*gridInterval});
export const rotation = (angle: number) => ((angle%360)+360)%360;
export const newId = () => globalThis.crypto.randomUUID();
export function furniture(type: Catalog, position: Point): Item {
  return {...position,id:newId(),catalogId:type.id,width:type.width,depth:type.depth,height:type.height,rotation:0,color:type.color,material:'standard',locked:false,elevation:0};
}
export function newPlan(example = false): Plan {
  return {schemaVersion:1,id:newId(),name:example?'リビングのサンプル':'名称未設定の間取り',
    room:{id:newId(),name:'部屋 1',vertices:vertices(4500,3600),ceilingHeight:2400,wallThickness:100},grid:true,snap:true,
    items:example?[furniture(catalog[0],{x:1250,y:1050}),furniture(catalog[2],{x:1250,y:2200}),furniture(catalog[7],{x:1250,y:3200}),{...furniture(catalog[9],{x:3950,y:2550}),rotation:90}]:[]};
}
export const STORAGE_KEY = 'room-canvas.layout.v1';
const numberIn = (n: unknown, min: number, max: number) => typeof n==='number' && Number.isInteger(n) && n>=min && n<=max;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value==='object' && !Array.isArray(value);
export function parsePlan(data: unknown): Plan {
  if (!object(data) || data.schemaVersion !== 1 || typeof data.id!=='string' || typeof data.name!=='string' ||
      !data.name.trim() || data.name.length>80 || typeof data.grid!=='boolean' || typeof data.snap!=='boolean' ||
      !object(data.room) || !Array.isArray(data.items)) throw Error('保存された間取りの形式を確認できません。');
  if(data.rooms!==undefined&&!Array.isArray(data.rooms)||data.walls!==undefined&&!Array.isArray(data.walls)||
      data.openings!==undefined&&!Array.isArray(data.openings)) throw Error('間取りの形式が無効です。');
  if(data.items.length>500||(Array.isArray(data.rooms)&&data.rooms.length>19)||
    (Array.isArray(data.walls)&&data.walls.length>500)||(Array.isArray(data.openings)&&data.openings.length>500)) throw Error('間取りデータの件数が上限を超えています。');
  const rooms=[data.room,...(Array.isArray(data.rooms)?data.rooms:[])];
  const roomIds=new Set<string>();
  for(const room of rooms){
    if(!object(room)||typeof room.id!=='string'||roomIds.has(room.id)||
      room.name!==undefined&&(typeof room.name!=='string'||!room.name.trim()||room.name.length>40)||
      room.floorMaterial!==undefined&&(typeof room.floorMaterial!=='string'||!Object.hasOwn(floorSurfaces,room.floorMaterial))||
      room.wallMaterial!==undefined&&(typeof room.wallMaterial!=='string'||!Object.hasOwn(wallSurfaces,room.wallMaterial))||
      !numberIn(room.ceilingHeight,500,20000)||!numberIn(room.wallThickness,30,800)||
      !Array.isArray(room.vertices)||!room.vertices.every(p=>object(p)&&numberIn(p.x,-100000,100000)&&numberIn(p.y,-100000,100000))||
      !validPolygon(room.vertices))throw Error('部屋の形状が無効です。');
    roomIds.add(room.id);
  }
  const typedRooms=rooms as Room[];
  if(typedRooms.some((room,index)=>typedRooms.slice(index+1).some(other=>roomOverlap(room.vertices,other.vertices)))) throw Error('部屋が重なっています。');
  const walls=Array.isArray(data.walls)?data.walls:[];
  const wallIds=new Set<string>();
  for(const wall of walls){
    if(!object(wall)||typeof wall.id!=='string'||wallIds.has(wall.id)||wall.partition!==true||
      !object(wall.start)||!object(wall.end)||!validWall(wall as Wall)||
      wall.material!==undefined&&(typeof wall.material!=='string'||!Object.hasOwn(wallSurfaces,wall.material)))throw Error('壁の保存データが無効です。');
    wallIds.add(wall.id);
  }
  const openings=Array.isArray(data.openings)?data.openings:[];
  const openingIds=new Set<string>();
  for(const opening of openings){
    if(!object(opening)||typeof opening.id!=='string'||openingIds.has(opening.id)||
       typeof opening.wallId!=='string'||!['door','window'].includes(String(opening.type))||
       !['start','end'].includes(String(opening.hinge))||!['left','right'].includes(String(opening.swing)))throw Error('開口部の保存データが無効です。');
    openingIds.add(opening.id);
  }
  if(missingOpenings(data as unknown as Plan).length)throw Error('窓やドアの位置が無効です。');
  const ids=new Set<string>();
  for (const item of data.items) {
    if (!object(item) || typeof item.id!=='string' || ids.has(item.id) || !catalog.some(entry=>entry.id===item.catalogId) ||
        !numberIn(item.x,-1000000,1000000) || !numberIn(item.y,-1000000,1000000) ||
        !['width','depth','height'].every(k=>numberIn(item[k],1,20000)) ||
        typeof item.rotation!=='number' || !Number.isFinite(item.rotation) || item.rotation<0 || item.rotation>=360 ||
        item.elevation!==undefined && !numberIn(item.elevation,0,20000) ||
        item.locked!==undefined && typeof item.locked!=='boolean' || item.material!==undefined && (typeof item.material!=='string' || !Object.hasOwn(materials,item.material)) ||
        typeof item.color!=='string' || !/^#[0-9a-f]{6}$/i.test(item.color)) throw Error('家具の保存データが無効です。');
    ids.add(item.id);
  }
  return data as Plan;
}
