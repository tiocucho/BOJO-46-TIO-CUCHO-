/**
 * BOJO 46 - reglas puras del motor.
 * Fuente: Reglamento oficial compartido por el usuario (11 apartados).
 * Este módulo NO mueve saldos ni cobra dinero: solo calcula resultados.
 */
export const COMMISSION_GS = 2000;
export const SUITS = Object.freeze(["oros", "copas", "espadas", "bastos"]);
export const RANKS = Object.freeze([
  { rank: "1", points: 11 }, { rank: "2", points: 12 },
  { rank: "3", points: 10 }, { rank: "4", points: 10 },
  { rank: "5", points: 10 }, { rank: "6", points: 10 },
  { rank: "7", points: 7 }, { rank: "10", points: 10 },
  { rank: "11", points: 11 }, { rank: "12", points: 12 }
]);

export function sevenPointsForPlayers(playerCount) {\n  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 6) {\n    throw new Error("La mesa debe tener entre dos y seis jugadores.");\n  }\n  return playerCount === 6 ? 10 : 7;\n}\n\nexport function createDeck(playerCount = 2) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 6) {
    throw new Error("La mesa debe tener entre dos y seis jugadores.");
  }
  return SUITS.flatMap(suit => RANKS.map(({ rank, points }) => ({
    id: `${suit}-${rank}`, suit, rank,
    points: rank === "7" ? sevenPointsForPlayers(playerCount) : points
  })));
}

export function scoreHand(cards) {
  if (!Array.isArray(cards) || cards.length !== 4) {
    throw new Error("Una mano debe contener exactamente cuatro cartas.");
  }
  const bySuit = new Map();
  for (const card of cards) {
    if (!card || !SUITS.includes(card.suit) || !Number.isFinite(card.points)) {
      throw new Error("La mano contiene una carta inválida.");
    }
    bySuit.set(card.suit, (bySuit.get(card.suit) || 0) + card.points);
  }
  const sameSuit = [...bySuit.entries()]
    .map(([suit, points]) => ({ suit, points, cards: cards.filter(c => c.suit === suit) }))
    .sort((a, b) => b.points - a.points);
  const highestCard = cards.reduce((best, card) => card.points > best.points ? card : best);
  const bestGroup = sameSuit[0];
  if (bestGroup.points >= highestCard.points) {
    return { points: bestGroup.points, mode: "suit", suit: bestGroup.suit, scoringCardIds: bestGroup.cards.map(c => c.id) };
  }
  return { points: highestCard.points, mode: "high-card", suit: highestCard.suit, scoringCardIds: [highestCard.id] };
}

/**
 * seats debe estar en orden horario y manoSeatId debe existir en seats.
 * Si hay empate, gana el primero empatado contando desde la Mano.
 */
export function determineWinner(results, seats, manoSeatId) {
  if (!Array.isArray(results) || !Array.isArray(seats) || seats.length < 2 || seats.length > 6) {
    throw new Error("La mesa debe tener entre dos y seis jugadores.");
  }
  const manoIndex = seats.indexOf(manoSeatId);
  if (manoIndex < 0) throw new Error("La Mano no pertenece a esta mesa.");
  const byPlayer = new Map(results.map(r => [r.playerId, r]));
  const eligible = seats.map(id => byPlayer.get(id)).filter(Boolean);
  if (!eligible.length) throw new Error("No hay resultados para resolver.");
  const high = Math.max(...eligible.map(r => r.points));
  const tied = new Set(eligible.filter(r => r.points === high).map(r => r.playerId));
  const clockwise = seats.slice(manoIndex).concat(seats.slice(0, manoIndex));
  const winnerId = clockwise.find(id => tied.has(id));
  return { winnerId, points: high, tiedPlayerIds: [...tied] };
}

/** Comisión informativa: solo se calcula para una mano ya completada. */
export function calculateCommission(totalPot, handCompleted) {
  if (!handCompleted) throw new Error("La comisión solo se calcula al completar la mano.");
  if (!Number.isSafeInteger(totalPot) || totalPot < 0) {
    throw new Error("El pozo debe ser un monto entero no negativo en guaraníes.");
  }
  if (totalPot < COMMISSION_GS) throw new Error("El pozo debe cubrir la comisión fija de 2.000 Gs.");
  return COMMISSION_GS;
}

/** Siguiente Mano según rotación horaria, omitiendo jugadores fuera de la mesa. */
export function nextMano(seats, currentManoSeatId) {
  if (!Array.isArray(seats) || seats.length < 2 || seats.length > 6) throw new Error("Mesa inválida.");
  const i = seats.indexOf(currentManoSeatId);
  if (i < 0) throw new Error("La Mano actual no pertenece a la mesa.");
  return seats[(i + 1) % seats.length];
}
