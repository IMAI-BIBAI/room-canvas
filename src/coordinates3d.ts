import type { Item, Point } from './model';

export const metres=(millimetres:number)=>millimetres/1000;
export const floorPosition=({x,y}:Point):[number,number,number]=>[metres(x),0,metres(y)];
// Positive Konva angles turn toward screen-down. Three rotates +X toward -Z.
export const floorRotation=(degrees:number)=>-degrees*Math.PI/180;
export const furnitureTransform=(item:Item)=>({
  position:[metres(item.x),metres(item.elevation??0),metres(item.y)] as [number,number,number],
  angle:floorRotation(item.rotation),
  size:[metres(item.width),metres(item.height),metres(item.depth)] as const,
});
