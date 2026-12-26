import env, { validateRequiredEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import app from './app.js';
import './models/index.js';

const startServer = async () => {
  validateRequiredEnv();

  await connectDatabase();
  console.log(`[MongoDB] Connected to database '${env.mongoUri}'`);

  const server = app.listen(env.port, () => {
    console.log(
      `[ReleaseGate] Server listening on http://localhost:${env.port} (${env.nodeEnv})`
    );
  });

  const gracefulShutdown = async (signal) => {
    console.log(`\n[ReleaseGate] Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await disconnectDatabase();
      console.log('[ReleaseGate] Shutdown complete.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
};

startServer().catch((err) => {
  console.error('[ReleaseGate] Failed to start server:', err.message);
  process.exit(1);
});
