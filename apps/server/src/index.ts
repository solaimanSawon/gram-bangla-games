import { createApp } from './app.js';
import { env } from './config/env.js';

const app = createApp();

app.listen(env.port, () => {
  console.log(
    `[GramBangla Server] Running on http://localhost:${env.port} (${env.nodeEnv})`,
  );
  console.log(`[GramBangla Server] Health endpoint: http://localhost:${env.port}/api/health`);
});
