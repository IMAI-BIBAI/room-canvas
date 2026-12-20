import { useEffect, useMemo, useRef, type PointerEvent, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Plan, Point } from './model';
import { metres } from './coordinates3d';
import { makeWalkway, walkStep } from './walk';

export type WalkPad={x:number;y:number};
// チュートリアル用：前に進んだか（400mm以上）、見回したか（視線を約30°以上動かしたか）。
export type WalkProgress={moved:boolean;looked:boolean};
const walkingKeys=new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright']);

export function WalkControls({plan,eyeHeight,pad,onBlocked,onProgress}:{plan:Plan;eyeHeight:number;pad:RefObject<WalkPad>;onBlocked:(blocked:boolean)=>void;onProgress?:(progress:WalkProgress)=>void}){
  const {camera,gl}=useThree();
  const walkway=useMemo(()=>makeWalkway(plan,eyeHeight),[plan,eyeHeight]);
  const position=useRef<Point|null>(null);
  const angles=useRef({yaw:Math.PI,pitch:0});
  const pressed=useRef(new Set<string>());
  // 歩いた距離（mm）と、視線を動かした量（ラジアン）を数える。結果が変わったときだけ知らせる。
  const progress=useRef({moved:0,looked:0,sent:''});
  const reportRef=useRef(onProgress);
  reportRef.current=onProgress;
  const report=()=>{
    const state={moved:progress.current.moved>=400,looked:progress.current.looked>=.5};
    const key=state.moved+','+state.looked;
    if(key===progress.current.sent)return;
    progress.current.sent=key;
    reportRef.current?.(state);
  };
  useEffect(()=>{
    if(!position.current||!walkway.free(position.current))position.current=walkway.spawn();
    onBlocked(!position.current);
  },[walkway,onBlocked]);

  useEffect(()=>{
    const canvas=gl.domElement;
    let pointer:{id:number;x:number;y:number}|null=null;
    const down=(event:globalThis.PointerEvent)=>{
      if(event.button!==0)return;
      pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
      canvas.setPointerCapture(event.pointerId);
      canvas.focus({preventScroll:true});
    };
    const move=(event:globalThis.PointerEvent)=>{
      if(!pointer||event.pointerId!==pointer.id)return;
      progress.current.looked+=(Math.abs(event.clientX-pointer.x)+Math.abs(event.clientY-pointer.y))*.005;
      report();
      angles.current.yaw-=(event.clientX-pointer.x)*.005;
      angles.current.pitch=Math.max(-1.35,Math.min(1.35,angles.current.pitch-(event.clientY-pointer.y)*.005));
      pointer.x=event.clientX;pointer.y=event.clientY;
    };
    const release=(event:globalThis.PointerEvent)=>{if(pointer?.id===event.pointerId)pointer=null;};
    const key=(event:KeyboardEvent)=>{
      if((event.target as HTMLElement|null)?.closest('input,select,textarea,button,[contenteditable]'))return;
      const name=event.key.toLowerCase();
      if(walkingKeys.has(name)){pressed.current.add(name);event.preventDefault();}
    };
    const keyUp=(event:KeyboardEvent)=>pressed.current.delete(event.key.toLowerCase());
    const clear=()=>pressed.current.clear();
    canvas.tabIndex=0;
    canvas.focus({preventScroll:true});
    canvas.setAttribute('aria-label','一人称視点。ドラッグで視線を操作、WASD または方向キーで移動');
    canvas.addEventListener('pointerdown',down);
    canvas.addEventListener('pointermove',move);
    canvas.addEventListener('pointerup',release);
    canvas.addEventListener('pointercancel',release);
    canvas.addEventListener('lostpointercapture',release);
    window.addEventListener('keydown',key);
    window.addEventListener('keyup',keyUp);
    window.addEventListener('blur',clear);
    return ()=>{
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('pointerup',release);
      canvas.removeEventListener('pointercancel',release);
      canvas.removeEventListener('lostpointercapture',release);
      window.removeEventListener('keydown',key);
      window.removeEventListener('keyup',keyUp);
      window.removeEventListener('blur',clear);
      clear();
    };
  },[gl]);

  useFrame((_,elapsed)=>{
    if(!position.current)return;
    const active=pressed.current;
    const side=Number(active.has('d')||active.has('arrowright'))-Number(active.has('a')||active.has('arrowleft'))+pad.current.x;
    const forward=Number(active.has('w')||active.has('arrowup'))-Number(active.has('s')||active.has('arrowdown'))-pad.current.y;
    const {yaw,pitch}=angles.current;
    if(side||forward) {
      const step=Math.min(.07,elapsed)*1550/Math.max(1,Math.hypot(side,forward));
      const before=position.current;
      position.current=walkStep(position.current,{
        x:(Math.sin(yaw)*forward-Math.cos(yaw)*side)*step,
        y:(Math.cos(yaw)*forward+Math.sin(yaw)*side)*step
      },walkway.free);
      progress.current.moved+=Math.hypot(position.current.x-before.x,position.current.y-before.y);
      report();
    }
    const {x,y}=position.current;
    camera.position.set(metres(x),metres(eyeHeight),metres(y));
    camera.lookAt(metres(x)+Math.sin(yaw)*Math.cos(pitch),metres(eyeHeight)+Math.sin(pitch),metres(y)+Math.cos(yaw)*Math.cos(pitch));
  });
  return null;
}

export function Joystick({pad,guide=false}:{pad:RefObject<WalkPad>;guide?:boolean}) {
  const drag=useRef<number|null>(null);
  const knob=useRef<HTMLSpanElement>(null);
  function move(event:PointerEvent<HTMLDivElement>){
    if(drag.current!==event.pointerId)return;
    const box=event.currentTarget.getBoundingClientRect();
    const x=event.clientX-(box.left+box.width/2),y=event.clientY-(box.top+box.height/2);
    const length=Math.max(29,Math.hypot(x,y));
    pad.current={x:x/length,y:y/length};
    if(knob.current)knob.current.style.transform='translate('+pad.current.x*26+'px,'+pad.current.y*26+'px)';
  }
  function release(event:PointerEvent<HTMLDivElement>){
    if(drag.current!==event.pointerId)return;
    drag.current=null;pad.current={x:0,y:0};
    if(knob.current)knob.current.style.transform='';
  }
  useEffect(()=>()=>{pad.current={x:0,y:0};},[pad]);
  return <div className="walk-pad" data-guide-target={guide||undefined} role="group" aria-label="指を動かして移動"
    onPointerDown={event=>{drag.current=event.pointerId;event.currentTarget.setPointerCapture(event.pointerId);move(event);}}
    onPointerMove={move} onPointerUp={release} onLostPointerCapture={release} onPointerCancel={release}>
    <span ref={knob} aria-hidden="true"/>
  </div>;
}
