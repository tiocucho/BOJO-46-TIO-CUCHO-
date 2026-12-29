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

export function sevenPointsForPlayers(playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 6) {
    throw new Error("La mesa debe tener entre dos y seis jugadores.");
  }
  return playerCount === 6 ? 10 : 7;
}

export function createDeck(playerCount = 2) {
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
  for (const card of cards) {
    if (!card || !SUITS.includes(card.suit) || !Number.isFinite(card.points) || card.points <= 0) {
      throw new Error("La mano contiene una carta inválida.");
    }
  }
  const candidates = cards.map(card => ({
    points: card.points, mode: "high-card", suit: card.suit, scoringCardIds: [card.id]
  }));
  for (const suit of SUITS) {
    const sameSuit = cards.filter(card => card.suit === suit);
    if (!sameSuit.length) continue;
    const points = sameSuit.reduce((sum, card) => sum + card.points, 0);
    if (points <= 46) candidates.push({
      points, mode: sameSuit.length === 4 ? "flor" : "suit",
      suit, scoringCardIds: sameSuit.map(card => card.id)
    });
  }
  candidates.sort((a, b) => b.points - a.points);
  return candidates[0];
}

/**
 * Construye pozos laterales por niveles de aportes.
 * Las fichas de jugadores que corrieron permanecen en el pozo,
 * pero esos jugadores no son elegibles para cobrarlo.
 */
export function buildSidePots(contributions, eligiblePlayerIds) {
  if (!contributions || typeof contributions !== "object" || Array.isArray(contributions)) {
    throw new Error("Los aportes deben ser un objeto por jugador.");
  }
  const entries = Object.entries(contributions);
  if (!entries.length) return [];
  for (const [id, amount] of entries) {
    if (!id || !Number.isSafeInteger(amount) || amount < 0) {
      throw new Error("Cada aporte debe ser un entero no negativo.");
    }
  }
  const eligible = new Set(eligiblePlayerIds || []);
  const levels = [...new Set(entries.map(([, amount]) => amount).filter(n => n > 0))].sort((a,b) => a-b);
  let previous = 0;
  const pots = [];
  for (const level of levels) {
    const contributors = entries.filter(([, amount]) => amount >= level).map(([id]) => id);
    const amount = (level - previous) * contributors.length;
    const eligibleIds = contributors.filter(id => eligible.has(id));
    if (amount > 0) pots.push({
      level, amount, contributorIds: contributors,
      eligiblePlayerIds: eligibleIds
    });
    previous = level;
  }
  return pots;
}

/** Resuelve cada pozo de forma independiente; mano gana todos los empates. */
export function settlePots(pots, results, seats, manoSeatId) {
  if (!Array.isArray(pots) || !Array.isArray(results)) throw new Error("Pozos o resultados inválidos.");
  const byPlayer = new Map(results.map(result => [result.playerId, result]));
  return pots.map(pot => {
    const contenders = pot.eligiblePlayerIds.map(id => byPlayer.get(id)).filter(Boolean);
    if (!contenders.length) return { ...pot, winnerId: null, payout: 0 };
    const high = Math.max(...contenders.map(result => result.points));
    const tied = new Set(contenders.filter(result => result.points === high).map(result => result.playerId));
    const order = seats.slice(seats.indexOf(manoSeatId)).concat(seats.slice(0, seats.indexOf(manoSeatId)));
    const winnerId = order.find(id => tied.has(id));
    return { ...pot, winnerId, winningPoints: high, payout: pot.amount };
  });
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
