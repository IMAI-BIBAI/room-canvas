import type { FloorSurface, WallSurface } from './surfaces';
import type { Plan, Point } from './model';
import { footprint } from './geometry';

export type Room = {id:string;name?:string;vertices:Point[];ceilingHeight:number;wallThickness:number;floorMaterial?:FloorSurface;wallMaterial?:WallSurface};
// faces：部屋の外周の壁で、両面それぞれに接する部屋の壁材（null は既定の壁材、項目なしは部屋のない面）。
// positive は始点→終点の向きに対して左手側（3Dでは壁のローカル +Z 側）。
export type WallFaces = {positive?:WallSurface|null;negative?:WallSurface|null};
export type Wall = {id:string;start:Point;end:Point;thickness:number;height:number;partition?:boolean;material?:WallSurface;faces?:WallFaces};
export type Opening = {id:string;wallId:string;type:'door'|'window';offset:number;width:number;height:number;sill:number;hinge:'start'|'end';swing:'left'|'right'};

export const roomsOf=(plan:Plan)=>[plan.room,...(plan.rooms??[])];
const sub=(a:Point,b:Point)=>({x:a.x-b.x,y:a.y-b.y});
const cross=(a:Point,b:Point)=>a.x*b.y-a.y*b.x;
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
const length=(a:Point)=>Math.hypot(a.x,a.y);
const equal=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
const between=(p:Point,a:Point,b:Point)=>cross(sub(b,a),sub(p,a))===0&&dot(sub(p,a),sub(p,b))<=0;
export const edges=(points:Point[])=>points.map((start,i)=>({start,end:points[(i+1)%points.length]}));
export const polygonArea=(points:Point[])=>Math.abs(edges(points).reduce((sum,{start,end})=>sum+cross(start,end),0))/2;
export const floorArea=(plan:Plan)=>roomsOf(plan).reduce((sum,room)=>sum+polygonArea(room.vertices),0)/1e6;
export function bounds(points:Point[]){
  const minX=Math.min(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y));
  const maxX=Math.max(...points.map(p=>p.x)),maxY=Math.max(...points.map(p=>p.y));
  return {minX,minY,maxX,maxY,width:maxX-minX,depth:maxY-minY};
}
export const planBounds=(plan:Plan)=>bounds([...roomsOf(plan).flatMap(room=>room.vertices),...(plan.walls??[]).flatMap(wall=>[wall.start,wall.end])]);
// 表示範囲：部屋と壁に加え、部屋の外に置いた家具も含める（家具を見失わないように）。
export const contentBounds=(plan:Plan)=>bounds([...roomsOf(plan).flatMap(room=>room.vertices),
  ...(plan.walls??[]).flatMap(wall=>[wall.start,wall.end]),...plan.items.flatMap(footprint)]);
export const rectangle=(x:number,y:number,w:number,d:number):Point[]=>[{x,y},{x:x+w,y},{x:x+w,y:y+d},{x,y:y+d}];
export function pointInside(point:Point,vertices:Point[],boundary=true){
  let inside=false;
  for(const {start:a,end:b} of edges(vertices)){
    if(between(point,a,b))return boundary;
    if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}
function crosses(a:Point,b:Point,c:Point,d:Point){
  return cross(sub(b,a),sub(c,a))*cross(sub(b,a),sub(d,a))<0&&
    cross(sub(d,c),sub(a,c))*cross(sub(d,c),sub(b,c))<0;
}
export function validPolygon(points:Point[]){
  if(points.length<3||points.length>24||points.some(p=>!Number.isInteger(p.x)||!Number.isInteger(p.y)||Math.abs(p.x)>100000||Math.abs(p.y)>100000)||
    new Set(points.map(p=>p.x+','+p.y)).size!==points.length||polygonArea(points)<250000)return false;
  const lines=edges(points);
  return lines.every(({start:a,end:b},i)=>lines.every(({start:c,end:d},j)=>
    i===j||((i+1)%lines.length===j&&!between(d,a,b)&&!between(a,c,d))||
    ((j+1)%lines.length===i&&!between(b,c,d)&&!between(c,a,b))||
    (!crosses(a,b,c,d)&&![between(a,c,d),between(b,c,d),between(c,a,b),between(d,a,b)].some(Boolean))));
}
export function roomOverlap(first:Point[],second:Point[]){
  const a=edges(first),b=edges(second);
  if(a.some(x=>b.some(y=>crosses(x.start,x.end,y.start,y.end))))return true;
  const interiorWitnesses=(points:Point[])=>edges(points).flatMap(({start,end})=>{
    const v=sub(end,start),s=length(v),mid={x:(start.x+end.x)/2,y:(start.y+end.y)/2};
    const n={x:v.y/s*.01,y:-v.x/s*.01};
    return [{x:mid.x+n.x,y:mid.y+n.y},{x:mid.x-n.x,y:mid.y-n.y}].filter(p=>pointInside(p,points,false));
  });
  return first.some(p=>pointInside(p,second,false))||second.some(p=>pointInside(p,first,false))||
    interiorWitnesses(first).some(p=>pointInside(p,second,false))||interiorWitnesses(second).some(p=>pointInside(p,first,false));
}
export const wallLength=(wall:Wall)=>length(sub(wall.end,wall.start));
export const pointOnWall=(wall:Wall,offset:number)=>{
  const factor=offset/wallLength(wall);
  return {x:wall.start.x+(wall.end.x-wall.start.x)*factor,y:wall.start.y+(wall.end.y-wall.start.y)*factor};
};

export function wallsOf(plan:Plan):Wall[]{
  const raw=roomsOf(plan).flatMap(room=>edges(room.vertices).map(edge=>({...edge,height:room.ceilingHeight,thickness:room.wallThickness,material:room.wallMaterial,room:room.vertices})));
  const allPoints=raw.map(edge=>edge.start);
  const result=new Map<string,Wall>();
  for(const edge of raw){
    const vector=sub(edge.end,edge.start);
    const points=[...new Map(allPoints.filter(p=>between(p,edge.start,edge.end)).map(p=>[p.x+','+p.y,p])).values()]
      .sort((a,b)=>dot(sub(a,edge.start),vector)-dot(sub(b,edge.start),vector));
    for(let i=1;i<points.length;i++){
      const [start,end]=[points[i-1],points[i]].sort((a,b)=>a.x-b.x||a.y-b.y);
      if(equal(start,end))continue;
      const id='edge:'+start.x+','+start.y+':'+end.x+','+end.y;
      const prior=result.get(id);
      // 部屋が壁のどちら側にあるかを調べ、その面に部屋の壁材を割り当てる（境目の壁は両面で素材が異なりうる）。
      const v=sub(end,start),size=length(v);
      const probe={x:(start.x+end.x)/2-v.y/size,y:(start.y+end.y)/2+v.x/size};
      const side=pointInside(probe,edge.room,false)?'positive':'negative';
      const faces={...prior?.faces,[side]:edge.material??null};
      result.set(id,{id,start,end,material:prior?.material??edge.material,faces,height:Math.max(edge.height,prior?.height??0),thickness:Math.max(edge.thickness,prior?.thickness??0)});
    }
  }
  return [...result.values(),...(plan.walls??[])];
}
export function validWall(wall:Wall){
  return [wall.start,wall.end].every(p=>Number.isInteger(p.x)&&Number.isInteger(p.y)&&Math.abs(p.x)<=100000&&Math.abs(p.y)<=100000)&&
    wallLength(wall)>=100&&Number.isInteger(wall.thickness)&&wall.thickness>=30&&wall.thickness<=800&&
    Number.isInteger(wall.height)&&wall.height>=500&&wall.height<=20000;
}
export function validOpening(opening:Opening,wall:Wall,others:Opening[]){
  return [opening.offset,opening.width,opening.height,opening.sill].every(Number.isInteger)&&
    opening.offset>=0&&opening.width>=100&&opening.height>=100&&opening.sill>=0&&
    (opening.type==='window'||opening.sill===0)&&opening.offset+opening.width<=wallLength(wall)+1e-7&&
    opening.height+opening.sill<=wall.height&&others.every(other=>other.id===opening.id||other.wallId!==wall.id||
      other.offset+other.width<=opening.offset||opening.offset+opening.width<=other.offset);
}
export function missingOpenings(plan:Plan){
  const walls=new Map(wallsOf(plan).map(wall=>[wall.id,wall]));
  return (plan.openings??[]).filter(opening=>{
    const wall=walls.get(opening.wallId);
    return !wall||!validOpening(opening,wall,plan.openings??[]);
  });
}

// 点が線分上（誤差0.5mm以内）にあれば、始点からの距離を返す。
function along(point:Point,start:Point,end:Point){
  const v=sub(end,start),size=length(v);
  if(!size)return null;
  const t=dot(sub(point,start),v)/size;
  return Math.abs(cross(v,sub(point,start)))/size<=.5&&t>=-.5&&t<=size+.5?t:null;
}
// 窓・ドアの両端 a→b を含む壁を探して付け直す。壁の向きが逆なら蝶番と開閉方向も入れ替え、実際の向きを保つ。
function placeOpening(opening:Opening,a:Point,b:Point,walls:Wall[]):Opening|null{
  for(const wall of walls){
    const ta=along(a,wall.start,wall.end),tb=along(b,wall.start,wall.end);
    if(ta===null||tb===null)continue;
    const reversed=tb<ta;
    const placed:Opening={...opening,wallId:wall.id,offset:Math.round(Math.min(ta,tb)),
      hinge:reversed?(opening.hinge==='start'?'end':'start'):opening.hinge,
      swing:reversed?(opening.swing==='left'?'right':'left'):opening.swing};
    if(validOpening(placed,wall,[]))return placed;
  }
  return null;
}
// 窓・ドアがあった部屋の辺を探し、形が変わった後の同じ辺に、辺に対する割合を保って置き直す。
function followEdge(opening:Opening,a:Point,b:Point,before:Plan,newRooms:Map<string,Room>,newWalls:Wall[]):Opening|null{
  for(const room of roomsOf(before)){
    const target=newRooms.get(room.id);
    if(!target||target.vertices.length!==room.vertices.length)continue;
    const oldEdges=edges(room.vertices),newEdges=edges(target.vertices);
    for(let index=0;index<oldEdges.length;index++){
      const edge=oldEdges[index];
      const ta=along(a,edge.start,edge.end),tb=along(b,edge.start,edge.end);
      if(ta===null||tb===null)continue;
      const fresh=newEdges[index],direction=sub(fresh.end,fresh.start);
      const oldSize=length(sub(edge.end,edge.start)),newSize=length(direction);
      if(opening.width>newSize)continue;
      const half=opening.width/2,sign=tb>=ta?1:-1;
      const center=Math.min(newSize-half,Math.max(half,(ta+tb)/2/oldSize*newSize));
      const at=(distance:number)=>({x:fresh.start.x+direction.x/newSize*distance,y:fresh.start.y+direction.y/newSize*distance});
      const placed=placeOpening(opening,at(center-sign*half),at(center+sign*half),newWalls);
      if(placed)return placed;
    }
  }
  return null;
}
// 部屋の形が変わって壁のIDが変わったとき、窓・ドアを新しい壁へ付け替える。
// 1. 元の位置を含む壁が残っていれば、同じ位置のまま移す（壁が伸びた・分かれた場合）。
// 2. 壁が動いた場合は、同じ部屋の同じ辺に、辺に対する割合を保って付け直す。
// どちらでも置けない窓・ドアは元のまま返し、missingOpenings で検出される。
export function carryOpenings(before:Plan,after:Plan):Plan{
  const openings=after.openings??[];
  if(!openings.length)return after;
  const oldWalls=new Map(wallsOf(before).map(wall=>[wall.id,wall]));
  const newWalls=wallsOf(after);
  const newById=new Map(newWalls.map(wall=>[wall.id,wall]));
  const newRooms=new Map(roomsOf(after).map(room=>[room.id,room]));
  let changed=false;
  const next=openings.map(opening=>{
    const current=newById.get(opening.wallId);
    if(current&&validOpening(opening,current,[]))return opening;
    const wall=oldWalls.get(opening.wallId);
    if(!wall)return opening;
    const a=pointOnWall(wall,opening.offset),b=pointOnWall(wall,opening.offset+opening.width);
    const moved=placeOpening(opening,a,b,newWalls)??followEdge(opening,a,b,before,newRooms,newWalls);
    if(!moved)return opening;
    changed=true;
    return moved;
  });
  return changed?{...after,openings:next}:after;
}

export const templates = {
  '1R':[['居室',0,0,4500,3600]],
  '1K':[['居室',0,0,4000,3600],['キッチン',4000,0,1800,2400]],
  '1DK':[['居室',0,0,4000,3600],['ダイニングキッチン',4000,0,2800,3600]],
  '1LDK':[['LDK',0,0,4900,4000],['寝室',4900,0,3400,3300]],
  '2LDK':[['LDK',0,0,5000,4200],['寝室1',5000,0,3400,3000],['寝室2',5000,3000,3400,3200]],
  '3LDK':[['LDK',0,0,5100,4200],['寝室1',5100,0,3500,3100],['寝室2',5100,3100,3500,3000],['寝室3',0,4200,3700,3000]]
} as const;

export function wallIntervals(wall:Wall,openings:Opening[],onlyDoors=false) {
  const slots=openings.filter(item=>item.wallId===wall.id&&(!onlyDoors||item.type==='door')).sort((a,b)=>a.offset-b.offset);
  const slices:{from:number;to:number;opening?:Opening}[]=[];
  let cursor=0;
  for(const opening of slots){
    if(opening.offset>cursor)slices.push({from:cursor,to:opening.offset});
    slices.push({from:opening.offset,to:opening.offset+opening.width,opening});
    cursor=opening.offset+opening.width;
  }
  if(cursor<wallLength(wall))slices.push({from:cursor,to:wallLength(wall)});
  return slices;
}

export function wallFootprint(wall:Wall,from:number,to:number):Point[] {
  const start=pointOnWall(wall,from),end=pointOnWall(wall,to);
  const direction=sub(wall.end,wall.start);
  const size=length(direction);
  const x=-direction.y/size*wall.thickness/2,y=direction.x/size*wall.thickness/2;
  return [{x:start.x+x,y:start.y+y},{x:end.x+x,y:end.y+y},{x:end.x-x,y:end.y-y},{x:start.x-x,y:start.y-y}];
}
