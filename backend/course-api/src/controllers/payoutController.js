const mongoose = require('../../../node_modules/mongoose');
const Earning = require('../models/Earning');
const PayoutRequest = require('../models/PayoutRequest');
const { isBdtAmount } = require('../../../utils/money');

function maskAccountDetails(value) {
  const text = String(value || '').trim();
  return text.length <= 4 ? '****' : `${'*'.repeat(Math.max(4, text.length - 4))}${text.slice(-4)}`;
}

function demoFilter(scope) {
  if (scope === 'demo') return { demo: true };
  if (scope === 'real') return { demo: { $ne: true } };
  return {};
}

async function availableBalance(instructorId, scope = 'real') {
  const earnings = await Earning.aggregate([
    { $match: { instructor: new mongoose.Types.ObjectId(instructorId), ...demoFilter(scope), status: 'available' } },
    { $group: { _id: null, amount: { $sum: '$net' } } },
  ]);
  const committed = await PayoutRequest.aggregate([
    { $match: { instructor: new mongoose.Types.ObjectId(instructorId), ...demoFilter(scope), status: { $in: ['pending', 'approved', 'paid'] } } },
    { $group: { _id: null, amount: { $sum: '$amount' } } },
  ]);
  return Number(earnings[0]?.amount || 0) - Number(committed[0]?.amount || 0);
}

async function createPayout(req, res, next) {
  try {
    const amount = Number(req.body.amount);
    const method = req.body.method;
    const accountDetails = String(req.body.accountDetails || '').trim();
    const note = String(req.body.note || '').trim();
    const scope = req.body.scope || 'real';
    const minimum = Number(process.env.MIN_PAYOUT_BDT || 500);
    if (!['real', 'demo'].includes(scope)) {
      return res.status(400).json({ message: 'scope must be real or demo.' });
    }
    if (scope === 'demo' && process.env.NODE_ENV === 'production') {
      return res.status(403).json({ message: 'Demo payouts are disabled in production.' });
    }
    if (!isBdtAmount(amount)) {
      return res.status(400).json({ message: 'Payout amount must use BDT with at most two decimal places.' });
    }
    if (amount < minimum) {
      return res.status(400).json({ message: `Minimum payout is BDT ${minimum}.` });
    }
    if (!['bKash', 'Nagad', 'Bank'].includes(method)) {
      return res.status(400).json({ message: 'Invalid payout method.' });
    }
    if (!accountDetails) {
      return res.status(400).json({ message: 'Account details are required.' });
    }
    if (accountDetails.length > 500) {
      return res.status(400).json({ message: 'Account details must be 500 characters or fewer.' });
    }
    if (note.length > 1000) {
      return res.status(400).json({ message: 'Note must be 1000 characters or fewer.' });
    }
    if (await PayoutRequest.exists({ instructor: req.user.id, status: 'pending' })) {
      return res.status(409).json({ message: 'Only one pending payout request is allowed.' });
    }
    const balance = await availableBalance(req.user.id, scope);
    if (amount > balance) {
      return res.status(400).json({ message: 'Payout amount exceeds available balance.' });
    }
    const [created] = await PayoutRequest.create([{
      instructor: req.user.id,
      amount,
      method,
      accountDetails,
      note,
      demo: scope === 'demo',
      status: 'pending',
      history: [{ status: 'pending', changedBy: req.user.id, note }],
    }]);
    res.status(201).json({
      payout: { ...created.toObject(), accountDetails: maskAccountDetails(created.accountDetails) },
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'Only one pending payout request is allowed.' });
    }
    next(error);
  }
}

async function myPayouts(req, res, next) {
  try {
    const scope = req.query.scope || 'real';
    if (!['real', 'demo', 'all'].includes(scope)) {
      return res.status(400).json({ message: 'scope must be real, demo, or all.' });
    }
    const rows = await PayoutRequest.find({
      instructor: req.user.id,
      ...demoFilter(scope),
    }).sort({ requestedAt: -1 }).lean();
    res.json({ payouts: rows.map((row) => ({ ...row, accountDetails: maskAccountDetails(row.accountDetails) })) });
  } catch (error) { next(error); }
}

async function cancelPayout(req, res, next) {
  try {
    const payout = await PayoutRequest.findOneAndUpdate(
      { _id: req.params.id, instructor: req.user.id, status: 'pending' },
      {
        $set: { status: 'cancelled', reviewedAt: new Date(), reviewedBy: req.user.id, adminNote: 'Cancelled by instructor.' },
        $push: { history: { status: 'cancelled', changedBy: req.user.id, note: 'Cancelled by instructor.' } },
      },
      { new: true }
    );
    if (!payout) return res.status(409).json({ message: 'Only a pending payout can be cancelled.' });
    res.json({ payout: { ...payout.toObject(), accountDetails: maskAccountDetails(payout.accountDetails) } });
  } catch (error) { next(error); }
}

async function adminPayouts(req, res, next) {
  try {
    const scope = req.query.scope || 'all';
    if (!['real', 'demo', 'all'].includes(scope)) {
      return res.status(400).json({ message: 'scope must be real, demo, or all.' });
    }
    const filter = { ...demoFilter(scope) };
    if (req.query.status && ['pending', 'approved', 'rejected', 'cancelled', 'paid'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.search) {
      const escaped = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const User = require('../../../models/User');
      const users = await User.find({ $or: [{ name: regex }, { email: regex }] }).select('_id').lean();
      filter.instructor = { $in: users.map((user) => user._id) };
    }
    if (req.query.from || req.query.to) {
      const from = req.query.from ? new Date(req.query.from) : null;
      const to = req.query.to ? new Date(req.query.to) : null;
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) {
        to.setUTCHours(23, 59, 59, 999);
      }
      if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
        return res.status(400).json({ message: 'Invalid payout date range.' });
      }
      if (from && to && from > to) {
        return res.status(400).json({ message: 'The start date must be before the end date.' });
      }
      filter.requestedAt = {
        ...(from ? { $gte: from } : {}),
        ...(to ? { $lte: to } : {}),
      };
    }
    const rows = await PayoutRequest.find(filter)
      .populate('instructor', 'name email')
      .sort({ requestedAt: -1 })
      .lean();
    res.json({
      payouts: rows.map((row) => ({
        ...row,
        accountDetails: maskAccountDetails(row.accountDetails),
      })),
    });
  } catch (error) { next(error); }
}

async function transitionPayout(req, res, status, noteField) {
  const payout = await PayoutRequest.findById(req.params.id);
  if (!payout) throw Object.assign(new Error('Payout request not found.'), { status: 404 });
  if (payout.demo && process.env.NODE_ENV === 'production') {
    throw Object.assign(new Error('Demo payout requests cannot be processed in production.'), { status: 403 });
  }
  if (status === 'paid') {
    if (payout.status !== 'approved') {
      throw Object.assign(new Error('Only approved payouts can be marked paid.'), { status: 409 });
    }
  } else if (status === 'approved') {
    if (payout.status !== 'pending') throw Object.assign(new Error('Only pending payouts can be approved.'), { status: 409 });
  } else if (payout.status !== 'pending') {
    throw Object.assign(new Error('Only pending payouts can be rejected.'), { status: 409 });
  }
  const expectedStatus = status === 'paid' ? 'approved' : 'pending';
  const note = noteField ? String(req.body.note || req.body.reason || '').trim() : '';
  const payoutReference = status === 'paid'
    ? String(req.body.payoutReference || '').trim()
    : '';
  if (status === 'paid' && !payoutReference) {
    throw Object.assign(new Error('Payout reference is required.'), { status: 400 });
  }
  const update = {
    $set: {
      status,
      reviewedAt: new Date(),
      reviewedBy: req.user.id,
      ...(noteField ? { adminNote: note } : {}),
      ...(status === 'paid' ? { payoutReference, paidAt: new Date() } : {}),
    },
    $push: { history: { status, changedBy: req.user.id, note: note || payout.adminNote || '' } },
  };
  const result = await PayoutRequest.findOneAndUpdate(
    { _id: payout._id, status: status === 'paid' ? 'approved' : expectedStatus },
    update,
    { new: true }
  );
  if (!result) {
    throw Object.assign(new Error('Payout request status changed; reload and try again.'), { status: 409 });
  }
  return result;
}

async function approvePayout(req, res, next) {
  try {
    const payout = await transitionPayout(req, res, 'approved', false);
    res.json({ payout: { ...payout.toObject(), accountDetails: maskAccountDetails(payout.accountDetails) } });
  } catch (error) { next(error); }
}
async function rejectPayout(req, res, next) {
  try {
    const reason = String(req.body.reason || '').trim();
    if (!reason) return res.status(400).json({ message: 'A rejection reason is required.' });
    const payout = await transitionPayout(req, res, 'rejected', true);
    res.json({ payout: { ...payout.toObject(), accountDetails: maskAccountDetails(payout.accountDetails) } });
  } catch (error) { next(error); }
}
async function markPaidPayout(req, res, next) {
  try {
    if (!String(req.body.payoutReference || '').trim()) {
      return res.status(400).json({ message: 'A payout reference is required.' });
    }
    const payout = await transitionPayout(req, res, 'paid', false);
    res.json({ payout: { ...payout.toObject(), accountDetails: maskAccountDetails(payout.accountDetails) } });
  } catch (error) { next(error); }
}

module.exports = {
  createPayout,
  myPayouts,
  cancelPayout,
  adminPayouts,
  approvePayout,
  rejectPayout,
  markPaidPayout,
};
