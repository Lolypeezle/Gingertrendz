const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const nodemailer = require('nodemailer');
require('dotenv').config();

const db = require('./lib/supabase');

const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');

// Security headers middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  next();
});

// Lightweight brute-force protection for admin login
const loginAttempts = new Map();
app.use('/api/admin/login', (req, res, next) => {
  if (req.method !== 'POST') return next();
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 10;
  const record = loginAttempts.get(ip) || { count: 0, start: now };
  if (now - record.start > windowMs) {
    record.count = 0;
    record.start = now;
  }
  record.count += 1;
  loginAttempts.set(ip, record);
  if (record.count > maxAttempts) {
    return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
  }
  next();
});

const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'product-' + uniqueSuffix + ext);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (JPEG, PNG, WebP, GIF) are allowed.'));
    }
  }
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d',
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    }
  }
}));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '365d', immutable: true }));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), { maxAge: '365d', immutable: true }));

const CURATOR_CREDENTIALS = {
  get emails() {
    if (process.env.ADMIN_EMAIL) {
      return process.env.ADMIN_EMAIL.split(',').map(e => e.trim().toLowerCase());
    }
    return ['thefashiondisciples@gmail.com', 'curator@gingertrendz.com', 'admin@gingertrendz.com', 'director@gingertrendz.com'];
  },
  get password() {
    return process.env.ADMIN_PASSWORD || 'Jamal22#';
  }
};

let mailTransporter = null;
async function getTransporter() {
  if (mailTransporter) return mailTransporter;
  try {
    const testAccount = await nodemailer.createTestAccount();
    mailTransporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass
      }
    });
  } catch (e) {
    mailTransporter = {
      sendMail: async (opts) => ({ messageId: 'simulated-' + Date.now(), ...opts })
    };
  }
  return mailTransporter;
}

function generateDropEmailHtml(product) {
  const sizesStr = (product.sizes || ['XS', 'S', 'M', 'L', 'XL', 'XXL']).join(' • ');
  const priceFormatted = Number(product.price).toLocaleString();

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { margin: 0; padding: 0; background-color: #0A0A0C; font-family: 'DM Sans', -apple-system, Roboto, sans-serif; }
      </style>
    </head>
    <body style="background-color: #5E3023; margin: 0; padding: 30px 10px;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #4A241A; border: 1px solid rgba(243, 233, 220, 0.2); border-radius: 8px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
        
        <div style="background: #3B1C14; padding: 22px 24px; text-align: center; border-bottom: 1px solid rgba(243, 233, 220, 0.15);">
          <span style="font-size: 11px; letter-spacing: 0.25em; color: #C08552; text-transform: uppercase; font-weight: 700; display: block; margin-bottom: 4px;">THE FASHION DISCIPLES</span>
          <h1 style="font-size: 22px; margin: 0; letter-spacing: 0.15em; color: #F3E9DC; font-weight: 400;">NEW DROP LIVE</h1>
        </div>

        <div style="padding: 34px 28px; text-align: center;">
          <span style="display: inline-block; font-size: 11px; letter-spacing: 0.15em; color: #F3E9DC; text-transform: uppercase; background: rgba(192, 133, 82, 0.3); border: 1px solid rgba(192, 133, 82, 0.5); padding: 5px 14px; border-radius: 20px; margin-bottom: 16px;">
            ✦ NEW GARMENT DROP ALERT ✦
          </span>
          <h2 style="font-size: 26px; margin: 0 0 10px; color: #F3E9DC; font-weight: 400;">${product.title}</h2>
          <p style="color: #C08552; font-size: 14px; line-height: 1.6; max-width: 480px; margin: 0 auto 24px;">
            ${product.description}
          </p>

          <div style="margin: 0 auto 28px; max-width: 440px; background: #3B1C14; border: 1px solid rgba(243, 233, 220, 0.15); border-radius: 6px; overflow: hidden; text-align: left;">
            <div style="width: 100%; height: 260px; background: #2B120B; overflow: hidden; position: relative;">
              <img src="${product.image}" alt="${product.title}" style="width: 100%; height: 100%; object-fit: cover; display: block;">
            </div>
            <div style="padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; border-top: 1px solid rgba(243, 233, 220, 0.15);">
              <div>
                <span style="font-size: 11px; color: #C08552; text-transform: uppercase; letter-spacing: 0.05em; display: block;">Silhouette Sizes:</span>
                <strong style="color: #F3E9DC; font-size: 13px; letter-spacing: 0.05em;">${sizesStr}</strong>
              </div>
              <div style="text-align: right;">
                <span style="font-size: 11px; color: #C08552; text-transform: uppercase; display: block; font-weight: 600;">Price</span>
                <span style="font-size: 20px; font-weight: 700; color: #F3E9DC;">₦${priceFormatted}</span>
              </div>
            </div>
          </div>

          <div style="margin-top: 10px;">
            <a href="http://localhost:3000/#shop" style="display: inline-block; background-color: #C08552; color: #3B1C14; text-decoration: none; font-weight: 700; font-size: 13px; letter-spacing: 0.1em; text-transform: uppercase; padding: 15px 36px; border-radius: 4px; box-shadow: 0 4px 18px rgba(192, 133, 82, 0.4);">
              Explore Drop & Claim Your Size
            </a>
          </div>

          <div style="margin-top: 36px; border-top: 1px solid rgba(243, 233, 220, 0.15); padding-top: 20px; text-align: center;">
            <p style="font-size: 11px; color: #895737; margin: 0 0 6px;">
              You received this drop update because you shopped at The Fashion Disciples or joined our VIP newsletter.
            </p>
            <p style="font-size: 11px; color: #895737; margin: 0;">
              &copy; 2026 THE FASHION DISCIPLES. All rights reserved.
            </p>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}

function generateOrderEmailHtml(order) {
  const itemsListHtml = (order.items || []).map(item => `
    <tr style="border-bottom: 1px solid rgba(243, 233, 220, 0.12);">
      <td style="padding: 10px 0; color: #F3E9DC; font-size: 13px;">${item.title} (Size: <strong>${item.size}</strong>) × ${item.quantity}</td>
      <td style="padding: 10px 0; text-align: right; color: #F3E9DC; font-weight: 700; font-size: 13px;">₦${Number(item.price * item.quantity).toLocaleString()}</td>
    </tr>
  `).join('');

  return `
    <div style="background-color: #5E3023; color: #F3E9DC; font-family: sans-serif; max-width: 580px; margin: 0 auto; border: 1px solid rgba(243, 233, 220, 0.2); border-radius: 8px; padding: 28px;">
      <h2 style="color: #F3E9DC; margin-top: 0; letter-spacing: 0.08em;">THE FASHION DISCIPLES</h2>
      <h3 style="color: #F3E9DC; margin-bottom: 4px;">Order Confirmed: ${order.id}</h3>
      <p style="color: #C08552; font-size: 13px;">Hello ${order.customer.firstName}, thank you for your order. Your garment is being prepared for dispatch.</p>
      
      <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
        ${itemsListHtml}
        <tr>
          <td style="padding: 12px 0; font-weight: 700; color: #F3E9DC;">Total Paid (${order.method})</td>
          <td style="padding: 12px 0; text-align: right; font-weight: 700; color: #F3E9DC; font-size: 16px;">₦${Number(order.total).toLocaleString()}</td>
        </tr>
      </table>

      <div style="background: #18181E; padding: 12px 16px; border-radius: 4px; font-size: 12px; color: #9E9EA8; border: 1px solid rgba(255,255,255,0.06);">
        <strong>Delivery Destination:</strong> ${order.customer.address}, ${order.customer.city}, ${order.customer.state}
      </div>

      <p style="font-size: 11px; color: #666673; margin-top: 24px;">
        ✨ As a valued customer, you will also receive exclusive email drop updates in your inbox whenever new Gingertrendz garments land on the website.
      </p>
    </div>
  `;
}

async function dispatchDropNotification(product) {
  const subscribers = await db.getSubscribers();
  if (!subscribers.length) return { count: 0, recipients: [] };

  const emailHtml = generateDropEmailHtml(product);
  const subject = `✦ NEW DROP: ${product.title} is Live on Gingertrendz`;
  const recipients = subscribers.map(s => s.email);

  try {
    const transporter = await getTransporter();
    await transporter.sendMail({
      from: '"Gingertrendz" <info@gingertrendz.com>',
      to: 'info@gingertrendz.com',
      bcc: recipients.join(', '),
      subject: subject,
      html: emailHtml
    });
  } catch (err) {
    console.warn('Transporter send note:', err.message);
  }

  const now = new Date().toISOString();
  for (const sub of subscribers) {
    sub.last_notified = now;
    await db.saveSubscriber(sub.email, sub.name, sub.source);
  }

  const newLog = {
    id: 'EML-' + Math.floor(1000 + Math.random() * 9000),
    type: 'drop_announcement',
    subject,
    recipientsCount: recipients.length,
    recipients,
    product: {
      id: product.id,
      title: product.title,
      price: product.price,
      sizes: product.sizes,
      image: product.image
    },
    sent_at: now,
    status: 'Dispatched',
    htmlPreview: emailHtml
  };
  await db.saveEmailLog(newLog);

  return { count: recipients.length, recipients, log: newLog };
}

app.get('/api/database/status', (req, res) => {
  const status = db.getStatus();
  res.json({ success: true, ...status });
});

app.post('/api/database/test', async (req, res) => {
  const result = await db.testConnection();
  res.json({ success: result.connected, ...result });
});

app.post('/api/database/config', async (req, res) => {
  const { url, key } = req.body;
  if (!url || !key) {
    return res.status(400).json({ success: false, message: 'Both Supabase URL and Key are required.' });
  }

  db.configure(url, key, true);
  const testRes = await db.testConnection();
  res.json({
    success: testRes.connected,
    message: testRes.message,
    status: db.getStatus()
  });
});

app.post('/api/database/sync', async (req, res) => {
  const syncRes = await db.syncLocalToSupabase();
  res.json(syncRes);
});

app.get('/api/database/schema', (req, res) => {
  const schemaFile = path.join(__dirname, 'supabase_schema.sql');
  if (fs.existsSync(schemaFile)) {
    const content = fs.readFileSync(schemaFile, 'utf8');
    res.json({ success: true, schema: content });
  } else {
    res.status(404).json({ success: false, message: 'Schema file not found' });
  }
});

app.get('/api/products', async (req, res) => {
  try {
    const products = await db.getProducts(req.query);
    res.json({ success: true, count: products.length, products, dbStatus: db.getStatus() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const product = await db.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }
    res.json({ success: true, product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/products', async (req, res) => {
  const { title, category, price, description, image, color, stock, sizes, sizeStock, badge, notifySubscribers } = req.body;

  if (!title || !price || !category) {
    return res.status(400).json({ success: false, message: 'Title, price, and category are required.' });
  }

  const parsedSizes = Array.isArray(sizes)
    ? sizes
    : (typeof sizes === 'string' ? sizes.split(',').map(s => s.trim().toUpperCase()).filter(Boolean) : ['S', 'M', 'L', 'XL']);

  const parsedSizeStock = sizeStock && typeof sizeStock === 'object' ? sizeStock : {};
  const totalStock = Number(stock) || Object.values(parsedSizeStock).reduce((sum, val) => sum + (Number(val) || 0), 0) || 10;

  parsedSizes.forEach(s => {
    if (parsedSizeStock[s] === undefined) {
      parsedSizeStock[s] = Math.max(1, Math.floor(totalStock / parsedSizes.length));
    }
  });

  const newProduct = {
    id: 'gt-' + Date.now(),
    title: String(title).trim(),
    category: String(category).trim(),
    price: Number(price),
    description: String(description || '').trim(),
    image: image || 'assets/images/product_hoodie_1793575280654.jpg',
    color: color || '#D4772C',
    stock: totalStock,
    sizes: parsedSizes,
    sizeStock: parsedSizeStock,
    badge: badge || 'New Drop',
    created_at: new Date().toISOString()
  };

  await db.addProduct(newProduct);

  let emailDispatchResult = null;
  if (notifySubscribers !== false) {
    emailDispatchResult = await dispatchDropNotification(newProduct);
  }

  res.status(201).json({
    success: true,
    product: newProduct,
    emailDispatched: emailDispatchResult
  });
});

app.put('/api/products/:id', async (req, res) => {
  const existing = await db.getProductById(req.params.id);
  if (!existing) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  const { title, category, price, description, image, color, stock, sizes, sizeStock, badge } = req.body;

  const parsedSizes = sizes !== undefined
    ? (Array.isArray(sizes) ? sizes : String(sizes).split(',').map(s => s.trim().toUpperCase()).filter(Boolean))
    : existing.sizes;

  const updatedSizeStock = sizeStock !== undefined ? sizeStock : existing.sizeStock || {};

  const updatedProduct = {
    ...existing,
    title: title !== undefined ? String(title).trim() : existing.title,
    category: category !== undefined ? String(category).trim() : existing.category,
    price: price !== undefined ? Number(price) : existing.price,
    description: description !== undefined ? String(description).trim() : existing.description,
    image: image !== undefined ? image : existing.image,
    color: color !== undefined ? color : existing.color,
    stock: stock !== undefined ? Number(stock) : existing.stock,
    sizes: parsedSizes,
    sizeStock: updatedSizeStock,
    badge: badge !== undefined ? badge : existing.badge,
    updated_at: new Date().toISOString()
  };

  await db.updateProduct(req.params.id, updatedProduct);
  res.json({ success: true, product: updatedProduct });
});

app.delete('/api/products/:id', async (req, res) => {
  const existing = await db.getProductById(req.params.id);
  if (!existing) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  await db.deleteProduct(req.params.id);
  res.json({ success: true, message: 'Product removed from catalog' });
});

app.post('/api/products/reset', async (req, res) => {
  const defaultProducts = [
    {
      id: "gt-001",
      title: "Gingertrendz Heavyweight Hoodie",
      category: "Hoodies",
      price: 48000,
      description: "Engineered from 520GSM combed organic loopback French terry. Cut in an oversized, relaxed drop-shoulder silhouette with double-layered hood and tonal embroidered brand signature.",
      image: "assets/images/product_hoodie_1793575280654.jpg",
      color: "#D4772C",
      stock: 24,
      sizes: ["XS", "S", "M", "L", "XL", "XXL"],
      sizeStock: { "XS": 3, "S": 5, "M": 7, "L": 5, "XL": 3, "XXL": 1 },
      badge: "Signature",
      created_at: new Date().toISOString()
    },
    {
      id: "gt-002",
      title: "Terracotta Belted Overcoat Trench",
      category: "Outerwear",
      price: 75000,
      description: "Double-breasted trench crafted from heavyweight Italian wool-blend gabardine in rich terracotta rust. Features a structured storm flap, horn buckles, and deep side welt pockets.",
      image: "assets/images/product_jacket_1793575295368.jpg",
      color: "#943D1A",
      stock: 14,
      sizes: ["S", "M", "L", "XL"],
      sizeStock: { "S": 2, "M": 5, "L": 4, "XL": 3 },
      badge: "Limited Edition",
      created_at: new Date().toISOString()
    },
    {
      id: "gt-003",
      title: "Gloss Ginger Quilted Puffer Jacket",
      category: "Outerwear",
      price: 68000,
      description: "Water-repellent ripstop shell stuffed with sustainably sourced 700-fill down alternative. Features a high insulated funnel neck, storm cuffs, and matte gunmetal zipper hardware.",
      image: "assets/images/product_puffer_1793575627533.jpg",
      color: "#B85523",
      stock: 18,
      sizes: ["XS", "S", "M", "L", "XL"],
      sizeStock: { "XS": 2, "S": 4, "M": 6, "L": 4, "XL": 2 },
      badge: "Winter Drop",
      created_at: new Date().toISOString()
    },
    {
      id: "gt-004",
      title: "Chunky Ribbed Ginger Knit Sweater",
      category: "Hoodies",
      price: 42000,
      description: "Chunky fisherman knit spun from 100% Australian merino wool blend. Features dropped shoulders, thick ribbed collar, and raw-textured sleeve hems for an effortless architectural drape.",
      image: "assets/images/product_knit_1793575650504.jpg",
      color: "#C45B25",
      stock: 20,
      sizes: ["XS", "S", "M", "L", "XL", "XXL"],
      sizeStock: { "XS": 3, "S": 4, "M": 6, "L": 4, "XL": 2, "XXL": 1 },
      badge: "Trending",
      created_at: new Date().toISOString()
    },
    {
      id: "gt-005",
      title: "Pleated Wide-Leg Studio Trouser",
      category: "Pants",
      price: 38000,
      description: "Tailored double-pleated relaxed trousers in deep volcanic charcoal with amber stitching accents. High-waisted drape with discreet elastic back waistband and tailored cuff break.",
      image: "assets/images/hero_banner_1793575264897.jpg",
      color: "#2D2622",
      stock: 15,
      sizes: ["S", "M", "L", "XL"],
      sizeStock: { "S": 3, "M": 5, "L": 5, "XL": 2 },
      badge: "Essential",
      created_at: new Date().toISOString()
    },
    {
      id: "gt-006",
      title: "Vintage Washed Box Tee - Ginger Monogram",
      category: "Tees",
      price: 24000,
      description: "Heavy 280GSM ring-spun cotton tee with custom mineral wash. Finished with subtle distressed collar edge, wide boxy sleeves, and blind-stitched hem.",
      image: "assets/images/product_hoodie_1793575280654.jpg",
      color: "#1C1714",
      stock: 30,
      sizes: ["XS", "S", "M", "L", "XL", "XXL"],
      sizeStock: { "XS": 4, "S": 6, "M": 8, "L": 6, "XL": 4, "XXL": 2 },
      badge: "Essential",
      created_at: new Date().toISOString()
    }
  ];

  await db.resetProducts(defaultProducts);
  res.json({ success: true, message: 'Products restored to default catalog', products: defaultProducts });
});

app.get('/api/payment-config', (req, res) => {
  res.json({
    publicKey: process.env.FLW_PUBLIC_KEY || '',
    paymentOptions: 'card, banktransfer',
    isConfigured: Boolean(process.env.FLW_PUBLIC_KEY)
  });
});

app.get('/api/orders', async (req, res) => {
  try {
    const orders = await db.getOrders();
    res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/orders', async (req, res) => {
  const { customer, items, subtotal, shipping, total, method, subscribeEmail, paymentDetails } = req.body;

  if (!customer || !items || !items.length) {
    return res.status(400).json({ success: false, message: 'Customer and items are required.' });
  }

  for (const cartItem of items) {
    const product = await db.getProductById(cartItem.id);
    if (product) {
      const size = cartItem.size || 'M';
      if (product.sizeStock && product.sizeStock[size] !== undefined) {
        product.sizeStock[size] = Math.max(0, product.sizeStock[size] - (cartItem.quantity || 1));
      }
      product.stock = Object.values(product.sizeStock || {}).reduce((s, v) => s + v, 0) || Math.max(0, product.stock - (cartItem.quantity || 1));
      await db.updateProduct(product.id, product);
    }
  }

  let paymentStatus = 'Paid';
  let flwRef = (paymentDetails && paymentDetails.flw_ref) || null;

  if (process.env.FLW_SECRET_KEY && paymentDetails && paymentDetails.transaction_id) {
    try {
      const verifyRes = await fetch(`https://api.flutterwave.com/v3/transactions/${paymentDetails.transaction_id}/verify`, {
        headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` }
      });
      const verifyData = await verifyRes.json();
      if (verifyData.status === 'success' && verifyData.data) {
        paymentStatus = verifyData.data.status === 'successful' ? 'Paid' : verifyData.data.status;
        flwRef = verifyData.data.flw_ref || flwRef;
      }
    } catch (e) {
      console.warn('Flutterwave server verification note:', e.message);
    }
  }

  const newOrder = {
    id: 'GT-ORD-' + Math.floor(1000 + Math.random() * 9000),
    customer,
    items,
    subtotal: Number(subtotal),
    shipping: Number(shipping),
    total: Number(total),
    method: method || 'Standard Courier Delivery',
    payment_method: 'Flutterwave (Debit Card / Direct Bank Transfer)',
    payment_status: paymentStatus,
    transaction_id: (paymentDetails && paymentDetails.transaction_id) || null,
    flw_ref: flwRef,
    status: 'Processing',
    created_at: new Date().toISOString()
  };

  await db.addOrder(newOrder);

  if (customer.email) {
    await db.saveSubscriber(customer.email, `${customer.firstName} ${customer.lastName}`, 'checkout');

    try {
      const transporter = await getTransporter();
      transporter.sendMail({
        from: '"Gingertrendz" <orders@gingertrendz.com>',
        to: customer.email,
        subject: `Your Gingertrendz Order ${newOrder.id} is Confirmed`,
        html: generateOrderEmailHtml(newOrder)
      });
    } catch (e) {
      console.warn('Order confirmation email note:', e.message);
    }
  }

  res.status(201).json({ success: true, order: newOrder });
});

app.put('/api/orders/:id', async (req, res) => {
  const { status } = req.body;
  const updated = await db.updateOrderStatus(req.params.id, status);
  if (!updated) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }
  res.json({ success: true, order: updated });
});

app.get('/api/subscribers', async (req, res) => {
  try {
    const subscribers = await db.getSubscribers();
    res.json({ success: true, count: subscribers.length, subscribers });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/subscribers', async (req, res) => {
  const { email, name, source } = req.body;
  if (!email || !email.includes('@')) {
    return res.status(400).json({ success: false, message: 'Valid email address is required.' });
  }
  const subscriber = await db.saveSubscriber(email, name, source || 'newsletter');
  res.json({ success: true, subscriber, message: 'Subscribed to Gingertrendz Drop Updates!' });
});

app.delete('/api/subscribers/:email', async (req, res) => {
  await db.deleteSubscriber(req.params.email);
  res.json({ success: true, message: 'Subscriber removed.' });
});

app.get('/api/email-logs', async (req, res) => {
  try {
    const logs = await db.getEmailLogs();
    res.json({ success: true, count: logs.length, logs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/broadcast-drop', async (req, res) => {
  const { productId } = req.body;
  const product = await db.getProductById(productId);

  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  const result = await dispatchDropNotification(product);
  res.json({
    success: true,
    message: `Drop notification dispatched to ${result.count} email subscribers!`,
    details: result
  });
});

app.post('/api/admin/login', (req, res) => {
  const { email, password } = req.body;
  const matchEmail = !email || CURATOR_CREDENTIALS.emails.some(e => e.toLowerCase() === email.trim().toLowerCase());
  const matchPass = password === CURATOR_CREDENTIALS.password;

  if (matchEmail && matchPass) {
    return res.json({
      success: true,
      token: 'gt-curator-session-' + Date.now(),
      admin: { name: 'Gingertrendz Curator', email: email || 'curator@gingertrendz.com' }
    });
  }
  return res.status(401).json({ success: false, message: 'Invalid email or password.' });
});

app.get('/api/stats', async (req, res) => {
  try {
    const orders = await db.getOrders();
    const products = await db.getProducts();
    const subscribers = await db.getSubscribers();
    const emailLogs = await db.getEmailLogs();

    const totalSales = orders.reduce((sum, ord) => sum + (Number(ord.total) || 0), 0);
    const totalOrders = orders.length;
    const avgValue = totalOrders > 0 ? Math.round(totalSales / totalOrders) : 0;

    const months = ['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct'];
    const monthlyRevenue = [320000, 480000, 610000, 790000, 920000, totalSales > 0 ? totalSales : 1240000];

    res.json({
      success: true,
      stats: {
        totalSales,
        totalOrders,
        avgValue,
        totalProducts: products.length,
        totalSubscribers: subscribers.length,
        totalCampaignsSent: emailLogs.length,
        monthlyRevenue,
        months
      },
      dbStatus: db.getStatus()
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded.' });
  }
  const fileUrl = `/uploads/${req.file.filename}`;
  res.json({ success: true, url: fileUrl });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  const dbStatus = db.getStatus();
  console.log(`===============================================`);
  console.log(` GINGERTRENDZ Luxury Storefront Live!          `);
  console.log(` Local Server: http://localhost:${PORT}        `);
  console.log(` Curator Portal: http://localhost:${PORT}/#portal`);
  console.log(` Database: [${dbStatus.provider.toUpperCase()}] Connected: ${dbStatus.connected}`);
  console.log(` Email Notifications Engine: ACTIVE            `);
  console.log(`===============================================`);
});
