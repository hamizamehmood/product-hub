// Hemi's Store — Vercel Serverless API backed by Supabase (PostgreSQL)
const crypto = require('crypto');
const querystring = require('querystring');
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const PRODUCTION_ORIGIN = 'https://product-hub-gamma-red.vercel.app';
const DEFAULT_SUPABASE_URL = 'https://fgugfbzdptpvswatnggd.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_MSkWrmtwe2OYMZhKzYxwSA_8Dnz7oly';
const COOKIE_NAME = 'hemis_admin';
const FREE_SHIPPING_THRESHOLD = 3000;
const FLAT_SHIPPING_FEE = 250;
const ALLOWED_PAYMENTS = [
  'Cash on Delivery',
  'Bank Transfer / JazzCash / EasyPaisa',
  'Credit / Debit Card'
];
const ALLOWED_STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];

// ---------- Supabase Client ----------
function getSupabaseConfig() {
  const url =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  return { url: url.trim(), key: key.trim() };
}

function getSupabase() {
  const { url, key } = getSupabaseConfig();
  if (!url || !key) {
    const err = new Error(
      'Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables.'
    );
    err.statusCode = 500;
    throw err;
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

// ---------- CORS & Response Helpers ----------
function setCorsHeaders(req, res) {
  const origin = req.headers.origin || '';
  const siteUrl = (process.env.SITE_URL || PRODUCTION_ORIGIN).replace(/\/+$/, '');
  const vercelUrl = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '';

  const isAllowed =
    origin === siteUrl ||
    origin === PRODUCTION_ORIGIN ||
    (vercelUrl && origin === vercelUrl) ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

  if (isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
  res.setHeader('Cache-Control', 'no-store');
}

function reply(res, data, code = 200) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function fail(res, message, code = 400) {
  reply(res, { success: false, message }, code);
}

// ---------- Signed Stateless Admin Session Cookie ----------
function getSessionSecret() {
  if (process.env.ADMIN_SESSION_SECRET) return process.env.ADMIN_SESSION_SECRET;
  const { url, key } = getSupabaseConfig();
  return crypto
    .createHash('sha256')
    .update(`hemis-store-session:${url}:${key || 'fallback'}`)
    .digest('hex');
}

function signSession(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + 24 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader) return map;
  cookieHeader.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    map[k] = decodeURIComponent(v);
  });
  return map;
}

function getAuthenticatedAdmin(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[COOKIE_NAME];
  if (!token || !token.includes('.')) return null;

  const [payload, sig] = token.split('.');
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.u || !data.exp || Date.now() > data.exp) return null;
    return data.u;
  } catch {
    return null;
  }
}

function setSessionCookie(req, res, token, clear = false) {
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${clear ? '' : encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    clear ? 'Max-Age=0' : 'Max-Age=86400'
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

// ---------- Request Body Parser (Form URL-Encoded & JSON) ----------
async function parseBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  let raw = '';
  if (typeof req.body === 'string') {
    raw = req.body;
  } else if (Buffer.isBuffer(req.body)) {
    raw = req.body.toString('utf8');
  } else {
    raw = await new Promise((resolve, reject) => {
      let buf = '';
      req.on('data', chunk => {
        buf += chunk;
        if (buf.length > 1024 * 1024) reject(new Error('Request body too large.'));
      });
      req.on('end', () => resolve(buf));
      req.on('error', reject);
    });
  }
  if (!raw) return {};
  const ct = (req.headers['content-type'] || '').toLowerCase();
  if (ct.includes('application/json')) {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return querystring.parse(raw);
}

// ---------- Product Validation ----------
function productFromBody(body) {
  const labels = {
    name: 'Name',
    brand: 'Brand',
    code: 'Product code',
    category: 'Category',
    supplier: 'Supplier',
    mfg_year: 'Year',
    price: 'Price',
    quantity: 'Quantity',
    color: 'Colour',
    description: 'Description'
  };
  const max = {
    name: 150,
    brand: 100,
    code: 20,
    category: 50,
    supplier: 100,
    color: 30,
    description: 500
  };

  const product = {};
  for (const [key, label] of Object.entries(labels)) {
    const val = typeof body[key] === 'string' || typeof body[key] === 'number'
      ? String(body[key]).trim()
      : '';
    if (!val) throw Object.assign(new Error(`${label} is required.`), { statusCode: 400 });
    if (max[key] && val.length > max[key]) {
      throw Object.assign(new Error(`${label} is too long.`), { statusCode: 400 });
    }
    product[key] = val;
  }

  const year = Number(product.mfg_year);
  if (!Number.isInteger(year) || year < 1000 || year > 2100) {
    throw Object.assign(new Error('Year must be between 1000 and 2100.'), { statusCode: 400 });
  }
  const qty = Number(product.quantity);
  if (!Number.isInteger(qty) || qty < 0 || qty > 1000000) {
    throw Object.assign(new Error('Quantity must be a whole number, 0 or more.'), { statusCode: 400 });
  }
  const price = Number(product.price);
  if (!Number.isFinite(price) || price < 0 || price > 99999999) {
    throw Object.assign(new Error('Price must be a number, 0 or more.'), { statusCode: 400 });
  }

  product.mfg_year = year;
  product.quantity = qty;
  product.price = Number(price.toFixed(2));
  return product;
}

function handleSupabaseError(error) {
  if (!error) return;
  const code = error.code || '';
  if (code === '23505') {
    throw Object.assign(new Error('A product with this code already exists.'), { statusCode: 409 });
  }
  if (code === '42P01' || code === 'PGRST205') {
    throw Object.assign(
      new Error('Supabase tables are not created yet. Run supabase.sql in your Supabase SQL Editor.'),
      { statusCode: 500 }
    );
  }
  throw Object.assign(new Error(error.message || 'Database error.'), { statusCode: 500 });
}

function generateOrderNumber() {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = String(crypto.randomInt(1000, 10000));
  return `ORD-${yy}${mm}${dd}-${rand}`;
}

async function fetchOrderWithItems(supabase, orderId) {
  const { data: order, error } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();
  handleSupabaseError(error);
  if (!order) return null;

  const { data: items, error: itemErr } = await supabase
    .from('order_items')
    .select('*')
    .eq('order_id', orderId)
    .order('id', { ascending: true });
  handleSupabaseError(itemErr);

  return { ...order, items: items || [] };
}

// ---------- Main Serverless Handler ----------
module.exports = async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const action = parsedUrl.searchParams.get('action') || '';
  const adminUser = getAuthenticatedAdmin(req);
  const isAdmin = Boolean(adminUser);

  const postActions = [
    'login', 'logout', 'create', 'update', 'delete',
    'checkout', 'order_status', 'delete_order'
  ];
  const adminActions = [
    'create', 'update', 'delete', 'orders', 'order_status', 'delete_order'
  ];

  if (postActions.includes(action) && req.method !== 'POST') {
    return fail(res, 'Invalid request method.', 405);
  }
  if (adminActions.includes(action) && !isAdmin) {
    return fail(res, 'Please log in as admin.', 401);
  }

  try {
    // Health check doesn't require auth and verifies Vercel + Supabase sync
    if (action === 'health') {
      const { url, key } = getSupabaseConfig();
      if (!url || !key) {
        return reply(res, {
          success: false,
          domain: process.env.SITE_URL || PRODUCTION_ORIGIN,
          supabaseConfigured: false,
          message: 'Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables.'
        }, 500);
      }
      const supabase = getSupabase();
      const { count, error } = await supabase
        .from('products')
        .select('*', { count: 'exact', head: true });
      handleSupabaseError(error);
      return reply(res, {
        success: true,
        domain: process.env.SITE_URL || PRODUCTION_ORIGIN,
        supabaseConfigured: true,
        productsCount: count || 0
      });
    }

    if (action === 'check') {
      return reply(res, { success: true, loggedIn: isAdmin });
    }

    if (action === 'logout') {
      setSessionCookie(req, res, '', true);
      return reply(res, { success: true });
    }

    const supabase = getSupabase();
    const body = req.method === 'POST' ? await parseBody(req) : {};

    switch (action) {
      case 'list': {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .order('id', { ascending: false });
        handleSupabaseError(error);
        return reply(res, { success: true, data: data || [] });
      }

      case 'login': {
        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        if (!username || !password) {
          return fail(res, 'Username and password are required.', 400);
        }

        // Support optional env-var admin override
        if (
          process.env.ADMIN_USERNAME &&
          process.env.ADMIN_PASSWORD &&
          username === process.env.ADMIN_USERNAME &&
          password === process.env.ADMIN_PASSWORD
        ) {
          setSessionCookie(req, res, signSession(username));
          return reply(res, { success: true });
        }

        const { data: rpcOk, error: rpcErr } = await supabase.rpc('verify_admin_login', {
          p_username: username,
          p_password: password
        });
        if (!rpcErr && rpcOk === true) {
          setSessionCookie(req, res, signSession(username));
          return reply(res, { success: true });
        }
        if (!rpcErr && rpcOk === false) {
          return fail(res, 'Wrong username or password.', 401);
        }

        // Fallback if RPC isn't installed yet (using service_role key)
        const { data: admin, error } = await supabase
          .from('admins')
          .select('*')
          .eq('username', username)
          .maybeSingle();
        handleSupabaseError(error);

        const storedHash = admin && admin.password ? String(admin.password).replace(/^\$2y\$/, '$2a$') : '';
        const valid = Boolean(storedHash && bcrypt.compareSync(password, storedHash));
        if (!valid) {
          return fail(res, 'Wrong username or password.', 401);
        }

        setSessionCookie(req, res, signSession(admin.username));
        return reply(res, { success: true });
      }

      case 'create': {
        const product = productFromBody(body);
        const { data, error } = await supabase
          .from('products')
          .insert(product)
          .select('*')
          .single();
        handleSupabaseError(error);
        return reply(res, { success: true, product: data });
      }

      case 'update': {
        const id = Number(body.id || 0);
        if (!Number.isInteger(id) || id <= 0) return fail(res, 'Product not found.', 404);

        const product = productFromBody(body);
        const { data, error } = await supabase
          .from('products')
          .update(product)
          .eq('id', id)
          .select('*')
          .maybeSingle();
        handleSupabaseError(error);
        if (!data) return fail(res, 'Product not found.', 404);
        return reply(res, { success: true, product: data });
      }

      case 'delete': {
        const id = Number(body.id || 0);
        if (!Number.isInteger(id) || id <= 0) return fail(res, 'Product not found.', 404);

        const { data, error } = await supabase
          .from('products')
          .delete()
          .eq('id', id)
          .select('id');
        handleSupabaseError(error);
        if (!data || !data.length) return fail(res, 'Product not found.', 404);
        return reply(res, { success: true });
      }

      case 'checkout': {
        const name = String(body.customer_name || '').trim();
        const phone = String(body.customer_phone || '').trim();
        const email = String(body.customer_email || '').trim();
        const address = String(body.shipping_address || '').trim();
        const city = String(body.city || '').trim();
        const notes = String(body.notes || '').trim();
        let payment = String(body.payment_method || 'Cash on Delivery').trim();
        if (!ALLOWED_PAYMENTS.includes(payment)) payment = 'Cash on Delivery';

        if (!name || name.length > 120) return fail(res, 'Please enter your full name.');
        if (!phone || phone.length > 40) return fail(res, 'Please enter a valid phone number.');
        if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150)) {
          return fail(res, 'Please enter a valid email address.');
        }
        if (!address || address.length > 300) return fail(res, 'Please enter your delivery address.');
        if (!city || city.length > 80) return fail(res, 'Please enter your city.');
        if (notes.length > 300) return fail(res, 'Order note is too long.');

        let cartItems = body.items;
        if (typeof cartItems === 'string') {
          try {
            cartItems = JSON.parse(cartItems);
          } catch {
            return fail(res, 'Invalid cart items.');
          }
        }
        if (!Array.isArray(cartItems) || !cartItems.length) {
          return fail(res, 'Your cart is empty.');
        }

        const requested = new Map();
        for (const entry of cartItems) {
          const pid = Number(entry.id || 0);
          const qty = Number(entry.quantity || 0);
          if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(qty) || qty <= 0) {
            return fail(res, 'Invalid cart item.');
          }
          requested.set(pid, (requested.get(pid) || 0) + qty);
        }

        const normalizedItems = Array.from(requested.entries()).map(([id, quantity]) => ({ id, quantity }));

        // Atomic PostgreSQL transaction via place_order RPC
        const { data: rpcOrder, error: rpcOrderErr } = await supabase.rpc('place_order', {
          p_customer_name: name,
          p_customer_phone: phone,
          p_customer_email: email,
          p_shipping_address: address,
          p_city: city,
          p_payment_method: payment,
          p_notes: notes,
          p_items: normalizedItems
        });
        if (rpcOrderErr) {
          const msg = rpcOrderErr.message || 'Could not place order.';
          const status = /stock|available/i.test(msg) ? 409 : 400;
          return fail(res, msg, status);
        }
        return reply(res, { success: true, order: rpcOrder });
      }

      case 'orders': {
        const { data: ordersList, error: ordErr } = await supabase
          .from('orders')
          .select('*')
          .order('id', { ascending: false });
        handleSupabaseError(ordErr);

        const orders = ordersList || [];
        if (orders.length) {
          const ids = orders.map(o => o.id);
          const { data: allItems, error: itemErr } = await supabase
            .from('order_items')
            .select('*')
            .in('order_id', ids)
            .order('id', { ascending: true });
          handleSupabaseError(itemErr);

          const grouped = new Map();
          for (const item of allItems || []) {
            if (!grouped.has(item.order_id)) grouped.set(item.order_id, []);
            grouped.get(item.order_id).push(item);
          }
          for (const ord of orders) {
            ord.items = grouped.get(ord.id) || [];
          }
        }
        return reply(res, { success: true, data: orders });
      }

      case 'order_status': {
        const id = Number(body.id || 0);
        const status = String(body.status || '').trim();
        if (!ALLOWED_STATUSES.includes(status)) return fail(res, 'Invalid order status.');

        const { data, error } = await supabase
          .from('orders')
          .update({ status })
          .eq('id', id)
          .select('id');
        handleSupabaseError(error);
        if (!data || !data.length) return fail(res, 'Order not found.', 404);

        const updated = await fetchOrderWithItems(supabase, id);
        return reply(res, { success: true, order: updated });
      }

      case 'delete_order': {
        const id = Number(body.id || 0);
        if (!Number.isInteger(id) || id <= 0) return fail(res, 'Order not found.', 404);

        const { data, error } = await supabase
          .from('orders')
          .delete()
          .eq('id', id)
          .select('id');
        handleSupabaseError(error);
        if (!data || !data.length) return fail(res, 'Order not found.', 404);
        return reply(res, { success: true });
      }

      default:
        return fail(res, 'Unknown action.', 404);
    }
  } catch (err) {
    const code = err.statusCode || 500;
    return fail(res, err.message || 'Server error.', code);
  }
};
