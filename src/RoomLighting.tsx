import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { PMREMGenerator, type DirectionalLight, type SpotLight } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getCatalog } from './catalog';
import { metres } from './coordinates3d';
import { planBounds, pointInside, pointOnWall, roomsOf, wallsOf } from './floorplan';
import type { Plan } from './model';
import { qualityOptions, type Quality } from './surfaces';

type Position=[number,number,number];
type WindowBeam={id:string;position:Position;target:Position;distance:number;intensity:number};

function windowBeams(plan:Plan):WindowBeam[]{
  const walls=new Map(wallsOf(plan).map(wall=>[wall.id,wall]));
  const rooms=roomsOf(plan);
  return (plan.openings??[]).flatMap(opening=>{
    const wall=walls.get(opening.wallId);
    if(opening.type!=='window'||!wall)return [];
    const point=pointOnWall(wall,opening.offset+opening.width/2);
    const dx=wall.end.x-wall.start.x,dy=wall.end.y-wall.start.y;
    const length=Math.hypot(dx,dy);
    if(!length)return [];
    const inset=wall.thickness/2+25;
    const sample=(distance:number,direction:number)=>({
      x:point.x-dy/length*distance*direction,y:point.y+dx/length*distance*direction
    });
    const sides=[1,-1].flatMap(direction=>{
      const inside=sample(inset,direction);
      const room=rooms.find(candidate=>pointInside(inside,candidate.vertices,false));
      if(!room)return [];
      let reach=inset;
      while(reach<3500&&pointInside(sample(reach+200,direction),room.vertices,false))reach+=200;
      return [{direction,reach}];
    });
    const side=sides.sort((a,b)=>b.reach-a.reach)[0];
    if(!side)return [];
    const source=sample(inset,side.direction),target=sample(inset+(side.reach-inset)*.64,side.direction);
    return [{id:opening.id,position:[metres(source.x),metres(opening.sill+opening.height*.62),metres(source.y)] as Position,
      target:[metres(target.x),.18,metres(target.y)] as Position,distance:Math.max(2.2,metres(side.reach)+.8),
      intensity:Math.min(30,10+opening.width*opening.height/100000)}];
  }).slice(0,4);
}

function WindowLight({beam}:{beam:WindowBeam}){
  const ref=useRef<SpotLight>(null);
  useEffect(()=>{
    ref.current?.target.position.set(...beam.target);
    ref.current?.target.updateMatrixWorld();
  },[beam]);
  return <spotLight ref={ref} position={beam.position} color="#e2ecff" intensity={beam.intensity}
    distance={beam.distance} angle={.78} penumbra={.95}/>;
}

function MaterialEnvironment(){
  const {gl,scene}=useThree();
  useEffect(()=>{
    const room=new RoomEnvironment();
    const generator=new PMREMGenerator(gl);
    const previous=scene.environment;
    const previousIntensity=scene.environmentIntensity;
    const texture=generator.fromScene(room,.05,.1,70,{size:128});
    scene.environment=texture.texture;
    scene.environmentIntensity=.72;
    room.dispose();
    generator.dispose();
    return ()=>{
      scene.environment=previous;
      scene.environmentIntensity=previousIntensity;
      texture.dispose();
    };
  },[gl,scene]);
  return null;
}

export function RoomLighting({plan,quality,light,daylight}:{plan:Plan;quality:Quality;light:boolean;daylight:boolean}){
  const key=useRef<DirectionalLight>(null);
  const fill=useRef<DirectionalLight>(null);
  const {minX,minY,width,depth}=planBounds(plan);
  const x=metres(minX+width/2),z=metres(minY+depth/2);
  const span=Math.max(metres(width),metres(depth),4);
  useEffect(()=>{
    for(const source of [key.current,fill.current]){
      if(!source)continue;
      source.target.position.set(x,0,z);
      source.target.updateMatrixWorld();
    }
  },[x,z,light]);
  const windows=useMemo(()=>windowBeams(plan),[plan]);
  const lamps=useMemo(()=>plan.items.filter(item=>getCatalog(item.catalogId)?.shape==='lamp').slice(0,4),[plan.items]);
  return <>
    {quality!=='low'&&(light||daylight)&&<MaterialEnvironment/>}
    <hemisphereLight color={daylight?'#f6f6ef':'#fff1db'} groundColor="#8d796b" intensity={light?1.2:.62}/>
    <directionalLight ref={key} position={[x-span*.62,span*2.2,z+span*.38]} color="#fff6e9"
      intensity={daylight?1.95:.30} castShadow={daylight&&quality!=='low'}
      shadow-mapSize={[qualityOptions[quality].shadowSize||512,qualityOptions[quality].shadowSize||512]}
      shadow-camera-left={-span} shadow-camera-right={span} shadow-camera-top={span} shadow-camera-bottom={-span}
      shadow-camera-near={.1} shadow-camera-far={span*5} shadow-normalBias={.009} shadow-radius={quality==='high'?11:6} shadow-intensity={.7}/>
    {light&&<directionalLight ref={fill} color="#ffdfbc" intensity={.55} position={[x+span*.35,span*.5,z-span*.47]}/>}
    {light&&quality!=='low'&&lamps.map(item=><pointLight key={item.id} position={[metres(item.x),metres((item.elevation??0)+item.height*.82),metres(item.y)]} color="#ffc587" intensity={15} distance={3.5}/>)}
    {daylight&&quality!=='low'&&windows.map(beam=><WindowLight key={beam.id} beam={beam}/>)}
  </>;
}
