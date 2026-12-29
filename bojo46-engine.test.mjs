import test from "node:test";
import assert from "node:assert/strict";
import { createDeck, sevenPointsForPlayers, scoreHand, determineWinner, calculateCommission, nextMano } from "./bojo46-engine.mjs";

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
