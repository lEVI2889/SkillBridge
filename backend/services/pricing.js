const Coupon = require('../models/Coupon');
const CouponUsage = require('../models/CouponUsage');
const { isBdtAmount, roundBdt } = require('../utils/money');

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const LOCAL_PREMIUM_PRICES = { monthly: 499, yearly: 4999 };
const LOCAL_PREMIUM_DURATIONS = { monthly: 30, yearly: 365 };

function readConfiguredPremiumPrice(env, primaryKey, legacyKey) {
  const primaryValue = env[primaryKey];
  const useLegacy = primaryValue == null || String(primaryValue).trim() === '';
  const value = useLegacy ? env[legacyKey] : primaryValue;
  if (value == null || String(value).trim() === '') return { missing: true, value: null };
  const amount = Number(value);
  return {
    missing: false,
    legacy: useLegacy,
    value: isBdtAmount(amount) && amount > 0 ? amount : null,
  };
}

function getPremiumPrices(env = process.env) {
  const monthlySetting = readConfiguredPremiumPrice(
    env,
    'PREMIUM_MONTHLY_PRICE_BDT',
    'PREMIUM_MONTHLY_BDT'
  );
  const yearlySetting = readConfiguredPremiumPrice(
    env,
    'PREMIUM_YEARLY_PRICE_BDT',
    'PREMIUM_YEARLY_BDT'
  );

  const configuredValuesValid =
    (monthlySetting.missing || monthlySetting.value != null) &&
    (yearlySetting.missing || yearlySetting.value != null);
  if (
    !configuredValuesValid ||
    (env.NODE_ENV === 'production' && (monthlySetting.missing || yearlySetting.missing))
  ) {
    return { configured: false, monthly: null, yearly: null };
  }

  return {
    configured: true,
    monthly: monthlySetting.missing ? LOCAL_PREMIUM_PRICES.monthly : monthlySetting.value,
    yearly: yearlySetting.missing ? LOCAL_PREMIUM_PRICES.yearly : yearlySetting.value,
  };
}

function getPremiumDurationDays(plan) {
  if (plan === 'yearly') return LOCAL_PREMIUM_DURATIONS.yearly;
  const configuredMonthlyDuration = Number(process.env.PREMIUM_DURATION_DAYS);
  if (Number.isInteger(configuredMonthlyDuration) && configuredMonthlyDuration > 0) {
    return configuredMonthlyDuration;
  }
  if (process.env.NODE_ENV === 'production') {
    throw httpError(503, 'Premium duration is not configured: set PREMIUM_DURATION_DAYS.');
  }
  return LOCAL_PREMIUM_DURATIONS.monthly;
}

function getPaymentEnvironmentWarnings(env = process.env) {
  const warnings = [];
  const provider = String(env.PAYMENT_PROVIDER || 'stripe').trim().toLowerCase();
  const allowedProviders = ['stripe', 'mock', 'sslcommerz', 'aamarpay'];
  if (!env.PAYMENT_PROVIDER) warnings.push('PAYMENT_PROVIDER is missing; Stripe will be used.');
  else if (!allowedProviders.includes(provider)) {
    warnings.push('PAYMENT_PROVIDER must be stripe, mock, sslcommerz, or aamarpay.');
  }

  if (provider === 'stripe') {
    for (const key of ['STRIPE_SECRET_KEY', 'STRIPE_PUBLISHABLE_KEY', 'STRIPE_WEBHOOK_SECRET']) {
      const value = String(env[key] || '').trim();
      if (!value) warnings.push(`${key} is missing.`);
      else if (value.endsWith('replace-me')) warnings.push(`${key} still has its example placeholder value.`);
    }
  }

  const monthly = readConfiguredPremiumPrice(
    env,
    'PREMIUM_MONTHLY_PRICE_BDT',
    'PREMIUM_MONTHLY_BDT'
  );
  const yearly = readConfiguredPremiumPrice(
    env,
    'PREMIUM_YEARLY_PRICE_BDT',
    'PREMIUM_YEARLY_BDT'
  );
  if (monthly.legacy) warnings.push('PREMIUM_MONTHLY_PRICE_BDT is missing; using legacy PREMIUM_MONTHLY_BDT.');
  else if (monthly.missing) warnings.push('PREMIUM_MONTHLY_PRICE_BDT is missing; local development uses BDT 499.');
  else if (monthly.value == null) warnings.push('PREMIUM_MONTHLY_PRICE_BDT must be a positive BDT amount.');
  if (yearly.legacy) warnings.push('PREMIUM_YEARLY_PRICE_BDT is missing; using legacy PREMIUM_YEARLY_BDT.');
  else if (yearly.missing) warnings.push('PREMIUM_YEARLY_PRICE_BDT is missing; local development uses BDT 4999.');
  else if (yearly.value == null) warnings.push('PREMIUM_YEARLY_PRICE_BDT must be a positive BDT amount.');

  const monthlyDuration = env.PREMIUM_DURATION_DAYS;
  if (!monthlyDuration) {
    warnings.push('PREMIUM_DURATION_DAYS is missing; local development uses 30 monthly days and 365 yearly days.');
  } else if (!Number.isInteger(Number(monthlyDuration)) || Number(monthlyDuration) <= 0) {
    warnings.push('PREMIUM_DURATION_DAYS must be a positive integer; the local monthly default is 30 days.');
  }

  for (const [key, expected] of [
    ['BACKEND_URL', 'http://localhost:5000'],
    ['FRONTEND_URL', 'http://localhost:5173'],
  ]) {
    if (!env[key]) warnings.push(`${key} is missing; local development expects ${expected}.`);
    else if (env.NODE_ENV !== 'production' && env[key] !== expected) {
      warnings.push(`${key} is ${env[key]}; local development expects ${expected}.`);
    }
  }
  return warnings;
}

function getCouponUsageLimit(coupon) {
  return coupon.maxUses ?? coupon.usageLimit ?? null;
}

async function calculateCouponDiscount({
  code,
  itemType,
  product,
  userId,
  price,
  plan = 'monthly',
  session = null,
}) {
  if (!code) return { coupon: null, discountAmount: 0 };
  const validationProduct = product?.product || product;
  const coupon = await Coupon.findOne({
    code: String(code).trim().toUpperCase(),
  }).session(session || null);
  if (!coupon) throw httpError(400, 'Coupon code is invalid.');
  if (!coupon.isActive) throw httpError(400, 'This coupon is inactive.');

  const now = new Date();
  if (coupon.startsAt && coupon.startsAt > now) {
    throw httpError(400, 'This coupon has not started yet.');
  }
  if (coupon.expiresAt <= now) throw httpError(400, 'This coupon has expired.');

  if (coupon.scope === 'platform') {
    if (itemType !== 'premium') {
      throw httpError(400, 'This coupon is only valid for Premium');
    }
    const plans = coupon.applicablePlans || [];
    if (plans.length && !plans.includes(plan)) {
      throw httpError(400, 'This coupon is not valid for this Premium plan.');
    }
  } else {
    if (itemType === 'premium') {
      throw httpError(400, 'This instructor coupon is not valid for Premium.');
    }
    if (String(coupon.instructor) !== String(validationProduct?.instructor)) {
      throw httpError(400, 'This coupon is not valid for this item.');
    }
    const applicableIds = itemType === 'course'
      ? coupon.applicableCourses
      : coupon.applicableTracks;
    if (applicableIds?.length && !applicableIds.some((id) => id.equals(validationProduct?._id))) {
      throw httpError(400, 'This coupon is not valid for this item.');
    }
  }

  if (Number(price) < Number(coupon.minPurchase || 0)) {
    throw httpError(400, 'This purchase does not meet the coupon minimum.');
  }

  const maxUses = getCouponUsageLimit(coupon);
  if (maxUses != null && coupon.usageCount + coupon.reservedCount >= maxUses) {
    throw httpError(400, 'This coupon has been used up (usage limit reached).');
  }

  const useCount = await CouponUsage.countDocuments({
    coupon: coupon._id,
    user: userId,
    status: { $in: ['reserved', 'redeemed'] },
  }).session(session || null);
  if (useCount >= coupon.perUserLimit) {
    throw httpError(400, 'You have already used this coupon the maximum number of times.');
  }

  const discountAmount = roundBdt(
    Math.min(
      price,
      coupon.discountType === 'percent'
        ? roundBdt((price * coupon.discountValue) / 100)
        : coupon.discountValue
    )
  );
  return { coupon, discountAmount };
}

module.exports = {
  getPremiumPrices,
  getPremiumDurationDays,
  getPaymentEnvironmentWarnings,
  getCouponUsageLimit,
  calculateCouponDiscount,
};
