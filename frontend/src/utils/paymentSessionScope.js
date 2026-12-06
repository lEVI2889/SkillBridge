export function buildRoleScopeKey({ userId, role, token }, requiredRole = '') {
  if (!token || !userId || !role) return '';
  if (requiredRole && role !== requiredRole) return '';
  return `${userId}:${role}:${token}`;
}

export function getScopedSlice(loadedState, currentScopeKey, emptyFallback) {
  if (!currentScopeKey || !loadedState || loadedState.scopeKey !== currentScopeKey) {
    return emptyFallback;
  }
  return loadedState.data;
}

export function validateCouponForm(form) {
  const issues = [];
  const code = String(form?.code || '').trim().toUpperCase();
  const discountType = form?.discountType;
  const discountValue = Number(form?.discountValue);
  const perUserLimit = Number(form?.perUserLimit);

  if (!/^[A-Za-z0-9_-]{3,32}$/.test(code)) {
    issues.push('Coupon code must be 3–32 characters using letters, numbers, hyphens, or underscores.');
  }
  if (!['percent', 'fixed'].includes(discountType)) {
    issues.push('Discount type must be Percent or Fixed BDT.');
  }
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    issues.push('Discount value must be greater than zero.');
  } else if (discountType === 'percent' && discountValue > 100) {
    issues.push('Percentage discount cannot exceed 100%.');
  } else if (
    discountType === 'fixed' &&
    Math.abs(discountValue * 100 - Math.round(discountValue * 100)) > 1e-8
  ) {
    issues.push('Fixed BDT discounts allow at most two decimal places.');
  }

  const expiry = form?.expiresAt ? new Date(form.expiresAt) : null;
  if (!expiry || Number.isNaN(expiry.getTime()) || expiry <= new Date()) {
    issues.push('Coupon expiry must be a future date and time.');
  }

  if (form?.usageLimit !== '' && form?.usageLimit !== null && form?.usageLimit !== undefined) {
    const uLimit = Number(form.usageLimit);
    if (!Number.isInteger(uLimit) || uLimit < 1) {
      issues.push('Total usage limit must be a positive whole number or left blank.');
    }
  }
  if (!Number.isInteger(perUserLimit) || perUserLimit < 1) {
    issues.push('Per-learner usage limit must be a positive whole number.');
  }

  return issues;
}

export function formatPaymentItemType(itemType) {
  if (itemType === 'careerTrack') return 'Career Track';
  if (itemType === 'premium') return 'Premium Subscription';
  return 'Course';
}
