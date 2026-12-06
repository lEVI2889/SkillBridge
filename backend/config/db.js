const mongoose = require('mongoose');

let memoryServer = null;

/**
 * Connect to MongoDB using MONGODB_URI, or an isolated in-memory MongoDB replica set
 * when USE_IN_MEMORY_DB=true (local dev/testing, enabling multi-document transactions).
 */
async function connectDB(uriOverride) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  let uri = uriOverride || process.env.MONGODB_URI;

  if (!uri || process.env.USE_IN_MEMORY_DB === 'true') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('MONGODB_URI is required in production.');
    }
    const { MongoMemoryReplSet } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    uri = memoryServer.getUri();
  }

  await mongoose.connect(uri);
  return mongoose.connection;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = { connectDB, disconnectDB };
