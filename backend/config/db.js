const mongoose = require('mongoose');

let memoryServer = null;
let connectPromise = null;

function withLocalReplicaSet(uri) {
  if (process.env.NODE_ENV === 'production') return uri;
  const replicaSet = String(process.env.MONGODB_REPLICA_SET || 'rs0').trim();
  if (!replicaSet) return uri;

  const parsed = new URL(uri);
  if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)) return uri;
  parsed.searchParams.set('replicaSet', replicaSet);
  return parsed.toString();
}

async function assertTransactionSupport() {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') {
    throw new Error(
      'MongoDB transactions are required for payments. Configure a replica set (local development: replSetName=rs0 and MONGODB_REPLICA_SET=rs0).'
    );
  }
  return true;
}

/**
 * Connect to MongoDB using MONGODB_URI, or an isolated in-memory MongoDB replica set
 * when USE_IN_MEMORY_DB=true (local dev/testing, enabling multi-document transactions).
 */
async function connectDB(uriOverride) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connectPromise) {
    connectPromise = (async () => {
      let uri = uriOverride || process.env.MONGODB_URI;

      if (!uri || process.env.USE_IN_MEMORY_DB === 'true') {
        if (process.env.NODE_ENV === 'production') {
          throw new Error('MONGODB_URI is required in production.');
        }
        const { MongoMemoryReplSet } = require('mongodb-memory-server');
        memoryServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
        uri = memoryServer.getUri();
      } else {
        uri = withLocalReplicaSet(uri);
      }

      await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
      return mongoose.connection;
    })().finally(() => {
      connectPromise = null;
    });
  }

  return connectPromise;
}

async function disconnectDB() {
  connectPromise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = { mongoose, connectDB, disconnectDB, assertTransactionSupport };
