// --- Persistence Layer (localStorage) ---
const DB_KEYS = {
  products: 'tr_products',
  customers: 'tr_customers',
  sales: 'tr_sales',
  settings: 'tr_settings',
};

const DB = {
  read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
};

function uid() { return Math.random().toString(36).slice(2, 10); }
function money(n) {
  const settings = DB.read(DB_KEYS.settings, { currency: '$' });
  return `${settings.currency || '$'}${Number(n || 0).toFixed(2)}`;
}

// --- Utils: download helpers & CSV ---
function download(filename, content, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function toCSV(rows, headers) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v).replaceAll('"', '""');
    if (s.includes(',') || s.includes('\n') || s.includes('"')) return `"${s}"`;
    return s;
  };
  const lines = [];
  if (headers) lines.push(headers.map(esc).join(','));
  for (const row of rows) lines.push(row.map(esc).join(','));
  return lines.join('\n');
}

// --- App State ---
let state = {
  products: DB.read(DB_KEYS.products, []),
  customers: DB.read(DB_KEYS.customers, []),
  sales: DB.read(DB_KEYS.sales, []),
  settings: DB.read(DB_KEYS.settings, { storeName: 'Tienda de Ropa', currency: '$', tax: 0 }),
  cart: [],
  discountPercent: 0,
};

function persistState() {
  DB.write(DB_KEYS.products, state.products);
  DB.write(DB_KEYS.customers, state.customers);
  DB.write(DB_KEYS.sales, state.sales);
  DB.write(DB_KEYS.settings, state.settings);
}

// --- Ticket builder & printing ---
function buildTicketHTML(sale) {
  const s = sale;
  const d = new Date(s.date);
  const dateStr = d.toLocaleString();
  const store = state.settings.storeName || 'Tienda de Ropa';
  const customer = state.customers.find(c=>c.id===s.customerId)?.name || 'Consumidor Final';
  const lines = s.items.map(it => {
    const p = state.products.find(x=>x.id===it.productId);
    const v = it.variantId ? p?.variants?.find(x=>x.id===it.variantId) : null;
    const name = p ? `${p.name}${v?` — ${v.size||''} ${v.color||''}`:''}` : 'Producto';
    const subtotal = it.qty * it.price;
    return `<div class="line"><span>${name} x${it.qty}</span><span>${money(subtotal)}</span></div>`;
  }).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Ticket</title>
    <style>
      body{margin:0;padding:0;background:#fff;color:#000}
      .ticket-root{width:80mm;padding:8px;font-family:monospace;color:#000;background:#fff}
      .ticket-root h3{margin:8px 0 4px;text-align:center}
      .ticket-row{display:flex;justify-content:space-between;font-size:12px}
      .ticket-items{border-top:1px dashed #888;border-bottom:1px dashed #888;margin:6px 0;padding:6px 0}
      .ticket-items .line{display:flex;justify-content:space-between;font-size:12px}
      .ticket-totals{margin-top:6px;font-size:12px}
      .ticket-footer{text-align:center;font-size:11px;margin-top:8px}
      @media print{.no-print{display:none}}
    </style>
  </head><body>
    <div class="ticket-root">
      <h3>${store}</h3>
      <div class="ticket-row"><span>Fecha</span><span>${dateStr}</span></div>
      <div class="ticket-row"><span>Cliente</span><span>${customer}</span></div>
      <div class="ticket-items">${lines}</div>
      <div class="ticket-totals">
        <div class="ticket-row"><span>Subtotal</span><span>${money(s.subtotal)}</span></div>
        <div class="ticket-row"><span>Desc.</span><span>${money(s.discount)}</span></div>
        <div class="ticket-row"><span>Impuesto</span><span>${money(s.tax)}</span></div>
        <div class="ticket-row" style="font-weight:bold"><span>Total</span><span>${money(s.total)}</span></div>
      </div>
      <div class="ticket-footer">Gracias por su compra</div>
    </div>
  </body></html>`;
}

function printSale(sale) {
  if (!sale) return alert('Venta no encontrada');
  const html = buildTicketHTML(sale);
  const w = window.open('', 'PRINT', 'height=600,width=420');
  if (!w) return alert('Bloqueado por el navegador. Permite pop-ups.');
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
  // w.close(); // opcional, algunos navegadores lo bloquean
}

// --- Navigation ---
const navButtons = document.querySelectorAll('.nav-btn');
const views = document.querySelectorAll('.view');
navButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    navButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const view = btn.dataset.view;
    views.forEach(v => v.classList.remove('visible'));
    document.getElementById('view-' + view).classList.add('visible');
    refreshAll();
  });
});

// --- Dashboard ---
function refreshDashboard() {
  document.getElementById('dashProducts').textContent = state.products.length;
  document.getElementById('dashCustomers').textContent = state.customers.length;

  const today = new Date();
  const sameDay = (d) => d.getFullYear()===today.getFullYear() && d.getMonth()===today.getMonth() && d.getDate()===today.getDate();
  const salesToday = state.sales.filter(s => sameDay(new Date(s.date)));
  const totalSales = salesToday.reduce((acc, s) => acc + s.total, 0);
  document.getElementById('dashSales').textContent = salesToday.length;
  document.getElementById('dashRevenue').textContent = money(totalSales);
}

// --- Productos ---
const productTableBody = document.getElementById('productTableBody');
const productSearch = document.getElementById('productSearch');
const productCategoryFilter = document.getElementById('productCategoryFilter');
const dlgProduct = document.getElementById('dlgProduct');
const formProduct = document.getElementById('formProduct');
const productHasVariants = document.getElementById('productHasVariants');
const basePriceStock = document.getElementById('basePriceStock');
const variantsSection = document.getElementById('variantsSection');
const variantTableBody = document.getElementById('variantTableBody');
const btnAddVariant = document.getElementById('btnAddVariant');

document.getElementById('btnAddProduct').addEventListener('click', () => openProductDialog());
document.getElementById('btnCancelProduct').addEventListener('click', () => dlgProduct.close());

productSearch.addEventListener('input', renderProducts);
if (productCategoryFilter) productCategoryFilter.addEventListener('change', renderProducts);
if (productHasVariants) productHasVariants.addEventListener('change', ()=>{
  const hv = productHasVariants.checked;
  variantsSection.style.display = hv ? 'block' : 'none';
  basePriceStock.style.display = hv ? 'none' : 'block';
});
if (btnAddVariant) btnAddVariant.addEventListener('click', ()=>{
  const prodId = document.getElementById('productId').value || 'temp';
  const skuBase = document.getElementById('productSku').value.trim();
  const size = prompt('Talle (ej: S, M, L)');
  if (size === null) return;
  const color = prompt('Color (ej: Negro, Azul)');
  if (color === null) return;
  const price = Number(prompt('Precio variante', '0')) || 0;
  const stock = Number(prompt('Stock variante', '0')) || 0;
  const v = { id: uid(), sku: `${skuBase}-${size?.toUpperCase()||''}${color?('-'+color):''}`.replace(/\s+/g,'').toUpperCase(), size, color, price, stock };
  const id = document.getElementById('productId').value;
  let prod;
  if (id) {
    prod = state.products.find(p=>p.id===id);
    if (!prod.variants) prod.variants = [];
    prod.variants.push(v);
  } else {
    // temp store in dataset of dialog
    const tmp = dlgProduct.dataset.tmpVariants ? JSON.parse(dlgProduct.dataset.tmpVariants) : [];
    tmp.push(v);
    dlgProduct.dataset.tmpVariants = JSON.stringify(tmp);
  }
  renderVariantsTable();
});

function openProductDialog(prod) {
  document.getElementById('dlgProductTitle').textContent = prod ? 'Editar producto' : 'Nuevo producto';
  document.getElementById('productId').value = prod?.id || '';
  document.getElementById('productSku').value = prod?.sku || '';
  document.getElementById('productName').value = prod?.name || '';
  document.getElementById('productCategory').value = prod?.category || '';
  const hasV = Array.isArray(prod?.variants) && prod.variants.length>0;
  productHasVariants.checked = hasV;
  basePriceStock.style.display = hasV ? 'none' : 'block';
  variantsSection.style.display = hasV ? 'block' : 'none';
  document.getElementById('productPrice').value = prod?.price ?? '';
  document.getElementById('productStock').value = prod?.stock ?? '';
  // attach temp variants for new product
  if (!prod) dlgProduct.dataset.tmpVariants = JSON.stringify([]);
  renderVariantsTable(prod);
  dlgProduct.showModal();
}

formProduct.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = document.getElementById('productId').value || uid();
  const sku = document.getElementById('productSku').value.trim();
  const name = document.getElementById('productName').value.trim();
  const category = document.getElementById('productCategory').value.trim();
  const hasV = productHasVariants.checked;
  const price = hasV ? 0 : Number(document.getElementById('productPrice').value);
  const stock = hasV ? 0 : Number(document.getElementById('productStock').value);
  let variants = [];
  if (hasV) {
    if (document.getElementById('productId').value) {
      const existing = state.products.find(p=>p.id===id);
      variants = existing?.variants || [];
    } else {
      variants = dlgProduct.dataset.tmpVariants ? JSON.parse(dlgProduct.dataset.tmpVariants) : [];
    }
  }

  const existingIndex = state.products.findIndex(p => p.id === id);
  const prod = { id, sku, name, category, price, stock, variants: hasV ? variants : [] };
  if (existingIndex >= 0) {
    state.products[existingIndex] = prod;
  } else {
    state.products.push(prod);
  }
  persistState();
  renderProducts();
  dlgProduct.close();
});

function renderVariantsTable(prod) {
  const id = document.getElementById('productId').value;
  let variants = [];
  if (id) {
    variants = (state.products.find(p=>p.id===id)?.variants) || [];
  } else {
    variants = dlgProduct.dataset.tmpVariants ? JSON.parse(dlgProduct.dataset.tmpVariants) : [];
  }
  const rows = variants.map(v=>`<tr>
    <td>${v.sku||''}</td>
    <td>${v.size||''}</td>
    <td>${v.color||''}</td>
    <td>${money(v.price||0)}</td>
    <td>${v.stock||0}</td>
    <td style="text-align:right">
      <button onclick="(${deleteVariant.toString()})('${id||'temp'}','${v.id}')" class="danger">Eliminar</button>
    </td>
  </tr>`).join('');
  variantTableBody.innerHTML = rows || `<tr><td colspan="6" style="text-align:center;color:#a8adbb;">Sin variantes</td></tr>`;
}

function deleteVariant(prodId, variantId) {
  if (!confirm('¿Eliminar variante?')) return;
  if (prodId === 'temp' || !prodId) {
    const tmp = dlgProduct.dataset.tmpVariants ? JSON.parse(dlgProduct.dataset.tmpVariants) : [];
    const next = tmp.filter(v=>v.id!==variantId);
    dlgProduct.dataset.tmpVariants = JSON.stringify(next);
  } else {
    const p = state.products.find(x=>x.id===prodId);
    if (p) p.variants = (p.variants||[]).filter(v=>v.id!==variantId);
  }
  renderVariantsTable();
}

function deleteProduct(id) {
  if (!confirm('¿Eliminar producto?')) return;
  state.products = state.products.filter(p => p.id !== id);
  persistState();
  renderProducts();
}

function renderProducts() {
  const q = (productSearch.value || '').toLowerCase();
  const cat = (productCategoryFilter?.value||'');
  // populate category filter options
  const cats = Array.from(new Set(state.products.map(p=>p.category).filter(Boolean))).sort();
  if (productCategoryFilter && productCategoryFilter.options.length<=1) {
    for (const c of cats) {
      const opt = document.createElement('option');
      opt.value = c; opt.textContent = c; productCategoryFilter.appendChild(opt);
    }
  }
  const rows = state.products
    .filter(p => `${p.sku} ${p.name}`.toLowerCase().includes(q))
    .filter(p => !cat || (p.category||'')===cat)
    .map(p => {
      const hasV = Array.isArray(p.variants) && p.variants.length>0;
      const priceStr = hasV ? (p.variants.length? `${money(Math.min(...p.variants.map(v=>v.price||0)))}+` : '-') : money(p.price);
      const stockVal = hasV ? p.variants.reduce((a,v)=>a+(v.stock||0),0) : p.stock;
      return `<tr>
        <td>${p.sku}</td>
        <td>${p.name}</td>
        <td>${p.category || ''}</td>
        <td>${priceStr}</td>
        <td>${stockVal}</td>
        <td style="text-align:right; display:flex; gap:6px; justify-content:flex-end;">
          <button class="btn-edit-product" data-id="${p.id}">Editar</button>
          <button class="btn-del-product danger" data-id="${p.id}">Eliminar</button>
        </td>
      </tr>`;
    }).join('');
  productTableBody.innerHTML = rows || `<tr><td colspan="6" style="text-align:center;color:#a8adbb;">Sin productos</td></tr>`;
  // bind actions after render
  productTableBody.querySelectorAll('.btn-edit-product').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const id = btn.dataset.id;
      const prod = state.products.find(p=>p.id===id);
      openProductDialog(prod);
    });
  });
  productTableBody.querySelectorAll('.btn-del-product').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      deleteProduct(btn.dataset.id);
    });
  });
}

// --- Clientes ---
const customerTableBody = document.getElementById('customerTableBody');
const customerSearch = document.getElementById('customerSearch');
const dlgCustomer = document.getElementById('dlgCustomer');
const formCustomer = document.getElementById('formCustomer');

document.getElementById('btnAddCustomer').addEventListener('click', () => openCustomerDialog());
document.getElementById('btnCancelCustomer').addEventListener('click', () => dlgCustomer.close());
customerSearch.addEventListener('input', renderCustomers);

function openCustomerDialog(cust) {
  document.getElementById('dlgCustomerTitle').textContent = cust ? 'Editar cliente' : 'Nuevo cliente';
  document.getElementById('customerId').value = cust?.id || '';
  document.getElementById('customerName').value = cust?.name || '';
  document.getElementById('customerPhone').value = cust?.phone || '';
  document.getElementById('customerEmail').value = cust?.email || '';
  dlgCustomer.showModal();
}

formCustomer.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = document.getElementById('customerId').value || uid();
  const name = document.getElementById('customerName').value.trim();
  const phone = document.getElementById('customerPhone').value.trim();
  const email = document.getElementById('customerEmail').value.trim();
  const existingIndex = state.customers.findIndex(c => c.id === id);
  const cust = { id, name, phone, email };
  if (existingIndex >= 0) {
    state.customers[existingIndex] = cust;
  } else {
    state.customers.push(cust);
  }
  persistState();
  renderCustomers();
  refreshSalesCustomers();
  dlgCustomer.close();
});

function deleteCustomer(id) {
  if (!confirm('¿Eliminar cliente?')) return;
  state.customers = state.customers.filter(c => c.id !== id);
  persistState();
  renderCustomers();
  refreshSalesCustomers();
}

function renderCustomers() {
  const q = (customerSearch.value || '').toLowerCase();
  const rows = state.customers
    .filter(c => `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q))
    .map(c => {
      return `<tr>
        <td>${c.name}</td>
        <td>${c.phone || ''}</td>
        <td>${c.email || ''}</td>
        <td style="text-align:right; display:flex; gap:6px; justify-content:flex-end;">
          <button class="btn-edit-customer" data-id="${c.id}">Editar</button>
          <button class="btn-del-customer danger" data-id="${c.id}">Eliminar</button>
        </td>
      </tr>`;
    }).join('');
  customerTableBody.innerHTML = rows || `<tr><td colspan="4" style="text-align:center;color:#a8adbb;">Sin clientes</td></tr>`;
  // bind actions
  customerTableBody.querySelectorAll('.btn-edit-customer').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const id = btn.dataset.id;
      const cust = state.customers.find(c=>c.id===id);
      openCustomerDialog(cust);
    });
  });
  customerTableBody.querySelectorAll('.btn-del-customer').forEach(btn=>{
    btn.addEventListener('click', ()=> deleteCustomer(btn.dataset.id));
  });
}

// --- Ventas ---
const salesProductList = document.getElementById('salesProductList');
const salesProductSearch = document.getElementById('salesProductSearch');
const salesCustomerSelect = document.getElementById('salesCustomerSelect');
const cartTableBody = document.getElementById('cartTableBody');
const btnPrintLastTicket = document.getElementById('btnPrintLastTicket');

const dlgCustomerQuick = document.getElementById('dlgCustomerQuick');
const formCustomerQuick = document.getElementById('formCustomerQuick');

document.getElementById('btnAddCustomerQuick').addEventListener('click', () => dlgCustomerQuick.showModal());
document.getElementById('btnCancelCustomerQuick').addEventListener('click', () => dlgCustomerQuick.close());

salesProductSearch.addEventListener('input', renderSalesProducts);
document.getElementById('discountPercent').addEventListener('input', (e)=>{
  state.discountPercent = Number(e.target.value)||0;
  renderCart();
});

document.getElementById('btnClearCart').addEventListener('click', ()=>{ state.cart = []; renderCart(); });
document.getElementById('btnCheckout').addEventListener('click', checkout);
btnPrintLastTicket.addEventListener('click', ()=>{
  const sale = state.sales[state.sales.length-1];
  if (!sale) return alert('No hay ventas para imprimir');
  printSale(sale);
});

formCustomerQuick.addEventListener('submit', (e)=>{
  e.preventDefault();
  const cust = { id: uid(), name: document.getElementById('qCustomerName').value.trim(), phone: document.getElementById('qCustomerPhone').value.trim(), email: document.getElementById('qCustomerEmail').value.trim() };
  state.customers.push(cust);
  persistState();
  refreshSalesCustomers(cust.id);
  dlgCustomerQuick.close();
});

function refreshSalesCustomers(selectId) {
  const opts = [ '<option value="">Consumidor Final</option>', ...state.customers.map(c => `<option value="${c.id}">${c.name}</option>`) ];
  salesCustomerSelect.innerHTML = opts.join('');
  if (selectId) salesCustomerSelect.value = selectId;
}

function renderSalesProducts() {
  const q = (salesProductSearch.value || '').toLowerCase();
  const rows = state.products
    .filter(p => `${p.sku} ${p.name}`.toLowerCase().includes(q))
    .map(p => {
      const hasV = Array.isArray(p.variants) && p.variants.length>0;
      const priceStr = hasV ? (p.variants.length? `${money(Math.min(...p.variants.map(v=>v.price||0)))}+` : '-') : money(p.price);
      const stockVal = hasV ? p.variants.reduce((a,v)=>a+(v.stock||0),0) : p.stock;
      const addAction = hasV
        ? `<button ${stockVal<=0?'disabled':''} onclick="(${openVariantChoose.toString()})('${p.id}')">Elegir</button>`
        : `<button ${stockVal<=0?'disabled':''} onclick="(${addToCart.toString()})('${p.id}')">Agregar</button>`;
      return `<tr>
        <td>${p.sku}</td>
        <td>${p.name}</td>
        <td>${priceStr}</td>
        <td>${stockVal}</td>
        <td style="text-align:right">${addAction}</td>
      </tr>`;
    }).join('');
  salesProductList.innerHTML = rows || `<tr><td colspan="5" style="text-align:center;color:#a8adbb;">Sin productos</td></tr>`;
}

function openVariantChoose(productId) {
  const p = state.products.find(x=>x.id===productId);
  if (!p || !Array.isArray(p.variants) || p.variants.length===0) return;
  document.getElementById('vcProductId').value = productId;
  const sel = document.getElementById('vcVariantSelect');
  sel.innerHTML = p.variants.map(v=>`<option value="${v.id}" ${v.stock<=0?'disabled':''}>${v.sku || `${v.size||''}/${v.color||''}`} — ${money(v.price)} — stock ${v.stock||0}</option>`).join('');
  document.getElementById('dlgVariantChoose').showModal();
}

function addToCart(productId, variantId) {
  const p = state.products.find(x=>x.id===productId);
  if (!p) return;
  const hasV = Array.isArray(p.variants) && p.variants.length>0;
  let available = p.stock;
  let price = p.price;
  if (hasV) {
    const v = p.variants.find(v=>v.id===variantId);
    if (!v || (v.stock||0)<=0) return;
    available = v.stock||0;
    price = v.price||0;
  } else {
    if ((p.stock||0)<=0) return;
  }
  const key = productId + '::' + (variantId||'');
  const line = state.cart.find(l=> (l.key===key));
  if (line) {
    if (line.qty < available) line.qty += 1; // limit
  } else {
    state.cart.push({ key, productId, variantId: variantId||'', qty: 1, price });
  }
  renderCart();
}

function changeQty(key, delta) {
  const line = state.cart.find(l=>l.key===key);
  if (!line) return;
  const p = state.products.find(x=>x.id===line.productId);
  if (!p) return;
  const v = line.variantId ? p.variants.find(x=>x.id===line.variantId) : null;
  const available = v ? (v.stock||0) : (p.stock||0);
  line.qty = Math.min(Math.max(line.qty + delta, 1), available);
  renderCart();
}

function removeFromCart(key) {
  state.cart = state.cart.filter(l=>l.key!==key);
  renderCart();
}

function renderCart() {
  const rows = state.cart.map(l => {
    const p = state.products.find(x=>x.id===l.productId);
    const v = l.variantId ? p?.variants?.find(x=>x.id===l.variantId) : null;
    const subtotal = l.qty * l.price;
    return `<tr>
      <td>${p?.name || ''}${v?` — ${v.size||''} ${v.color||''}`:''}</td>
      <td>
        <div style="display:flex; gap:6px; align-items:center;">
          <button onclick="(${changeQty.toString()})('${l.key}', -1)">-</button>
          <span>${l.qty}</span>
          <button onclick="(${changeQty.toString()})('${l.key}', 1)">+</button>
        </div>
      </td>
      <td>${money(l.price)}</td>
      <td>${money(subtotal)}</td>
      <td style="text-align:right"><button class="danger" onclick="(${removeFromCart.toString()})('${l.key}')">Quitar</button></td>
    </tr>`;
  }).join('');
  cartTableBody.innerHTML = rows || `<tr><td colspan="5" style="text-align:center;color:#a8adbb;">Carrito vacío</td></tr>`;

  const subtotal = state.cart.reduce((acc,l)=> acc + l.qty*l.price, 0);
  const discount = subtotal * (state.discountPercent/100);
  const total = subtotal - discount;
  document.getElementById('sumSubtotal').textContent = money(subtotal);
  document.getElementById('sumDiscount').textContent = money(discount);
  document.getElementById('sumTotal').textContent = money(total);
}

function checkout() {
  if (state.cart.length===0) return alert('Carrito vacío');
  // validate stock
  for (const l of state.cart) {
    const p = state.products.find(x=>x.id===l.productId);
    if (!p) return alert('Producto no encontrado');
    const v = l.variantId ? p.variants.find(x=>x.id===l.variantId) : null;
    const available = v ? (v.stock||0) : (p.stock||0);
    if (l.qty > available) return alert('Stock insuficiente para ' + (p?.name||''));
  }
  // apply sale
  const subtotal = state.cart.reduce((acc,l)=> acc + l.qty*l.price, 0);
  const discount = subtotal * (state.discountPercent/100);
  const tax = (state.settings.tax||0)/100 * (subtotal - discount);
  const total = subtotal - discount + tax;
  const sale = {
    id: uid(),
    date: new Date().toISOString(),
    customerId: salesCustomerSelect.value || '',
    items: state.cart.map(l=>({ productId:l.productId, variantId: l.variantId||'', qty:l.qty, price:l.price })),
    subtotal, discount, tax, total,
  };
  // decrement stock
  sale.items.forEach(it => {
    const p = state.products.find(x=>x.id===it.productId);
    if (!p) return;
    if (it.variantId) {
      const v = p.variants.find(x=>x.id===it.variantId);
      if (v) v.stock -= it.qty;
    } else {
      p.stock -= it.qty;
    }
  });
  state.sales.push(sale);
  state.cart = [];
  state.discountPercent = 0;
  persistState();
  renderCart();
  renderProducts();
  if (btnPrintLastTicket) btnPrintLastTicket.disabled = state.sales.length === 0;
  alert('Venta registrada');
}

// --- Reportes ---
const repFrom = document.getElementById('repFrom');
const repTo = document.getElementById('repTo');
const repSalesCount = document.getElementById('repSalesCount');
const repRevenue = document.getElementById('repRevenue');
const repItems = document.getElementById('repItems');
const repSalesTable = document.getElementById('repSalesTable');

document.getElementById('btnRunReport').addEventListener('click', runReport);

function runReport() {
  const from = repFrom.value ? new Date(repFrom.value+'T00:00:00') : null;
  const to = repTo.value ? new Date(repTo.value+'T23:59:59') : null;
  const inRange = (d) => (!from || d>=from) && (!to || d<=to);
  const sales = state.sales.filter(s => inRange(new Date(s.date)));
  repSalesCount.textContent = sales.length;
  const revenue = sales.reduce((acc, s)=> acc + s.total, 0);
  repRevenue.textContent = money(revenue);
  const items = sales.reduce((acc, s)=> acc + s.items.reduce((a,i)=>a+i.qty,0), 0);
  repItems.textContent = items;

  repSalesTable.innerHTML = sales.map(s => {
    const d = new Date(s.date);
    const customer = state.customers.find(c=>c.id===s.customerId)?.name || 'Consumidor Final';
    const itemsCount = s.items.reduce((a,i)=>a+i.qty,0);
    const dateStr = d.toLocaleString();
    return `<tr>
      <td>${dateStr}</td>
      <td>${customer}</td>
      <td>${itemsCount}</td>
      <td>${money(s.total)}</td>
      <td style="text-align:right">
        <button onclick="(${printSaleById.toString()})('${s.id}')">Ticket</button>
      </td>
    </tr>`;
  }).join('');
}

function printSaleById(id) {
  const s = state.sales.find(x=>x.id===id);
  if (!s) return alert('Venta no encontrada');
  printSale(s);
}

// --- Configuración ---
const formSettings = document.getElementById('formSettings');
formSettings.addEventListener('submit', (e)=>{
  e.preventDefault();
  state.settings.storeName = document.getElementById('setStoreName').value.trim() || 'Tienda de Ropa';
  state.settings.currency = document.getElementById('setCurrency').value.trim() || '$';
  state.settings.tax = Number(document.getElementById('setTax').value) || 0;
  persistState();
  document.querySelector('.app-header h1').textContent = state.settings.storeName;
  refreshAll();
  alert('Configuración guardada');
});

// --- Export/Import controls ---
const btnExportJSON = document.getElementById('btnExportJSON');
const btnExportCSVProducts = document.getElementById('btnExportCSVProducts');
const btnExportCSVCustomers = document.getElementById('btnExportCSVCustomers');
const btnExportCSVSales = document.getElementById('btnExportCSVSales');
const importJSONFile = document.getElementById('importJSONFile');
const btnImportJSON = document.getElementById('btnImportJSON');

if (btnExportJSON) btnExportJSON.addEventListener('click', exportJSONAll);
if (btnExportCSVProducts) btnExportCSVProducts.addEventListener('click', exportCSVProducts);
if (btnExportCSVCustomers) btnExportCSVCustomers.addEventListener('click', exportCSVCustomers);
if (btnExportCSVSales) btnExportCSVSales.addEventListener('click', exportCSVSales);
if (btnImportJSON) btnImportJSON.addEventListener('click', importJSON);

function exportJSONAll() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    products: state.products,
    customers: state.customers,
    sales: state.sales,
    settings: state.settings,
  };
  const date = new Date().toISOString().slice(0,10);
  download(`tr_backup_${date}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

function exportCSVProducts() {
  const headers = ['id','sku','name','category','hasVariants','variantsCount','price','stock'];
  const rows = state.products.map(p=>{
    const hasV = Array.isArray(p.variants) && p.variants.length>0;
    const variantsCount = hasV ? p.variants.length : 0;
    const price = hasV ? (p.variants.length ? Math.min(...p.variants.map(v=>v.price||0)) : 0) : p.price;
    const stock = hasV ? p.variants.reduce((a,v)=>a+(v.stock||0),0) : p.stock;
    return [p.id, p.sku, p.name, p.category||'', hasV, variantsCount, price, stock];
  });
  download('productos.csv', toCSV(rows, headers), 'text/csv');
}

function exportCSVCustomers() {
  const headers = ['id','name','phone','email'];
  const rows = state.customers.map(c=>[c.id,c.name,c.phone||'',c.email||'']);
  download('clientes.csv', toCSV(rows, headers), 'text/csv');
}

function exportCSVSales() {
  const headers = ['id','date','customer','items','subtotal','discount','tax','total'];
  const rows = state.sales.map(s=>{
    const customer = state.customers.find(c=>c.id===s.customerId)?.name || 'Consumidor Final';
    const items = s.items.reduce((a,i)=>a+i.qty,0);
    return [s.id, s.date, customer, items, s.subtotal, s.discount, s.tax, s.total];
  });
  download('ventas.csv', toCSV(rows, headers), 'text/csv');
}

function importJSON() {
  const file = importJSONFile?.files?.[0];
  if (!file) return alert('Elegí un archivo JSON de backup');
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const replaceAll = confirm('¿Reemplazar TODOS los datos? Aceptar = Reemplazar, Cancelar = Fusionar');
      if (replaceAll) {
        state.products = Array.isArray(data.products) ? data.products : [];
        state.customers = Array.isArray(data.customers) ? data.customers : [];
        state.sales = Array.isArray(data.sales) ? data.sales : [];
        state.settings = data.settings || state.settings;
      } else {
        const mergeById = (cur, incoming) => {
          const map = new Map(cur.map(x=>[x.id,x]));
          for (const it of (incoming||[])) map.set(it.id, it);
          return Array.from(map.values());
        };
        state.products = mergeById(state.products, data.products||[]);
        state.customers = mergeById(state.customers, data.customers||[]);
        state.sales = mergeById(state.sales, data.sales||[]);
        state.settings = { ...state.settings, ...(data.settings||{}) };
      }
      persistState();
      refreshAll();
      if (btnPrintLastTicket) btnPrintLastTicket.disabled = state.sales.length === 0;
      alert('Importación completada');
    } catch (e) {
      alert('Archivo inválido');
    }
  };
  reader.readAsText(file);
}

function loadSettingsIntoForm() {
  document.getElementById('setStoreName').value = state.settings.storeName || '';
  document.getElementById('setCurrency').value = state.settings.currency || '$';
  document.getElementById('setTax').value = state.settings.tax || 0;
  document.querySelector('.app-header h1').textContent = state.settings.storeName || 'Tienda de Ropa';
}

// --- Refresh helpers ---
function refreshAll() {
  refreshDashboard();
  renderProducts();
  renderCustomers();
  renderSalesProducts();
  refreshSalesCustomers();
  renderCart();
}

// --- Init ---
(function init(){
  loadSettingsIntoForm();
  refreshAll();
  if (btnPrintLastTicket) btnPrintLastTicket.disabled = state.sales.length === 0;
})();
