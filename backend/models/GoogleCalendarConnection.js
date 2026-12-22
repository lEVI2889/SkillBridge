const mongoose = require('mongoose');

const googleCalendarConnectionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    googleEmail: { type: String, trim: true, lowercase: true, default: '' },
    calendarId: { type: String, trim: true, maxlength: 200, default: 'primary' },
    encryptedAccessToken: { type: String, default: '', select: false },
    encryptedRefreshToken: { type: String, default: '', select: false },
    tokenExpiry: { type: Date, default: null },
    scope: { type: String, default: '' },
    syncEnabled: { type: Boolean, default: true },
    checkFreeBusy: { type: Boolean, default: true },
    lastSyncError: { type: String, default: '' },
    connectedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

function stripTokens(_doc, ret) {
  delete ret.encryptedAccessToken;
  delete ret.encryptedRefreshToken;
  return ret;
}

googleCalendarConnectionSchema.set('toJSON', { transform: stripTokens });
googleCalendarConnectionSchema.set('toObject', { transform: stripTokens });

module.exports =
  mongoose.models.GoogleCalendarConnection ||
  mongoose.model('GoogleCalendarConnection', googleCalendarConnectionSchema);