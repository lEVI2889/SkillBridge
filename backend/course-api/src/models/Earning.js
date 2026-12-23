const mongoose = require('../../../node_modules/mongoose');

const earningSchema = new mongoose.Schema(
  {
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', required: true, index: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    track: { type: mongoose.Schema.Types.ObjectId, ref: 'CareerTrack', default: null },
    gross: { type: Number, required: true, min: 0 },
    platformFee: { type: Number, required: true, min: 0 },
    net: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['available', 'reversed'], default: 'available', index: true },
    demo: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

earningSchema.index({ instructor: 1, payment: 1, course: 1 }, { unique: true });

module.exports = mongoose.models.Earning || mongoose.model('Earning', earningSchema);
