import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Group, Rect, Line, Circle, Ellipse, Arrow, Label, Tag, Text } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { catalog, clampCoordinate, snapPoint, type Item, type Plan, type Point } from './model';

import { bounds, contentBounds, planBounds, pointOnWall, roomsOf, wallIntervals, wallsOf } from './floorplan';

import { floorColor, furnitureColor, type Theme } from './theme';

export function FurnitureDrawing({ item, selected, warning, theme }: {item:Item;selected:boolean;warning:boolean;theme:Theme}) {
  const spec=catalog.find(entry=>entry.id===item.catalogId)!;
  const w=item.width,d=item.depth;
  const stroke=warning?'#b85332':selected?theme.selected:theme.wall;
  const border=Math.max(4,Math.min(w,d)*.025);
  const shape=spec.shape;
  const small=Math.min(w,d);
  const rounded=shape==='round'||shape==='plant'||shape==='lamp'||shape==='bin';
  const detail={stroke,strokeWidth:border*.6};
  return <>
    <Rect x={-w/2} y={-d/2} width={w} height={d} cornerRadius={rounded?small/2:small*.07} fill={furnitureColor(spec,theme,item.color)} stroke={stroke} strokeWidth={border}/>
    {shape==='cabinet' && <>
      <Line points={[-w*.46,d*.32,w*.46,d*.32]} {...detail}/>
      <Line points={[0,-d*.4,0,d*.32]} {...detail}/>
    </>}
    {shape==='round' && <Ellipse radiusX={w*.36} radiusY={d*.36} stroke="#F8FAFC" opacity={.6} strokeWidth={border*.7}/>}
    {shape==='screen' && <Rect x={-w*.46} y={-d*.3} width={w*.92} height={d*.28} cornerRadius={d*.04} fill="#29374B"/>}
    {shape==='appliance' && <>
      <Rect x={-w*.4} y={-d*.4} width={w*.8} height={d*.8} cornerRadius={small*.05} {...detail}/>
      <Line points={[-w*.25,d*.3,w*.25,d*.3]} {...detail}/>
    </>}
    {shape==='washer' && <Circle radius={small*.3} fill="#ffffff55" {...detail}/>}
    {shape==='plant' && [[0,-.18],[.17,.06],[-.17,.06],[0,.2]].map(([x,y])=>
      <Circle key={x+','+y} x={w*x} y={d*y} radius={small*.17} fill="#ffffff40" {...detail}/>)}
    {shape==='rug' && <Rect x={-w*.42} y={-d*.42} width={w*.84} height={d*.84} cornerRadius={small*.04} stroke={stroke} strokeWidth={border*.5} dash={[border*3,border*2]}/>}
    {shape==='lamp' && <>
      <Circle radius={small*.3} fill="#FFF7D6" opacity={.7} {...detail}/>
      <Circle radius={small*.07} fill={stroke}/>
    </>}
    {shape==='bin' && <Ellipse radiusX={w*.32} radiusY={d*.32} {...detail}/>}
    {shape==='ottoman' && <Rect x={-w*.36} y={-d*.36} width={w*.72} height={d*.72} cornerRadius={small*.12} fill="#ffffff4d" {...detail}/>}
    {shape==='sofa' && <>
      <Rect x={-w*.44} y={-d*.35} width={w*.88} height={d*.23} cornerRadius={d*.07} fill="#ffffff55" stroke={stroke} strokeWidth={border*.6}/>
      {[-1,1].map(side=><Rect key={side} x={side<0?-w*.37:w*.01} y={-d*.05} width={w*.36} height={d*.43} cornerRadius={d*.07} fill="#ffffff4d" stroke={stroke} strokeWidth={border*.5}/>)}
    </>}
    {shape==='bed' && <>
      <Rect x={-w*.4} y={-d*.42} width={w*.8} height={d*.22} cornerRadius={w*.065} fill="#F8FAFC" stroke={stroke} strokeWidth={border*.5}/>
      <Rect x={-w*.43} y={-d*.14} width={w*.86} height={d*.57} cornerRadius={w*.055} fill="#C9D5E4" opacity={.7}/>
    </>}
    {/* 椅子：上（-Y）が背もたれ、下（+Y）が座る人の向き */}
    {shape==='chair' && <>
      <Rect x={-w*.42} y={-d*.46} width={w*.84} height={d*.17} cornerRadius={d*.06} fill={stroke} opacity={.55}/>
      <Rect x={-w*.38} y={-d*.16} width={w*.76} height={d*.51} cornerRadius={w*.1} fill="#ffffff50" stroke={stroke} strokeWidth={border*.6}/>
    </>}
    {shape==='tv' && <Rect x={-w*.31} y={-d*.14} width={w*.62} height={d*.22} cornerRadius={d*.05} fill="#29374B"/>}
    {(shape==='table'||shape==='desk') && <Rect x={-w*.43} y={-d*.38} width={w*.86} height={d*.76} cornerRadius={d*.11} stroke="#F8FAFC" opacity={.6} strokeWidth={border*.7}/>}
    {shape==='shelf' && <Line points={[0,-d/2,0,d/2]} stroke={stroke} strokeWidth={border}/>}
    {selected && <Rect x={-w/2} y={-d/2} width={w} height={d} stroke={theme.selected} strokeWidth={border*1.1} dash={[border*2,border]} listening={false}/>}
  </>;
}

interface CanvasProps {
  theme:Theme; plan:Plan; selected:string|null; select:(id:string|null)=>void; move:(id:string,p:Point)=>void;
  roomId:string;selectRoom:(id:string)=>void;wallId:string;selectWall:(id:string)=>void;
  warnings:Set<string>; gap:{from:Point|null;to:Point|null;distance:number}|null;
  zoom:number; setZoom:(zoom:number)=>void; pan:Point; setPan:(p:Point)=>void; panTool:boolean; fitRevision:number;
  guideWallId?:string;
}
const marks=(end:number,step:number)=>Array.from({length:Math.floor(end/step)+1},(_,i)=>i*step);
const readable=(n:number)=>n.toLocaleString('ja-JP');
export function EditorCanvas({theme,plan,selected,select,move,zoom,setZoom,pan,setPan,panTool,warnings,gap,roomId,selectRoom,wallId,selectWall,fitRevision,guideWallId}:CanvasProps) {
  const ref=useRef<HTMLDivElement>(null);
  const [size,setSize]=useState({width:1,height:1});
  const drag=useRef<{pointer:Point;start:Point}|null>(null);
  const pinch=useRef<{distance:number;center:Point;zoom:number;pan:Point}|null>(null);
  useLayoutEffect(()=>{
    const node=ref.current!;
    const measure=()=>setSize({width:Math.max(1,node.clientWidth),height:Math.max(1,node.clientHeight)});
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  // 寸法線は部屋の範囲、画面への収め方は部屋の外の家具も含めた範囲で決める。
  // 家具を動かすたびに画面が動かないよう、表示範囲は「間取りを開いたとき・部屋の形が変わったとき・全体を表示を押したとき」だけ計算し直す。
  const {width:w,depth:d,minX,minY}=planBounds(plan);
  const frameKey=plan.id+':'+minX+','+minY+','+w+','+d+':'+fitRevision;
  const view=useMemo(()=>contentBounds(plan),[frameKey]);
  const fit=Math.min(Math.max(1,size.width-112)/Math.max(1,view.width),Math.max(1,size.height-130)/Math.max(1,view.depth));
  const scale=fit*zoom;
  const left=(size.width-view.width*scale)/2+pan.x-view.minX*scale;
  const top=(size.height-view.depth*scale)/2+pan.y-view.minY*scale;
  // マウスの位置を動かさずに倍率を変える（ホイール用）。
  const zoomAround=(center:Point,baseZoom:number,basePan:Point,nextZoom:number)=>{
    const next=Math.max(.3,Math.min(3,nextZoom)),ratio=next/baseZoom;
    setZoom(next);
    setPan({x:center.x-size.width/2-(center.x-size.width/2-basePan.x)*ratio,
      y:center.y-size.height/2-(center.y-size.height/2-basePan.y)*ratio});
  };
  const gridStep=100*Math.max(1,Math.ceil(7/Math.max(.01,scale*100)));
  const ruler=36/scale;
  const touchMeasure=(event:KonvaEventObject<MouseEvent|TouchEvent>)=>{
    if(!('touches' in event.evt)||event.evt.touches.length!==2)return null;
    const [first,second]=Array.from(event.evt.touches);
    const rect=ref.current!.getBoundingClientRect();
    return {distance:Math.hypot(first.clientX-second.clientX,first.clientY-second.clientY),
      center:{x:(first.clientX+second.clientX)/2-rect.left,y:(first.clientY+second.clientY)/2-rect.top}};
  };
  const begin=(event:KonvaEventObject<MouseEvent|TouchEvent>)=>{
    const measured=touchMeasure(event);
    if(measured&&measured.distance>0){
      pinch.current={...measured,zoom,pan};drag.current=null;
      event.target.getStage()?.find('.furniture-item').forEach(node=>{if(node.isDragging())node.stopDrag();});
      return;
    }
    const point=event.target.getStage()?.getPointerPosition();
    if (!point) return;
    if (panTool) drag.current={pointer:point,start:pan};
    else if (event.target===event.target.getStage()) select(null);
  };
  const shift=(event:KonvaEventObject<MouseEvent|TouchEvent>)=>{
    const measured=touchMeasure(event);
    if(measured){
      if(!pinch.current){begin(event);return;}
      const initial=pinch.current;
      const next=Math.max(.3,Math.min(3,initial.zoom*measured.distance/initial.distance));
      const ratio=next/initial.zoom;
      setZoom(next);
      setPan({x:measured.center.x-size.width/2-(initial.center.x-size.width/2-initial.pan.x)*ratio,
        y:measured.center.y-size.height/2-(initial.center.y-size.height/2-initial.pan.y)*ratio});
      return;
    }
    if(pinch.current)return;
    const point=event.target.getStage()?.getPointerPosition();
    if (point&&drag.current) setPan({x:drag.current.start.x+point.x-drag.current.pointer.x,y:drag.current.start.y+point.y-drag.current.pointer.y});
  };
  const end=()=>{drag.current=null;pinch.current=null;};
  return <div className={'canvas-area'+(panTool?' pan-tool':'')} ref={ref} aria-label="2D間取りキャンバス">
    <Stage width={size.width} height={size.height} onMouseDown={begin} onTouchStart={begin} onMouseMove={shift} onTouchMove={shift}
      onMouseUp={end} onTouchEnd={end} onTouchCancel={end} onMouseLeave={end}
      onWheel={event=>{
        event.evt.preventDefault();
        const pointer=event.target.getStage()?.getPointerPosition()??{x:size.width/2,y:size.height/2};
        zoomAround(pointer,zoom,pan,zoom*(event.evt.deltaY<0?1.1:.91));
      }}>
      <Layer>
        <Group x={left} y={top} scaleX={scale} scaleY={scale}>
          {roomsOf(plan).map((room,index)=>{
            const {minX,minY,width,depth}=bounds(room.vertices);
            const points=room.vertices.flatMap(p=>[p.x,p.y]);
            return <Group key={room.id}>
              <Line points={points} closed fill={floorColor(room,theme)} shadowColor="#182334" shadowBlur={10/scale}
                shadowOpacity={.1} onClick={()=>selectRoom(room.id)} onTap={()=>selectRoom(room.id)} listening={!panTool}/>
              {plan.grid&&<Group listening={false} clipFunc={ctx=>{
                ctx.beginPath();ctx.moveTo(room.vertices[0].x,room.vertices[0].y);
                room.vertices.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.closePath();
              }}>
                {marks(width,gridStep).map(offset=><Line key={offset} points={[minX+offset,minY,minX+offset,minY+depth]} stroke="#415570" opacity={.18} strokeWidth={.8/scale}/>)}
                {marks(depth,gridStep).map(offset=><Line key={offset} points={[minX,minY+offset,minX+width,minY+offset]} stroke="#415570" opacity={.18} strokeWidth={.8/scale}/>)}
              </Group>}
              <Text x={minX+10/scale} y={minY+8/scale} text={room.name??'部屋 '+(index+1)} fontSize={12/scale}
                fill="#24344C" stroke="#FFFFFF" strokeWidth={2/scale} fillAfterStrokeEnabled fontStyle={room.id===roomId?'bold':'normal'} listening={false}/>
            </Group>;
          })}
          {wallsOf(plan).map(wall=><Group key={wall.id} listening={!panTool} onClick={()=>selectWall(wall.id)} onTap={()=>selectWall(wall.id)}>
            {wallIntervals(wall,plan.openings??[]).map(({from,to,opening})=>{
              const a=pointOnWall(wall,from),b=pointOnWall(wall,to);
              if(opening?.type==='door'){
                const hinge=opening.hinge==='start'?a:b,tip=opening.hinge==='start'?b:a;
                const x=tip.x-hinge.x,y=tip.y-hinge.y;
                const angle=(opening.swing==='left'?-1:1)*(opening.hinge==='start'?1:-1)*Math.PI/2;
                const arc=Array.from({length:17},(_,i)=>{
                  const t=angle*i/16;
                  return [hinge.x+x*Math.cos(t)-y*Math.sin(t),hinge.y+x*Math.sin(t)+y*Math.cos(t)];
                }).flat();
                return <Group key={from}><Line points={arc} stroke="#49647F" strokeWidth={1/scale} dash={[3/scale,2/scale]}/><Line points={[hinge.x,hinge.y,...arc.slice(-2)]} stroke="#395674" strokeWidth={2/scale}/></Group>;
              }
              return <Line key={from} points={[a.x,a.y,b.x,b.y]} stroke={wall.id===wallId?theme.selected:opening?'#4281AD':theme.wall} hitStrokeWidth={Math.max(wall.thickness,12/scale)}
                strokeWidth={opening?Math.max(2/scale,wall.thickness*.45):Math.max(2/scale,wall.thickness)}/>;
            })}
          </Group>)}
          {/* チュートリアル：押して選べる壁を赤く光らせ、説明を添える（押すと下の壁が選ばれる） */}
          {(()=>{
            const wall=guideWallId?wallsOf(plan).find(item=>item.id===guideWallId):undefined;
            if(!wall)return null;
            const mid={x:(wall.start.x+wall.end.x)/2,y:(wall.start.y+wall.end.y)/2};
            return <Group listening={false}>
              <Line points={[wall.start.x,wall.start.y,wall.end.x,wall.end.y]} stroke="#df003f" opacity={.75}
                strokeWidth={Math.max(wall.thickness*1.8,10/scale)} lineCap="round" shadowColor="#ffdf36" shadowBlur={14/scale} shadowOpacity={1}/>
              {/* 札から壁へ向かう矢印 */}
              <Arrow points={[mid.x,mid.y+wall.thickness/2+78/scale,mid.x,mid.y+wall.thickness/2+6/scale]}
                stroke="#df003f" fill="#df003f" strokeWidth={6/scale} pointerLength={18/scale} pointerWidth={22/scale}
                shadowColor="#ffdf36" shadowBlur={8/scale} shadowOpacity={1}/>
              <Label x={mid.x} y={mid.y+wall.thickness/2+80/scale}>
                <Tag fill="#c60038" cornerRadius={6/scale} pointerDirection="up" pointerWidth={14/scale} pointerHeight={8/scale}/>
                <Text text="この壁を押しても選べます" fontSize={13/scale} padding={7/scale} fill="#ffffff" fontStyle="bold"/>
              </Label>
            </Group>;
          })()}
          <Group x={minX} y={minY} listening={false}>
            <Line points={[0,-ruler,w,-ruler]} stroke={theme.ruler} strokeWidth={1/scale}/>
            {[0,w].map(x=><Line key={x} points={[x,-ruler-5/scale,x,-ruler+6/scale]} stroke={theme.ruler} strokeWidth={1/scale}/>)}
            <Text y={-ruler-20/scale} width={w} align="center" text={readable(w)+' mm'} fontSize={12/scale} fill={theme.ruler}/>
            <Line points={[-ruler,0,-ruler,d]} stroke={theme.ruler} strokeWidth={1/scale}/>
            {[0,d].map(y=><Line key={y} points={[-ruler-5/scale,y,-ruler+6/scale,y]} stroke={theme.ruler} strokeWidth={1/scale}/>)}
            <Group x={-ruler-17/scale} y={d/2} rotation={-90}><Text x={-d/2} width={d} align="center" text={readable(d)+' mm'} fontSize={12/scale} fill={theme.ruler}/></Group>
          </Group>
          {plan.items.map(item=><Group key={item.id} name="furniture-item" x={item.x} y={item.y} rotation={item.rotation} draggable={!panTool&&!item.locked} listening={!panTool}
            onMouseDown={()=>select(item.id)} onTouchStart={()=>select(item.id)}
            onDragStart={()=>select(item.id)}
            onDragEnd={event=>{
              if(pinch.current){event.target.position({x:item.x,y:item.y});return;}
              const position=event.target.position();
              const next=plan.snap?snapPoint(position):{x:Math.round(position.x),y:Math.round(position.y)};
              const bounded={x:clampCoordinate(next.x),y:clampCoordinate(next.y)};
              event.target.position(bounded);
              move(item.id,bounded);
            }}>
            <FurnitureDrawing theme={theme} item={item} selected={selected===item.id} warning={warnings.has(item.id)}/>
          </Group>)}
          {gap?.from&&gap.to&&gap.distance>0&&<Group listening={false}>
            <Line points={[gap.from.x,gap.from.y,gap.to.x,gap.to.y]} stroke="#285987" strokeWidth={2/scale} dash={[5/scale,4/scale]}/>
            <Circle x={gap.from.x} y={gap.from.y} radius={3/scale} fill="#285987"/>
            <Circle x={gap.to.x} y={gap.to.y} radius={3/scale} fill="#285987"/>
          </Group>}
        </Group>
      </Layer>
    </Stage>
  </div>;
}
