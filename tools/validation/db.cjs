const fs = require('fs'); const path = require('path');
const root = 'E:/N GBP';
process.env.DATABASE_URL = fs.readFileSync(root + '/.env', 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(root + '/node_modules/@prisma/client');
const p = new PrismaClient();
const code = process.argv[2];
(async () => { const f = new Function('p', 'return (async()=>{' + code + '})()'); const r = await f(p); console.log(JSON.stringify(r, null, 1)); await p.$disconnect(); })().catch((e) => { console.error('DB ERR:', e.message.slice(0, 600)); process.exit(1); });
