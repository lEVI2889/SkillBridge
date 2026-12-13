const axios = require("axios");

async function initiate(payment, order, customer) {
  if (!process.env.AAMARPAY_STORE_ID || !process.env.AAMARPAY_SIGNATURE_KEY || !process.env.BACKEND_URL) {
    throw Object.assign(new Error("aamarPay is not fully configured."), { status: 503 });
  }
  const base = process.env.AAMARPAY_IS_LIVE === "true" ? "https://secure.aamarpay.com" : "https://sandbox.aamarpay.com";
  const payload = {
    store_id: process.env.AAMARPAY_STORE_ID,
    signature_key: process.env.AAMARPAY_SIGNATURE_KEY,
    tran_id: payment.tranId,
    amount: Number(payment.amount).toFixed(2),
    currency: "BDT",
    desc: order.itemName,
    cus_name: customer.name,
    cus_email: customer.email,
    cus_phone: customer.phone,
    cus_add1: "Bangladesh",
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    success_url: `${process.env.BACKEND_URL}/api/payments/success`,
    fail_url: `${process.env.BACKEND_URL}/api/payments/fail`,
    cancel_url: `${process.env.BACKEND_URL}/api/payments/cancel`,
    type: "json",
  };
  const { data } = await axios.post(`${base}/jsonpost.php`, payload, { timeout: 15000 });
  if (!data.payment_url) throw Object.assign(new Error(data.reason || "aamarPay did not return a checkout URL."), { status: 502 });
  return { gatewayUrl: data.payment_url };
}

async function verify(payment, callbackData) {
  const base = process.env.AAMARPAY_IS_LIVE === "true" ? "https://secure.aamarpay.com" : "https://sandbox.aamarpay.com";
  const { data } = await axios.post(`${base}/api/v1/trxcheck/request.php`, {
    request_id: payment.tranId,
    store_id: process.env.AAMARPAY_STORE_ID,
    signature_key: process.env.AAMARPAY_SIGNATURE_KEY,
  }, { timeout: 15000 });
  if (!["VALID", "SUCCESS", "VALIDATED"].includes(String(data.status || data.pay_status).toUpperCase())) throw new Error("aamarPay did not validate the payment.");
  if (String(data.tran_id || data.transaction_id || "") !== payment.tranId) throw new Error("aamarPay transaction mismatch.");
  if (Number(data.amount).toFixed(2) !== Number(payment.amount).toFixed(2)) throw new Error("aamarPay amount mismatch.");
  if (String(data.currency || "BDT") !== "BDT") throw new Error("aamarPay currency mismatch.");
  return data;
}

module.exports = { initiate, verify };
