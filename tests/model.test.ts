import { detectOverlaps, footprint, furnitureGap, overlaps } from '../src/geometry';
import { describe, expect, it } from 'vitest';
import { area, catalog, dimensions, furniture, newPlan, parsePlan, rotation, snapPoint, vertices } from '../src/model';

describe('Room Canvas', () => {
  it('uses inner dimensions and square metres', () => {
    const plan = newPlan();
    expect(area(dimensions(plan))).toBe(16.2);
    plan.room.vertices=vertices(5000,4000);
    expect(area(dimensions(plan))).toBe(20);
  });
  it('rounds positions to the 100 mm grid and preserves fractional angles', () => {
    expect(snapPoint({x:154,y:222})).toEqual({x:200,y:200});
    expect(rotation(-45.5)).toBe(314.5);
  });
  it('round-trips an editable layout', () => {
    const plan=newPlan();
    plan.items.push(furniture(catalog[0],{x:2100,y:1200}));
    expect(parsePlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
  });
  it('rejects incompatible versions, inconsistent geometry and duplicate IDs', () => {
    const plan=newPlan(true);
    expect(()=>parsePlan({...plan,schemaVersion:2})).toThrow();
    expect(()=>parsePlan({...plan,items:[plan.items[0],plan.items[0]]})).toThrow();
    plan.room.vertices[1]=plan.room.vertices[3];
    expect(()=>parsePlan(plan)).toThrow();
  });
});

import { furnitureTransform, floorRotation } from '../src/coordinates3d';

it('maps the same furniture dimensions and bottom centre into the 3D scene',()=>{
  const item={...furniture(catalog[0],{x:1200,y:2400}),rotation:90};
  expect(furnitureTransform(item)).toEqual({ position:[1.2,0,2.4],angle:-Math.PI/2,size:[1.6,.8,.8] });
  expect(floorRotation(45)).toBe(-Math.PI/4);
});
describe('rotated furniture footprints',()=>{
  it('warns about overlapping items but allows edge contact',()=>{
    const first=furniture(catalog[0],{x:0,y:0});
    const rotated={...furniture(catalog[0],{x:600,y:100}),rotation:45};
    expect(detectOverlaps([first,rotated]).size).toBe(2);
    expect(detectOverlaps([first,{...rotated,x:1600,y:0,rotation:0}]).size).toBe(0);
  });
  it('measures the shortest edge gap and preserves stage-two stored layouts',()=>{
    const old=newPlan();
    const a=furniture(catalog[0],{x:0,y:0});
    const b=furniture(catalog[0],{x:1900,y:0});
    expect(furnitureGap(footprint(a),footprint(b)).distance).toBe(300);
    const {material,locked,...previous}=a;
    old.items.push(previous);
    expect(parsePlan(JSON.parse(JSON.stringify(old))).items[0]).toEqual(previous);
  });
});

import { carryOpenings, floorArea, missingOpenings, rectangle, roomOverlap, validOpening, validPolygon, wallsOf, type Opening } from '../src/floorplan';

describe('multi-room floor plan',()=>{
  it('keeps shared wall segments unique even for a partial join',()=>{
    const plan=newPlan();
    plan.rooms=[{...plan.room,id:'second',vertices:rectangle(4500,0,2000,2400)}];
    expect(roomOverlap(plan.room.vertices,plan.rooms[0].vertices)).toBe(false);
    expect(wallsOf(plan).filter(wall=>wall.start.x===4500&&wall.end.x===4500)).toHaveLength(2);
    expect(floorArea(plan)).toBe(21);
    expect(parsePlan(plan)).toEqual(plan);
  });
  it('accepts an L shape and rejects a crossing polygon and overlapping rooms',()=>{
    expect(validPolygon([{x:0,y:0},{x:4000,y:0},{x:4000,y:1400},{x:2000,y:1400},{x:2000,y:3200},{x:0,y:3200}])).toBe(true);
    expect(validPolygon([{x:0,y:0},{x:4000,y:3200},{x:0,y:3200},{x:4000,y:0}])).toBe(false);
    expect(roomOverlap(rectangle(0,0,1000,1000),rectangle(500,0,1500,1000))).toBe(true);
  });
  it('accepts a contained door, rejects overlapping apertures and detects a removed wall',()=>{
    const plan=newPlan();
    const wall=wallsOf(plan)[0];
    const door:Opening={id:'door',wallId:wall.id,type:'door',offset:100,width:800,height:1950,sill:0,hinge:'start',swing:'left'};
    expect(validOpening(door,wall,[])).toBe(true);
    expect(validOpening({...door,id:'other',offset:150},wall,[door])).toBe(false);
    plan.openings=[door];
    expect(missingOpenings(plan)).toHaveLength(0);
    plan.room.vertices=rectangle(1000,0,4000,3600);
    expect(missingOpenings(plan)).toEqual([door]);
  });
});

describe('窓・ドアを部屋の形の変更に追従させる',()=>{
  const withOpenings=()=>{
    const plan=newPlan();
    const top=wallsOf(plan).find(wall=>wall.start.y===0&&wall.end.y===0)!;
    const right=wallsOf(plan).find(wall=>wall.start.x===4500&&wall.end.x===4500)!;
    plan.openings=[
      {id:'window',wallId:top.id,type:'window',offset:3500,width:800,height:1000,sill:850,hinge:'start',swing:'left'},
      {id:'door',wallId:right.id,type:'door',offset:500,width:800,height:2000,sill:0,hinge:'end',swing:'right'},
    ];
    return plan;
  };
  const resized=(plan:ReturnType<typeof newPlan>,width:number,depth:number)=>
    carryOpenings(plan,{...plan,room:{...plan.room,vertices:rectangle(0,0,width,depth)}});

  it('部屋を広げても窓・ドアが残る',()=>{
    const next=resized(withOpenings(),4800,3600);
    expect(missingOpenings(next)).toHaveLength(0);
    const walls=new Map(wallsOf(next).map(wall=>[wall.id,wall]));
    const [window,door]=next.openings!;
    expect(walls.get(window.wallId)).toMatchObject({start:{x:0,y:0},end:{x:4800,y:0}});
    expect(window.offset).toBe(3500);
    expect(walls.get(door.wallId)).toMatchObject({start:{x:4800,y:0},end:{x:4800,y:3600}});
    expect(door).toMatchObject({offset:500,hinge:'end',swing:'right'});
  });
  it('部屋を狭めると、窓は辺に対する割合を保って残る',()=>{
    const next=resized(withOpenings(),3000,2400);
    expect(missingOpenings(next)).toHaveLength(0);
    const [window,door]=next.openings!;
    expect(window.offset).toBe(Math.round(3900/4500*3000-400));
    expect(door.offset).toBe(Math.round(900/3600*2400-400));
  });
  it('隣に部屋をつなげても、分かれた壁にドアが残る',()=>{
    const plan=withOpenings();
    const next=carryOpenings(plan,{...plan,rooms:[{...plan.room,id:'second',vertices:rectangle(4500,0,3000,2000)}]});
    expect(missingOpenings(next)).toHaveLength(0);
    const door=next.openings!.find(item=>item.id==='door')!;
    expect(door.wallId).toBe('edge:4500,0:4500,2000');
    expect(door.offset).toBe(500);
  });
  it('どうしても収まらない窓は、削除の確認の対象として残す',()=>{
    const plan=withOpenings();
    plan.openings![0]={...plan.openings![0],offset:100,width:2000};
    const next=resized(plan,1500,3600);
    expect(missingOpenings(next).map(item=>item.id)).toEqual(['window']);
  });
});

import { makeWalkway, walkStep } from '../src/walk';

describe('interior movement and material data',()=>{
  it('blocks a wall and rotates through an adjacent room where a door provides enough clearance',()=>{
    const plan=newPlan();
    plan.rooms=[{...plan.room,id:'east',vertices:rectangle(4500,0,3500,3600)}];
    const shared=wallsOf(plan).find(wall=>wall.start.x===4500&&wall.end.x===4500)!;
    const start={x:4000,y:1500},delta={x:1000,y:0};
    expect(walkStep(start,delta,makeWalkway(plan,1600).free).x).toBeLessThan(4500);
    plan.openings=[{id:'opening',wallId:shared.id,type:'door',offset:1000,width:1000,height:2100,sill:0,hinge:'start',swing:'left'}];
    expect(walkStep(start,delta,makeWalkway(plan,1600).free).x).toBeCloseTo(5000);
    expect(walkStep(start,delta,makeWalkway(plan,2050).free).x).toBeLessThan(4500);
  });
  it('blocks furniture, allows floor rugs, and stores the new fields',()=>{
    const plan=newPlan();
    plan.room.floorMaterial='tile';plan.room.wallMaterial='sage';
    const item=furniture(catalog[0],{x:2000,y:1800});
    plan.items=[item];
    expect(makeWalkway(plan,1600).free(item)).toBe(false);
    const elevated={...item,id:'raised',elevation:1800};
    plan.items=[elevated];
    expect(makeWalkway(plan,1600).free(item)).toBe(true);
    expect(detectOverlaps([item,elevated]).size).toBe(0);
    plan.items=[{...item,height:15},elevated];
    expect(makeWalkway(plan,1600).free(item)).toBe(true);
    expect(parsePlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
  });
});

import { contentBounds, pointInside, pointOnWall, roomsOf } from '../src/floorplan';
import { createTutorialRoom } from '../src/tutorialRoom';

describe('検査・表示範囲・壁材の修正',()=>{
  it('間仕切りの素材が不正なJSONを読み込まない',()=>{
    const plan=newPlan();
    const wall={id:'p',partition:true,start:{x:0,y:0},end:{x:1000,y:0},thickness:100,height:2400};
    expect(()=>parsePlan(JSON.parse(JSON.stringify({...plan,walls:[{...wall,material:'nope'}]})))).toThrow();
    expect(()=>parsePlan(JSON.parse(JSON.stringify({...plan,walls:[{...wall,material:'sage'}]})))).not.toThrow();
  });
  it('表示範囲に部屋の外の家具を含める',()=>{
    const plan=newPlan();
    plan.items=[furniture(catalog[0],{x:20000,y:1000})];
    expect(contentBounds(plan).maxX).toBe(20800);
    expect(contentBounds(plan).minX).toBe(0);
  });
  it('境目の壁の両面に、それぞれの部屋の壁材を割り当てる',()=>{
    const plan=newPlan();
    plan.room.wallMaterial='sage';
    plan.rooms=[{...plan.room,id:'east',wallMaterial:undefined,vertices:rectangle(4500,0,3000,3600)}];
    const shared=wallsOf(plan).find(wall=>wall.start.x===4500&&wall.end.x===4500)!;
    // 始点(4500,0)→終点(4500,3600)の左手側（positive）は x が小さい側＝最初の部屋。
    expect(shared.faces).toEqual({positive:'sage',negative:null});
    const outer=wallsOf(plan).find(wall=>wall.start.x===0&&wall.end.x===0)!;
    expect(outer.faces).toEqual({negative:'sage'});
  });
  it('見学用の部屋の窓・ドアがすべて壁に収まる',()=>{
    const tour=createTutorialRoom();
    expect(tour.openings).toHaveLength(6);
    expect(missingOpenings(tour)).toHaveLength(0);
  });
  it('見学用の部屋で家具が重ならず、部屋からはみ出さず、ドアの開く範囲にも置かれない',()=>{
    const tour=createTutorialRoom();
    // ラグは他の家具の下に敷くものなので、重なりの確認から外す。
    const solid=tour.items.filter(item=>item.catalogId!=='rug');
    for(let i=0;i<solid.length;i++)for(let j=i+1;j<solid.length;j++)
      expect(overlaps(footprint(solid[i]),footprint(solid[j])),solid[i].catalogId+' と '+solid[j].catalogId).toBe(false);
    const rooms=roomsOf(tour);
    for(const item of tour.items)
      expect(footprint(item).every(point=>rooms.some(room=>pointInside(point,room.vertices))),item.catalogId).toBe(true);
    // ドアの開く範囲（扇形）の中の点を細かく取り、どの家具の範囲にも入らないことを確かめる。
    const walls=wallsOf(tour);
    for(const door of (tour.openings??[]).filter(opening=>opening.type==='door')){
      const wall=walls.find(item=>item.id===door.wallId)!;
      const a=pointOnWall(wall,door.offset),b=pointOnWall(wall,door.offset+door.width);
      const hinge=door.hinge==='start'?a:b,tip=door.hinge==='start'?b:a;
      const x=tip.x-hinge.x,y=tip.y-hinge.y;
      const angle=(door.swing==='left'?-1:1)*(door.hinge==='start'?1:-1)*Math.PI/2;
      for(let r=.1;r<=1;r+=.1)for(let k=0;k<=16;k++){
        const t=angle*k/16;
        const point={x:hinge.x+r*(x*Math.cos(t)-y*Math.sin(t)),y:hinge.y+r*(x*Math.sin(t)+y*Math.cos(t))};
        for(const item of solid)expect(pointInside(point,footprint(item)),item.catalogId+' がドアに当たる').toBe(false);
      }
    }
  });
});

import { placeRoom } from '../src/FloorplanPanel';
describe('部屋を追加する位置',()=>{
  const target={minX:0,minY:0,maxX:4800,maxY:3600};
  const base=rectangle(0,0,4800,3600);
  it('選んだ向きに、壁を共有して置く',()=>{
    expect(placeRoom('rectangle','right',target,[base])![0]).toEqual({x:4800,y:0});
    expect(placeRoom('rectangle','left',target,[base])![0]).toEqual({x:-3600,y:0});
    expect(placeRoom('rectangle','top',target,[base])![0]).toEqual({x:0,y:-3000});
    expect(placeRoom('rectangle','bottom',target,[base])![0]).toEqual({x:0,y:3600});
  });
  it('その場所に部屋があれば、同じ向きにずらして重ならないように置く',()=>{
    const right=rectangle(4800,0,3000,3000);
    const points=placeRoom('l','right',target,[base,right])!;
    expect(points[0]).toEqual({x:7800,y:0});
    expect([base,right].some(other=>roomOverlap(points,other))).toBe(false);
  });
});
