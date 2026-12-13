async function initiate(payment, order) {
  const frontendUrl = process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:5174";
  return { gatewayUrl: `${frontendUrl}/mock-gateway?tranId=${encodeURIComponent(payment.tranId)}` };
}

async function verify(payment, callbackData) {
  if (callbackData.tamper) throw new Error("Mock gateway amount mismatch.");
  if (String(callbackData.tranId || callbackData.tran_id || "") !== payment.tranId) throw new Error("Mock gateway transaction mismatch.");
  if (callbackData.amount != null && Number(callbackData.amount).toFixed(2) !== Number(payment.amount).toFixed(2)) throw new Error("Mock gateway amount mismatch.");
  if (callbackData.currency != null && callbackData.currency !== "BDT") throw new Error("Mock gateway currency mismatch.");
  return { provider: "mock", status: "VALID", tranId: payment.tranId, amount: payment.amount, currency: "BDT", plan: callbackData.plan };
}

module.exports = { initiate, verify };
