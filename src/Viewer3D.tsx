import { floorColor, furnitureColor, isWetRoom, type Theme } from './theme';
import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei/core/OrbitControls.js';
import type { OrbitControls as OrbitController } from 'three-stdlib';
import { PCFShadowMap, Shape, type Group, type Mesh, type MeshStandardMaterial } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getCatalog, materials } from './catalog';
import { Box, Home, Minus, Plus, RotateCcw, ArrowUpToLine, Footprints, SlidersHorizontal } from 'lucide-react';
import type { Item, Plan } from './model';
import { planBounds, pointInside, pointOnWall, roomsOf, wallIntervals, wallsOf, type Opening, type Room, type Wall } from './floorplan';
import { furnitureTransform, metres } from './coordinates3d';

import { floorSurfaces, qualityOptions, wallSurfaces, type Quality, type WallSurface } from './surfaces';
import { contactShadowTexture, surfaceTexture } from './surfaceTextures';
import { RoomLighting } from './RoomLighting';
import { Joystick, WalkControls, type WalkPad, type WalkProgress } from './WalkControls';

import { canvasBlob } from './output';

type Position=[number,number,number];
type CaptureRegistration=(capture:null|(()=>Promise<Blob>))=>void;
function CaptureBridge({register}:{register:CaptureRegistration}) {
  const {gl,scene,camera}=useThree();
  useEffect(()=>{
    register(()=>{
      if(gl.getContext().isContextLost())return Promise.reject(Error('3D画面を取得できませんでした。'));
      gl.render(scene,camera);
      return canvasBlob(gl.domElement);
    });
    return ()=>register(null);
  },[gl,scene,camera,register]);
  return null;
}
type CameraAction='overview'|'top'|'closer'|'farther';
interface CameraRequest {action:CameraAction; revision:number}

function Part({size,position,color,surface,quality='medium'}:{size:Position;position:Position;color:string;surface?:WallSurface;quality?:Quality}) {
  const texture=surface&&quality!=='low'?surfaceTexture(surface):undefined;
  return <mesh position={position} castShadow receiveShadow>
    <boxGeometry args={size}/><meshStandardMaterial color={color} roughness={surface?wallSurfaces[surface].roughness:.84} map={texture??null} bumpMap={quality==='high'?texture??null:null} bumpScale={.015}/>
  </mesh>;
}

function FurnitureModel({item,quality,color}:{item:Item;quality:Quality;color:string}) {
  const shape=getCatalog(item.catalogId)?.shape ?? 'cabinet';
  const detailed=['sofa','table','bed','shelf','chair','plant','desk'].includes(shape);
  const path=import.meta.env.BASE_URL+'models/'+shape+'.glb'+(detailed?'?detail=3':'');
  const gltf=useLoader(GLTFLoader,path);
  const surface=item.material??'standard';
  const model=useMemo(()=>{
    const result=gltf.scene.clone(true);
    const changed=new Map<MeshStandardMaterial,MeshStandardMaterial>();
    result.traverse(object=>{
      if(!('isMesh' in object))return;
      const mesh=object as Mesh;
      mesh.castShadow=true;mesh.receiveShadow=true;
      const style=(material:MeshStandardMaterial)=>{
        if(material.name!=='finish')return material;
        const existing=changed.get(material);
        if(existing)return existing;
        const next=material.clone();
        next.color.set(color);
        next.roughness=materials[surface].roughness;
        next.metalness=materials[surface].metalness;
        const upholstery=['sofa','bed','chair','rug','ottoman'].includes(shape);
        const textureName=surface==='fabric'?'linen':surface==='wood'?'furnitureWood':surface==='leather'?'leather':
          surface==='standard'&&detailed&&shape!=='plant'?(upholstery?'linen':'furnitureWood'):null;
        if(textureName&&quality!=='low'){
          const texture=surfaceTexture(textureName);
          next.map=texture??null;
          next.bumpMap=quality==='high'?texture??null:null;
          next.bumpScale=textureName==='furnitureWood'?.002:.004;
        }
        next.envMapIntensity=surface==='metal'?.8:surface==='leather'?.55:.33;
        changed.set(material,next);
        return next;
      };
      mesh.material=Array.isArray(mesh.material)?mesh.material.map(m=>style(m as MeshStandardMaterial)):style(mesh.material as MeshStandardMaterial);
    });
    return {result,changed};
  },[gltf,color,surface,detailed,shape,quality]);
  useEffect(()=>()=>model.changed.forEach(material=>material.dispose()),[model]);
  return <primitive object={model.result}/>;
}

class FurnitureBoundary extends Component<{fallback:ReactNode;children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){ return {failed:true}; }
  render(){return this.state.failed?this.props.fallback:this.props.children;}
}

function Furniture({item,quality,theme}:{item:Item;quality:Quality;theme:Theme}) {
  const {position,angle,size:[w,h,d]}=furnitureTransform(item);
  const spec=getCatalog(item.catalogId);
  const color=spec?furnitureColor(spec,theme,item.color):item.color;
  const fallback=<Part size={[1,1,1]} position={[0,.5,0]} color={color}/>;
  return <group position={position} rotation={[0,angle,0]} scale={[w,h,d]}>
    <FurnitureBoundary fallback={fallback}>
      <Suspense fallback={fallback}><FurnitureModel color={color} item={item} quality={quality}/></Suspense>
    </FurnitureBoundary>
  </group>;
}

function FurnitureContactShadows({plan}:{plan:Plan}){
  const texture=contactShadowTexture();
  const rooms=roomsOf(plan);
  return plan.items.flatMap(item=>{
    if((item.elevation??0)>35||item.height<35)return [];
    const {position,angle,size:[width,,depth]}=furnitureTransform(item);
    const w=width/2+.085,d=depth/2+.085;
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const corners=[[-w,-d],[-w,d],[w,d],[w,-d]];
    if(!rooms.some(room=>corners.every(([x,z])=>pointInside({
      x:(position[0]+x*cos+z*sin)*1000,y:(position[2]-x*sin+z*cos)*1000
    },room.vertices))))return [];
    return [<group key={item.id} position={[position[0],.003,position[2]]} rotation={[0,angle,0]}>
      <mesh rotation={[-Math.PI/2,0,0]}>
        <planeGeometry args={[w*2,d*2]}/>
        <meshBasicMaterial color="#352b24" map={texture??null} transparent opacity={.29} depthWrite={false} polygonOffset polygonOffsetFactor={-1}/>
      </mesh>
    </group>];
  });
}

function RoomFloor({room,quality,foundation,theme}:{room:Room;quality:Quality;foundation:boolean;theme:Theme}){
  const surface=room.floorMaterial??(isWetRoom(room)?'tile':'oak');
  const style=floorSurfaces[surface];
  const texture=quality==='low'?undefined:surfaceTexture(surface);
  const shape=useMemo(()=>{
    const result=new Shape();
    room.vertices.forEach((point,index)=>{
      if(index===0)result.moveTo(metres(point.x),-metres(point.y));
      else result.lineTo(metres(point.x),-metres(point.y));
    });
    result.closePath();
    return result;
  },[room.vertices]);
  return <>
    {foundation&&<mesh position={[0,-.18,0]} rotation={[-Math.PI/2,0,0]} castShadow receiveShadow>
      <extrudeGeometry args={[shape,{depth:.175,bevelEnabled:false}]}/>
      <meshStandardMaterial color={theme.wall} roughness={.92}/>
    </mesh>}
    <mesh rotation={[-Math.PI/2,0,0]} receiveShadow><shapeGeometry args={[shape]}/><meshStandardMaterial color={floorColor(room,theme)}
      roughness={style.roughness} map={texture??null} bumpMap={quality==='high'?texture??null:null} bumpScale={.01}/></mesh>
  </>;
}

function RoomWall({wall,openings,perimeter,visible,interior,quality,theme}:{wall:Wall;openings:Opening[];perimeter:ReturnType<typeof planBounds>;visible:boolean;interior:boolean;quality:Quality;theme:Theme}){
  const group=useRef<Group>(null);
  const fullWall=useRef<Group>(null);
  const section=useRef<Group>(null);
  const height=metres(wall.height),thickness=metres(wall.thickness);
  // 両面の素材。部屋のない面は反対側と同じにする。両面が違えば、厚さ半分の板を2枚重ねて描く。
  const faces=wall.faces;
  const positive=faces?(faces.positive!==undefined?faces.positive:faces.negative):wall.material;
  const negative=faces?(faces.negative!==undefined?faces.negative:faces.positive):wall.material;
  const split=positive!==negative;
  const look=(material:WallSurface|null|undefined)=>{
    const known=typeof material==='string'&&Object.hasOwn(wallSurfaces,material)?material:null;
    return {color:known?wallSurfaces[known].color:theme.wallSurface,surface:known??'white' as WallSurface};
  };
  const slab=(width:number,x:number,bottom:number,length:number)=>split?<>
    <Part size={[width,length,thickness/2]} position={[x,bottom+length/2,thickness/4]} {...look(positive)} quality={quality}/>
    <Part size={[width,length,thickness/2]} position={[x,bottom+length/2,-thickness/4]} {...look(negative)} quality={quality}/>
  </>:<Part size={[width,length,thickness]} position={[x,bottom+length/2,0]} {...look(positive)} quality={quality}/>;
  const direction=Math.atan2(wall.end.y-wall.start.y,wall.end.x-wall.start.x);
  useFrame(({camera})=>{
    if(!group.current)return;
    const atX=wall.start.x===wall.end.x,atY=wall.start.y===wall.end.y;
    const nearest=atX&&((wall.start.x===perimeter.minX&&camera.position.x<metres(perimeter.minX))||
      (wall.start.x===perimeter.maxX&&camera.position.x>metres(perimeter.maxX)))||
      atY&&((wall.start.y===perimeter.minY&&camera.position.z<metres(perimeter.minY))||
      (wall.start.y===perimeter.maxY&&camera.position.z>metres(perimeter.maxY)));
    group.current.visible=visible;
    if(fullWall.current)fullWall.current.visible=interior||!nearest;
    if(section.current)section.current.visible=!interior&&nearest;
  });
  const intervals=wallIntervals(wall,openings);
  const cutHeight=Math.min(height,.38);
  const capDepth=Math.min(.025,cutHeight/4);
  const baseboard=(width:number,x:number)=><Part size={[width,.072,thickness+.028]} position={[x,.036,0]} color="#9BA8BA"/>;
  return <group ref={group} position={[metres(wall.start.x),0,metres(wall.start.y)]} rotation={[0,-direction,0]}>
    <group ref={fullWall}>
    {intervals.map(({from,to,opening})=>{
      const width=metres(to-from),x=metres((from+to)/2);
      const part=(bottom:number,length:number)=>length>.001?slab(width,x,bottom,length):null;
      if(!opening)return <group key={from}>{part(0,height)}{baseboard(width,x)}</group>;
      const sill=metres(opening.sill),top=sill+metres(opening.height);
      return <group key={opening.id}>
        {part(0,sill)}{part(top,height-top)}
        {sill>.072&&baseboard(width,x)}
        {opening.type==='window'&&<group position={[x,sill,0]}>
          <mesh position={[0,(top-sill)/2,0]}>
            <boxGeometry args={[width,top-sill,Math.min(thickness,.018)]}/>
            <meshPhysicalMaterial color="#d6e6eb" transparent opacity={.32} roughness={.14}
              metalness={.16} clearcoat={.85} clearcoatRoughness={.14} envMapIntensity={.85} depthWrite={false}/>
          </mesh>
          {[0,top-sill].map(y=><Part key={y} size={[width,.032,thickness*.7]} position={[0,y,0]} color={theme.wall}/>)}
          {[-width/2,width/2].map(offset=><Part key={offset} size={[.032,top-sill,thickness*.7]} position={[offset,(top-sill)/2,0]} color={theme.wall}/>)}
        </group>}
        {opening.type==='door'&&<Part size={[Math.min(thickness,.046),top,width]}
          position={[opening.hinge==='start'?metres(from):metres(to),top/2,(opening.swing==='left'?-1:1)*width/2]}
          color={theme.wood}/>}
      </group>;
    })}
    </group>
    {!interior&&<group ref={section} visible={false}>
      {intervals.map(({from,to,opening})=>{
        const length=Math.min(cutHeight,opening?metres(opening.sill):height);
        if(length<=capDepth)return null;
        const width=metres(to-from),x=metres((from+to)/2);
        return <group key={from}>
          {slab(width,x,0,length-capDepth)}
          {baseboard(width,x)}
          <Part size={[width,capDepth,thickness]} position={[x,length-capDepth/2,0]} color={theme.wall}/>
        </group>;
      })}
    </group>}
  </group>;
}

function RoomShell({plan,walls,interior,quality,theme}:{plan:Plan;walls:boolean;interior:boolean;quality:Quality;theme:Theme}) {
  const perimeter=useMemo(()=>planBounds(plan),[plan]);
  const entries=useMemo(()=>wallsOf(plan),[plan]);
  return <>
    {roomsOf(plan).map(room=><RoomFloor theme={theme} key={room.id} room={room} quality={quality} foundation={!interior}/>)}
    {entries.map(wall=><RoomWall theme={theme} key={wall.id} wall={wall} openings={plan.openings??[]} perimeter={perimeter} visible={walls} interior={interior} quality={quality}/>)}
  </>;
}

function StudioGround({plan}:{plan:Plan}) {
  const {minX,minY,width,depth}=planBounds(plan);
  const span=Math.max(metres(width),metres(depth),4);
  return <mesh position={[metres(minX+width/2),-.185,metres(minY+depth/2)]} rotation={[-Math.PI/2,0,0]} receiveShadow>
    <planeGeometry args={[span*12,span*12]}/>
    <shadowMaterial opacity={.28} depthWrite={false}/>
  </mesh>;
}

function CameraControls({plan,request}:{plan:Plan;request:CameraRequest}) {
  const {camera,size}=useThree();
  const controls=useRef<OrbitController>(null);
  const {width,depth,minX,minY}=planBounds(plan);
  // 天井高さは、いちばん高い部屋に合わせる。
  const ceiling=Math.max(...roomsOf(plan).map(room=>room.ceilingHeight));
  const view=useMemo(()=>{
    const w=metres(width),d=metres(depth),h=metres(ceiling);
    return {x:metres(minX)+w/2,z:metres(minY)+d/2,h,span:Math.max(w,d,h)};
  },[width,depth,minX,minY,ceiling]);

  useEffect(()=>{
    const orbit=controls.current;
    if(!orbit)return;
    camera.position.set(view.x+view.span*1.2,view.span*1.2,view.z+view.span*1.2);
    orbit.target.set(view.x,view.h*.16,view.z);
    camera.zoom=Math.max(.06,Math.min(size.width,size.height)/(view.span*1.76));
    camera.updateProjectionMatrix();
    orbit.update();
  },[camera,view,size.width,size.height]);

  useEffect(()=>{
    if(!request.revision||!controls.current)return;
    const orbit=controls.current;
    if(request.action==='top') {
      camera.position.set(view.x,view.span*2.5,view.z+.002);
      orbit.target.set(view.x,0,view.z);
    } else if(request.action==='overview') {
      camera.position.set(view.x+view.span*1.2,view.span*1.2,view.z+view.span*1.2);
      orbit.target.set(view.x,view.h*.16,view.z);
      camera.zoom=Math.max(.06,Math.min(size.width,size.height)/(view.span*1.76));
    } else {
      camera.zoom=Math.min(800,Math.max(.06,camera.zoom*(request.action==='closer'?1.2:1/1.2)));
    }
    camera.updateProjectionMatrix();
    orbit.update();
  },[request,camera,view,size.width,size.height]);

  return <OrbitControls ref={controls} makeDefault enableDamping minZoom={.06} maxZoom={800}
    minPolarAngle={0} maxPolarAngle={Math.PI*.49}/>;
}

class ViewerBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError() {return {failed:true};}
  // 端末が3Dに対応していない場合と、表示中の処理が止まった場合とで案内を分ける。
  render(){return this.state.failed?<Unavailable3D reason="error"/>:this.props.children;}
}

function Unavailable3D({reason='device'}:{reason?:'device'|'error'}) {
  return <div className="viewer-message" role="status"><Box size={26}/>
    <strong>{reason==='device'?'この端末では3Dを表示できません':'3Dの表示中に問題が起きました'}</strong>
    <span>上部の「2D」を選ぶと、続けて編集できます。</span></div>;
}

// チュートリアルで示す場所：switch＝「室内を歩く／俯瞰に戻る」ボタン、move＝前に進む、look＝見回す。
export type ViewerGuide='switch'|'move'|'look'|null;
export default function Viewer3D({plan,registerCapture,theme,startWalking=false,guide=null,onWalkChange,onWalkProgress}:{plan:Plan;registerCapture:CaptureRegistration;theme:Theme;startWalking?:boolean;
  guide?:ViewerGuide;onWalkChange?:(walking:boolean)=>void;onWalkProgress?:(progress:WalkProgress)=>void}) {
  const [walls,setWalls]=useState(true);
  const [lost,setLost]=useState(false);
  const [walk,setWalk]=useState(startWalking);
  const [blocked,setBlocked]=useState(false);
  const [eyeHeight,setEyeHeight]=useState(1600);
  const [light,setLight]=useState(true);
  const [daylight,setDaylight]=useState(true);
  const [quality,setQuality]=useState<Quality>(()=>window.matchMedia('(min-width: 900px) and (pointer: fine)').matches?'high':'medium');
  const pad=useRef<WalkPad>({x:0,y:0});
  // 歩いているかどうかをチュートリアルに知らせる（3D表示を閉じたときは「歩いていない」）。
  useEffect(()=>{onWalkChange?.(walk);},[walk,onWalkChange]);
  useEffect(()=>()=>onWalkChange?.(false),[onWalkChange]);
  const onBlocked=useCallback((value:boolean)=>setBlocked(value),[]);
  const [request,setRequest]=useState<CameraRequest>({action:'overview',revision:0});
  const camera=(action:CameraAction)=>setRequest(current=>({action,revision:current.revision+1}));
  function changeWalk(){
    pad.current={x:0,y:0};
    setWalk(value=>!value);
    setBlocked(false);
    setRequest({action:'overview',revision:0});
  }
  return <div className={'viewer'+(walk?' viewer-walking':'')} aria-label="3D間取りプレビュー">
    <ViewerBoundary>
      {lost?<Unavailable3D/>:<Canvas key={walk?'walk':'overview'} orthographic={!walk}
        camera={walk?{position:[1,1.6,1],near:.025,far:250,fov:68}:{position:[7,7,7],near:.01,far:250,zoom:65}}
        fallback={<Unavailable3D/>} dpr={[1,qualityOptions[quality].dpr]} shadows={quality==='low'?false:{type:PCFShadowMap}}
        onCreated={({gl})=>gl.domElement.addEventListener('webglcontextlost',event=>{if (gl.domElement.isConnected) {event.preventDefault();setLost(true);}},{once:true})}>
        <CaptureBridge register={registerCapture}/>
        <color attach="background" args={[theme.scene]}/>
        {!walk&&quality!=='low'&&<StudioGround plan={plan}/>}
        <RoomLighting plan={plan} quality={quality} light={light} daylight={daylight}/>
        {walk?<WalkControls plan={plan} eyeHeight={eyeHeight} pad={pad} onBlocked={onBlocked} onProgress={onWalkProgress}/>:<CameraControls plan={plan} request={request}/>}
        <RoomShell theme={theme} plan={plan} walls={walk||walls} interior={walk} quality={quality}/>
        {quality!=='low'&&<FurnitureContactShadows plan={plan}/>}
        {plan.items.map(item=><Furniture theme={theme} key={item.id} item={item} quality={quality}/>)}
      </Canvas>}
    </ViewerBoundary>
    {!lost&&<><details className="floating viewer-settings">
      <summary><SlidersHorizontal size={15}/> 表示設定</summary>
      <div className="viewer-settings-fields">
        <label>描画品質<select value={quality} onChange={event=>setQuality(event.target.value as Quality)}>
          {Object.entries(qualityOptions).map(([id,option])=><option key={id} value={id}>{option.label}</option>)}
        </select></label>
        <label><input type="checkbox" checked={light} onChange={event=>setLight(event.target.checked)}/> 室内照明</label>
        <label><input type="checkbox" checked={daylight} onChange={event=>setDaylight(event.target.checked)}/> 窓からの光</label>
        <label>目線の高さ（mm）<input type="number" min={700} max={2400} step={50} value={eyeHeight}
          onChange={event=>{const value=event.target.valueAsNumber;if(Number.isFinite(value)&&value>=700&&value<=2400)setEyeHeight(value);}}/></label>
      </div>
    </details>
    {walk&&guide==='move'&&<div className="walk-hint" aria-hidden="true"><span className="walk-hint-key">W</span>キー または <span className="walk-hint-key">↑</span> で前へ進む</div>}
    {walk&&guide==='look'&&<div className="walk-hint walk-hint-look" aria-hidden="true"><span className="walk-hint-arrow">⟵</span>ドラッグして見回す<span className="walk-hint-arrow">⟶</span></div>}
    {walk&&<><Joystick pad={pad} guide={guide==='move'}/><p className="walk-help" role="status">{blocked?'空きスペースに開始位置を設定できません。':
      'WASD・方向キーまたは左下の操作盤で移動。画面をドラッグして向きを変えます。'}</p></>}
    <div className="floating viewer-tools">
      {!walk&&<>
        <button type="button" className="tool" title="縮小" aria-label="3Dを縮小" onClick={()=>camera('farther')}><Minus size={17}/></button>
        <button type="button" className="tool" title="拡大" aria-label="3Dを拡大" onClick={()=>camera('closer')}><Plus size={17}/></button>
        <button type="button" className="soft" title="真上から見る" onClick={()=>camera('top')}><ArrowUpToLine size={15}/> 真上</button>
        <button type="button" className="soft" title="初期視点に戻す" onClick={()=>camera('overview')}><RotateCcw size={15}/> 斜め上</button>
        <button type="button" className="soft" aria-pressed={walls} onClick={()=>setWalls(state=>!state)}><Home size={15}/> 壁 {walls?'表示':'非表示'}</button>
      </>}
      <button type="button" className="soft walk-switch" data-guide-target={guide==='switch'||undefined} aria-pressed={walk} onClick={changeWalk}><Footprints size={15}/>{walk?'俯瞰に戻る':'室内を歩く'}</button>
    </div></>}
  </div>;
}
