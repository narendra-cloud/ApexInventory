import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function extractMasterSchemaSql(supabaseSource: string): string {
  const match = supabaseSource.match(
    /export const SUPABASE_MASTER_SCHEMA_SQL = `([\s\S]*?)`;/
  );
  if (!match) {
    throw new Error('Could not locate SUPABASE_MASTER_SCHEMA_SQL in src/services/supabase.ts');
  }
  return match[1];
}

function stripSqlComments(sql: string): string {
  return sql
    .split('\n')
    .map(line => line.replace(/--.*$/, ''))
    .join('\n');
}

describe('Prepared Supabase migrations & role-free authenticated RLS hardening checks', () => {
  const migration001Path = path.resolve(
    process.cwd(),
    'database/migrations/001_security_integrity_and_atomic_sales.sql'
  );
  const migration003Path = path.resolve(
    process.cwd(),
    'database/migrations/003_remove_role_management.sql'
  );
  const migration001Sql = fs.readFileSync(migration001Path, 'utf8');
  const migration003Sql = fs.readFileSync(migration003Path, 'utf8');
  const executable001 = stripSqlComments(migration001Sql);
  const executable003 = stripSqlComments(migration003Sql);

  const supabaseSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/supabase.ts'),
    'utf8'
  );
  const masterSchemaSql = extractMasterSchemaSql(supabaseSource);
  const executableMasterSql = stripSqlComments(masterSchemaSql);

  it('contains zero permissive USING (true) or WITH CHECK (true) policies and revokes anon/public grants', () => {
    for (const sql of [executable001, executable003, executableMasterSql]) {
      assert.equal(/USING\s*\(\s*true\s*\)/i.test(sql), false);
      assert.equal(/WITH\s+CHECK\s*\(\s*true\s*\)/i.test(sql), false);
      assert.match(sql, /REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, public;/i);
    }
    assert.match(executable003, /REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, public;/i);
    assert.match(executable003, /REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, public;/i);
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), 'database/migrations/002_public_profiles.sql')),
      false,
      'database/migrations/002_public_profiles.sql must be deleted'
    );
    assert.equal(/user_roles|current_app_role|Role not configured/i.test(migration001Sql), false);
    assert.equal(/'owner'|'admin'|'staff'/i.test(executable001), false);
  });

  it('003_remove_role_management.sql removes Owner/Staff/Admin role tables, columns, functions, and policies while keeping RLS enforced', () => {
    assert.match(executable003, /DROP TABLE IF EXISTS public\.user_roles;/i);
    assert.match(executable003, /DROP FUNCTION IF EXISTS public\.current_app_role\(\);/i);
    assert.match(executable003, /DROP FUNCTION IF EXISTS public\.upsert_my_role\(TEXT\);/i);
    assert.match(executable003, /DROP FUNCTION IF EXISTS public\.is_profile_owner\(\);/i);
    assert.match(executable003, /ALTER TABLE public\.profiles DROP COLUMN IF EXISTS role;/i);
    assert.equal(/current_app_role\(\)\s+IN/i.test(executable003), false);
    assert.equal(/Role not configured/i.test(executable003), false);

    // Optional profiles table retains strict owner-only access
    assert.match(executable003, /USING\s*\(\s*auth\.uid\(\)\s+IS NOT NULL\s+AND\s+user_id\s*=\s*auth\.uid\(\)\s*\)/i);

    const businessTables = [
      'categories',
      'suppliers',
      'customers',
      'products',
      'sales',
      'sale_items',
      'stock_movements',
      'business_settings',
    ];

    for (const table of businessTables) {
      assert.match(
        executable003,
        new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`, 'i'),
        `Missing ENABLE ROW LEVEL SECURITY on ${table} in 003`
      );
      assert.match(
        executable003,
        new RegExp(`ALTER TABLE public\\.${table} FORCE ROW LEVEL SECURITY;`, 'i'),
        `Missing FORCE ROW LEVEL SECURITY on ${table} in 003`
      );
      assert.match(
        executable003,
        new RegExp(`ON public\\.${table}[\\s\\S]*?TO authenticated[\\s\\S]*?auth\\.uid\\(\\)\\s+IS NOT NULL`, 'i'),
        `Missing authenticated auth.uid() policy on ${table} in 003`
      );
    }
  });

  it('updates process_sale RPC cleanly to authenticate via auth.uid() without role lookups while preserving row locking & idempotency', () => {
    assert.match(executable003, /CREATE OR REPLACE FUNCTION public\.process_sale\(/i);
    assert.match(executable003, /IF v_actor_uid IS NULL THEN/i);
    assert.match(executable003, /FOR UPDATE;/i);
    assert.match(executable003, /IF v_tax_pct IS NULL THEN/i);
    assert.match(executable003, /jsonb_typeof\(v_item_elem\) <> 'object'/i);
    assert.match(executable003, /\^\[1-9\]\[0-9\]\*\$/);
    assert.match(executable003, /app\.internal_sale_rpc/i);
    assert.match(executable003, /REVOKE ALL ON FUNCTION public\.process_sale[\s\S]*FROM anon, public;/i);
    assert.match(executable003, /GRANT EXECUTE ON FUNCTION public\.process_sale[\s\S]*TO authenticated;/i);
  });

  it('keeps SUPABASE_MASTER_SCHEMA_SQL, database/schema.sql, and database/seed.sql free of hardcoded passwords and role references', () => {
    assert.match(supabaseSource, /003_remove_role_management\.sql/);
    assert.equal(supabaseSource.includes('004_login_role_selection.sql'), false);
    assert.equal(/Owner|Staff|user_roles|Role not configured/i.test(masterSchemaSql), false);

    const modalSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/common/SupabaseStatusModal.tsx'),
      'utf8'
    );
    assert.match(modalSource, /003_remove_role_management\.sql/);
    assert.equal(modalSource.includes('004_login_role_selection.sql'), false);
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), 'database/migrations/004_login_role_selection.sql')),
      false
    );

    const schemaSql = fs.readFileSync(path.resolve(process.cwd(), 'database/schema.sql'), 'utf8');
    assert.equal(/idx_user_role/i.test(schemaSql), false);
    assert.equal(/ENUM\('admin'/i.test(schemaSql), false);

    const seedSql = fs.readFileSync(path.resolve(process.cwd(), 'database/seed.sql'), 'utf8');
    assert.equal(/admin123/i.test(seedSql), false);
    assert.equal(/staff123/i.test(seedSql), false);
    assert.equal(/user_roles/i.test(seedSql), false);
    assert.equal(/USE smart_inventory_db/i.test(seedSql), false);
  });
});
