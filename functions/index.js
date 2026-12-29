const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getDatabase, ServerValue } = require("firebase-admin/database");
const crypto = require("node:crypto");

initializeApp();
const db = getDatabase();
const COMMISSION_GS = 2000;
const SUITS = ["oros", "copas", "espadas", "bastos"];
const RANKS = [
  ["1","As",11],["2","2",12],["3","3",10],["4","4",10],["5","5",10],
  ["6","6",10],["7","7",7],["10","Sota",10],["11","Caballo",11],["12","Rey",12]
];
const fail = (code, message) => { throw new HttpsError(code, message); };
const authUid = req => { if (!req.auth) fail("unauthenticated","Iniciá sesión para jugar."); return req.auth.uid; };
const roomRef = code => db.ref("bojo46/rooms/"+String(code||"").toUpperCase());
const makeDeck = playerCount => SUITS.flatMap(s=>RANKS.map(([rank,label,points])=>({id:s+"-"+rank,suit:s,rank,label,points:rank==="7"?(playerCount===6?10:7):points})));
const shuffle = a => { for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];} return a; };
const cleanName = s => String(s||"Jugador").trim().slice(0,24) || "Jugador";
const validCode = c => /^[A-Z0-9]{4,8}$/.test(String(c||"").toUpperCase());

function score(cards) {
  if (!Array.isArray(cards)||cards.length!==4) fail("failed-precondition","Cada jugador debe tener cuatro cartas.");
  const candidates=cards.map(card=>({points:card.points,suit:card.suit}));
  for(const suit of SUITS){
    const same=cards.filter(card=>card.suit===suit);
    if(!same.length)continue;
    const points=same.reduce((sum,card)=>sum+card.points,0);
    if(points<=46)candidates.push({points,suit});
  }
  return Math.max(...candidates.map(x=>x.points));
}
function clockwise(ids, first) {
  const i=ids.indexOf(first);
  if(i<0) fail("failed-precondition","La Mano no está sentada en la mesa.");
  return ids.slice(i).concat(ids.slice(0,i));
}
function buildPots(contributions, eligibleIds) {
  const entries=Object.entries(contributions||{});
  const levels=[...new Set(entries.map(([,v])=>v).filter(v=>Number.isSafeInteger(v)&&v>0))].sort((a,b)=>a-b);
  const eligible=new Set(eligibleIds), pots=[];
  let previous=0;
  for(const level of levels){
    const contributors=entries.filter(([,v])=>v>=level).map(([id])=>id);
    const amount=(level-previous)*contributors.length;
    pots.push({level,amount,contributors,eligible:contributors.filter(id=>eligible.has(id))});
    previous=level;
  }
  return pots;
}
function settlePool(contributions, eligibleIds, scored, order, mano) {
  const pots=buildPots(contributions,eligibleIds);
  const scoreById=new Map(scored.map(x=>[x.playerId,x.points]));
  const clockwiseOrder=clockwise(order,mano);
  return pots.map(pot=>{
    const contenders=pot.eligible.filter(id=>scoreById.has(id));
    if(!contenders.length)return {...pot,winner:null,payout:0};
    const high=Math.max(...contenders.map(id=>scoreById.get(id)));
    const tied=new Set(contenders.filter(id=>scoreById.get(id)===high));
    const winner=clockwiseOrder.find(id=>tied.has(id));
    return {...pot,winner,winningPoints:high,payout:pot.amount};
  });
}
function roomData(s) { if(!s.exists()) fail("not-found","No existe esa mesa."); return s.val(); }
function assertHost(room,uid){if(room.host!==uid)fail("permission-denied","Solo quien creó la mesa puede realizar esta acción.");}
function assertPlayer(room,uid){if(!room.players||!room.players[uid])fail("permission-denied","No pertenecés a esta mesa.");}

exports.createRoom = onCall(async req => {
  const uid=authUid(req), code=crypto.randomBytes(3).toString("hex").toUpperCase();
  const name=cleanName(req.data?.name), capital=Number(req.data?.capital), center=Number(req.data?.center), duration=req.data?.duration ?? 0;
  if(!Number.isSafeInteger(capital)||capital<=0)fail("invalid-argument","Ingresá un capital inicial válido.");
  if(!Number.isSafeInteger(center)||center<=0||center>=capital)fail("invalid-argument","El Centro debe ser positivo y menor que el capital.");
  if(![0,15,30,45,60].includes(duration))fail("invalid-argument","Duración no válida.");
  const ref=roomRef(code);
  await ref.set({
    code,host:uid,state:"lobby",createdAt:ServerValue.TIMESTAMP,
    settings:{center,duration,maxPlayers:6,commissionGs:COMMISSION_GS},
    players:{[uid]:{name,seat:0,initialCapital:capital,globalWallet:capital,tableWallet:capital,consecutiveFaults:0,totalFaults:0,joinedAt:ServerValue.TIMESTAMP}},
    currentHand:0,history:{}
  });
  return {code,roomPath:"bojo46/rooms/"+code,commissionGs:COMMISSION_GS};
});

exports.joinRoom = onCall(async req => {
  const uid=authUid(req), code=String(req.data?.code||"").toUpperCase();
  if(!validCode(code))fail("invalid-argument","Código de mesa inválido.");
  const ref=roomRef(code); let result;
  await ref.transaction(room=>{
    if(!room) return;
    if(room.state!=="lobby") return;
    room.players=room.players||{};
    if(!room.players[uid]&&Object.keys(room.players).length>=6)return;
    const existing=room.players[uid]||{};
    room.players[uid]={...existing,name:cleanName(req.data?.name),seat:existing.seat??Object.keys(room.players).length,joinedAt:existing.joinedAt||Date.now()};
    result=true;return room;
  });
  if(!result)fail("failed-precondition","La mesa no existe, ya comenzó o está completa.");
  return {code};
});

exports.startHand = onCall(async req => {
  const uid=authUid(req), code=String(req.data?.code||"").toUpperCase(), ref=roomRef(code);
  let handId;
  await ref.transaction(room=>{
    if(!room)return;
    assertHost(room,uid);
    if(room.state!=="lobby"&&room.state!=="between-hands"&&room.state!=="showdown")return;
    const players=Object.entries(room.players||{}).sort((a,b)=>a[1].seat-b[1].seat);
    if(players.length<2||players.length>6)return;
    const ids=players.map(([id])=>id);
    const mano=room.nextMano&&ids.includes(room.nextMano)?room.nextMano:ids[0];
    const deck=shuffle(makeDeck(players.length)), privateHands={};
    ids.forEach(id=>{privateHands[id]=deck.splice(0,4);});
    handId=String((room.currentHand||0)+1);
    room.currentHand=Number(handId);room.state="center-payment";
    room.hand={id:handId,mano,order:clockwise(ids,mano),phase:"center-payment",
      center:room.settings.center,potA:0,potB:0,contributionsA:Object.fromEntries(ids.map(id=>[id,0])),contributionsB:Object.fromEntries(ids.map(id=>[id,0])),bettingMode:null,turnIndex:0,
      startedAt:Date.now(),deadline:Date.now()+30000,paidCenter:{},discarded:{},actions:{}};
    room.privateHands=privateHands;
    return room;
  });
  if(!handId)fail("failed-precondition","No se pudo iniciar la mano. Verificá jugadores y estado de la mesa.");
  const snap=await ref.once("value"), room=snap.val();
  return {handId,mano:room.hand.mano,deadline:room.hand.deadline,players:room.hand.order};
});

exports.declareDesarre = onCall(async req => {
  const uid=authUid(req), ref=roomRef(req.data?.code);
  const amount=Number(req.data?.amount);
  let accepted=false;
  await ref.transaction(room=>{
    if(!room)return;
    assertPlayer(room,uid);
    const h=room.hand,p=room.players[uid];
    if(!h||h.phase!=="center-payment"||h.desarrePlayerId)return;
    if(!Number.isSafeInteger(amount)||amount<5000||amount>50000||amount%5000!==0)return;
    if(p.tableWallet<amount)return;
    p.tableWallet-=amount;
    h.center=amount;h.desarrePlayerId=uid;h.desarreAmount=amount;
    h.potA=(h.potA||0)+amount;
    h.contributionsA=h.contributionsA||{};
    h.contributionsA[uid]=(h.contributionsA[uid]||0)+amount;
    h.paidCenter=h.paidCenter||{};h.paidCenter[uid]=true;
    accepted=true;return room;
  });
  if(!accepted)fail("failed-precondition","No se pudo declarar el Desarre: debe ser entre 5.000 y 50.000 Gs., en múltiplos de 5.000, y solo puede haber uno por mano.");
  return {ok:true,center:amount,desarrePlayerId:uid};
});
exports.payCenter = onCall(async req => {
  const uid=authUid(req), ref=roomRef(req.data?.code);
  let ok=false;
  await ref.transaction(room=>{
    if(!room)return;
    assertPlayer(room,uid);
    const h=room.hand,p=room.players[uid];
    if(!h||h.phase!=="center-payment"||h.paidCenter?.[uid])return;
    const centerContribution=Math.min(p.tableWallet,h.center);
    p.tableWallet-=centerContribution;h.potA+=centerContribution;h.contributionsA=h.contributionsA||{};h.contributionsA[uid]=(h.contributionsA[uid]||0)+centerContribution;h.paidCenter=h.paidCenter||{};h.paidCenter[uid]=true;
    const ids=h.order;
    if(ids.every(id=>h.paidCenter[id])){h.phase="opening";h.turnIndex=0;h.deadline=Date.now()+30000;room.state="playing";}
    ok=true;return room;
  });
  if(!ok)fail("failed-precondition","No se pudo pagar el Centro: revisá el saldo o el estado de la mano.");
  return {ok:true};
});

exports.playerAction = onCall(async req => {
  const uid=authUid(req), code=String(req.data?.code||"").toUpperCase(), action=String(req.data?.action||"");
  const amount=Number(req.data?.amount||0), ref=roomRef(code);
  let accepted=false;
  await ref.transaction(room=>{
    if(!room)return;
    assertPlayer(room,uid);
    const h=room.hand,p=room.players[uid];
    if(!h||!["opening","betting","discard","last-bet"].includes(h.phase))return;
    const current=h.order[h.turnIndex%h.order.length];
    if(current!==uid)return;
    if(Date.now()>h.deadline)return;
    h.actions=h.actions||{};
    if(["open","blind-open"].includes(action)&&h.desarrePlayerId&&h.desarrePlayerId!==uid)return;
    if(["pass","open","blind-open","accept","fold","raise","rebet","counter","all-in","look","discard","call-points"].indexOf(action)<0)return;
    if(["open","blind-open","raise","rebet","counter","accept","all-in"].includes(action)){
      if(!Number.isSafeInteger(amount)||amount<=0||amount>p.tableWallet)return;
      const pool=req.data?.pool==="B"?"B":"A";
      const contributionsKey=pool==="B"?"contributionsB":"contributionsA";
      h[contributionsKey]=h[contributionsKey]||{};
      h[contributionsKey][uid]=(h[contributionsKey][uid]||0)+amount;
      p.tableWallet-=amount;
      h[pool==="B"?"potB":"potA"]=(h[pool==="B"?"potB":"potA"]||0)+amount;
    }
    if(action==="fold"){p.folded=true;}
    if(action==="look")p.hasLooked=true;
    if(action==="discard"){
      const ids=Array.isArray(req.data?.cardIds)?req.data.cardIds:[];
      if(ids.length>4||new Set(ids).size!==ids.length)return;
      const hand=room.privateHands[uid]||[];
      if(ids.some(id=>!hand.some(c=>c.id===id)))return;
      room.privateHands[uid]=hand.filter(c=>!ids.includes(c.id));
      h.discarded[uid]=ids;
    }
    h.actions[uid]={action,amount,at:Date.now()};
    h.turnIndex=(h.turnIndex+1)%h.order.length;h.deadline=Date.now()+30000;
    accepted=true;return room;
  });
  if(!accepted)fail("failed-precondition","Acción no permitida, no es tu turno o la acción no es válida.");
  return {ok:true};
});

exports.getMyHand = onCall(async req => {
  const uid=authUid(req), ref=roomRef(req.data?.code), snap=await ref.once("value"), room=roomData(snap);
  assertPlayer(room,uid);
  return {cards:room.privateHands?.[uid]||[],hand:room.hand||null};
});

exports.resolveHand = onCall(async req => {
  const uid=authUid(req), ref=roomRef(req.data?.code);
  let result=null;
  await ref.transaction(room=>{
    if(!room)return;
    assertHost(room,uid);
    const h=room.hand;
    if(!h||!["last-bet","showdown"].includes(h.phase))return;
    const eligible=h.order.filter(id=>!room.players[id]?.folded);
    if(!eligible.length)return;
    const scored=eligible.map(id=>({playerId:id,points:score(room.privateHands[id]||[])}));
    const settledA=settlePool(h.contributionsA,eligible,scored,h.order,h.mano);
    const settledB=settlePool(h.contributionsB,eligible,scored,h.order,h.mano);
    const grossA=settledA.reduce((sum,pot)=>sum+pot.amount,0);
    const grossB=settledB.reduce((sum,pot)=>sum+pot.amount,0);
    const totalPot=grossA+grossB;
    if(totalPot<COMMISSION_GS) return;
    const commission=COMMISSION_GS;
    let commissionLeft=commission;
    const payoutA=settledA.map(pot=>{
      if(!pot.winner)return {...pot,commissionGs:0,netPayout:0};
      const fee=Math.min(commissionLeft,pot.amount);commissionLeft-=fee;
      room.players[pot.winner].tableWallet+=pot.amount-fee;
      return {...pot,commissionGs:fee,netPayout:pot.amount-fee};
    });
    const payoutB=settledB.map(pot=>{
      if(!pot.winner)return {...pot,commissionGs:0,netPayout:0};
      const fee=Math.min(commissionLeft,pot.amount);commissionLeft-=fee;
      room.players[pot.winner].tableWallet+=pot.amount-fee;
      return {...pot,commissionGs:fee,netPayout:pot.amount-fee};
    });
    const winners=[...payoutA,...payoutB].filter(pot=>pot.winner).map(pot=>({pot:pot.level,winner:pot.winner,netPayout:pot.netPayout}));
    const ledgerId=String(h.id);
    room.commissions=room.commissions||{};
    if(!room.commissions[ledgerId])room.commissions[ledgerId]={handId:h.id,pot:totalPot,commissionGs:COMMISSION_GS,amount:commission,status:"simulation-only",createdAt:Date.now()};
    h.result={scored,potA:h.potA,potB:h.potB,settledA:payoutA,settledB:payoutB,winners,commission,closedAt:Date.now()};
    h.phase="complete";room.state="between-hands";room.nextMano=h.order[(h.order.indexOf(h.mano)+1)%h.order.length];
    result=h.result;return room;
  });
  if(!result)fail("failed-precondition","La mano no está lista para resolverse.");
  return result;
});


exports.getRoomState = onCall(async req => {
  const uid=authUid(req), code=String(req.data?.code||"").toUpperCase();
  if(!validCode(code))fail("invalid-argument","Código de mesa inválido.");
  const snap=await roomRef(code).once("value"), room=roomData(snap);
  assertPlayer(room,uid);
  const players=Object.entries(room.players||{}).map(([id,p])=>({
    id,name:p.name,seat:p.seat,tableWallet:p.tableWallet,
    folded:!!p.folded,isHost:id===room.host
  })).sort((a,b)=>a.seat-b.seat);
  const h=room.hand||null;
  return {
    code:room.code,state:room.state,host:room.host===uid,
    settings:room.settings,players,
    hand:h?{
      id:h.id,phase:h.phase,mano:h.mano,order:h.order,
      center:h.center,potA:h.potA||0,potB:h.potB||0,
      turnPlayerId:h.order?.[h.turnIndex%h.order.length]||null,
      deadline:h.deadline,desarrePlayerId:h.desarrePlayerId||null,
      result:h.result||null
    }:null
  };
});
