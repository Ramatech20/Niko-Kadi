
function secureRandomIndex(max) {
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error("Invalid random range.");
  }

  const range = 0x100000000;
  const limit = range - (range % max);
  const randomValues = new Uint32Array(1);

  let value;

  do {
    crypto.getRandomValues(randomValues);
    value = randomValues[0];
  } while (value >= limit);

  return value % max;
}

export function shuffleDeck(cards) {
  const shuffled = [...cards];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = secureRandomIndex(i + 1);

    [shuffled[i], shuffled[j]] = [
      shuffled[j],
      shuffled[i]
    ];
  }

  return shuffled;
}
