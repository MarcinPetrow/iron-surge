"use strict";

// Geometry is shared by the old whole-object damage model and the support graph.
const STRUCTURE_MATERIALS = {
  concrete:[[.48,.465,.42],MATERIAL.concrete,56],
  brick:[[.61,.256,.135],MATERIAL.stone,30],
  steel:[[.25,.31,.36],MATERIAL.platedSteel,65],
  wood:[[.48,.31,.165],MATERIAL.stone,15],
  glass:[[.21,.46,.54],MATERIAL.optics,12]
};
const GIRDER = [.18,.23,.27], SAFETY = [.96,.52,.085], STRIP = [.26,.82,1];

class StructureKit {
  constructor() {
    this.cells = [];
    this.groups = [];
    this.random = randomFrom(1313);
  }

  group(name) {
    const group = {name,cells:[]};
    this.groups.push(group);
    return group;
  }

  cell(group,material,x,y,z,w,h,d,options = {},detail) {
    const [color,kind,hp] = STRUCTURE_MATERIALS[material];
    const mesh = new Mesh(512);
    if (!options.custom) mesh.block(x,y,z,w,h,d,colorScale(options.tint ?? color,.85+.15*this.random()),0,1,kind);
    detail?.(mesh);
    const cell = {group,material,x,y,z,w,h,d,hp,maxHp:hp,vertices:mesh.vertices,
      min:[x-w*.5,y,z-d*.5],max:[x+w*.5,y+h,z+d*.5],supports:[],required:1,...options};
    cell.maxHp = cell.hp;
    group.cells.push(cell);
    this.cells.push(cell);
    return cell;
  }

  wall(x,y,z,width=15,height=5,depth=.68) {
    const group = this.group("Wall");
    const count = Math.max(3,Math.round(width/1.48)), rows = Math.max(2,Math.round(height/1.04));
    const w = width/count, h = height/rows;
    for (let i=0;i<count;i++) {
      let prior;
      for (let j=0;j<rows;j++) {
        const a = x-width/2+(i+.5)*w, b = y+j*h;
        const beam = i%5===0 || j===rows-1 || i===count-1;
        prior = this.cell(group,beam?"concrete":"brick",a,b,z,w-.009,h-.008,depth,
          {supports:prior?[prior]:[],custom:!beam},mesh=>{
            if (beam) {
              if (j===1) mesh.block(a,b+.42*h,z,w,.16,depth+.045,SAFETY,0,1,MATERIAL.paint);
              return;
            }
            for (let r=0;r<3;r++) {
              const split = r%2 ? .34 : .64;
              for (const [o,l] of [[0,split],[split,1-split]]) {
                mesh.block(a+w*(o+l/2-.5),b+r*h/3,z,w*l-.016,h/3-.016,depth,
                  colorScale([.62,.26,.14],.72+.35*this.random()),0,1,MATERIAL.stone);
              }
            }
          });
      }
    }
    return group;
  }

  building(x,y,z,w,h,d,floors=2) {
    const group = this.group(floors===1?"Hangar":"Block");
    const bays = Math.min(7,Math.max(3,Math.round(w/4))), span = w/bays, level = h/floors;
    const steel = floors===1, skin = steel ? "steel" : "brick";
    let slabs = [];
    for (let j=0;j<floors;j++) {
      const base = y+j*level, posts = [], next = [];
      for (let i=0;i<=bays;i++) {
        const px = x-w*.5+span*i;
        const feet = [slabs[i-1],slabs[i]].filter(Boolean);
        posts.push([-1,1].map(side=>this.cell(group,steel?"steel":"concrete",px,base,z+side*d*.47,
          .52,level-.24,.67,{supports:feet,hp:72,column:true},mesh=>{
            mesh.block(px,base+.14,z+side*d*.47,.55,.49,.73,SAFETY,0,1,MATERIAL.paint);
          })));
      }
      for (let i=0;i<bays;i++) {
        const px = x-w*.5+span*(i+.5);
        const support = [...posts[i],...posts[i+1]];
        // One missing corner is tolerated. Two remove the load path.
        const slab = this.cell(group,"concrete",px,base+level-.24,z,span,.24,d+.46,
          {supports:support,required:3,slab:true,hp:145},m=>{
            m.block(px,base+level-.38,z,span,.14,d+.55,GIRDER,0,1,MATERIAL.platedSteel);
            m.block(px,base+level-.32,z-d*.5-.29,span*.7,.052,.04,STRIP,0,1,MATERIAL.glow);
          });
        next.push(slab);
        for (const side of [-1,1]) {
          const pz = z+side*d*.47;
          const pillars = [posts[i][side===1?1:0],posts[i+1][side===1?1:0]];
          const window = level*.61;
          if (!(steel && side===-1 && i===Math.floor(bays*.5))) {
            this.cell(group,skin,px,base,pz,span-.49,window,.35,{supports:pillars},m=>{
              for (let k=1;k<=4;k++) {
                m.block(px,base+window*k/5,pz,span-.49,.04,.39,GIRDER,0,1,MATERIAL.metal);
              }
            });
          }
          this.cell(group,"glass",px,base+window,pz,span-.49,level-window-.4,.26,{supports:[slab]},m=>{
            for (const t of [-.25,0,.25]) m.block(px+span*t,base+window,pz,.072,level-window-.4,.32,GIRDER,0,1,MATERIAL.metal);
          });
        }
      }
      for (const side of [-1,1]) for (let k=0;k<3;k++) {
        const px = x+side*w*.5;
        this.cell(group,skin,px,base,z+(k-1)*d*.30,.32,level-.39,d*.30,
          {supports:posts[side===1?bays:0]});
      }
      slabs = next;
    }
    return group;
  }

  bridge(x,z,w,d) {
    const group = this.group("Bridge");
    const count = Math.max(3,Math.ceil(d/5.6)), span = d/count;
    for (let i=0;i<count;i++) {
      const pz = z-d/2+(i+.5)*span;
      const deck = this.cell(group,"concrete",x,-.09,pz,w,.155,span,
        {deck:true,hp:98},mesh=>{
          for (const dx of [-.4,0,.4]) mesh.block(x+w*dx,.066,pz,.11,.015,span*.73,dx?SAFETY:[.84,.85,.77],0,1,MATERIAL.paint);
        });
      for (const side of [-1,1]) {
        const px = x+side*(w*.5-.48);
        this.cell(group,"steel",px,.06,pz,.45,1.22,span,{supports:[deck],custom:true,hp:38},mesh=>{
          for (const v of [-.42,.42]) {
            mesh.block(px,-.08,pz+v*span,.44,1.32,.42,GIRDER,0,1,MATERIAL.platedSteel);
            mesh.block(px,1.14,pz+v*span,.46,.1,.45,STRIP,0,1,MATERIAL.glow);
          }
          for (const h of [.4,.95]) mesh.block(px,h,pz,.26,.15,span,SAFETY,0,1,MATERIAL.paint);
        });
      }
    }
    return group;
  }

  equipment(type,x,y,z) {
    const group = this.group(type);
    const box = (m,a,b,c,w,h,d,color,mat=MATERIAL.platedSteel) => m.block(x+a,y+b,z+c,w,h,d,color,0,1,mat);
    if (type==="Fuel") {
      this.cell(group,"steel",x,y,z,3.8,5.6,3.8,{custom:true,chain:"fuel",hp:62},m=>{
        const tank = (a,b,r,c)=>m.cylinder([x,y+a,z],[x,y+b,z],r,r,c,MATERIAL.platedSteel,18);
        tank(0,5.4,1.84,[.66,.25,.12]);
        for (const b of [.1,1.4,3.4,5.2]) tank(b,b+.17,1.91,GIRDER);
        tank(3.88,4.35,1.856,[.95,.74,.34]);
        tank(5.41,5.6,.69,GIRDER);
        for (const side of [-1,1]) box(m,side*.33,.2,-1.85,.074,5.3,.09,GIRDER);
        for (let i=1;i<13;i++) box(m,0,i*.41,-1.89,.71,.055,.07,GIRDER);
      });
    } else if (type==="Grid" || type==="Ammo") {
      const grid = type==="Grid";
      this.cell(group,"steel",x,y,z,3.25,grid?4.7:2.1,2.4,{custom:true,chain:grid?"electric":"ammo",hp:55},m=>{
        box(m,0,0,0,3.2,1.9,2.35,grid?[.26,.34,.39]:[.34,.38,.18]);
        for (const dx of [-1.25,0,1.25]) {
          box(m,dx,.1,-1.2,.12,1.8,.12,GIRDER);
          if (!grid) continue;
          box(m,dx,1.9,0,.19,2.8,.19,GIRDER);
          for (let i=0;i<6;i++) box(m,dx,2.3+i*.37,0,.51,.13,.51,STRIP,MATERIAL.glow);
        }
        box(m,0,1.32,-1.23,3.2,.17,.1,grid?STRIP:SAFETY,MATERIAL.glow);
      });
    } else if (type==="Fence") {
      for (let i=-5;i<=5;i++) this.cell(group,"wood",x+i*.81,y,z,.77,1.81,.13,{ram:true},m=>{
        for (const h of [.45,1.29]) box(m,i*.81,h,0,.815,.12,.19,[.31,.2,.11]);
      });
    } else if (type==="Lamp") {
      this.cell(group,"steel",x,y,z,.24,5.4,.24,{ram:true,hp:22},m=>{
        box(m,0,5.31,-.66,.32,.13,1.6,GIRDER);
        box(m,0,5.18,-1.11,.34,.13,.8,[1,.85,.37],MATERIAL.glow);
      });
    } else {
      this.cell(group,"steel",x,y,z,4.4,1.65,2.1,{custom:true,ram:true,hp:45},m=>{
        box(m,0,.33,0,4.4,.79,2,[.58,.23,.12]);
        box(m,.18,1.12,0,2.32,.68,1.85,[.17,.23,.28],MATERIAL.optics);
        box(m,.18,1.8,0,2.4,.09,1.89,GIRDER);
        for (const a of [-1.43,1.43]) for (const side of [-1,1]) {
          m.cylinder([x+a,y+.43,z+side*.84],[x+a,y+.43,z+side*1.08],.44,.44,[.06,.07,.08],MATERIAL.rubber,10);
        }
      });
    }
    return group;
  }
}
