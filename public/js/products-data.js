/**
 * GINGERTRENDZ - Client-Side Products, Inventory & Client Store
 * Provides instant zero-latency product loading, rich product metadata,
 * colorways, customer ratings & verified reviews, wishlist, and client order tracking.
 */

const GT_DEFAULT_PRODUCTS = [];

// Clean out legacy cached dummy product IDs from localStorage
(function purgeDummyProducts() {
  const dummyIds = new Set(['gt-001', 'gt-002', 'gt-003', 'gt-004', 'gt-005', 'gt-006']);
  ['gt_custom_products_v2', 'gt_cloud_products_v2'].forEach(key => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      const cleaned = list.filter(p => p && !dummyIds.has(p.id));
      if (cleaned.length !== list.length) {
        localStorage.setItem(key, JSON.stringify(cleaned));
      }
    } catch (e) {}
  });
})();

window.GT_SUPABASE_CLIENT = {
  url: 'https://nlvtvewnnbzupnjmmmir.supabase.co',
  key: 'sb_publishable_8fAQLxwaGo4752NE018n0Q_6IBAuTmC',

  async _fetchWithTimeout(resource, options = {}, timeoutMs = 5000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = {
        'apikey': this.key,
        ...(options.headers || {})
      };
      // Only attach Bearer Authorization when key is a classic 3-part JWT (not sb_publishable_ keys)
      if (this.key && this.key.split('.').length === 3) {
        headers['Authorization'] = `Bearer ${this.key}`;
      }
      return await fetch(resource, { ...options, headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  },

  async fetchProducts() {
    try {
      const res = await this._fetchWithTimeout(`${this.url}/rest/v1/products?select=*&order=created_at.desc`);
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data) ? data : null;
    } catch (e) {
      return null;
    }
  },

  async upsertProduct(product) {
    if (!product || !product.id) return false;
    try {
      const row = {
        id: product.id,
        title: product.title,
        category: product.category,
        price: Number(product.price) || 0,
        description: product.description || '',
        image: product.image || 'assets/images_opt/product_hoodie_1793575280654.jpg',
        color: product.color || '#C08552',
        stock: Number(product.stock) || 0,
        sizes: product.sizes || ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
        size_stock: product.sizeStock || product.size_stock || {},
        badge: product.badge || 'New Drop',
        created_at: product.created_at || new Date().toISOString(),
        updated_at: product.updated_at || new Date().toISOString()
      };
      const res = await this._fetchWithTimeout(`${this.url}/rest/v1/products?on_conflict=id`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify(row)
      }, 6000);
      return res.ok;
    } catch (e) {
      return false;
    }
  },

  async deleteProduct(id) {
    if (!id) return false;
    try {
      const res = await this._fetchWithTimeout(`${this.url}/rest/v1/products?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  }
};

window.GT_PRODUCTS_STORE = {
  STORAGE_KEY_CUSTOM: 'gt_custom_products_v2',
  STORAGE_KEY_CLOUD: 'gt_cloud_products_v2',
  STORAGE_KEY_DELETED: 'gt_deleted_product_ids_v2',
  STORAGE_KEY_WISHLIST: 'gt_wishlist_v2',
  STORAGE_KEY_CUSTOMER_ORDERS: 'gt_customer_orders_v2',
  _memoryCustomProducts: null,
  _memoryCloudProducts: null,
  _legacyChecked: false,

  _migrateLegacyProducts() {
    if (this._legacyChecked) return;
    this._legacyChecked = true;
    try {
      const skipKeys = new Set([
        this.STORAGE_KEY_CUSTOM,
        this.STORAGE_KEY_CLOUD,
        this.STORAGE_KEY_DELETED,
        this.STORAGE_KEY_WISHLIST,
        this.STORAGE_KEY_CUSTOMER_ORDERS,
        'gt_cart',
        'gt_admin_token'
      ]);
      let current = [];
      try {
        const raw = localStorage.getItem(this.STORAGE_KEY_CUSTOM);
        if (raw) current = JSON.parse(raw) || [];
      } catch (e) { current = []; }

      const existingIds = new Set(current.map(p => p.id));
      let changed = false;

      const candidateKeys = ['gt_custom_products', 'gt_products', 'gt_products_v1', 'gingertrendz_products'];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && !skipKeys.has(k) && !candidateKeys.includes(k)) {
          candidateKeys.push(k);
        }
      }

      candidateKeys.forEach(k => {
        if (skipKeys.has(k)) return;
        try {
          const val = localStorage.getItem(k);
          if (!val || val[0] !== '[') return;
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed)) {
            parsed.forEach(item => {
              if (item && item.id && item.title && item.price !== undefined && !existingIds.has(item.id)) {
                current.unshift(item);
                existingIds.add(item.id);
                changed = true;
              }
            });
          }
        } catch (e) { }
      });

      if (changed) {
        this._memoryCustomProducts = current;
        try {
          localStorage.setItem(this.STORAGE_KEY_CUSTOM, JSON.stringify(current));
        } catch (e) { }
      }
    } catch (e) { }
  },

  _normalizeImagePath(img) {
    if (!img || typeof img !== 'string') return 'assets/images_opt/product_hoodie_1793575280654.jpg';
    if (img.startsWith('assets/images/') && !img.includes('logo.png')) {
      return img.replace('assets/images/', 'assets/images_opt/');
    }
    return img;
  },

  getCustomProducts() {
    this._migrateLegacyProducts();
    try {
      const data = localStorage.getItem(this.STORAGE_KEY_CUSTOM);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          this._memoryCustomProducts = parsed;
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Storage read error:', e);
    }
    return Array.isArray(this._memoryCustomProducts) ? this._memoryCustomProducts : [];
  },

  getCloudProducts() {
    try {
      const data = localStorage.getItem(this.STORAGE_KEY_CLOUD);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          this._memoryCloudProducts = parsed;
          return parsed;
        }
      }
    } catch (e) { }
    return Array.isArray(this._memoryCloudProducts) ? this._memoryCloudProducts : [];
  },

  setCloudProducts(list) {
    if (!Array.isArray(list)) return;
    this._memoryCloudProducts = list;
    try {
      localStorage.setItem(this.STORAGE_KEY_CLOUD, JSON.stringify(list));
    } catch (e) {
      // If quota tight, keep in memory for session
    }
  },

  getDeletedIds() {
    try {
      const data = localStorage.getItem(this.STORAGE_KEY_DELETED);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  getAllProducts() {
    const custom = this.getCustomProducts();
    const cloud = this.getCloudProducts();
    const deleted = this.getDeletedIds();

    const seenIds = new Set();
    const result = [];

    const pushIfNew = (p) => {
      if (!p || !p.id || deleted.includes(p.id) || seenIds.has(p.id)) return;
      seenIds.add(p.id);
      result.push(this.ensureMetadata({ ...p }));
    };

    // 1. Custom products created/updated locally first (sorted newest first)
    custom.forEach(pushIfNew);
    // 2. Cloud-synced products from Supabase / server (created on any phone or laptop)
    cloud.forEach(pushIfNew);
    // 3. Built-in defaults
    GT_DEFAULT_PRODUCTS.forEach(pushIfNew);

    return result;
  },

  async syncWithCloud() {
    const custom = this.getCustomProducts();
    const deleted = this.getDeletedIds();
    let remote = null;

    // 1. Check local Node API first (only if JSON responds)
    try {
      const res = await fetch('/api/products');
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = await res.json();
        if (data.success && Array.isArray(data.products)) {
          remote = data.products;
        }
      }
    } catch (e) { }

    // 2. Always sync with Supabase REST API for cross-device persistence (phone <-> laptop)
    if (window.GT_SUPABASE_CLIENT) {
      const sbProducts = await window.GT_SUPABASE_CLIENT.fetchProducts();
      if (Array.isArray(sbProducts)) {
        remote = sbProducts;

        // Auto-push any previously uploaded local custom products that aren't in Supabase yet
        const sbIds = new Set(sbProducts.map(p => p.id));
        const unpushed = custom.filter(p => !sbIds.has(p.id) && !deleted.includes(p.id));
        for (const item of unpushed) {
          await window.GT_SUPABASE_CLIENT.upsertProduct(item);
        }
        if (unpushed.length > 0) {
          const refreshed = await window.GT_SUPABASE_CLIENT.fetchProducts();
          if (Array.isArray(refreshed)) remote = refreshed;
        }
      }
    }

    if (Array.isArray(remote)) {
      const normalized = remote.map(p => this.ensureMetadata({
        ...p,
        sizeStock: p.sizeStock || p.size_stock || {}
      }));
      this.setCloudProducts(normalized);
    }

    return this.getAllProducts();
  },

  ensureMetadata(p) {
    p.image = this._normalizeImagePath(p.image);
    if (!p.sizeStock && p.size_stock) p.sizeStock = p.size_stock;
    if (!p.rating) p.rating = 4.9;
    if (!p.reviewsCount) p.reviewsCount = 24;
    if (!p.colors || !p.colors.length) {
      p.colors = [
        { name: p.colorName || 'Brand Tone', hex: p.color || '#C08552' },
        { name: 'Volcanic Obsidian', hex: '#1C1714' },
        { name: 'Raw Terracotta', hex: '#943D1A' }
      ];
    }
    if (!p.gallery || !p.gallery.length) {
      p.gallery = [p.image];
    } else {
      p.gallery = p.gallery.map(g => this._normalizeImagePath(g));
    }
    if (!p.reviews || !p.reviews.length) {
      p.reviews = [
        {
          author: "Verified Disciple",
          rating: 5,
          date: "Recent Drop Review",
          comment: "Superb textile quality, precise stitch lines and impeccable heavyweight silhouette."
        }
      ];
    }
    return p;
  },

  saveProduct(payload, existingId) {
    const custom = this.getCustomProducts();
    const deleted = this.getDeletedIds();

    let productObj;

    if (existingId) {
      const existingIdx = custom.findIndex(p => p.id === existingId);
      productObj = {
        id: existingId,
        ...payload,
        updated_at: new Date().toISOString()
      };

      if (existingIdx !== -1) {
        custom[existingIdx] = productObj;
      } else {
        custom.unshift(productObj);
      }

      const delIdx = deleted.indexOf(existingId);
      if (delIdx !== -1) {
        deleted.splice(delIdx, 1);
        try {
          localStorage.setItem(this.STORAGE_KEY_DELETED, JSON.stringify(deleted));
        } catch (e) { }
      }
    } else {
      const newId = 'gt-prod-' + Date.now();
      productObj = {
        id: newId,
        ...payload,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      custom.unshift(productObj);
    }

    this._memoryCustomProducts = custom;
    try {
      localStorage.setItem(this.STORAGE_KEY_CUSTOM, JSON.stringify(custom));
    } catch (e) {
      console.warn('LocalStorage quota notice, stripping heavy legacy image data:', e);
      try {
        const compacted = custom.map((item, idx) => {
          if (idx > 0 && item.image && item.image.length > 200000) {
            return { ...item, image: 'assets/images_opt/product_hoodie_1793575280654.jpg', gallery: [] };
          }
          return item;
        });
        this._memoryCustomProducts = compacted;
        localStorage.setItem(this.STORAGE_KEY_CUSTOM, JSON.stringify(compacted));
      } catch (innerErr) {
        console.warn('LocalStorage still full, keeping product active in session memory:', innerErr);
      }
    }

    return productObj;
  },

  deleteProduct(id) {
    let custom = this.getCustomProducts();
    custom = custom.filter(p => p.id !== id);
    this._memoryCustomProducts = custom;
    try {
      localStorage.setItem(this.STORAGE_KEY_CUSTOM, JSON.stringify(custom));
    } catch (e) { }

    const deleted = this.getDeletedIds();
    if (!deleted.includes(id)) {
      deleted.push(id);
      try {
        localStorage.setItem(this.STORAGE_KEY_DELETED, JSON.stringify(deleted));
      } catch (e) { }
    }
    return true;
  },

  /* --- Wishlist System --- */
  getWishlist() {
    try {
      const data = localStorage.getItem(this.STORAGE_KEY_WISHLIST);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  isWishlisted(productId) {
    const list = this.getWishlist();
    return list.includes(productId);
  },

  toggleWishlist(productId) {
    let list = this.getWishlist();
    const idx = list.indexOf(productId);
    let added = false;
    if (idx > -1) {
      list.splice(idx, 1);
      added = false;
    } else {
      list.push(productId);
      added = true;
    }
    try {
      localStorage.setItem(this.STORAGE_KEY_WISHLIST, JSON.stringify(list));
    } catch (e) { }
    return { added, count: list.length };
  },

  /* --- Customer Orders Archive --- */
  getCustomerOrders() {
    try {
      const data = localStorage.getItem(this.STORAGE_KEY_CUSTOMER_ORDERS);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  saveCustomerOrder(order) {
    const orders = this.getCustomerOrders();
    orders.unshift(order);
    try {
      localStorage.setItem(this.STORAGE_KEY_CUSTOMER_ORDERS, JSON.stringify(orders));
    } catch (e) { }
  },

  resetCatalog() {
    this._memoryCustomProducts = [];
    this._memoryCloudProducts = [];
    try {
      localStorage.removeItem(this.STORAGE_KEY_CUSTOM);
      localStorage.removeItem(this.STORAGE_KEY_CLOUD);
      localStorage.removeItem(this.STORAGE_KEY_DELETED);
    } catch (e) { }
    return GT_DEFAULT_PRODUCTS;
  }
};
