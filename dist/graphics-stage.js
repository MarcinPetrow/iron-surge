"use strict";

const GRAPHICS_SHOTS = {
  road:["Mokra droga",[-12.6,1.9,-28],[-8,1.1,-21.6],"sunset","rain",6,58],
  woods:["Podszyt",[-15.7,2.45,-17],[-23,2.3,-12],"clear","clear",7,58],
  night:["Detonacja",[1,3.8,-14],[10,2,-5],"night","rain",12,26],
  armor:["Pancerz",[-11.8,2.44,-24.8],[-8,1.15,-22],"clear","clear",4.8,58],
  harbor:["Zapora",[7,4.7,2],[20,3,14],"sunset","mist",18,58]
};

class GraphicsStage extends BattlefieldRange {
  choose(id,day = GRAPHICS_SHOTS[id][3],weather = GRAPHICS_SHOTS[id][4]) {
    const [,eye,target,,,focus,tick] = GRAPHICS_SHOTS[id];
    this.id = id;
    const r = this.renderer;
    this.rain = weather==="rain" ? 1 : 0;
    const climate = {...MAP_WEATHER_PRESETS[weather],profile:weather};
    this.mission = {...this.mission,...MAP_LIGHTING_PRESETS[day],weather:climate};
    r.setEnvironment(this.mission);
    this.reset(id==="night" ? "wreck" : "storm");
    this.field.wet = climate.wetness;
    this.field.stormOverride = this.rain;
    this.focus = focus;
    this.pose(eye,normalized(sub(target,eye)));
    this.keyTick = tick;
    r.graphics?.reset();
  }

  pose(eye,front) {
    const right = normalized(cross([0,1,0],front));
    Object.assign(this.renderer,{eye:[...eye],front,right,up:cross(front,right)});
  }

  render() {
    this.frame(this.name,this.keyTick);
  }
}
