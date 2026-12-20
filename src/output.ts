import { getCatalog } from './catalog';
import { contentBounds, floorArea, planBounds, pointOnWall, roomsOf, wallIntervals, wallsOf } from './floorplan';
import { parsePlan, type Plan, type Point } from './model';
import { floorColor, furnitureColor, type Theme } from './theme';

export const outputName=(title:string)=>title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').slice(0,70)||'Room Canvas';
const format='room-canvas';
export const jsonPlan=(plan:Plan)=>JSON.stringify({format,version:1,plan},null,2);
export async function importPlan(file:File){
  if(file.size>2*1024*1024)throw Error('2MB以下のRoom Canvas JSONを選んでください。');
  let data:unknown;
  try{data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}
  catch{throw Error('JSONの形式を読み取れません。');}
  const envelope=data as {format?:unknown;version?:unknown;plan?:unknown}|null;
  if(envelope?.format===format){
    if(envelope.version!==1)throw Error('このバージョンのJSONには対応していません。');
    return parsePlan(envelope.plan);
  }
  return parsePlan(data);
}

export function downloadFile(blob:Blob,filename:string){
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download=filename;
  document.body.append(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}

export function canvasBlob(canvas:HTMLCanvasElement){
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('画像を作成できませんでした。')),'image/png'));
}

function contextFor(width:number,height:number){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('図面を描画できませんでした。');
  return {canvas,ctx};
}

// 色は画面と同じ決め方（テーマと床材・家具の色）を使う。
export function drawPlan(plan:Plan,theme:Theme){
  const {canvas,ctx}=contextFor(1600,1100);
  // 寸法線は部屋の範囲、図面の収め方は部屋の外の家具も含めた範囲で決める。
  const {minX,minY,width,depth}=planBounds(plan);
  const view=contentBounds(plan);
  const scale=Math.min((canvas.width-220)/Math.max(view.width,1),(canvas.height-210)/Math.max(view.depth,1));
  const left=(canvas.width-view.width*scale)/2-view.minX*scale;
  const top=(canvas.height-view.depth*scale)/2-view.minY*scale+30;
  const point=({x,y}:Point)=>[left+x*scale,top+y*scale] as const;
  const segment=(start:Point,end:Point)=>{
    ctx.beginPath();ctx.moveTo(...point(start));ctx.lineTo(...point(end));ctx.stroke();
  };
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#243b30';ctx.font='bold 34px system-ui, "Yu Gothic UI", sans-serif';
  ctx.fillText(plan.name,70,65,canvas.width-140);
  ctx.font='20px system-ui, sans-serif';
  ctx.fillText('Room Canvas　|　'+floorArea(plan).toLocaleString('ja-JP',{maximumFractionDigits:2})+' ㎡',70,101);
  for(const room of roomsOf(plan)){
    ctx.beginPath();
    room.vertices.forEach((position,index)=>{
      if(index===0)ctx.moveTo(...point(position));else ctx.lineTo(...point(position));
    });
    ctx.closePath();
    ctx.fillStyle=floorColor(room,theme);
    ctx.globalAlpha=.5;ctx.fill();ctx.globalAlpha=1;
    ctx.fillStyle='#263932';ctx.font='20px system-ui, "Yu Gothic UI", sans-serif';
    const first=point(room.vertices[0]);
    ctx.fillText(room.name??'部屋',first[0]+11,first[1]+25);
  }
  for(const wall of wallsOf(plan)){
    for(const part of wallIntervals(wall,plan.openings??[])){
      const start=pointOnWall(wall,part.from),end=pointOnWall(wall,part.to);
      ctx.lineWidth=part.opening?4:Math.max(3,wall.thickness*scale);
      ctx.strokeStyle=part.opening?'#527f72':'#2d4236';
      if(part.opening?.type==='door'){
        const hinge=part.opening.hinge==='start'?start:end,tip=part.opening.hinge==='start'?end:start;
        const theta=(part.opening.swing==='left'?-1:1)*(part.opening.hinge==='start'?1:-1)*Math.PI/2;
        const dx=tip.x-hinge.x,dy=tip.y-hinge.y;
        segment(hinge,{x:hinge.x+dx*Math.cos(theta)-dy*Math.sin(theta),y:hinge.y+dx*Math.sin(theta)+dy*Math.cos(theta)});
      }else segment(start,end);
    }
  }
  const items=[...plan.items].sort((a,b)=>(a.elevation??0)-(b.elevation??0));
  for(const item of items){
    const w=item.width*scale,d=item.depth*scale;
    ctx.save();ctx.translate(...point(item));ctx.rotate(item.rotation*Math.PI/180);
    const spec=getCatalog(item.catalogId);
    ctx.fillStyle=spec?furnitureColor(spec,theme,item.color):item.color;ctx.strokeStyle='#43574a';ctx.lineWidth=1.6;
    ctx.beginPath();ctx.roundRect(-w/2,-d/2,w,d,Math.max(0,Math.min(w,d)*.075));ctx.fill();ctx.stroke();
    ctx.fillStyle='#252e28';ctx.font=Math.min(17,Math.max(10,d*.15))+'px system-ui, "Yu Gothic UI", sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    if(w>45&&d>15)ctx.fillText(getCatalog(item.catalogId)?.name??'',0,0,w-8);
    ctx.restore();
  }
  ctx.lineWidth=1.5;ctx.strokeStyle='#65796b';ctx.fillStyle='#324739';
  const x=left+minX*scale,y=top+minY*scale;
  ctx.beginPath();ctx.moveTo(x,y-18);ctx.lineTo(x+width*scale,y-18);
  ctx.moveTo(x-18,y);ctx.lineTo(x-18,y+depth*scale);ctx.stroke();
  ctx.font='18px system-ui, sans-serif';ctx.textAlign='center';
  ctx.fillText(width.toLocaleString('ja-JP')+' mm',x+width*scale/2,y-26);
  ctx.save();ctx.translate(x-26,y+depth*scale/2);ctx.rotate(-Math.PI/2);
  ctx.fillText(depth.toLocaleString('ja-JP')+' mm',0,0);ctx.restore();
  return canvas;
}

function imageFor(blob:Blob){
  return new Promise<HTMLImageElement>((resolve,reject)=>{
    const image=new Image();
    const url=URL.createObjectURL(blob);
    image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};
    image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('3D画像を読み込めませんでした。'));};
    image.src=url;
  });
}

function fitImage(ctx:CanvasRenderingContext2D,image:CanvasImageSource,sourceW:number,sourceH:number,x:number,y:number,w:number,h:number){
  const ratio=Math.min(w/sourceW,h/sourceH);
  ctx.drawImage(image,x+(w-sourceW*ratio)/2,y+(h-sourceH*ratio)/2,sourceW*ratio,sourceH*ratio);
}

export async function makePdf(plan:Plan,orientation:'portrait'|'landscape',theme:Theme,capture?:Blob){
  const {jsPDF}=await import('jspdf');
  const doc=new jsPDF({orientation,unit:'mm',format:'a4',compress:true});
  const pageWidth=doc.internal.pageSize.getWidth(),pageHeight=doc.internal.pageSize.getHeight();
  const wide=orientation==='landscape',rasterW=wide?1800:1272,rasterH=wide?1272:1800;
  const page=(subtitle:string)=>{
    const {canvas,ctx}=contextFor(rasterW,rasterH);
    ctx.fillStyle='white';ctx.fillRect(0,0,rasterW,rasterH);
    ctx.fillStyle='#294a36';ctx.font='bold 43px system-ui, "Yu Gothic UI", sans-serif';
    ctx.fillText(plan.name,64,78,rasterW-128);
    ctx.fillStyle='#43584b';ctx.font='23px system-ui, "Yu Gothic UI", sans-serif';
    ctx.fillText(subtitle+'　｜　'+new Intl.DateTimeFormat('ja-JP',{dateStyle:'long',timeZone:'Asia/Tokyo'}).format(new Date()),64,118);
    return {canvas,ctx};
  };
  const add=(canvas:HTMLCanvasElement)=>doc.addImage(canvas.toDataURL('image/jpeg',.88),'JPEG',0,0,pageWidth,pageHeight);
  const report=page('間取りと寸法');
  const layout=drawPlan(plan,theme);
  fitImage(report.ctx,layout,layout.width,layout.height,55,135,rasterW-110,rasterH-190);
  add(report.canvas);
  if(capture){
    const image=await imageFor(capture),shot=page('3Dイメージ');
    fitImage(shot.ctx,image,image.naturalWidth,image.naturalHeight,55,160,rasterW-110,rasterH-215);
    doc.addPage();add(shot.canvas);
  }
  const grouped=new Map<string,{name:string;dims:string;count:number}>();
  for(const item of plan.items){
    const key=[item.catalogId,item.width,item.depth,item.height].join(':');
    const prior=grouped.get(key);
    grouped.set(key,prior?{...prior,count:prior.count+1}:{name:getCatalog(item.catalogId)?.name??item.catalogId,
      dims:item.width+' × '+item.depth+' × '+item.height+' mm',count:1});
  }
  const list=[...grouped.values()];
  const perPage=Math.floor((rasterH-240)/48);
  for(let i=0;i<Math.max(1,list.length);i+=perPage){
    const {canvas,ctx}=page('家具一覧');
    const rows=list.slice(i,i+perPage);
    ctx.fillStyle='#e9f0e7';ctx.fillRect(64,157,rasterW-128,45);
    ctx.fillStyle='#203b2b';ctx.font='bold 22px system-ui, "Yu Gothic UI", sans-serif';
    ctx.fillText('家具',78,187);ctx.fillText('幅 × 奥行 × 高さ',rasterW*.55,187);ctx.fillText('数量',rasterW-147,187);
    if(!rows.length)ctx.fillText('家具は配置されていません。',78,242);
    rows.forEach((row,index)=>{
      const y=241+index*48;
      ctx.font='23px system-ui, "Yu Gothic UI", sans-serif';
      ctx.fillText(row.name,78,y,rasterW*.48);ctx.fillText(row.dims,rasterW*.55,y,rasterW*.31);ctx.fillText(String(row.count),rasterW-145,y);
      ctx.strokeStyle='#dee6df';ctx.beginPath();ctx.moveTo(64,y+12);ctx.lineTo(rasterW-64,y+12);ctx.stroke();
    });
    doc.addPage();add(canvas);
  }
  return doc.output('blob');
}
