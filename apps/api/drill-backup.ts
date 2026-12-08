import * as dotenv from 'dotenv';
dotenv.config({ path: '../../.env' });
import { BackupScheduler } from './src/scheduler/backup-scheduler';
(async () => {
  const s = new BackupScheduler({} as any);
  const f = await s.dump();
  console.log('BACKUP_FILE=' + f);
})().catch(e => { console.error('BACKUP_FAILED: ' + e.message); process.exit(1); });
