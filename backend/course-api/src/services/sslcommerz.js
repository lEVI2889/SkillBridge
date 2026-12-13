const axios = require("axios");

async function initiate(payment, order, customer) {
  if (!process.env.SSLC_STORE_ID || !process.env.SSLC_STORE_PASSWORD || !process.env.BACKEND_URL || !process.env.FRONTEND_URL) {
    throw Object.assign(new Error("SSLCommerz is not fully configured."), { status: 503 });
  }
  const base = process.env.SSLC_IS_LIVE === "true" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
  const payload = {
    store_id: process.env.SSLC_STORE_ID,
    store_passwd: process.env.SSLC_STORE_PASSWORD,
    total_amount: Number(payment.amount).toFixed(2),
    currency: "BDT",
    tran_id: payment.tranId,
    success_url: `${process.env.BACKEND_URL}/api/payments/success`,
    fail_url: `${process.env.BACKEND_URL}/api/payments/fail`,
    cancel_url: `${process.env.BACKEND_URL}/api/payments/cancel`,
    ipn_url: `${process.env.BACKEND_URL}/api/payments/ipn`,
    cus_name: customer.name,
    cus_email: customer.email,
    cus_phone: customer.phone,
    cus_add1: "Bangladesh",
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    shipping_method: "NO",
    product_name: order.itemName,
    product_category: payment.itemType,
    product_profile: "non-physical-goods",
  };
  const { data } = await axios.post(`${base}/gwprocess/v4/api.php`, new URLSearchParams(payload), { timeout: 15000 });
  if (data.status !== "SUCCESS" || !data.GatewayPageURL) throw Object.assign(new Error(data.failedreason || "SSLCommerz did not return a checkout URL."), { status: 502 });
  return { gatewayUrl: data.GatewayPageURL };
}

async function verify(payment, callbackData) {
  if (!callbackData.val_id) throw new Error("SSLCommerz validation id is required.");
  const base = process.env.SSLC_IS_LIVE === "true" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
  const { data } = await axios.get(`${base}/validator/api/validationserverAPI.php`, {
    params: { val_id: callbackData.val_id, store_id: process.env.SSLC_STORE_ID, store_passwd: process.env.SSLC_STORE_PASSWORD, format: "json" },
    timeout: 15000,
  });
  if (!["VALID", "VALIDATED"].includes(String(data.status).toUpperCase())) throw new Error("SSLCommerz did not validate the payment.");
  if (data.tran_id !== payment.tranId) throw new Error("SSLCommerz transaction mismatch.");
  if (Number(data.amount).toFixed(2) !== Number(payment.amount).toFixed(2)) throw new Error("SSLCommerz amount mismatch.");
  if (data.currency !== "BDT") throw new Error("SSLCommerz currency mismatch.");
  return data;
}

module.exports = { initiate, verify };
