export const floorSurfaces={
  oak:{name:'オーク板張り',color:'#ddc7a7',roughness:.7},
  darkWood:{name:'ウォールナット板張り',color:'#94745c',roughness:.66},
  tile:{name:'ライトグレーのタイル',color:'#d9dbd5',roughness:.38},
} as const;
export const wallSurfaces={
  white:{name:'温白色の壁紙',color:'#eae7de',roughness:.95},
  plaster:{name:'グレーの塗り壁',color:'#c9ccca',roughness:.93},
  sage:{name:'セージグリーンの壁紙',color:'#b3c2ac',roughness:.86},
} as const;
export type FloorSurface=keyof typeof floorSurfaces;
export type WallSurface=keyof typeof wallSurfaces;
export const qualityOptions={
  low:{label:'低',dpr:1,shadowSize:0},
  medium:{label:'中',dpr:1.25,shadowSize:1024},
  high:{label:'高',dpr:1.75,shadowSize:2048},
} as const;
export type Quality=keyof typeof qualityOptions;
