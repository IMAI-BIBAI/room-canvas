import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import type { FloorSurface, WallSurface } from './surfaces';

const textures=new Map<string,CanvasTexture>();
let contact:CanvasTexture|undefined;

export function contactShadowTexture(){
  if(contact)return contact;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const context=canvas.getContext('2d');
  if(!context)return undefined;
  const gradient=context.createRadialGradient(32,32,4,32,32,32);
  gradient.addColorStop(0,'rgba(255,255,255,1)');
  gradient.addColorStop(.58,'rgba(255,255,255,.62)');
  gradient.addColorStop(1,'rgba(255,255,255,0)');
  context.fillStyle=gradient;
  context.fillRect(0,0,64,64);
  contact=new CanvasTexture(canvas);
  return contact;
}

function randomSource(){
  let seed=8627;
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

function createTexture(pattern:'wood'|'tile'|'paper'|'plaster'|'linen'|'furnitureWood'|'leather') {
  const canvas=document.createElement('canvas');
  canvas.width=256;canvas.height=256;
  const context=canvas.getContext('2d');
  if(!context)return undefined;
  const random=randomSource();
  context.fillStyle='#ededed';context.fillRect(0,0,256,256);
  if(pattern==='wood'){
    for(let row=0;row<8;row++){
      const y=row*32;
      const tone=221+Math.floor(random()*24);
      context.fillStyle='rgb('+tone+','+tone+','+tone+')';context.fillRect(0,y,256,32);
      context.strokeStyle='#989898';context.globalAlpha=.36;
      context.beginPath();context.moveTo(0,y+1);context.lineTo(256,y+1);
      const seam=(row*71)%256;context.moveTo(seam,y+1);context.lineTo(seam,y+32);context.stroke();
      context.globalAlpha=.18;
      for(let j=0;j<39;j++){
        const x=random()*256,offset=y+3+random()*25;
        context.lineWidth=j%5===0?.8:.35;
        context.strokeStyle=j%3?'#a99a89':'#fffaf2';context.beginPath();context.moveTo(x,offset);
        context.bezierCurveTo(x+14,offset-1,x+35,offset+2,x+62,offset);context.stroke();
      }
      context.lineWidth=1;
      context.globalAlpha=1;
    }
  }else if(pattern==='furnitureWood'){
    for(let line=0;line<270;line++){
      const y=random()*256;
      context.strokeStyle=line%4===0?'#a89073':'#fff7eb';
      context.globalAlpha=.08+random()*.13;
      context.beginPath();context.moveTo(0,y);
      context.bezierCurveTo(70,y-5,168,y+7,256,y+random()*3);
      context.stroke();
    }
    context.globalAlpha=1;
  }else if(pattern==='leather'){
    for(let index=0;index<2800;index++){
      context.globalAlpha=.05+random()*.14;
      context.fillStyle=index%4?'#918d86':'#ffffff';
      context.beginPath();
      context.ellipse(random()*256,random()*256,1.4,.65,random()*Math.PI,0,2*Math.PI);
      context.fill();
    }
    context.globalAlpha=1;
  }else if(pattern==='linen'){
    for(let line=0;line<256;line+=2){
      context.globalAlpha=.10+random()*.13;
      context.fillStyle='#9a9289';
      context.fillRect(line,0,1,256);
      context.fillStyle='#ffffff';
      context.fillRect(0,line,256,1);
    }
    context.globalAlpha=1;
  }else if(pattern==='tile'){
    for(let y=0;y<256;y+=128)for(let x=0;x<256;x+=128){
      const tone=222+Math.round(random()*22);
      context.fillStyle='rgb('+tone+','+tone+','+tone+')';context.fillRect(x,y,128,128);
      context.strokeStyle='#a8a8a8';context.lineWidth=2;context.strokeRect(x+1,y+1,126,126);
    }
  } else {
    const spots=pattern==='paper'?1700:3400;
    context.globalAlpha=pattern==='paper'?.12:.18;
    for(let i=0;i<spots;i++){
      const x=random()*256,y=random()*256;
      context.fillStyle=i%3===0?'#ffffff':'#8b8b8b';
      context.fillRect(x,y,pattern==='paper'?1:2,pattern==='paper'?2:1);
    }
    context.globalAlpha=1;
  }
  const texture=new CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=RepeatWrapping;
  texture.colorSpace=SRGBColorSpace;
  textures.set(pattern,texture);
  return texture;
}

export function surfaceTexture(surface:FloorSurface|WallSurface|'linen'|'furnitureWood'|'leather'){
  const pattern=surface==='linen'||surface==='furnitureWood'||surface==='leather'?surface:surface==='tile'?'tile':surface==='oak'||surface==='darkWood'?'wood':surface==='plaster'?'plaster':'paper';
  return textures.get(pattern)??createTexture(pattern);
}
