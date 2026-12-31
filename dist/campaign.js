"use strict";

const Frontline = (() => {
  const lab = document.body?.id==="front-lab";
  const board = document.getElementById("front");
  let front = new WarFront(), warning = "", pick = 1;
  if (!lab) {
    try { front = WarFront.load(localStorage.getItem(FRONT_KEY)); }
    catch { warning = "Cannot read save. Playing in memory until a new campaign is started."; }
  }
  function saveFront() {
    if (lab || warning) return;
    try { localStorage.setItem(FRONT_KEY,JSON.stringify(front)); }
    catch { warning = "Storage unavailable. Progress lasts until reload."; }
  }
  function finish(sim,won) {
    if (!sim.frontOrder || sim.frontSaved) return;
    sim.frontSaved = true;
    front.resolve(sim.frontOrder,won,sim.evolution ? battleDamage(sim) : null);
    saveFront();
  }
  function draw() {
    const choices = front.choices();
    const order = choices.includes(pick) ? front.order(pick) : null;
    const damage = front.damage[pick], last = front.history.at(-1);
    const alert = front.alert;
    board.innerHTML = `<header><small>IS-09 &nbsp; / &nbsp; ${lab ? "CAMPAIGN LAB" : "STRATEGIC CAMPAIGN"}</small>
      <button id="leave-front">${lab ? "Reset lab" : "Close ×"}</button></header>
      <h2>${front.outcome==="won" ? "Front secured" : front.outcome ? "Campaign lost" : "The industrial front"}
      <small>TURN ${front.turn} · ${front.count}/12 · RESERVE ${front.reserve}/5</small></h2>
      <p>${alert ? "SOS · Defend "+FRONT_SECTORS[alert.id][0]+" this turn or lose it to "+FRONT_FACTIONS[alert.faction]+"." :
      "Capture all 12 sectors. Defeat or withdrawal costs one reserve. Relief restores one."}</p>
      <div class="front-layout"><div><div class="sector-grid"></div>
      <small>Vanguard · Your territory &nbsp; / &nbsp; → Available orders</small></div>
      <article><small>ORDERS · ${FRONT_SECTORS[pick][2].toUpperCase()}</small>
      <h3>${FRONT_SECTORS[pick][0]}</h3>
      ${order ? `<p>${order.type} · ${FRONT_FACTIONS[order.faction]}<br>${order.count} nodes · Extract</p>
      <p>${damage ? damage.cells.length+" damaged components · "+damage.holes.length+" craters" : "First deployment"}</p>
      <button id="deploy-front">${lab ? "Simulate victory" : "Deploy"} →</button>
      ${lab ? '<button id="loss">Simulate loss</button>' : ""}` : '<button id="reset-front">New campaign</button>'}
      </article></div>
      <p>${last ? FRONT_SECTORS[last.id][0]+(last.success?" secured":" failed")+(last.lost!=null?" · Lost "+FRONT_SECTORS[last.lost][0]:"")+" · " : ""}
      ${lab ? "Simulation only. Your campaign save is untouched." : warning || "Solo · Separate save on this device."}</p>
      ${lab ? '<details open><summary>Phase 22 / 23 · Return to a sector</summary><p>Simulate a loss, then select the same sector. Each simulated sortie damages two components.</p><p>Phase 22 · Fresh battlefield · 0 damaged<br>Phase 23 · Persistent battlefield · '+(damage?.cells.length || 0)+' damaged</p></details>' : ""}`;
    front.owners.forEach((v,i)=>{
      const b = document.createElement("button");
      b.disabled = !choices.includes(i);
      b.className = "owner"+v;
      b.setAttribute("aria-pressed",String(i===pick));
      b.innerHTML = `<small>${String(i+1).padStart(2,"0")} ${alert?.id===i?"SOS":b.disabled?"":"→"}</small>${FRONT_SECTORS[i][0]}<small>${FRONT_FACTIONS[v]}</small>`;
      b.onclick = () => { pick=i; draw(); board.querySelector('[aria-pressed="true"]').focus(); };
      board.querySelector(".sector-grid").append(b);
    });
    board.querySelector("#leave-front").onclick = () => lab ? location.reload() : board.close();
    if (!order) {
      board.querySelector("#reset-front").onclick = () => { front=new WarFront(); warning=""; saveFront(); open(); };
      return;
    }
    function trial(won) {
      const cells = (damage?.cells || []).slice();
      cells.push([cells.length,0],[cells.length+1,0]);
      front.resolve(order,won,{cells,holes:[],cleared:[],covers:[],scars:[]});
      open();
    }
    board.querySelector("#deploy-front").onclick = () => {
      if (lab) return trial(true);
      board.close();
      startMission(order.map,order);
    };
    if (lab) board.querySelector("#loss").onclick = () => trial(false);
  }
  function open() {
    pick = front.alert?.id ?? front.choices()[0] ?? front.history.at(-1)?.id ?? 0;
    draw();
    if (!lab && !board.open) board.showModal();
  }
  if (lab) open();
  else document.getElementById("open-front").addEventListener("click",open);
  return {open,finish,restore:sim=>restoreBattle(sim,front.damage[sim.frontOrder.id]),
    report:()=>warning || front.count+" / 12 secured · Reserve "+front.reserve+" / 5"};
})();
