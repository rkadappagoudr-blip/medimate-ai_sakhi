// ============================================
// MediMate AI - Database Migration Script
// Run with: npx tsx src/db/migrate.ts
// ============================================

import '../config/env.js';
import { initializeDatabase, closeDatabase } from './index.js';

async function migrate(): Promise<void> {
  console.log('[Migrate] Starting database migration...');

  try {
    await initializeDatabase();
    console.log('[Migrate] All tables created successfully.');
    console.log('[Migrate] Database saved to disk.');
  } catch (error) {
    console.error('[Migrate] Migration failed:', error);
    process.exit(1);
  } finally {
    closeDatabase();
  }

  console.log('[Migrate] Migration complete.');
  process.exit(0);
}

migrate();
