import type { Catalog } from './catalog';
import type { Room } from './floorplan';
import type { Item } from './model';
import { floorSurfaces } from './surfaces';

export const themes = {
  light: {
    css: {
      surface:'#EDF0F5', paper:'#FFFFFF', card:'#F8FAFC', border:'#DCE2EA',
      ink:'#24344C', muted:'#64748B', accent:'#233D65', pale:'#E0E8F5',
      'on-accent':'#FFFFFF', danger:'#A13437', 'canvas-grid':'#8799B466',
    },
    wall:'#26364B', wallSurface:'#EEF1F6', floor:'#F0E8DB', wetFloor:'#D9E2EE',
    sofa:'#BBC6D4', wood:'#BCA080', bed:'#879BB5',
    ruler:'#405471', selected:'#1D5C99', scene:'#DDE5F0',
  },
  dark: {
    css: {
      surface:'#171C25', paper:'#242B36', card:'#2E3745', border:'#3D4756',
      ink:'#E5EAF1', muted:'#A0AEC0', accent:'#38BDF8', pale:'#164E63',
      'on-accent':'#142230', danger:'#FFB5AA', 'canvas-grid':'#A4B5CA55',
    },
    wall:'#4B5563', wallSurface:'#D6DEE8', floor:'#E4D6C1', wetFloor:'#BCCBD7',
    sofa:'#9CAFC5', wood:'#B58B60', bed:'#7795B4',
    ruler:'#B9C8DA', selected:'#38BDF8', scene:'#171C25',
  },
} as const;

export type ThemeName = keyof typeof themes;
export type Theme = typeof themes[ThemeName];
const storageKey = 'room-canvas-theme';
const woodShapes: Catalog['shape'][] = ['table','round','desk','shelf','cabinet','tv'];

export function readTheme(): ThemeName {
  try { return localStorage.getItem(storageKey)==='dark'?'dark':'light'; }
  catch { return 'light'; }
}

export function applyTheme(name: ThemeName) {
  const root=document.documentElement;
  root.dataset.theme=name;
  for(const [key,value] of Object.entries(themes[name].css)) root.style.setProperty('--'+key,value);
  try { localStorage.setItem(storageKey,name); } catch { /* The current tab still applies the theme. */ }
}

export function isWetRoom(room: Room) {
  return /キッチン|台所|浴室|浴場|洗面|脱衣|トイレ|便所|バスルーム/i.test(room.name??'');
}

export function floorColor(room: Room, theme: Theme) {
  if(room.floorMaterial) return floorSurfaces[room.floorMaterial].color;
  return isWetRoom(room)?theme.wetFloor:theme.floor;
}

export function furnitureColor(spec: Catalog, theme: Theme, saved?: Item['color']) {
  if(saved&&saved.toLowerCase()!==spec.color.toLowerCase()) return saved;
  if(spec.shape==='sofa'||spec.shape==='ottoman') return theme.sofa;
  if(spec.shape==='bed') return theme.bed;
  if(woodShapes.includes(spec.shape)) return theme.wood;
  return spec.color;
}
