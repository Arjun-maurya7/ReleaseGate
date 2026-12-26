import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import env from '../../src/config/env.js';

export const connectTestDb = async () => {
  await connectDatabase(env.mongoUri);
};

export const clearTestDb = async () => {
  const { collections } = mongoose.connection;
  await Promise.all(
    Object.values(collections).map((collection) => collection.deleteMany({}))
  );
};

export const closeTestDb = async () => {
  await disconnectDatabase();
};
