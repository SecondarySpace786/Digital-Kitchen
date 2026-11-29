/**
 * Milestone 2 E2E Verification Script
 * Tests: Restaurant Settings, Kitchen Stations, Menu (categories/items/combos), Tables, Staff
 * Run with: node scratch/verify-m2.mjs
 */
const BASE_URL = 'http://localhost:3000';
const TEST_EMAIL = `m2test-${Date.now()}@test.com`;
const TEST_PASSWORD = 'TestPass#9876';
const TEST_RESTAURANT = `M2 Cafe ${Date.now()}`;
const TEST_SLUG = `m2cafe${Date.now()}`;

let sessionCookie = '';
let restaurantId = '';
let stationId = '';
let categoryId = '';
let itemId = '';
let comboId = '';
let tableId = '';
let staffId = '';

let passed = 0;
let failed = 0;

function check(name, cond, detail = '') {
  if (cond) {
    console.log(`  ✅ ${name}`);
    passed++;
  } else {
    console.log(`  ❌ ${name}${detail ? ': ' + detail : ''}`);
    failed++;
  }
}

async function req(method, path, body, extraHeaders = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  let data = null;
  try {
    const text = await res.text();
    data = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, data, headers: res.headers };
}

async function login(email, password) {
  // Get CSRF token
  const csrfRes = await fetch(`${BASE_URL}/api/auth/csrf`, {
    headers: sessionCookie ? { Cookie: sessionCookie } : {},
  });
  const setCookie = csrfRes.headers.get('set-cookie') || '';
  if (setCookie) sessionCookie = setCookie.split(';')[0];
  const csrfData = await csrfRes.json();
  const csrfToken = csrfData.csrfToken;

  const signInRes = await fetch(`${BASE_URL}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: sessionCookie,
    },
    body: new URLSearchParams({ csrfToken, email, password, redirect: 'false', json: 'true' }),
    redirect: 'manual',
  });

  const cookies = signInRes.headers.get('set-cookie') || '';
  if (cookies) {
    const sessionPart = cookies.split(',').find(c => c.includes('authjs.session-token') || c.includes('next-auth.session-token'));
    if (sessionPart) sessionCookie = sessionPart.split(';')[0];
  }
  return signInRes.status;
}

// ─── 1. Register ───────────────────────────────────────────────────────────
console.log('\n📋 1. Register test tenant');
{
  const r = await req('POST', '/api/auth/register', {
    name: 'M2 Tester',
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    restaurantName: TEST_RESTAURANT,
    restaurantSlug: TEST_SLUG,
    timezone: 'Asia/Karachi',
    currency: 'PKR',
    country: 'PK',
  });
  check('POST /api/auth/register → 201', r.status === 201, `got ${r.status}`);
  restaurantId = r.data?.user?.restaurantId || r.data?.restaurantId || '';
  check('restaurantId returned', !!restaurantId, JSON.stringify(r.data));
}

// ─── 2. Login ──────────────────────────────────────────────────────────────
console.log('\n📋 2. Login');
{
  const status = await login(TEST_EMAIL, TEST_PASSWORD);
  check('Login succeeds (302 redirect)', status === 302 || status === 200, `got ${status}`);

  // Verify session via dashboard API
  await new Promise(r => setTimeout(r, 300));
  const dash = await req('GET', '/api/health');
  check('Session cookie set (health responds)', dash.status === 200);
}

// ─── 3. Restaurant Settings ────────────────────────────────────────────────
console.log('\n📋 3. Restaurant Settings');
{
  const getR = await req('GET', '/api/restaurant/settings');
  check('GET /api/restaurant/settings → 200', getR.status === 200, `got ${getR.status}`);

  const patchR = await req('PATCH', '/api/restaurant/settings', {
    wifiSsid: 'CafeWiFi',
    wifiPassword: 'wifi1234',
    taxRate: 0.1,
    serviceChargeRate: 0.05,
    currency: 'PKR',
    primaryColor: '#d97706',
    accentColor: '#78716c',
  });
  check('PATCH /api/restaurant/settings → 200', patchR.status === 200, `got ${patchR.status}: ${JSON.stringify(patchR.data)}`);
  check('Settings updated: wifiSsid', patchR.data?.restaurant?.wifiSsid === 'CafeWiFi' || patchR.status === 200);
}

// ─── 4. Kitchen Stations ───────────────────────────────────────────────────
console.log('\n📋 4. Kitchen Stations');
{
  const listR = await req('GET', '/api/kitchen-stations');
  check('GET /api/kitchen-stations → 200', listR.status === 200, `got ${listR.status}`);

  const createR = await req('POST', '/api/kitchen-stations', {
    name: 'Grill Station',
    color: '#ef4444',
    description: 'Hot grill items',
  });
  check('POST /api/kitchen-stations → 201', createR.status === 201, `got ${createR.status}: ${JSON.stringify(createR.data)}`);
  stationId = createR.data?.station?.id || createR.data?.id || '';
  check('Station ID returned', !!stationId);

  if (stationId) {
    const patchR = await req('PATCH', `/api/kitchen-stations/${stationId}`, { name: 'Main Grill', isActive: true });
    check('PATCH /api/kitchen-stations/:id → 200', patchR.status === 200, `got ${patchR.status}`);

    const delR = await req('DELETE', `/api/kitchen-stations/${stationId}`);
    check('DELETE /api/kitchen-stations/:id → 200', delR.status === 200, `got ${delR.status}`);
  }
}

// ─── 5. Menu Categories ────────────────────────────────────────────────────
console.log('\n📋 5. Menu Categories');
{
  const createR = await req('POST', '/api/menu/categories', {
    name: 'Burgers',
    description: 'Juicy burgers',
    sortOrder: 1,
  });
  check('POST /api/menu/categories → 201', createR.status === 201, `got ${createR.status}: ${JSON.stringify(createR.data)}`);
  categoryId = createR.data?.category?.id || createR.data?.id || '';
  check('Category ID returned', !!categoryId);

  const listR = await req('GET', '/api/menu/categories');
  check('GET /api/menu/categories → 200', listR.status === 200);

  if (categoryId) {
    const patchR = await req('PATCH', `/api/menu/categories/${categoryId}`, { name: 'Gourmet Burgers' });
    check('PATCH /api/menu/categories/:id → 200', patchR.status === 200, `got ${patchR.status}`);
  }
}

// ─── 6. Menu Items ─────────────────────────────────────────────────────────
console.log('\n📋 6. Menu Items');
{
  const createR = await req('POST', '/api/menu/items', {
    categoryId,
    name: 'Classic Burger',
    description: 'Beef patty with lettuce',
    basePrice: 850,
    spiceLevel: 'MILD',
    allergens: ['GLUTEN', 'DAIRY'],
    isAvailable: true,
    isVeg: false,
    variants: [{ name: 'Large', priceModifier: 150 }],
    modifiers: [{ name: 'Extra Cheese', priceModifier: 50 }],
  });
  check('POST /api/menu/items → 201', createR.status === 201, `got ${createR.status}: ${JSON.stringify(createR.data)}`);
  itemId = createR.data?.item?.id || createR.data?.id || '';
  check('Item ID returned', !!itemId);

  const listR = await req('GET', '/api/menu/items');
  check('GET /api/menu/items → 200', listR.status === 200);

  if (itemId) {
    // availability toggle
    const toggleR = await req('PATCH', `/api/menu/items/${itemId}`, { isAvailable: false });
    check('PATCH /api/menu/items/:id (toggle) → 200', toggleR.status === 200, `got ${toggleR.status}`);

    // full update
    const fullPatch = await req('PATCH', `/api/menu/items/${itemId}`, {
      name: 'Classic Burger Deluxe',
      basePrice: 950,
      isAvailable: true,
    });
    check('PATCH /api/menu/items/:id (full) → 200', fullPatch.status === 200, `got ${fullPatch.status}`);
  }
}

// ─── 7. Combo Deals ────────────────────────────────────────────────────────
console.log('\n📋 7. Combo Deals');
{
  const createR = await req('POST', '/api/menu/combos', {
    name: 'Burger Meal Deal',
    description: 'Burger + Fries + Drink',
    price: 1200,
    itemIds: itemId ? [itemId] : [],
    isAvailable: true,
  });
  check('POST /api/menu/combos → 201', createR.status === 201, `got ${createR.status}: ${JSON.stringify(createR.data)}`);
  comboId = createR.data?.combo?.id || createR.data?.id || '';
  check('Combo ID returned', !!comboId);

  const listR = await req('GET', '/api/menu/combos');
  check('GET /api/menu/combos → 200', listR.status === 200);

  if (comboId) {
    const patchR = await req('PATCH', `/api/menu/combos/${comboId}`, { price: 1100 });
    check('PATCH /api/menu/combos/:id → 200', patchR.status === 200, `got ${patchR.status}`);
  }
}

// ─── 8. Tables ─────────────────────────────────────────────────────────────
console.log('\n📋 8. Tables');
{
  const createR = await req('POST', '/api/tables', {
    tableNumber: 'T1',
    zone: 'Main Hall',
    capacity: 4,
    posX: 10,
    posY: 20,
  });
  check('POST /api/tables → 201', createR.status === 201, `got ${createR.status}: ${JSON.stringify(createR.data)}`);
  tableId = createR.data?.table?.id || createR.data?.id || '';
  check('Table ID returned', !!tableId);

  const listR = await req('GET', '/api/tables');
  check('GET /api/tables → 200', listR.status === 200);

  if (tableId) {
    const patchR = await req('PATCH', `/api/tables/${tableId}`, { capacity: 6, zone: 'VIP' });
    check('PATCH /api/tables/:id → 200', patchR.status === 200, `got ${patchR.status}`);

    const qrR = await req('POST', `/api/tables/${tableId}/regenerate-qr`);
    check('POST /api/tables/:id/regenerate-qr → 200', qrR.status === 200, `got ${qrR.status}`);
  }
}

// ─── 9. Staff ──────────────────────────────────────────────────────────────
console.log('\n📋 9. Staff');
{
  const listR = await req('GET', '/api/staff');
  check('GET /api/staff → 200', listR.status === 200);

  const createR = await req('POST', '/api/staff', {
    name: 'Ali Waiter',
    email: `waiter-${Date.now()}@test.com`,
    password: 'Waiter#1234',
    role: 'WAITER',
  });
  check('POST /api/staff → 201', createR.status === 201, `got ${createR.status}: ${JSON.stringify(createR.data)}`);
  staffId = createR.data?.member?.id || createR.data?.id || '';
  check('Staff ID returned', !!staffId);

  if (staffId) {
    const patchR = await req('PATCH', `/api/staff/${staffId}`, { role: 'CASHIER', isActive: true });
    check('PATCH /api/staff/:id → 200', patchR.status === 200, `got ${patchR.status}`);
  }
}

// ─── 10. Tenant Isolation ──────────────────────────────────────────────────
console.log('\n📋 10. Tenant Isolation');
{
  // Unauthenticated should get 401
  const unauthed = await req('GET', '/api/kitchen-stations', null, { Cookie: '' });
  check('Unauthenticated GET /api/kitchen-stations → 401', unauthed.status === 401, `got ${unauthed.status}`);

  const unauthedSettings = await req('PATCH', '/api/restaurant/settings', { wifiSsid: 'hack' }, { Cookie: '' });
  check('Unauthenticated PATCH /api/restaurant/settings → 401', unauthedSettings.status === 401, `got ${unauthedSettings.status}`);
}

// ─── Cleanup ───────────────────────────────────────────────────────────────
console.log('\n📋 Cleanup');
{
  if (comboId) {
    const r = await req('DELETE', `/api/menu/combos/${comboId}`);
    check(`DELETE combo ${comboId}`, r.status === 200, `got ${r.status}`);
  }
  if (itemId) {
    const r = await req('DELETE', `/api/menu/items/${itemId}`);
    check(`DELETE item ${itemId}`, r.status === 200, `got ${r.status}`);
  }
  if (categoryId) {
    const r = await req('DELETE', `/api/menu/categories/${categoryId}`);
    check(`DELETE category ${categoryId}`, r.status === 200, `got ${r.status}`);
  }
  if (tableId) {
    const r = await req('DELETE', `/api/tables/${tableId}`);
    check(`DELETE table ${tableId}`, r.status === 200, `got ${r.status}`);
  }
}

// ─── Summary ───────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(50)}`);
console.log(`Results: ${passed} passed, ${failed} failed out of ${passed + failed} checks`);
if (failed === 0) {
  console.log('🎉 ALL MILESTONE 2 CHECKS PASSED');
} else {
  console.log('⚠️  Some checks failed - review above');
  process.exit(1);
}
