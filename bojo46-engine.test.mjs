import test from "node:test";
import assert from "node:assert/strict";
import { createDeck, sevenPointsForPlayers, scoreHand, determineWinner, calculateCommission, nextMano, buildSidePots, settlePots } from "./bojo46-engine.mjs";

test("mazo español: 40 cartas, sin 8, 9 ni comodines", () => {
  const deck = createDeck(2);
  assert.equal(deck.length, 40);
  assert.equal(new Set(deck.map(c => c.id)).size, 40);
  assert.equal(deck.some(c => ["8", "9", "comodin"].includes(c.rank)), false);
});
test("valor base del 7: 7 puntos con 2 a 5 jugadores y condición especial de 10 con 6", () => {
  for (const count of [2, 3, 4, 5]) {
    assert.equal(sevenPointsForPlayers(count), 7);
    assert.equal(createDeck(count).find(c => c.rank === "7").points, 7);
  }
  assert.equal(sevenPointsForPlayers(6), 10);
  assert.equal(createDeck(6).find(c => c.rank === "7").points, 10);
  assert.throws(() => sevenPointsForPlayers(1));
  assert.throws(() => sevenPointsForPlayers(7));
});
test("valores oficiales del mazo", () => {
  const d = createDeck(5);
  const card = (suit, rank) => d.find(c => c.suit === suit && c.rank === rank);
  assert.equal(card("oros", "12").points, 12);
  assert.equal(card("oros", "2").points, 12);
  assert.equal(card("oros", "11").points, 11);
  assert.equal(card("oros", "1").points, 11);
  assert.equal(card("oros", "7").points, 7);
  assert.equal(card("oros", "3").points, 10);
});
test("suma solo las cartas del mismo palo", () => {
  const cards = [
    { id: "o1", suit: "oros", points: 12 },
    { id: "o2", suit: "oros", points: 11 },
    { id: "c1", suit: "copas", points: 12 },
    { id: "e1", suit: "espadas", points: 10 }
  ];
  assert.equal(scoreHand(cards).points, 23);
});
test("si todos los palos son distintos, cuenta la carta más alta", () => {
  const cards = ["oros", "copas", "espadas", "bastos"].map((suit, i) => ({ id: suit, suit, points: [10, 12, 11, 10][i] }));
  assert.equal(scoreHand(cards).points, 12);
  assert.equal(scoreHand(cards).mode, "high-card");
});
test("el empate favorece al jugador más cercano a la Mano en sentido horario", () => {
  const result = determineWinner([{playerId:"b",points:40},{playerId:"c",points:40},{playerId:"a",points:35}], ["a","b","c"], "a");
  assert.equal(result.winnerId, "b");
});
test("comisión fija de 2.000 Gs. solo después de completar la mano", () => {
  assert.equal(calculateCommission(100000, true), 2000);
  assert.equal(calculateCommission(250000, true), 2000);
  assert.throws(() => calculateCommission(1000, true));
  assert.throws(() => calculateCommission(100000, false));
});
test("la Mano rota en sentido horario", () => {
  assert.equal(nextMano(["a","b","c"], "b"), "c");
});

test("no suma palos distintos y nunca supera 46 puntos válidos", () => {
  const cards = [
    {id:"o1",suit:"oros",points:12},
    {id:"o2",suit:"oros",points:12},
    {id:"o3",suit:"oros",points:12},
    {id:"c1",suit:"copas",points:11}
  ];
  const result = scoreHand(cards);
  assert.equal(result.points, 36);
  assert.equal(result.suit, "oros");
});
test("si un palo supera 46, elige la mejor combinación válida sin exceder 46", () => {
  const cards = [
    {id:"o1",suit:"oros",points:12},
    {id:"o2",suit:"oros",points:12},
    {id:"o3",suit:"oros",points:12},
    {id:"o4",suit:"oros",points:12}
  ];
  assert.equal(scoreHand(cards).points, 12);
});
test("separación de niveles: los aportes mayores crean pozos laterales", () => {
  const pots = buildSidePots({a:10000,b:20000,c:30000}, ["a","b","c"]);
  assert.deepEqual(pots.map(p=>p.amount), [30000,20000,10000]);
  assert.deepEqual(pots.map(p=>p.eligiblePlayerIds.length), [3,2,1]);
});
test("quien corre aporta al pozo pero no puede ganarlo", () => {
  const pots = buildSidePots({a:10000,b:20000,c:30000}, ["b","c"]);
  assert.equal(pots[0].amount,30000);
  assert.deepEqual(pots[0].eligiblePlayerIds,["b","c"]);
});
test("cada nivel se liquida aparte y mano gana empate", () => {
  const pots = buildSidePots({a:10000,b:20000,c:20000}, ["a","b","c"]);
  const settled = settlePots(pots,[
    {playerId:"a",points:30},{playerId:"b",points:40},{playerId:"c",points:40}
  ],["a","b","c"],"a");
  assert.equal(settled[0].winnerId,"b");
  assert.equal(settled[1].winnerId,"b");
});
