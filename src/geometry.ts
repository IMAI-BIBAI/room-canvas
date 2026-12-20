import type {Item,Point} from './model';

export function footprint(item:Item):Point[] {
  const angle=item.rotation*Math.PI/180;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>{
    const u=x*item.width/2,v=y*item.depth/2;
    return {x:item.x+u*cos-v*sin,y:item.y+u*sin+v*cos};
  });
}

export function overlaps(a:Point[],b:Point[]) {
  const axes=[a,b].flatMap(p=>[0,1].map(i=>({x:p[i+1].y-p[i].y,y:p[i].x-p[i+1].x})));
  return axes.every(axis=>{
    const project=(points:Point[]) => points.map(p=>p.x*axis.x+p.y*axis.y);
    const x=project(a),y=project(b);
    return Math.min(Math.max(...x),Math.max(...y))-Math.max(Math.min(...x),Math.min(...y))>1e-6*Math.hypot(axis.x,axis.y);
  });
}

function projectPoint(point:Point,start:Point,end:Point):Point {
  const x=end.x-start.x,y=end.y-start.y;
  const t=Math.max(0,Math.min(1,((point.x-start.x)*x+(point.y-start.y)*y)/(x*x+y*y)));
  return {x:start.x+t*x,y:start.y+t*y};
}

export function furnitureGap(a:Point[],b:Point[]) {
  if (overlaps(a,b)) return {distance:0,from:null,to:null};
  let distance=Infinity,from:Point|null=null,to:Point|null=null;
  for (const [points,edges,reversed] of [[a,b,false],[b,a,true]] as const) {
    for (const point of points) {
      edges.forEach((start,index)=>{
        const closest=projectPoint(point,start,edges[(index+1)%edges.length]);
        const gap=Math.hypot(closest.x-point.x,closest.y-point.y);
        if(gap<distance){distance=gap;from=reversed?closest:point;to=reversed?point:closest;}
      });
    }
  }
  return {distance,from,to};
}

export function detectOverlaps(items:Item[]) {
  const shapes=items.map(item=>({id:item.id,points:footprint(item),bottom:item.elevation??0,top:(item.elevation??0)+item.height}));
  const result=new Set<string>();
  shapes.forEach((shape,i)=>{
    for (let j=i+1;j<shapes.length;j++) {
      const other=shapes[j];
      if(shape.bottom<other.top&&other.bottom<shape.top&&overlaps(shape.points,other.points)){
        result.add(shape.id);result.add(other.id);
      }
    }
  });
  return result;
}
