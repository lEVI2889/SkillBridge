function getProviderName() {
  if (process.env.PAYMENT_PROVIDER) {
    const configured = process.env.PAYMENT_PROVIDER.toLowerCase();
    if (["sslcommerz", "aamarpay", "mock"].includes(configured)) return configured;
  }
  const realCredentials = process.env.SSLC_STORE_ID && process.env.SSLC_STORE_PASSWORD;
  const aamarpayCredentials = process.env.AAMARPAY_STORE_ID && process.env.AAMARPAY_SIGNATURE_KEY;
  if (realCredentials) return "sslcommerz";
  if (aamarpayCredentials) return "aamarpay";
  return "mock";
}

function providerRedirect(status, tranId) {
  const frontendUrl = process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:5174";
  return `${frontendUrl}/payment/${status}?tranId=${encodeURIComponent(tranId)}`;
}

module.exports = { getProviderName, providerRedirect };
