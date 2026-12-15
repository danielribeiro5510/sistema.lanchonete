// The publishable key is public and protected by the server-side function.
// Never place a Supabase secret/service-role key in this browser file.
const SUPABASE_URL = 'https://hjfenreqhnfyrxmazfts.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_PzBsnuFbbciYv3dkloFXoA_b2_H4MfT';
const API_URL = `${SUPABASE_URL}/functions/v1/restaurante-api`;

const menuData = [
  { category: 'Entradas', items: [['Coxinha da casa','Frango cremoso · 6 unidades',24.9],['Bruschetta','Tomate, manjericão e parmesão',29.9],['Batata rústica','Alecrim e molho da casa',32.0]] },
  { category: 'Pratos principais', items: [['Parmegiana da casa','Arroz e fritas',54.9],['Risoto de cogumelos','Arroz arbóreo · parmesão',58.0],['Hambúrguer artesanal','Queijo, cebola caramelizada e fritas',49.9],['Picanha na chapa','Arroz, farofa e vinagrete',78.0]] },
  { category: 'Bebidas', items: [['Água sem gás','500 ml',6.0],['Refrigerante','Lata 350 ml',8.0],['Suco natural','Laranja ou limão',12.0],['Cerveja lager','Long neck 330 ml',14.0]] }
];

let data = {orders:[]};
let selected = 1;
let selectedCustomerName = '';
let tableDetailOpen = false;
let openBeverageGroup = '';
let editingCommandTable = null;
let view = 'att';
let currentUsername = '';
let currentRole = 'staff';
let menuProducts = [];
let adminReport = null;
let inventoryItems = [];
let staffUsers = [];
let refreshTimer = null;
const productId = name => String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
menuProducts = menuData.flatMap(group=>group.items.map(item=>({id:productId(item[0]),category:group.category,name:item[0],description:item[1],salePrice:item[2],costPrice:null})));
const money = value => Number(value || 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const commandLabel = order => order?.customerName ? `Comanda · ${order.customerName}` : `Comanda ${String(order?.table ?? selected).padStart(2,'0')}`;
const currentToken = () => sessionStorage.getItem('mesaCertaToken') || '';

function configured() {
  return SUPABASE_URL.startsWith('https://') && SUPABASE_PUBLISHABLE_KEY.length > 20 && !SUPABASE_PUBLISHABLE_KEY.includes('COLE_');
}
async function callApi(action, payload = {}, authenticated = true) {
  if (!configured()) throw new Error('Falta colar a chave pública do Supabase no app.js.');
  const headers = {'Content-Type':'application/json','apikey':SUPABASE_PUBLISHABLE_KEY};
  if (authenticated && currentToken()) headers['x-mesa-token'] = currentToken();
  const response = await fetch(API_URL,{method:'POST',headers,body:JSON.stringify({action,...payload})});
  const result = await response.json().catch(()=>({error:'Resposta inválida do servidor.'}));
  if (!response.ok) {
    if (authenticated && response.status === 401) { clearSession(); showLogin(); }
    throw new Error(result.error || 'Não foi possível concluir a solicitação.');
  }
  return result;
}
function clearSession() {
  sessionStorage.removeItem('mesaCertaToken');
  sessionStorage.removeItem('mesaCertaUsername');
  sessionStorage.removeItem('mesaCertaRole');
  currentUsername = '';
  currentRole = 'staff';
  adminReport = null;
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
}
function showLogin(message = '') {
  document.getElementById('loginScreen').classList.remove('hidden');
  document.getElementById('appContent').classList.add('hidden');
  document.getElementById('loginError').textContent = message;
}
async function init() {
  const token = currentToken();
  if (!token) { showLogin(); return; }
  currentUsername = sessionStorage.getItem('mesaCertaUsername') || '';
  currentRole = sessionStorage.getItem('mesaCertaRole') || 'staff';
  await openApp();
}
async function doLogin(event) {
  event.preventDefault();
  const errorBox = document.getElementById('loginError');
  errorBox.textContent = '';
  const username = document.getElementById('loginUser').value.trim().toLowerCase();
  const password = document.getElementById('loginPassword').value;
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) { errorBox.textContent='Use de 3 a 40 letras, números, ponto, hífen ou sublinhado.'; return; }
  try {
    const result = await callApi('login',{username,password},false);
    sessionStorage.setItem('mesaCertaToken',result.token);
    sessionStorage.setItem('mesaCertaUsername',result.username);
    sessionStorage.setItem('mesaCertaRole',result.role || 'staff');
    currentUsername = result.username;
    currentRole = result.role || 'staff';
    document.getElementById('loginPassword').value = '';
    await openApp();
  } catch (error) {
    errorBox.textContent = error.message === 'Falta colar a chave pública do Supabase no app.js.' ? error.message : 'Usuário ou senha inválidos.';
  }
}
async function openApp() {
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('appContent').classList.remove('hidden');
  const badge=document.getElementById('headerUser');
  if (badge) badge.textContent=(currentUsername || 'Equipe').slice(0,2).toUpperCase();
  if (badge) { badge.disabled=currentRole!=='admin'; badge.title=currentRole==='admin'?'Abrir configurações':'Usuário'; }
  document.getElementById('adminTab').classList.toggle('hidden',currentRole!=='admin');
  // Troque a interface antes de qualquer chamada de rede; assim a tela de
  // configurações do admin nunca fica visível durante o login da equipe.
  setView(currentRole==='admin'?'admin':'att');
  await loadProducts();
  const loaded=await loadOrders(true);
  if (!loaded) return;
  await loadInventory(true);
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer=setInterval(()=>{loadOrders(true);if(view==='inventory'&&currentRole!=='admin')loadInventory(true);},2500);
}
async function logout() {
  try { if (currentToken()) await callApi('logout',{},true); }
  catch { /* expiração de sessão já é tratada pelo servidor */ }
  clearSession();
  showLogin();
}
function togglePassword() {
  const input=document.getElementById('loginPassword'),button=document.querySelector('.show-pass');
  const show=input.type==='password'; input.type=show?'text':'password'; button.textContent=show?'Ocultar':'Mostrar';
}
async function loadOrders(quiet = false) {
  if (!currentToken()) return false;
  try {
    const result=await callApi('orders');
    data.orders=(result.orders || []).map(row=>({id:row.id,table:row.table_number,customerName:row.customer_name||'',items:row.items||[],note:row.note||'',closed:row.closed,createdBy:row.created_by||'',discountAmount:Number(row.discount_amount||0),paymentMethod:row.payment_method||'',time:new Date(row.updated_at||row.created_at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}));
    render();
    return true;
  } catch (error) {
    if (!quiet && currentToken()) toast(error.message);
    return false;
  }
}
async function loadProducts() {
  if (!currentToken()) return false;
  try {
    const result=await callApi('products');
    if (Array.isArray(result.products) && result.products.length) menuProducts=result.products.map(product=>({id:product.id,category:product.category,name:product.name,description:product.description||'',salePrice:Number(product.sale_price),costPrice:product.cost_price==null?null:Number(product.cost_price)}));
    render();
    return true;
  } catch (error) { toast(error.message); return false; }
}
async function loadInventory(quiet=false) {
  if (!currentToken()) return false;
  try {
    const result=await callApi('inventory');
    inventoryItems=Array.isArray(result.items)?result.items:[];
    renderInventory();
    return true;
  } catch (error) { if (!quiet) toast(error.message); return false; }
}
function renderInventory() {
  const admin=currentRole==='admin';
  document.getElementById('inventoryAdminForm')?.classList.toggle('hidden',!admin);
  const productLink=document.getElementById('inventoryProductLink');
  if (productLink) {
    const selected=productLink.value;
    productLink.innerHTML='<option value="">Novo produto (também aparecerá na comanda)</option>'+menuProducts.map(product=>`<option value="${escapeHtml(product.id)}">${escapeHtml(product.name)} · ${money(product.salePrice)}</option>`).join('');
    if (menuProducts.some(product=>product.id===selected)) productLink.value=selected;
  }
  syncInventoryProductFields();
  const groups=inventoryItems.reduce((map,item)=>{(map[item.category]??=[]).push(item);return map;},{});
  const target=document.getElementById('inventoryGroups');
  if (!target) return;
  target.innerHTML=Object.keys(groups).length?Object.entries(groups).map(([category,items])=>`<section class="inventory-category"><h3>${escapeHtml(category)}</h3><div class="inventory-items">${items.map(item=>`<article class="inventory-item"><div class="inventory-item-info"><strong>${escapeHtml(item.name)}</strong>${admin&&item.product_id?`<small>Vinculado ao cardápio</small>`:admin?`<div class="inventory-menu-link"><label class="sr-only" for="stock-price-${item.id}">Preço de venda de ${escapeHtml(item.name)}</label><input id="stock-price-${item.id}" class="inventory-price-input" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Preço R$"><button class="smallbtn" onclick="publishInventoryItem('${item.id}')">Colocar na comanda</button></div>`:''}</div>${admin?`<div class="inventory-edit"><label class="sr-only" for="stock-${item.id}">Quantidade de ${escapeHtml(item.name)}</label><input id="stock-${item.id}" class="inventory-quantity-input" type="number" min="0" step="1" inputmode="numeric" value="${item.quantity}"><span>un.</span><button class="smallbtn" onclick="saveInventoryQuantity('${item.id}')">Salvar</button><button class="smallbtn danger-btn" onclick="removeInventoryItem('${item.id}')">Remover</button></div>`:`<strong class="inventory-count">${item.quantity} ${escapeHtml(item.unit||'unidades')}</strong>`}</article>`).join('')}</div></section>`).join(''):'<div class="empty">Nenhum item cadastrado no estoque ainda.</div>';
}
function syncInventoryProductFields() {
  const linked=document.getElementById('inventoryProductLink')?.value;
  const name=document.getElementById('inventoryName');
  const price=document.getElementById('inventorySalePrice');
  const description=document.getElementById('inventoryDescription');
  if (!price) return;
  const product=menuProducts.find(entry=>entry.id===linked);
  if (name) {
    name.disabled=Boolean(linked);
    if (product) name.value=product.name;
  }
  price.required=!linked;
  price.disabled=Boolean(linked);
  price.value=product?Number(product.salePrice||0).toFixed(2):'';
  if (description) {
    description.disabled=Boolean(linked);
    description.value=product?.description||'';
  }
}
async function saveInventoryItem(event) {
  event.preventDefault();
  if (currentRole!=='admin') return;
  const form=event.currentTarget;
  const name=document.getElementById('inventoryName').value.trim();
  const category=document.getElementById('inventoryCategory').value.trim();
  const quantity=Number(document.getElementById('inventoryInitialQuantity').value);
  const productId=document.getElementById('inventoryProductLink').value;
  const salePrice=productId?null:Number(document.getElementById('inventorySalePrice').value);
  const description=productId?'':document.getElementById('inventoryDescription').value.trim();
  try {
    await callApi('save-inventory-item',{name,category,quantity,product_id:productId||null,sale_price:salePrice,description});
    form.reset();
    await loadProducts();
    syncInventoryProductFields();
    await loadInventory(true);
    toast(`${name} adicionado ao estoque e à comanda.`);
  } catch (error) { toast(error.message); }
}
async function publishInventoryItem(id) {
  if (currentRole!=='admin') return;
  const item=inventoryItems.find(entry=>entry.id===id);
  const priceField=document.getElementById(`stock-price-${id}`);
  const salePrice=Number(priceField?.value);
  if (!item||!Number.isFinite(salePrice)||salePrice<0) { toast('Informe um preço de venda válido.'); return; }
  try {
    await callApi('publish-inventory-item',{inventory_item_id:id,sale_price:salePrice});
    await loadProducts();
    await loadInventory(true);
    toast(`${item.name} agora aparece na comanda.`);
  } catch (error) { toast(error.message); }
}
async function saveInventoryQuantity(id) {
  if (currentRole!=='admin') return;
  const item=inventoryItems.find(entry=>entry.id===id),field=document.getElementById(`stock-${id}`);
  if (!item||!field) return;
  const quantity=Number(field.value);
  if (!Number.isSafeInteger(quantity)||quantity<0) { toast('Informe uma quantidade inteira igual ou maior que zero.'); return; }
  try { await callApi('save-inventory-item',{inventory_item_id:id,name:item.name,category:item.category,quantity,product_id:item.product_id||null}); await loadInventory(true); toast('Quantidade atualizada.'); }
  catch (error) { toast(error.message); }
}
async function removeInventoryItem(id) {
  if (currentRole!=='admin') return;
  const item=inventoryItems.find(entry=>entry.id===id);
  if (!item||!window.confirm(`Remover ${item.name} do estoque?`)) return;
  try { await callApi('delete-inventory-item',{inventory_item_id:id}); await loadInventory(true); toast(`${item.name} removido do estoque.`); }
  catch (error) { toast(error.message); }
}
async function loadAdminReport() {
  if (currentRole!=='admin') return;
  try { adminReport=await callApi('profit-report'); renderAdmin(); }
  catch (error) { toast(error.message); }
}
async function saveOrder(order) {
  render();
  try {
    await callApi('save-order',{order:{id:order.id,table_number:order.table,customer_name:order.customerName||'',items:order.items,note:order.note||'',closed:!!order.closed,discount_amount:Number(order.discountAmount||0),payment_method:order.paymentMethod||null}});
    await loadOrders(true);
    return true;
  } catch (error) { toast(error.message); return false; }
}
function orderFor(table) { return data.orders.find(order=>order.table===table&&!order.closed); }
function totals(order) { return (order?.items||[]).reduce((sum,item)=>sum+item.price*item.qty,0); }
function render() {
  const active=data.orders.filter(order=>!order.closed),cashOrders=active.filter(order=>order.items.length>0),total=active.reduce((sum,order)=>sum+totals(order),0);
  document.getElementById('occupied').textContent=`${active.length} abertas`;
  document.getElementById('openCount').textContent=cashOrders.length;
  document.getElementById('grandTotal').textContent=money(total);
  document.getElementById('cashOpen').textContent=cashOrders.length;
  document.getElementById('cashValue').textContent=money(total);
  const listedTables=[...Array.from({length:12},(_,index)=>index+1),...new Set(active.map(order=>order.table).filter(table=>table>12))];
  document.getElementById('tables').innerHTML=listedTables.map(table=>{
    const order=orderFor(table);
    return `<button class="table-card ${order?'busy':''} ${selected===table?'selected':''}" onclick="selectTable(${table})"><span class="num">${escapeHtml(commandLabel(order||{table}))}</span><span class="status">${order?'● Em atendimento':'○ Livre'}</span>${order?`<small class="attendant">Atendente: ${escapeHtml(order.createdBy||'Não identificado')}</small><div class="amount">${money(totals(order))}</div>`:''}</button>`;
  }).join('');
  const focusedOrder=orderFor(selected);
  document.getElementById('tables').classList.toggle('hidden',tableDetailOpen);
  document.getElementById('tableFocus').classList.toggle('hidden',!tableDetailOpen);
  document.getElementById('tableListHead').classList.toggle('hidden',tableDetailOpen);
  document.getElementById('focusTableName').textContent=commandLabel(focusedOrder||{table:selected,customerName:selectedCustomerName});
  document.getElementById('focusTableSub').textContent=focusedOrder?`Em atendimento · ${focusedOrder.createdBy||'Atendente não identificado'}`:'Comanda livre · novo pedido';
  if (view==='att') {
    document.getElementById('pageTitle').textContent=tableDetailOpen?commandLabel(focusedOrder||{table:selected,customerName:selectedCustomerName}):'Atendimento';
    document.getElementById('pageSub').textContent=tableDetailOpen?'Lance os itens desta comanda e envie o pedido ao caixa.':'Registre as comandas e envie tudo para o caixa.';
  }
  document.getElementById('tableHeading').textContent=commandLabel(focusedOrder||{table:selected,customerName:selectedCustomerName});
  document.getElementById('tableSub').textContent=orderFor(selected)?'Adicione novos itens à conta':'O pedido será enviado ao caixa';
  const groupedProducts=menuProducts.reduce((groups,product)=>{(groups[product.category]??=[]).push(product);return groups;},{});
  const beverageIds=new Set(['agua-sem-gas','agua-com-gas','refrigerante','coca-cola','coca-cola-zero']);
  const beverageGroupMarkup=(group,title,subtitle,ids)=>{
    const expanded=openBeverageGroup===group;
    const products=ids.map(id=>menuProducts.find(product=>product.id===id)).filter(Boolean);
    return `<div class="item beverage-group"><div class="item-info"><strong>${title}</strong><small>${subtitle}</small></div><button class="smallbtn" aria-expanded="${expanded}" onclick="toggleBeverageGroup('${group}')">${expanded?'Fechar':'Escolher'}</button></div>${expanded?`<div class="variant-list">${products.map(product=>`<button class="variant-option" data-product-id="${product.id}" onclick="addItem('${product.id}')"><span>${product.id==='refrigerante'?'Outro refrigerante':product.name}</span><b>${money(product.salePrice)}</b></button>`).join('')}</div>`:''}`;
  };
  document.getElementById('menu').innerHTML=Object.entries(groupedProducts).map(([category,products])=>{
    const visibleProducts=category==='Bebidas'?products.filter(product=>!beverageIds.has(product.id)):products;
    const rows=visibleProducts.map(product=>`<div class="item"><div class="item-info"><strong>${product.name}</strong><small>${product.description}</small></div><span class="price">${money(product.salePrice)}</span><button class="add" data-product-id="${product.id}" aria-label="Adicionar ${product.name}" onclick="addItem('${product.id}')">+</button></div>`).join('');
    const beverageOptions=category==='Bebidas'?beverageGroupMarkup('agua','Água','Com gás ou sem gás',['agua-sem-gas','agua-com-gas'])+beverageGroupMarkup('refrigerantes','Refrigerante','Coca-Cola, Coca-Cola Zero e outras opções',['coca-cola','coca-cola-zero','refrigerante']):'';
    return `<div class="category">${category}</div>${rows}${beverageOptions}`;
  }).join('');
  const order=orderFor(selected);
  const itemCount=order?.items.reduce((sum,item)=>sum+item.qty,0)||0;
  const cartItems=document.getElementById('cartItems'),hasCartItems=Boolean(order?.items.length);
  document.getElementById('cartSub').textContent=order?`${itemCount} ${itemCount===1?'item':'itens'} · ${commandLabel(order)}`:'Os itens aparecem aqui';
  cartItems.classList.toggle('empty',!hasCartItems);
  cartItems.classList.toggle('has-items',hasCartItems);
  cartItems.innerHTML=hasCartItems?order.items.map((item,index)=>`<div class="cart-row"><span>${escapeHtml(item.name)}</span><div class="qty"><button aria-label="Diminuir ${escapeHtml(item.name)}" onclick="changeQty(${index},-1)">−</button><span>${item.qty}</span><button aria-label="Aumentar ${escapeHtml(item.name)}" onclick="changeQty(${index},1)">+</button></div><b class="price">${money(item.qty*item.price)}</b></div>`).join(''):'<div class="empty">Ainda não há itens nesta comanda.<br>Adicione pelo cardápio ao lado.</div>';
  document.getElementById('cartTotal').textContent=money(totals(order));
  document.getElementById('tickets').innerHTML=cashOrders.length?cashOrders.map(order=>`<div class="ticket"><div><h3>${escapeHtml(commandLabel(order))} <span style="color:#a2aaa5;font-weight:500">· ${order.items.reduce((sum,item)=>sum+item.qty,0)} itens</span></h3><p>${order.items.map(item=>`${item.qty}× ${escapeHtml(item.name)}`).join(' · ')}${order.note?`<br>Obs.: ${escapeHtml(order.note)}`:''}<br>Atendente: ${escapeHtml(order.createdBy||'Não identificado')} · Atualizado às ${order.time}</p></div><span class="value">${money(totals(order))}</span><div class="ticket-actions"><span class="badge">Em aberto</span><button class="smallbtn" onclick="closeTable(${order.table})">Fechar conta</button></div></div>`).join(''):'<div class="empty">Nenhum pedido em aberto. Quando o atendente enviar um pedido, ele aparecerá aqui.</div>';
  const closed=data.orders.filter(order=>order.closed&&order.items.length>0).slice(0,20);
  document.getElementById('closedTickets').innerHTML=closed.length?closed.map(order=>{const subtotal=totals(order),discount=Math.min(subtotal,Number(order.discountAmount||0)),paid=Math.max(0,subtotal-discount);return `<div class="ticket history-ticket"><div><h3>${escapeHtml(commandLabel(order))}</h3><p>${order.items.map(item=>`${item.qty}× ${escapeHtml(item.name)}`).join(' · ')}<br>Atendente: ${escapeHtml(order.createdBy||'Não identificado')} · ${order.time}<br>Desconto: ${money(discount)} · ${order.paymentMethod?`Pagamento: ${paymentLabel(order.paymentMethod)}`:'Pagamento não informado'}</p></div><span class="value">${money(paid)}</span><span class="badge paid">Fechada</span></div>`}).join(''):'<div class="empty">As contas pagas aparecerão aqui.</div>';
}
function selectTable(table) { selected=table; selectedCustomerName=orderFor(table)?.customerName||''; tableDetailOpen=true; render(); }
function openNamedCommand() {
  editingCommandTable=null;
  document.getElementById('customerNameTitle').textContent='Abrir comanda pelo nome';
  document.getElementById('customerNameHint').textContent='Digite o nome do cliente. A comanda aparecerá com esse nome para o caixa.';
  document.getElementById('customerNameSubmit').textContent='Abrir comanda';
  const input=document.getElementById('customerNameInput'); input.value='';
  document.getElementById('customerNameModal').classList.remove('hidden'); input.focus();
}
async function createNumberedCommand() {
  const occupied=new Set(data.orders.filter(order=>!order.closed).map(order=>order.table));
  let table=13;
  while (occupied.has(table)&&table<2147483647) table++;
  if (!Number.isSafeInteger(table)||table>2147483647||occupied.has(table)) { toast('Não foi possível gerar um número para a comanda.'); return; }
  const order={id:crypto.randomUUID(),table,customerName:'',items:[],note:'',closed:false};
  data.orders.unshift(order); selected=table; selectedCustomerName=''; tableDetailOpen=true; render();
  if (await saveOrder(order)) return;
  data.orders=data.orders.filter(item=>item.id!==order.id); tableDetailOpen=false; render();
}
function openRenameCommand() {
  editingCommandTable=selected;
  document.getElementById('customerNameTitle').textContent='Alterar nome da comanda';
  document.getElementById('customerNameHint').textContent='O nome atualizado aparecerá na lista, no Caixa e no histórico.';
  document.getElementById('customerNameSubmit').textContent='Salvar nome';
  const input=document.getElementById('customerNameInput');
  input.value=orderFor(selected)?.customerName||selectedCustomerName||'';
  document.getElementById('customerNameModal').classList.remove('hidden'); input.focus(); input.select();
}
function closeNamedCommand() { document.getElementById('customerNameModal').classList.add('hidden'); editingCommandTable=null; }
async function chooseNamedCommand(event) {
  event.preventDefault();
  const name=document.getElementById('customerNameInput').value.trim().slice(0,80);
  if (!name) { toast('Digite o nome do cliente.'); return; }
  if (editingCommandTable!==null) {
    const table=editingCommandTable,order=orderFor(table);
    const duplicate=data.orders.find(item=>!item.closed&&item.table!==table&&item.customerName.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR'));
    if (duplicate) { toast('Já existe uma comanda aberta com esse nome.'); return; }
    const previousName=order?.customerName||selectedCustomerName||'';
    if (!order) {
      const newOrder={id:crypto.randomUUID(),table,customerName:name,items:[],note:'',closed:false};
      data.orders.unshift(newOrder); selectedCustomerName=name;
      closeNamedCommand(); tableDetailOpen=true;
      if (await saveOrder(newOrder)) return;
      data.orders=data.orders.filter(item=>item.id!==newOrder.id);
      selectedCustomerName=previousName; render();
      return;
    }
    order.customerName=name;
    selectedCustomerName=name;
    closeNamedCommand(); tableDetailOpen=true;
    if (await saveOrder(order)) return;
    order.customerName=previousName; selectedCustomerName=previousName; render();
    return;
  }
  const existing=data.orders.find(order=>!order.closed&&order.customerName.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR'));
  if (existing) { selected=existing.table; selectedCustomerName=existing.customerName; }
  else {
    const occupied=new Set(data.orders.filter(order=>!order.closed).map(order=>order.table));
    selected=Array.from({length:12},(_,i)=>i+1).find(table=>!occupied.has(table));
    if (!selected) { selected=13; while (occupied.has(selected)&&selected<2147483647) selected++; }
    if (!Number.isSafeInteger(selected)||selected>2147483647||occupied.has(selected)) { toast('Não foi possível gerar um número para a comanda.'); return; }
    selectedCustomerName=name;
    const order={id:crypto.randomUUID(),table:selected,customerName:name,items:[],note:'',closed:false};
    data.orders.unshift(order);
    closeNamedCommand(); tableDetailOpen=true; render();
    if (await saveOrder(order)) return;
    data.orders=data.orders.filter(item=>item.id!==order.id);
    selectedCustomerName=''; tableDetailOpen=false; render();
    return;
  }
  closeNamedCommand(); tableDetailOpen=true; render();
}
function showAllTables() { tableDetailOpen=false; render(); }
function toggleBeverageGroup(group) { openBeverageGroup=openBeverageGroup===group?'':group; render(); }
async function addItem(id) {
  const product=menuProducts.find(entry=>entry.id===id); if (!product) return;
  let order=orderFor(selected);
  if (!order) { order={id:crypto.randomUUID(),table:selected,customerName:selectedCustomerName||'',items:[],note:'',closed:false}; data.orders.unshift(order); }
  const item=order.items.find(entry=>entry.product_id===id||entry.name===product.name);
  if (item) item.qty++; else order.items.push({product_id:product.id,name:product.name,price:product.salePrice,qty:1});
  if (await saveOrder(order)) {
    const button=document.querySelector(`[data-product-id="${id}"]`);
    button?.classList.add('just-added');
    if (button) setTimeout(()=>button.classList.remove('just-added'),900);
    toast(`${product.name} adicionado à ${commandLabel(order)}.`);
  }
}
async function changeQty(index,by) {
  const order=orderFor(selected),item=order?.items[index];
  if (!item) return;
  item.qty+=by;
  if (item.qty<=0) order.items.splice(index,1);
  if (!order.items.length) { order.closed=true; order.note=''; }
  await saveOrder(order);
}
async function sendOrder() {
  const order=orderFor(selected);
  if (!order?.items.length) { toast('Adicione pelo menos um item ao pedido.'); return; }
  order.note=document.getElementById('note').value.trim();
  if (await saveOrder(order)) {
    try {
      await callApi('send-order',{order_id:order.id});
      document.getElementById('note').value='';
      await loadInventory(true);
      toast(`Pedido da ${commandLabel(order)} enviado ao caixa.`);
    } catch (error) { toast(error.message); }
  }
}
let checkoutOrderId=null;
function closeTable(table) {
  const order=orderFor(table); if (!order) return;
  checkoutOrderId=order.id;
  document.getElementById('checkoutTable').textContent=`${commandLabel(order)} · escolha o desconto e a forma de pagamento.`;
  document.getElementById('discountType').value='percent';
  document.getElementById('discountValue').value='0';
  document.getElementById('paymentMethod').value='';
  document.getElementById('confirmCheckoutButton').disabled=false;
  document.getElementById('checkoutModal').classList.remove('hidden');
  updateCheckoutTotal();
}
function closeCheckout() { document.getElementById('checkoutModal').classList.add('hidden'); checkoutOrderId=null; }
function paymentLabel(method) { return ({dinheiro:'Dinheiro',cartao:'Cartão',pix:'Pix'})[method]||'Não informado'; }
function checkoutDiscountFor(order) {
  const value=Math.max(0,Number(document.getElementById('discountValue').value||0));
  const type=document.getElementById('discountType').value;
  return Math.min(totals(order),type==='percent'?totals(order)*Math.min(value,100)/100:value);
}
function updateCheckoutTotal() {
  const order=data.orders.find(item=>item.id===checkoutOrderId); if (!order) return;
  const subtotal=totals(order),discount=checkoutDiscountFor(order);
  document.getElementById('checkoutSubtotal').textContent=money(subtotal);
  document.getElementById('checkoutDiscount').textContent=money(discount);
  document.getElementById('checkoutTotal').textContent=money(Math.max(0,subtotal-discount));
}
async function confirmCheckout(event) {
  event.preventDefault();
  const order=data.orders.find(item=>item.id===checkoutOrderId); if (!order) { closeCheckout(); return; }
  const raw=Number(document.getElementById('discountValue').value||0),type=document.getElementById('discountType').value;
  if (!Number.isFinite(raw)||raw<0||(type==='percent'&&raw>100)||(type==='amount'&&raw>totals(order))) { toast('Confira o valor do desconto.'); return; }
  const method=document.getElementById('paymentMethod').value;
  if (!['dinheiro','cartao','pix'].includes(method)) { toast('Selecione a forma de pagamento.'); return; }
  order.discountAmount=Math.round(checkoutDiscountFor(order)*100)/100;
  order.paymentMethod=method;
  order.closed=true;
  document.getElementById('confirmCheckoutButton').disabled=true;
  if (await saveOrder(order)) { const label=commandLabel(order); closeCheckout(); toast(`Conta da ${label} fechada.`); }
  else document.getElementById('confirmCheckoutButton').disabled=false;
}
function setView(nextView) {
  if (nextView==='admin'&&currentRole!=='admin') { toast('Área exclusiva do administrador.'); return; }
  if (nextView==='settings'&&currentRole!=='admin') { toast('Configurações disponíveis somente para o administrador.'); return; }
  view=nextView;
  document.body.classList.toggle('settings-mode',view==='settings');
  document.getElementById('attView').classList.toggle('hidden',view!=='att');
  document.getElementById('cashView').classList.toggle('hidden',view!=='cash');
  document.getElementById('adminView').classList.toggle('hidden',view!=='admin');
  document.getElementById('settingsView').classList.toggle('hidden',view!=='settings');
  document.getElementById('inventoryView').classList.toggle('hidden',view!=='inventory');
  document.getElementById('attTab').classList.toggle('active',view==='att');
  document.getElementById('cashTab').classList.toggle('active',view==='cash');
  document.getElementById('adminTab').classList.toggle('active',view==='admin');
  document.getElementById('inventoryTab').classList.toggle('active',view==='inventory');
  document.getElementById('pageTitle').textContent=view==='att'?'Atendimento':view==='cash'?'Caixa':'Administrador';
  if (view==='admin') { document.getElementById('pageTitle').textContent='Administrador'; document.getElementById('pageSub').textContent='Gerencie custos, vendas e lucro dos produtos.'; loadAdminReport(); }
  else if (view==='settings') { document.getElementById('pageTitle').textContent='Configurações'; document.getElementById('pageSub').textContent='Gerencie os acessos da equipe do restaurante.'; loadStaffUsers(); }
  else if (view==='inventory') { document.getElementById('pageTitle').textContent='Estoque'; document.getElementById('pageSub').textContent=currentRole==='admin'?'Gerencie categorias e quantidades dos produtos em unidade.':'Consulte a quantidade disponível por categoria.'; loadInventory(true); }
  else document.getElementById('pageSub').textContent=view==='att'?'Registre as comandas e envie tudo para o caixa.':'Confira os itens e o valor consumido em cada comanda.';
}
function toggleUserMenu(event) {
  event?.stopPropagation();
  if (currentRole!=='admin') return;
  const menu=document.getElementById('userMenu'); menu.classList.toggle('hidden');
  document.getElementById('headerUser').setAttribute('aria-expanded',String(!menu.classList.contains('hidden')));
}
function closeUserMenu() { document.getElementById('userMenu')?.classList.add('hidden'); document.getElementById('headerUser')?.setAttribute('aria-expanded','false'); }
function openSettings() { closeUserMenu(); if (currentRole==='admin') setView('settings'); }
function renderAdmin() {
  if (currentRole!=='admin'||!adminReport) return;
  document.getElementById('adminRevenue').textContent=money(adminReport.totals.revenue||0);
  document.getElementById('adminCost').textContent=money(adminReport.totals.cost||0);
  document.getElementById('adminProfit').textContent=adminReport.totals.profit==null?'Pendente':money(adminReport.totals.profit);
  document.getElementById('adminMissing').textContent=adminReport.totals.missing_cost_items||0;
  const sold=new Map((adminReport.products||[]).map(product=>[product.id,product]));
  document.getElementById('adminProductRows').innerHTML=menuProducts.map(product=>{const result=sold.get(product.id)||{};return `<tr><td><strong>${product.name}</strong><small>${product.category}</small></td><td><label class="sr-only" for="cost-${product.id}">Custo unitário de ${product.name}</label><input id="cost-${product.id}" class="admin-input" type="number" min="0" step="0.01" value="${product.costPrice??''}" placeholder="Informe o custo"></td><td><label class="sr-only" for="sale-${product.id}">Preço de venda de ${product.name}</label><input id="sale-${product.id}" class="admin-input" type="number" min="0" step="0.01" value="${product.salePrice.toFixed(2)}"></td><td>${result.quantity_sold||0}</td><td>${money(result.revenue||0)}</td><td class="${result.profit==null&&result.quantity_sold?'pending-profit':''}">${result.profit==null?(result.quantity_sold?'Pendente':'—'):money(result.profit)}</td><td><button class="smallbtn" onclick="saveProduct('${product.id}')">Salvar</button></td></tr>`;}).join('');
}
async function saveProduct(id) {
  if (currentRole!=='admin') return;
  const costField=document.getElementById(`cost-${id}`),saleField=document.getElementById(`sale-${id}`);
  const cost=costField.value.trim()===''?null:Number(costField.value),sale=Number(saleField.value);
  if ((cost!==null&&(!Number.isFinite(cost)||cost<0))||!Number.isFinite(sale)||sale<0) { toast('Informe valores válidos para custo e venda.'); return; }
  try { await callApi('update-product',{product_id:id,cost_price:cost,sale_price:sale}); await loadProducts(); await loadAdminReport(); toast('Produto atualizado.'); }
  catch (error) { toast(error.message); }
}
async function loadStaffUsers() {
  if (currentRole!=='admin') return;
  try { const result=await callApi('staff-users'); staffUsers=result.users||[]; renderStaffUsers(); }
  catch (error) { toast(error.message); }
}
function renderStaffUsers() {
  const rows=document.getElementById('staffUserRows'); if (!rows) return;
  document.getElementById('userCount').textContent=`${staffUsers.length} usuário${staffUsers.length===1?'':'s'}`;
  rows.innerHTML=staffUsers.map(user=>`<tr><td><strong>${user.username}</strong></td><td>${user.role==='admin'?'Administrador':'Equipe'}</td><td><span class="badge ${user.active?'paid':''}">${user.active?'Ativo':'Inativo'}</span></td><td>${user.role==='admin'?'<span class="admin-note">Conta administrativa</span>':`<div class="user-actions"><button class="smallbtn" onclick="openResetPassword('${user.username}')">Redefinir senha</button><button class="smallbtn danger-btn" onclick="setStaffActive('${user.username}',${!user.active})">${user.active?'Desativar':'Reativar'}</button></div>`}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">Nenhum usuário cadastrado.</td></tr>';
}
async function createStaffUser(event) {
  event.preventDefault();
  const username=document.getElementById('newStaffUsername').value.trim().toLowerCase();
  const password=document.getElementById('newStaffPassword').value;
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) { toast('Use de 3 a 40 letras, números, ponto, hífen ou sublinhado no usuário.'); return; }
  if (password.length<8) { toast('A senha precisa ter pelo menos 8 caracteres.'); return; }
  const button=document.getElementById('createStaffButton'); button.disabled=true;
  try { await callApi('create-staff-user',{username,password}); document.getElementById('newStaffUsername').value=''; document.getElementById('newStaffPassword').value=''; await loadStaffUsers(); toast(`Usuário ${username} criado.`); }
  catch (error) { toast(error.message); }
  finally { button.disabled=false; }
}
function openResetPassword(username) {
  if (currentRole!=='admin'||staffUsers.find(user=>user.username===username)?.role==='admin') return;
  document.getElementById('resetUsername').value=username;
  document.getElementById('resetUserLabel').textContent=`Defina uma nova senha para ${username}.`;
  document.getElementById('resetPassword').value='';
  document.getElementById('resetPasswordModal').classList.remove('hidden');
  document.getElementById('resetPassword').focus();
}
function closeResetPassword() { document.getElementById('resetPasswordModal').classList.add('hidden'); }
async function submitResetPassword(event) {
  event.preventDefault();
  const username=document.getElementById('resetUsername').value,password=document.getElementById('resetPassword').value;
  if (password.length<8) { toast('A senha precisa ter pelo menos 8 caracteres.'); return; }
  try { await callApi('reset-staff-password',{username,password}); closeResetPassword(); await loadStaffUsers(); toast(`Senha de ${username} redefinida. A sessão anterior foi encerrada.`); }
  catch (error) { toast(error.message); }
}
async function setStaffActive(username,active) {
  if (currentRole!=='admin'||staffUsers.find(user=>user.username===username)?.role==='admin') return;
  const verb=active?'reativar':'desativar';
  if (!window.confirm(`Deseja ${verb} o acesso de ${username}?`)) return;
  try { await callApi('set-staff-active',{username,active}); await loadStaffUsers(); toast(`Acesso de ${username} ${active?'reativado':'desativado'}.`); }
  catch (error) { toast(error.message); }
}
function goHome() {
  closeNamedCommand();
  closeCheckout();
  closeResetPassword();
  closeUserMenu();
  editingCommandTable=null;
  tableDetailOpen=false;
  selected=1;
  selectedCustomerName=orderFor(1)?.customerName||'';
  openBeverageGroup='';
  setView('att');
  render();
  window.scrollTo({top:0,behavior:'auto'});
}
let toastTimer;
function toast(message) { const element=document.getElementById('toast'); element.textContent=message; element.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>element.classList.remove('show'),3000); }
document.addEventListener('DOMContentLoaded',init);
document.addEventListener('click',closeUserMenu);
