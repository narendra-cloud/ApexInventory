import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  InventoryStorageService,
  type StorageBackend,
} from '../src/services/storage.ts';
import {
  sanitizeImageUrl,
  validateAuthoritativeSale,
} from '../src/utils/saleValidation.ts';

function createMemoryStorage(): StorageBackend & { dump: () => Record<string, string> } {
  const store = new Map<string, string>();
  return {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: key => {
      store.delete(key);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('User-scoped cache isolation, cloud hydration, outbox retries & sale validation', () => {
  it('isolates cached business data per authenticated user ID and clears active state on sign-out', () => {
    const backend = createMemoryStorage();
    const svc = new InventoryStorageService(backend);

    // User A logs in and stores data
    svc.setActiveUserScope('user-a-uuid');
    const catA = svc.createCategory({ name: 'Hardware A', description: 'User A category' });
    const supA = svc.createSupplier({
      name: 'Supplier A',
      contact_person: 'Alice',
      email: 'alice@supplier.example',
      phone: '9990001111',
      address: 'Warehouse A',
      status: 'active',
    });
    svc.createProduct({
      name: 'Router A',
      sku: 'RTR-A-001',
      category_id: catA.id,
      supplier_id: supA.id,
      cost_price: 800,
      selling_price: 1200,
      quantity: 12,
      reorder_level: 3,
      description: '',
      image_url: '',
    });
    assert.equal(svc.getProducts().length, 1);

    // Signing out clears active in-memory state immediately
    svc.setActiveUserScope(null);
    assert.equal(svc.getProducts().length, 0);
    assert.equal(svc.getCategories().length, 0);
    assert.equal(svc.getPendingSyncOps().length, 0);

    // Switching to User B must never show User A's cached rows
    svc.setActiveUserScope('user-b-uuid');
    assert.equal(svc.getProducts().length, 0);
    assert.equal(svc.getCategories().length, 0);
    assert.equal(svc.getSuppliers().length, 0);

    // Switching back to User A restores User A's scoped cache
    svc.setActiveUserScope('user-a-uuid');
    assert.equal(svc.getProducts().length, 1);
    assert.equal(svc.getProducts()[0].sku, 'RTR-A-001');
  });

  it('accepts authoritative empty remote lists on hydrateFromSupabase while preserving pending outbox changes', () => {
    const backend = createMemoryStorage();
    const svc = new InventoryStorageService(backend);
    svc.setActiveUserScope('owner-uuid');

    const cat = svc.createCategory({ name: 'Peripherals', description: '' });
    const sup = svc.createSupplier({
      name: 'Vendor One',
      contact_person: 'Bob',
      email: 'bob@vendor.example',
      phone: '9888777666',
      address: 'Hub 1',
      status: 'active',
    });

    const syncedProd = svc.createProduct({
      name: 'Synced Mouse',
      sku: 'MS-SYNC-1',
      category_id: cat.id,
      supplier_id: sup.id,
      cost_price: 200,
      selling_price: 400,
      quantity: 5,
      reorder_level: 2,
      description: '',
      image_url: '',
    });
    const dirtyProd = svc.createProduct({
      name: 'Unsynced Keyboard',
      sku: 'KB-DIRTY-2',
      category_id: cat.id,
      supplier_id: sup.id,
      cost_price: 600,
      selling_price: 999,
      quantity: 8,
      reorder_level: 2,
      description: '',
      image_url: '',
    });

    // Mark dirtyProd as pending upload in outbox (and syncedProd as NOT pending)
    svc.enqueuePendingSyncOp({
      entityType: 'product',
      action: 'create',
      localId: dirtyProd.id,
      payload: dirtyProd as unknown as Record<string, unknown>,
      lastError: 'Temporary network error',
    });

    // Server returns empty [] for products (meaning syncedProd was deleted remotely),
    // while dirtyProd is still pending retry in the outbox.
    svc.hydrateFromSupabase({
      products: [],
      categories: [cat],
      suppliers: [sup],
    });

    const remaining = svc.getProducts();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, dirtyProd.id);
    assert.notEqual(remaining[0].id, syncedProd.id);

    // Null remote fetch (e.g., transient failure) must preserve local cache untouched
    svc.hydrateFromSupabase({ products: null });
    assert.equal(svc.getProducts().length, 1);
  });

  it('rejects tampered or malformed sales in validateAuthoritativeSale and recordAuthorizedSale', () => {
    const valid = validateAuthoritativeSale({
      id: 101,
      invoice_number: 'INV-2026-101',
      customer_id: null,
      customer_name: 'Walk-in Customer',
      sale_date: '2026-06-15T10:00:00.000Z',
      subtotal: 1000,
      discount: 100,
      tax: 108,
      tax_percentage_applied: 12,
      total_amount: 1008,
      payment_method: 'UPI',
      status: 'Paid',
      items: [
        {
          product_id: 1,
          product_name: 'USB-C Hub',
          quantity: 2,
          unit_price: 500,
          total_price: 1000,
        },
      ],
    });
    assert.equal(valid.valid, true);

    const badTotal = validateAuthoritativeSale({
      id: 102,
      invoice_number: 'INV-2026-102',
      customer_name: 'Walk-in Customer',
      sale_date: '2026-06-15T10:00:00.000Z',
      subtotal: 1000,
      discount: 0,
      tax: 120,
      total_amount: 5, // mismatched math
      payment_method: 'Cash',
      status: 'Paid',
      items: [
        {
          product_id: 1,
          product_name: 'USB-C Hub',
          quantity: 2,
          unit_price: 500,
          total_price: 1000,
        },
      ],
    });
    assert.equal(badTotal.valid, false);

    const svc = new InventoryStorageService(createMemoryStorage());
    svc.setActiveUserScope('cashier-uuid');
    assert.throws(() =>
      svc.recordAuthorizedSale({
        id: 103,
        invoice_number: 'INV-2026-103',
        customer_name: 'Walk-in Customer',
        sale_date: '2026-06-15T10:00:00.000Z',
        subtotal: 500,
        discount: 0,
        tax: 0,
        total_amount: 500,
        payment_method: 'Cash',
        status: 'Paid',
        items: [], // empty items must fail
      })
    );
  });

  it('sanitizes product image URLs and confirms zero unsplash fallbacks or resetDatabase calls in src/', () => {
    assert.equal(sanitizeImageUrl('https://cdn.example.com/item.png'), 'https://cdn.example.com/item.png');
    assert.equal(sanitizeImageUrl('http://localhost:3000/img.jpg'), 'http://localhost:3000/img.jpg');
    assert.equal(sanitizeImageUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeImageUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeImageUrl('not a valid url'), null);

    const srcFiles = walkSourceFiles(path.resolve(process.cwd(), 'src'));
    for (const filePath of srcFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(
        content.includes('unsplash.com'),
        false,
        `Unexpected external unsplash fallback found in ${filePath}`
      );
      assert.equal(
        content.includes('resetDatabase'),
        false,
        `Unexpected resetDatabase reference found in ${filePath}`
      );
    }
  });
});
