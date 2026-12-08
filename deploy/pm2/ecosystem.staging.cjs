// WalkIn Engine — PM2 config for the STAGING stack on the VPS
// (/opt/walkin-staging, web :3100, api :3101, isolated from production).
//
// Loaded by:  pm2 start deploy/pm2/ecosystem.staging.cjs   (from /opt/walkin-staging)
//
// NOTE: the VPS copy of deploy/pm2/ecosystem.config.cjs is ALWAYS the
// production one (shipped from the repo, hardcoded /opt/walkin paths).
// Staging ops must use THIS file so `pm2 start ... --only walkin-web-staging`
// resolves the correct app definition.
module.exports = {
  apps: [
    {
      name: 'walkin-api-staging',
      script: 'node',
      args: 'apps/api/dist/main',
      cwd: '/opt/walkin-staging',
      env: { NODE_ENV: 'production', PORT: '3101' },
      autorestart: true,
      max_restarts: 10,
      max_memory_restart: '700M',
      instances: 1,
      kill_timeout: 10000,
      out_file: '/opt/walkin-staging/logs/api-staging.log',
      error_file: '/opt/walkin-staging/logs/api-staging.err.log',
      merge_logs: true,
    },
    {
      name: 'walkin-web-staging',
      script: 'npx',
      args: 'next start -H 0.0.0.0 -p 3100',
      cwd: '/opt/walkin-staging/apps/web',
      env: { NODE_ENV: 'production', PORT: '3100', HOSTNAME: '0.0.0.0' },
      autorestart: true,
      max_restarts: 10,
      max_memory_restart: '700M',
      instances: 1,
      kill_timeout: 10000,
      out_file: '/opt/walkin-staging/logs/web-staging.log',
      error_file: '/opt/walkin-staging/logs/web-staging.err.log',
      merge_logs: true,
    },
  ],
};
