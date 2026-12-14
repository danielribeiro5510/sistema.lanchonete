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
let view = 'att';
let currentUsername = '';
let refreshTimer = null;
const money = value => Number(value || 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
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
  currentUsername = '';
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
    currentUsername = result.username;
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
  const loaded=await loadOrders(true);
  if (!loaded) return;
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer=setInterval(()=>loadOrders(true),2500);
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
    data.orders=(result.orders || []).map(row=>({id:row.id,table:row.table_number,items:row.items||[],note:row.note||'',closed:row.closed,time:new Date(row.updated_at||row.created_at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}));
    render();
    return true;
  } catch (error) {
    if (!quiet && currentToken()) toast(error.message);
    return false;
  }
}
async function saveOrder(order) {
  render();
  try {
    await callApi('save-order',{order:{id:order.id,table_number:order.table,items:order.items,note:order.note||'',closed:!!order.closed}});
    await loadOrders(true);
    return true;
  } catch (error) { toast(error.message); return false; }
}
function orderFor(table) { return data.orders.find(order=>order.table===table&&!order.closed); }
function totals(order) { return (order?.items||[]).reduce((sum,item)=>sum+item.price*item.qty,0); }
function render() {
  const active=data.orders.filter(order=>!order.closed),total=active.reduce((sum,order)=>sum+totals(order),0);
  document.getElementById('occupied').textContent=`${new Set(active.map(order=>order.table)).size} / 12`;
  document.getElementById('openCount').textContent=active.length;
  document.getElementById('grandTotal').textContent=money(total);
  document.getElementById('cashOpen').textContent=active.length;
  document.getElementById('cashValue').textContent=money(total);
  document.getElementById('tables').innerHTML=Array.from({length:12},(_,index)=>{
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
  if (await saveOrder(order)) { document.getElementById('note').value=''; toast(`Pedido da Mesa ${String(selected).padStart(2,'0')} enviado ao caixa.`); }
}
async function closeTable(table) {
  const order=orderFor(table); if (!order) return;
  order.closed=true;
  if (await saveOrder(order)) toast(`Conta da Mesa ${String(table).padStart(2,'0')} fechada.`);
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
