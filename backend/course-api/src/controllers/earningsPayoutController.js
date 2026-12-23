const mongoose = require('../../../node_modules/mongoose');
const Earning = require('../models/Earning');
const PayoutRequest = require('../models/PayoutRequest');

function dataScope(query) {
  const scope = query.scope || 'real';
  if (!['real', 'demo', 'all'].includes(scope)) {
    const error = new Error('scope must be real, demo, or all.');
    error.status = 400;
    throw error;
  }
  return scope === 'demo' ? { demo: true } : scope === 'real' ? { demo: { $ne: true } } : {};
}

function maskAccountDetails(value) {
  const text = String(value || '').trim();
  if (text.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, text.length - 4))}${text.slice(-4)}`;
}

async function earningsMine(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 10) || 10));
    const filter = { instructor: req.user.id, ...dataScope(req.query) };
    if (req.query.status && ['available', 'reversed'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    const [rows, total] = await Promise.all([
      Earning.find(filter)
        .populate('course', 'title')
        .populate('payment', 'user amount transactionId paidAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Earning.countDocuments(filter),
    ]);
    res.json({
      earnings: rows.map((row) => ({
        ...row,
        learner: row.payment?.user
          ? `Learner #${String(row.payment.user).slice(-4)}`
          : 'Learner',
      })),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) { next(error); }
}

async function earningsSummary(req, res, next) {
  try {
    const scope = req.query.scope || 'real';
    const scopeFilter = dataScope(req.query);
    const earnings = await Earning.find({ instructor: req.user.id, ...scopeFilter }).lean();
    const available = earnings
      .filter((row) => row.status === 'available')
      .reduce((sum, row) => sum + Number(row.net || 0), 0);
    const totalEarned = available;
    const pendingPayout = await PayoutRequest.aggregate([
      { $match: { instructor: new mongoose.Types.ObjectId(req.user.id), ...scopeFilter, status: { $in: ['pending', 'approved'] } } },
      { $group: { _id: null, amount: { $sum: '$amount' } } },
    ]);
    const paidPayout = await PayoutRequest.aggregate([
      { $match: { instructor: new mongoose.Types.ObjectId(req.user.id), ...scopeFilter, status: 'paid' } },
      { $group: { _id: null, amount: { $sum: '$amount' } } },
    ]);
    const monthlySummary = await Earning.aggregate([
      { $match: { instructor: new mongoose.Types.ObjectId(req.user.id), ...scopeFilter, status: 'available' } },
      {
        $group: {
          _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
          amount: { $sum: '$net' },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]);
    const pending = pendingPayout[0]?.amount || 0;
    res.json({
      scope,
      totalEarned,
      availableBalance: available - pending - Number(paidPayout[0]?.amount || 0),
      pendingPayouts: pending,
      paidOut: paidPayout[0]?.amount || 0,
      monthlySummary: monthlySummary.map((row) => ({
        month: `${row._id.year}-${String(row._id.month).padStart(2, '0')}`,
        amount: row.amount,
      })),
    });
  } catch (error) { next(error); }
}

module.exports = { earningsMine, earningsSummary };
