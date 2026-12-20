import { footprint } from './geometry';
import { bounds, pointInside, roomsOf, wallFootprint, wallIntervals, wallsOf } from './floorplan';
import type { Plan, Point } from './model';

const radius=185;
function distanceToSegment(point:Point,start:Point,end:Point){
  const x=end.x-start.x,y=end.y-start.y;
  const length=x*x+y*y;
  const t=length?Math.max(0,Math.min(1,((point.x-start.x)*x+(point.y-start.y)*y)/length)):0;
  return Math.hypot(point.x-(start.x+t*x),point.y-(start.y+t*y));
}

export function makeWalkway(plan:Plan,eyeHeight:number){
  const rooms=roomsOf(plan);
  const blockers=wallsOf(plan).flatMap(wall=>wallIntervals(wall,plan.openings??[]).flatMap(({from,to,opening})=>
    opening?.type==='door'&&opening.height>=eyeHeight+120?[]:[wallFootprint(wall,from,to)]));
  for(const item of plan.items){
    const elevation=item.elevation??0;
    if(elevation<eyeHeight+120&&elevation+item.height>40)blockers.push(footprint(item));
  }
  const free=(point:Point)=>rooms.some(room=>pointInside(point,room.vertices))&&
    !blockers.some(shape=>pointInside(point,shape)||shape.some((start,index)=>
      distanceToSegment(point,start,shape[(index+1)%shape.length])<radius));
  const spawn=()=>{
    for(const room of rooms){
      const box=bounds(room.vertices);
      for(const factor of [.5,.25,.75,.125,.875]){
        for(const row of [.5,.25,.75,.125,.875]){
          const point={x:box.minX+box.width*factor,y:box.minY+box.depth*row};
          if(free(point))return point;
        }
      }
    }
    return null;
  };
  return {free,spawn};
}

export function walkStep(start:Point,delta:Point,free:(p:Point)=>boolean):Point {
  const steps=Math.max(1,Math.ceil(Math.hypot(delta.x,delta.y)/55));
  let position=start;
  const x=delta.x/steps,y=delta.y/steps;
  for(let i=0;i<steps;i++){
    const diagonal={x:position.x+x,y:position.y+y};
    if(free(diagonal)){position=diagonal;continue;}
    const horizontal={x:position.x+x,y:position.y};
    if(free(horizontal))position=horizontal;
    const vertical={x:position.x,y:position.y+y};
    if(free(vertical))position=vertical;
  }
  return position;
}
