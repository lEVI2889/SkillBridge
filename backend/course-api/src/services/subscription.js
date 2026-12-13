const Subscription = require("../models/Subscription");

// Returns true only while the user has an active subscription that has not expired.
async function isPremium(userId) {
  if (!userId) return false;
  const active = await Subscription.findOne({
    user: userId,
    status: "active",
    expiresAt: { $gt: new Date() },
  }).sort({ expiresAt: -1 });
  return Boolean(active);
}

module.exports = { isPremium };
