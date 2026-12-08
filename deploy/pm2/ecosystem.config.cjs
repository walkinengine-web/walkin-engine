// WalkIn Engine — PM2 process manager config (VPS).
// One API process serves HTTP (:3001) AND runs the Bull queue processors
// (task / notification / webhook) — main.ts ignores the `--worker` flag, so
// there is no separate worker process on a starter plan. Web is Next SSR.
//
// Loaded by:  pm2 start deploy/pm2/ecosystem.config.cjs   (from /opt/walkin)

module.exports = {
  apps: [
    {
      name: 'walkin-api',
      script: 'node',
      args: 'apps/api/dist/main',
      cwd: '/opt/walkin',
      env: { NODE_ENV: 'production', PORT: '3001' },
      autorestart: true,
      max_restarts: 10,
      max_memory_restart: '700M',
      instances: 1,
      kill_timeout: 10000,
      out_file: 'logs/api.log',
      error_file: 'logs/api.err.log',
      merge_logs: true,
    },
    {
      name: 'walkin-web',
      script: 'npx',
      args: 'next start -H 0.0.0.0 -p 3000',
      cwd: '/opt/walkin/apps/web',
      env: { NODE_ENV: 'production', PORT: '3000', HOSTNAME: '0.0.0.0' },
      autorestart: true,
      max_restarts: 10,
      max_memory_restart: '700M',
      instances: 1,
      kill_timeout: 10000,
      out_file: 'logs/web.log',
      error_file: 'logs/web.err.log',
      merge_logs: true,
    },
  ],
};
