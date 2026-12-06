function isBdtAmount(value) {
  return Number.isFinite(value) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-8;
}

function roundBdt(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

module.exports = { isBdtAmount, roundBdt };
