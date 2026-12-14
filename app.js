// 1) Create a Supabase project, then paste its Project URL and publishable key below.
// Never put a service_role/secret key in this browser file.
const SUPABASE_URL = 'COLE_A_URL_DO_SEU_PROJETO_SUPABASE';
const SUPABASE_ANON_KEY = 'COLE_A_CHAVE_PUBLICA_DO_SEU_PROJETO_SUPABASE';
const RESTAURANT_ID = 'mesa-certa-principal';

const menuData = [
  { category: 'Entradas', items: [['Coxinha da casa','Frango cremoso · 6 unidades',24.9],['Bruschetta','Tomate, manjericão e parmesão',29.9],['Batata rústica','Alecrim e molho da casa',32.0]] },
  { category: 'Pratos principais', items: [['Parmegiana da casa','Arroz e fritas',54.9],['Risoto de cogumelos','Arroz arbóreo · parmesão',58.0],['Hambúrguer artesanal','Queijo, cebola caramelizada e fritas',49.9],['Picanha na chapa','Arroz, farofa e vinagrete',78.0]] },
  { category: 'Bebidas', items: [['Água sem gás','500 ml',6.0],['Refrigerante','Lata 350 ml',8.0],['Suco natural','Laranja ou limão',12.0],['Cerveja lager','Long neck 330 ml',14.0]] }
];

let client = null;
let currentUser = null;
let data = { orders: [] };
let selected = 1;
let view = 'att';
let realtimeChannel = null;
const money = value => Number(value || 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

function isConfigured() {
  return SUPABASE_URL.startsWith('https://') && !SUPABASE_URL.includes('COLE_') && SUPABASE_ANON_KEY.length > 20 && !SUPABASE_ANON_KEY.includes('COLE_');
}
function init() {
  if (!isConfigured() || !window.supabase) return;
  client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  client.auth.getSession().then(({data:{session}}) => session ? openApp(session.user) : showLogin());
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || !session) { closeRealtime(); showLogin(); }
  });
}
function showLogin() {
  document.getElementById('loginScreen').classList.remove('hidden');
  document.getElementById('appContent').classList.add('hidden');
}
async function openApp(user) {
  currentUser = user;
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('appContent').classList.remove('hidden');
  const badge = document.getElementById('headerUser');
  if (badge) badge.textContent = (user.email || 'Equipe').slice(0,2).toUpperCase();
  await loadOrders();
  subscribeOrders();
}
async function doLogin(event) {
  event.preventDefault();
  const errorBox = document.getElementById('loginError');
  errorBox.textContent = '';
  if (!isConfigured()) {
    errorBox.textContent = 'Falta conectar o banco Supabase. Veja o arquivo README.';
    return;
  }
  const email = document.getElementById('loginUser').value.trim();
  const password = document.getElementById('loginPassword').value;
  const {data:{user}, error} = await client.auth.signInWithPassword({email,password});
  if (error) { errorBox.textContent = 'E-mail ou senha inválidos.'; return; }
  document.getElementById('loginPassword').value = '';
  await openApp(user);
}
async function logout() {
  if (client) await client.auth.signOut();
}
function togglePassword() {
  const input = document.getElementById('loginPassword');
  const button = document.querySelector('.show-pass');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  button.textContent = show ? 'Ocultar' : 'Mostrar';
}
function closeRealtime() {
  if (client && realtimeChannel) client.removeChannel(realtimeChannel);
  realtimeChannel = null;
}
function subscribeOrders() {
  closeRealtime();
  realtimeChannel = client.channel('mesa-certa-orders')
    .on('postgres_changes',{event:'*',schema:'public',table:'orders'},() => loadOrders())
    .subscribe();
}
async function loadOrders() {
  if (!client) return;
  const {data:rows,error} = await client.from('orders').select('*').eq('restaurant_id',RESTAURANT_ID).order('created_at',{ascending:false});
  if (error) { toast('Não consegui carregar os pedidos. Confira a configuração do banco.'); return; }
  data.orders = rows.map(row => ({id:row.id,table:row.table_number,items:row.items || [],note:row.note || '',closed:row.closed,time:new Date(row.created_at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),createdAt:row.created_at}));
  render();
}
async function saveOrder(order) {
  render();
  if (!client || !currentUser) { toast('Entre novamente para salvar o pedido.'); return; }
  const row = {id:order.id,restaurant_id:RESTAURANT_ID,table_number:order.table,items:order.items,note:order.note || '',closed:!!order.closed,updated_at:new Date().toISOString()};
  const {error} = await client.from('orders').upsert(row,{onConflict:'id'});
  if (error) { toast('Não foi possível salvar. Confira sua conexão.'); await loadOrders(); return; }
  await loadOrders();
}
function orderFor(table) { return data.orders.find(order => order.table === table && !order.closed); }
function totals(order) { return (order?.items || []).reduce((sum,item) => sum + item.price * item.qty,0); }
function render() {
  const active = data.orders.filter(order => !order.closed);
  const total = active.reduce((sum,order) => sum + totals(order),0);
  document.getElementById('occupied').textContent = `${new Set(active.map(order => order.table)).size} / 12`;
  document.getElementById('openCount').textContent = active.length;
  document.getElementById('grandTotal').textContent = money(total);
  document.getElementById('cashOpen').textContent = active.length;
  document.getElementById('cashValue').textContent = money(total);
  document.getElementById('tables').innerHTML = Array.from({length:12},(_,index) => {
    const table=index+1,order=orderFor(table);
    return `<button class="table-card ${order?'busy':''} ${selected===table?'selected':''}" onclick="selectTable(${table})"><span class="num">Mesa ${String(table).padStart(2,'0')}</span><span class="status">${order?'● Em atendimento':'○ Livre'}</span>${order?`<div class="amount">${money(totals(order))}</div>`:''}</button>`;
  }).join('');
  document.getElementById('tableHeading').textContent=`Mesa ${String(selected).padStart(2,'0')}`;
  document.getElementById('tableSub').textContent=orderFor(selected)?'Adicione novos itens à conta':'O pedido será enviado ao caixa';
  document.getElementById('menu').innerHTML=menuData.map(group=>`<div class="category">${group.category}</div>`+group.items.map(item=>`<div class="item"><div class="item-info"><strong>${item[0]}</strong><small>${item[1]}</small></div><span class="price">${money(item[2])}</span><button class="add" aria-label="Adicionar ${item[0]}" onclick="addItem('${item[0].replaceAll("'","\\'")}',${item[2]})">+</button></div>`).join('')).join('');
  const order=orderFor(selected);
  document.getElementById('cartSub').textContent=order?`${order.items.reduce((sum,item)=>sum+item.qty,0)} item(ns) · Mesa ${String(selected).padStart(2,'0')}`:'Os itens aparecem aqui';
  document.getElementById('cartItems').innerHTML=order?.items.length?order.items.map((item,index)=>`<div class="cart-row"><span>${item.name}</span><div class="qty"><button onclick="changeQty(${index},-1)">−</button>${item.qty}<button onclick="changeQty(${index},1)">+</button></div><b class="price">${money(item.qty*item.price)}</b></div>`).join(''):'<div class="empty">Ainda não há itens nesta mesa.<br>Adicione pelo cardápio ao lado.</div>';
  document.getElementById('cartTotal').textContent=money(totals(order));
  document.getElementById('tickets').innerHTML=active.length?active.map(order=>`<div class="ticket"><div><h3>Mesa ${String(order.table).padStart(2,'0')} <span style="color:#a2aaa5;font-weight:500">· ${order.items.reduce((sum,item)=>sum+item.qty,0)} itens</span></h3><p>${order.items.map(item=>`${item.qty}× ${item.name}`).join(' · ')}${order.note?`<br>Obs.: ${order.note}`:''}<br>Atualizado às ${order.time}</p></div><span class="value">${money(totals(order))}</span><div class="ticket-actions"><span class="badge">Em aberto</span><button class="smallbtn" onclick="closeTable(${order.table})">Fechar conta</button></div></div>`).join(''):'<div class="empty">Nenhum pedido em aberto. Quando o atendente enviar um pedido, ele aparecerá aqui.</div>';
}
function selectTable(table) { selected=table; render(); }
async function addItem(name,price) {
  let order=orderFor(selected);
  if (!order) { order={id:crypto.randomUUID(),table:selected,items:[],note:'',closed:false}; data.orders.unshift(order); }
  const item=order.items.find(entry=>entry.name===name);
  if (item) item.qty++; else order.items.push({name,price,qty:1});
  await saveOrder(order);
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
  await saveOrder(order);
  document.getElementById('note').value='';
  toast(`Pedido da Mesa ${String(selected).padStart(2,'0')} enviado ao caixa.`);
}
async function closeTable(table) {
  const order=orderFor(table);
  if (!order) return;
  order.closed=true;
  await saveOrder(order);
  toast(`Conta da Mesa ${String(table).padStart(2,'0')} fechada.`);
}
function setView(nextView) {
  view=nextView;
  document.getElementById('attView').classList.toggle('hidden',view!=='att');
  document.getElementById('cashView').classList.toggle('hidden',view!=='cash');
  document.getElementById('attTab').classList.toggle('active',view==='att');
  document.getElementById('cashTab').classList.toggle('active',view==='cash');
  document.getElementById('pageTitle').textContent=view==='att'?'Atendimento':'Caixa';
  document.getElementById('pageSub').textContent=view==='att'?'Registre os pedidos e envie tudo para o caixa.':'Confira os itens e o valor consumido em cada mesa.';
}
function goHome() { selected=1; setView('att'); render(); }
let toastTimer;
function toast(message) { const element=document.getElementById('toast'); element.textContent=message; element.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>element.classList.remove('show'),3000); }
document.addEventListener('DOMContentLoaded',init);
