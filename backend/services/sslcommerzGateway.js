const axios = require('axios');

const SANDBOX_GATEWAY_BASE = 'https://sandbox.sslcommerz.com';

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  if (status === 502 || status === 503) {
    error.expose = true;
  }
  return error;
}

function assertSandboxMode() {
  if (String(process.env.SSL_COMMERZ_IS_LIVE || '').toLowerCase() === 'true') {
    throw httpError(
      503,
      'Live SSLCommerz payment mode is disabled in this release. Keep SSL_COMMERZ_IS_LIVE=false.'
    );
  }
}

const defaultAdapter = {
  async initSession(payload) {
    assertSandboxMode();
    const { data } = await axios.post(
      `${SANDBOX_GATEWAY_BASE}/gwprocess/v4/api.php`,
      new URLSearchParams(payload),
      {
        timeout: 15000,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }
    );
    return data;
  },

  async validatePayment({ valId, storeId, storePassword }) {
    assertSandboxMode();
    const { data } = await axios.get(`${SANDBOX_GATEWAY_BASE}/validator/api/validationserverAPI.php`, {
      params: {
        val_id: valId,
        store_id: storeId,
        store_passwd: storePassword,
        format: 'json',
      },
      timeout: 15000,
    });
    return data;
  },

  async queryTransaction({ transactionId, storeId, storePassword }) {
    assertSandboxMode();
    const { data } = await axios.get(
      `${SANDBOX_GATEWAY_BASE}/validator/api/merchantTransIDvalidationAPI.php`,
      {
        params: {
          tran_id: transactionId,
          store_id: storeId,
          store_passwd: storePassword,
          format: 'json',
        },
        timeout: 15000,
      }
    );
    return data;
  },
};

let activeAdapter = defaultAdapter;

function setGatewayAdapter(customAdapter) {
  activeAdapter = customAdapter || defaultAdapter;
}

function resetGatewayAdapter() {
  activeAdapter = defaultAdapter;
}

function getGatewayConfig() {
  assertSandboxMode();
  const apiBase = process.env.API_BASE_URL;
  const clientUrl = process.env.CLIENT_URL;
  const storeId = process.env.SSL_COMMERZ_STORE_ID;
  const storePassword = process.env.SSL_COMMERZ_STORE_PASSWORD;
  if (!apiBase || !clientUrl || !storeId || !storePassword) {
    return null;
  }
  return { apiBase, clientUrl, storeId, storePassword };
}

function getGatewayAdapter() {
  return activeAdapter;
}

module.exports = {
  SANDBOX_GATEWAY_BASE,
  assertSandboxMode,
  getGatewayConfig,
  getGatewayAdapter,
  setGatewayAdapter,
  resetGatewayAdapter,
};
