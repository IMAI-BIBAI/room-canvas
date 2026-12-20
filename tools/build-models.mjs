import { mkdir, writeFile } from 'node:fs/promises';
import { Box3, BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result=>{this.result=result;this.onloadend?.();},error=>{this.error=error;this.onerror?.();});
  }
};
const dark=new MeshStandardMaterial({name:'hardware',color:'#464a43',roughness:.62});
const wood=new MeshStandardMaterial({name:'trim',color:'#8f765a',roughness:.8});
const textile=new MeshStandardMaterial({name:'fabric detail',color:'#ede7d9',roughness:1});
const linen=new MeshStandardMaterial({name:'linen',color:'#c4b098',roughness:1});
const warmAccent=new MeshStandardMaterial({name:'accent weave',color:'#987159',roughness:1});
const bookCovers=['#74695d','#a58870','#748071','#ddd4c2'].map(color=>new MeshStandardMaterial({name:'book cover',color,roughness:.9}));
const leaf=new MeshStandardMaterial({name:'leaves',color:'#637e59',roughness:.9});
const finish=new MeshStandardMaterial({name:'finish',color:'#f0f0f0',roughness:.78});

function place(group,geometry,x,y,z,material=finish){
  const mesh=new Mesh(geometry,material);mesh.position.set(x,y,z);group.add(mesh);return mesh;
}
function box(group,w,h,d,x,y,z,material=finish,rounded=false){
  const rounding=typeof rounded==='number'?rounded:Math.min(w,h,d)*.19;
  return place(group,rounded?new RoundedBoxGeometry(w,h,d,3,rounding):new BoxGeometry(w,h,d),x,y,z,material);
}
function cylinder(group,top,bottom,h,x,y,z,material=finish){
  return place(group,new CylinderGeometry(top,bottom,h,24),x,y,z,material);
}
function legs(g,height,spread=.41){
  for(const x of [-spread,spread])for(const z of [-spread,spread])box(g,.075,height,.075,x,height/2,z,wood,true);
}

const shapes={
  sofa(g){
    legs(g,.12,.36);
    box(g,1,.21,.92,0,.225,.015,finish,.073);
    box(g,.94,.7,.2,0,.56,-.356,finish,.084).rotation.x=-.08;
    for(const x of [-.425,.425])box(g,.15,.37,.84,x,.455,.027,finish,.069);
    for(const x of [-.176,.176]){
      box(g,.343,.164,.69,x,.397,.076,finish,.078);
      box(g,.344,.455,.17,x,.65,-.202,finish,.078).rotation.x=-.24;
    }
    const cream=box(g,.19,.25,.105,-.232,.59,-.105,textile,.05);
    cream.rotation.set(-.26,.16,.24);
    const accent=box(g,.18,.22,.11,.247,.565,-.082,warmAccent,.05);
    accent.rotation.set(-.27,-.14,-.24);
    box(g,.18,.026,.65,.22,.49,.119,linen,.012);
    for(const x of [.161,.199,.238,.276])box(g,.006,.005,.62,x,.505,.12,textile,true);
  },
  table(g){
    for(const x of [-.397,.397])for(const z of [-.36,.36]){
      const leg=cylinder(g,.042,.025,.895,x,.45,z,wood);
      leg.rotation.set(z*.2,0,-x*.19);
    }
    box(g,.86,.095,.8,0,.862,0,wood,.035);
    box(g,1,.093,1,0,.952,0,finish,.04);
  },
  desk(g){
    for(const x of [-.418,.418])for(const z of [-.37,.37]){
      const leg=cylinder(g,.043,.031,.89,x,.45,z,wood);
      leg.rotation.set(z*.12,0,-x*.12);
    }
    box(g,1,.092,1,0,.954,0,finish,.041);
    box(g,.89,.082,.84,0,.865,0,wood,.033);
    box(g,.32,.218,.77,.235,.74,0,finish,.041);
    box(g,.29,.167,.043,.235,.735,.38,wood,.02);
    box(g,.105,.023,.028,.235,.75,.409,dark,.008);
  },
  chair(g){
    for(const x of [-.36,.36])for(const z of [-.34,.34]){
      const leg=cylinder(g,.041,.026,.485,x,.248,z,wood);
      leg.rotation.set(z*.2,0,-x*.23);
    }
    box(g,.94,.076,.93,0,.473,0,wood,.038);
    box(g,.89,.126,.89,0,.548,.02,finish,.058);
    for(const x of [-.352,.352])box(g,.075,.51,.09,x,.728,-.365,wood,.035).rotation.x=-.14;
    box(g,.86,.282,.17,0,.857,-.383,finish,.072).rotation.x=-.14;
  },
  bed(g){
    legs(g,.08);
    box(g,1,.26,1,0,.23,0,wood,true);
    box(g,1,.75,.08,0,.61,-.46,finish,true);
    box(g,.94,.29,.89,0,.487,.04,textile,true);
    box(g,.93,.15,.65,0,.666,.127,finish,.069);
    for(const x of [-.228,.228])box(g,.38,.155,.23,x,.704,-.272,textile,.072).rotation.z=x*.14;
    box(g,.94,.046,.23,0,.758,.31,linen,.022);
    for(const x of [-.36,-.31,-.26,.26,.31,.36])box(g,.009,.006,.21,x,.783,.31,warmAccent,true);
  },
  tv(g){
    legs(g,.10);
    box(g,1,.87,1,0,.55,0,finish,true);
    for(const x of [-.26,.26])box(g,.44,.52,.04,x,.53,.478,finish,true);
    box(g,.19,.043,.025,0,.53,.504,dark,true);
  },
  shelf(g){
    for(const x of [-.46,.46])box(g,.08,1,1,x,.5,0,finish,true);
    for(const y of [.04,.32,.64,.96])box(g,.92,.08,1,0,y,0,finish,true);
    box(g,.92,.94,.055,0,.5,-.472,wood);
    for(const [row,offset] of [[.36,.10],[.68,-.28]]){
      for(let index=0;index<5;index++){
        const height=.15+(index%3)*.023;
        const x=offset+index*.047;
        box(g,.043,height,.46,x,row+height/2,-.01,bookCovers[index%4],.009);
        box(g,.032,height-.02,.025,x,row+height/2,-.238,textile,true);
      }
    }
    for(let index=0;index<3;index++)box(g,.31-index*.036,.032,.42,-.19,.057+index*.034,.06,bookCovers[index],true);
    cylinder(g,.112,.07,.15,.225,.76,.02,linen);
  },
  cabinet(g){
    legs(g,.05);
    box(g,1,.95,.94,0,.525,-.02,finish,true);
    for(const x of [-.237,.237]){
      box(g,.455,.87,.05,x,.52,.465,finish,true);
      box(g,.035,.18,.03,x*.28,.55,.502,dark,true);
    }
  },
  round(g){
    cylinder(g,.48,.48,.11,0,.945,0);
    cylinder(g,.095,.12,.88,0,.48,0,wood);
    cylinder(g,.33,.42,.07,0,.035,0,wood);
  },
  screen(g){
    box(g,.45,.07,.83,0,.035,0,dark,true);
    box(g,.12,.26,.13,0,.18,0,finish,true);
    box(g,1,.73,.18,0,.635,-.05,finish,true);
    box(g,.92,.65,.025,0,.635,.042,dark,true);
  },
  appliance(g){
    box(g,1,1,.91,0,.5,-.04,finish,true);
    for(const y of [.31,.765]){
      box(g,.94,y<.5?.53:.407,.085,0,y,.441,finish,true);
      box(g,.05,.17,.026,.34,y,.492,dark,true);
    }
  },
  washer(g){
    box(g,1,1,.92,0,.5,-.035,finish,true);
    const door=cylinder(g,.29,.29,.052,0,.5,.441,dark);door.rotation.x=Math.PI/2;
    const window=cylinder(g,.21,.21,.024,0,.5,.473,finish);window.rotation.x=Math.PI/2;
    box(g,.58,.085,.031,.11,.85,.441,dark,true);
  },
  plant(g){
    cylinder(g,.255,.172,.285,0,.1425,0,wood);
    cylinder(g,.228,.228,.018,0,.284,0,dark);
    const stem=cylinder(g,.024,.036,.61,0,.59,0,wood);
    stem.rotation.z=-.12;
    const foliage=new SphereGeometry(1,16,12);
    for(let index=0;index<18;index++){
      const angle=index*Math.PI*(3-Math.sqrt(5));
      const tier=index%6;
      const reach=.16+(5-tier)*.035;
      const blade=place(g,foliage,Math.cos(angle)*reach,.47+tier*.091,Math.sin(angle)*reach,index%4===0?finish:leaf);
      blade.scale.set(.055,.019,.195-tier*.014);
      blade.rotation.set(-.33+tier*.1,Math.PI/2-angle,Math.sin(angle)*.36);
    }
  },
  rug(g){
    box(g,1,.8,1,0,.411,0,finish,true);
    for(const x of [-.46,.46])box(g,.024,.08,.9,x,.84,0,textile);
    for(const z of [-.46,.46])box(g,.92,.08,.024,0,.84,z,textile);
  },
  bin(g){
    cylinder(g,.44,.34,.91,0,.46,0);
    cylinder(g,.47,.45,.07,0,.945,0,dark);
  },
  ottoman(g){
    legs(g,.18);
    box(g,1,.62,1,0,.485,0,finish,true);
    box(g,.96,.23,.96,0,.885,0,finish,true);
  },
  lamp(g){
    cylinder(g,.45,.47,.06,0,.03,0,dark);
    cylinder(g,.047,.047,.78,0,.43,0,wood);
    cylinder(g,.29,.47,.23,0,.884,0,finish);
    cylinder(g,.24,.42,.035,0,.783,0,textile);
  }
};
const output=new URL('../public/models/',import.meta.url);
await mkdir(output,{recursive:true});
const requested=process.argv.slice(2);
if(requested.some(name=>!Object.hasOwn(shapes,name)))throw Error('Unknown model name');
const selected=Object.entries(shapes).filter(([name])=>!requested.length||requested.includes(name));
for(const [name,build] of selected){
  const model=new Group();model.name='Room Canvas '+name;build(model);
  const bounds=new Box3().setFromObject(model);
  const size=bounds.getSize(new Vector3());
  const center=bounds.getCenter(new Vector3());
  model.position.set(-center.x,-bounds.min.y,-center.z);
  const normalized=new Group();
  normalized.scale.set(1/size.x,1/size.y,1/size.z);
  normalized.add(model);
  const result=await new GLTFExporter().parseAsync(normalized,{binary:true});
  await writeFile(new URL(name+'.glb',output),Buffer.from(result));
}
console.log('Exported '+selected.length+' original GLB models.');
