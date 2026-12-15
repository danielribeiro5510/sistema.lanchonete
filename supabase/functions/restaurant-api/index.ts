import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-mesa-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};
const RESTAURANT_ID = 'mesa-certa-principal';
const SESSION_HOURS = 10;

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2,'0')).join('');
}
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes).map(byte => byte.toString(16).padStart(2,'0')).join('');
}
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
async function ensureMenuProduct(
  db: ReturnType<typeof createClient>,
  name: string,
  category: string,
  description: string,
  salePrice: number,
): Promise<{id?: string; error?: string}> {
  const {data:existing,error:lookupError}=await db.from('restaurant_products').select('id,active').eq('name',name).maybeSingle();
  if (lookupError) return {error:'Não foi possível verificar o produto do cardápio.'};
  if (existing) {
    if (!existing.active) {
      const {error}=await db.from('restaurant_products').update({category,description,sale_price:salePrice,active:true,updated_at:new Date().toISOString()}).eq('id',existing.id);
      if (error) return {error:'Não foi possível reativar o produto no cardápio.'};
    }
    return {id:existing.id};
  }
  const slug=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'produto';
  const productId=`${slug}-${crypto.randomUUID().slice(0,8)}`;
  const {data:created,error}=await db.from('restaurant_products').insert({id:productId,category,name,description,sale_price:salePrice,cost_price:null,active:true}).select('id').single();
  if (error?.code==='23505') {
    const {data:duplicate}=await db.from('restaurant_products').select('id').eq('name',name).maybeSingle();
    if (duplicate) return {id:duplicate.id};
  }
  if (error||!created) return {error:'Não foi possível adicionar o produto ao cardápio.'};
  return {id:created.id};
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({error:'Método não permitido.'},405);

  const url = Deno.env.get('SUPABASE_URL');
  let secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  try {
    const configuredKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    secretKey = configuredKeys.default || secretKey;
  } catch {
    // Fall back to the legacy service_role environment variable when present.
  }
  if (!url || !secretKey) return json({error:'Servidor não configurado.'},500);

  const db = createClient(url,secretKey,{auth:{autoRefreshToken:false,persistSession:false}});
  let body: Record<string,unknown>;
  try { body = await request.json(); }
  catch { return json({error:'Requisição inválida.'},400); }
  const action = String(body.action || '');

  if (action === 'login') {
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!/^[a-z0-9._-]{3,40}$/.test(username) || password.length < 1 || password.length > 256) return json({error:'Usuário ou senha inválidos.'},401);
    const {data:valid,error:verifyError} = await db.rpc('verify_staff_login',{p_username:username,p_password:password});
    if (verifyError || valid !== true) return json({error:'Usuário ou senha inválidos.'},401);
    const {data:account,error:accountError}=await db.from('staff_accounts').select('role').eq('username',username).maybeSingle();
    if (accountError || !account) return json({error:'Não foi possível verificar o perfil.'},500);
    const token = newToken();
    const expiresAt = new Date(Date.now() + SESSION_HOURS*60*60*1000).toISOString();
    const {error:sessionError} = await db.from('staff_sessions').insert({token_hash:await sha256(token),username,expires_at:expiresAt});
    if (sessionError) return json({error:'Não foi possível iniciar a sessão.'},500);
    return json({token,username,role:account.role==='admin'?'admin':'staff',expires_at:expiresAt});
  }

  const token = request.headers.get('x-mesa-token') || '';
  if (token.length < 32) return json({error:'Sessão encerrada. Entre novamente.'},401);
  const tokenHash = await sha256(token);
  const {data:session,error:sessionLookupError} = await db.from('staff_sessions')
    .select('username,expires_at').eq('token_hash',tokenHash).gt('expires_at',new Date().toISOString()).maybeSingle();
  if (sessionLookupError || !session) return json({error:'Sessão encerrada. Entre novamente.'},401);
  const {data:account,error:accountError}=await db.from('staff_accounts').select('role,active').eq('username',session.username).maybeSingle();
  if (accountError || !account || !account.active) return json({error:'Conta da equipe não encontrada ou desativada.'},401);
  const isAdmin=account.role==='admin';

  if (action === 'logout') {
    await db.from('staff_sessions').delete().eq('token_hash',tokenHash);
    return json({ok:true});
  }
  if (action === 'orders') {
    const {data:orders,error} = await db.from('orders').select('*').eq('restaurant_id',RESTAURANT_ID).order('created_at',{ascending:false});
    if (error) return json({error:'Não foi possível carregar os pedidos.'},500);
    const safeOrders=(orders||[]).map(order=>{const {inventory_sent,...safeOrder}=order;return isAdmin?safeOrder:{...safeOrder,items:(order.items||[]).map((item:Record<string,unknown>)=>{const {cost_at_sale,...safeItem}=item;return safeItem;})};});
    return json({orders:safeOrders});
  }
  if (action === 'products') {
    const {data:products,error}=await db.from('restaurant_products').select('*').eq('active',true).order('category').order('name');
    if (error) return json({error:'Não foi possível carregar os produtos.'},500);
    return json({products:(products||[]).map(product=>isAdmin?product:(({cost_price,...safe})=>safe)(product))});
  }
  if (action === 'inventory') {
    const {data:items,error}=await db.from('inventory_items').select('id,category,name,quantity,unit,product_id').eq('active',true).order('category').order('name');
    if (error) return json({error:'Não foi possível carregar o estoque.'},500);
    return json({items:(items||[]).map(({id,category,name,quantity,unit,product_id})=>isAdmin?{id,category,name,quantity,unit,product_id}:{id,category,name,quantity,unit})});
  }
  if (action === 'save-inventory-item') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const id=String(body.inventory_item_id||'').trim();
    const name=String(body.name||'').trim().slice(0,100);
    const category=String(body.category||'').trim().slice(0,50);
    const quantity=Number(body.quantity);
    let productId=String(body.product_id||'').trim();
    if ((id&&!/^[0-9a-f-]{36}$/i.test(id))||name.length<1||category.length<1||!Number.isSafeInteger(quantity)||quantity<0||quantity>2147483647||(productId&&!/^[a-z0-9-]{1,100}$/i.test(productId))) return json({error:'Informe nome, categoria e quantidade válida.'},400);
    if (!id&&!productId) {
      const salePrice=Number(body.sale_price);
      const description=String(body.description||'').trim().slice(0,160);
      if (!Number.isFinite(salePrice)||salePrice<0||salePrice>99999999.99) return json({error:'Informe um preço de venda válido para colocar o produto na comanda.'},400);
      const menuProduct=await ensureMenuProduct(db,name,category,description,salePrice);
      if (menuProduct.error||!menuProduct.id) return json({error:menuProduct.error||'Não foi possível adicionar o produto ao cardápio.'},500);
      productId=menuProduct.id;
    }
    const values={name,category,quantity,product_id:productId||null,unit:'unidades',updated_at:new Date().toISOString()};
    const result=id
      ? await db.from('inventory_items').update(values).eq('id',id).eq('active',true).select('id').maybeSingle()
      : await db.from('inventory_items').insert(values).select('id').single();
    if (result.error?.code==='23505') return json({error:'Já existe um item com esse nome nessa categoria.'},409);
    if (result.error||!result.data) return json({error:'Não foi possível salvar o item do estoque.'},500);
    return json({ok:true,id:result.data.id});
  }
  if (action === 'publish-inventory-item') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const id=String(body.inventory_item_id||'').trim();
    const salePrice=Number(body.sale_price);
    if (!/^[0-9a-f-]{36}$/i.test(id)||!Number.isFinite(salePrice)||salePrice<0||salePrice>99999999.99) return json({error:'Informe um preço de venda válido.'},400);
    const {data:item,error:itemError}=await db.from('inventory_items').select('id,name,category,product_id').eq('id',id).eq('active',true).maybeSingle();
    if (itemError||!item) return json({error:'Item de estoque não encontrado.'},404);
    if (item.product_id) return json({ok:true,product_id:item.product_id});
    const menuProduct=await ensureMenuProduct(db,item.name,item.category,'',salePrice);
    if (menuProduct.error||!menuProduct.id) return json({error:menuProduct.error||'Não foi possível adicionar o produto ao cardápio.'},500);
    const {error}=await db.from('inventory_items').update({product_id:menuProduct.id,updated_at:new Date().toISOString()}).eq('id',id).eq('active',true);
    if (error?.code==='23505') return json({error:'Esse produto já está vinculado a outro item do estoque.'},409);
    if (error) return json({error:'O produto foi criado, mas o vínculo ao estoque falhou. Atualize a tela e tente novamente.'},500);
    return json({ok:true,product_id:menuProduct.id});
  }
  if (action === 'delete-inventory-item') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const id=String(body.inventory_item_id||'').trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({error:'Item de estoque inválido.'},400);
    const {data:removed,error}=await db.from('inventory_items').update({active:false,updated_at:new Date().toISOString()}).eq('id',id).eq('active',true).select('id').maybeSingle();
    if (error) return json({error:'Não foi possível remover o item do estoque.'},500);
    if (!removed) return json({error:'Esse item não está mais no estoque.'},404);
    return json({ok:true});
  }
  if (action === 'send-order') {
    const id=String(body.order_id||'').trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({error:'Pedido inválido.'},400);
    const {error}=await db.rpc('send_order_with_inventory',{p_order_id:id,p_restaurant_id:RESTAURANT_ID});
    if (error) return json({error:error.message||'Não foi possível descontar os itens do estoque.'},409);
    return json({ok:true});
  }
  if (action === 'update-product') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const id=String(body.product_id||'');
    const sale=Number(body.sale_price),cost=body.cost_price==null?null:Number(body.cost_price);
    if (!/^[a-z0-9-]{1,100}$/.test(id)||!Number.isFinite(sale)||sale<0||(cost!==null&&(!Number.isFinite(cost)||cost<0))) return json({error:'Informe preços válidos.'},400);
    const {error}=await db.from('restaurant_products').update({sale_price:sale,cost_price:cost,updated_at:new Date().toISOString()}).eq('id',id);
    if (error) return json({error:'Não foi possível atualizar o produto.'},500);
    return json({ok:true});
  }
  if (action === 'profit-report') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const [{data:orders,error:ordersError},{data:products,error:productsError}]=await Promise.all([
      db.from('orders').select('items,discount_amount').eq('restaurant_id',RESTAURANT_ID).eq('closed',true),
      db.from('restaurant_products').select('id,name,cost_price,sale_price,active').eq('active',true),
    ]);
    if (ordersError||productsError) return json({error:'Não foi possível calcular os resultados.'},500);
    const aggregates=new Map<string,{quantity_sold:number;revenue:number;profit:number|null}>();
    const productIdByName=new Map((products||[]).map(product=>[product.name,product.id]));
    let revenueTotal=0,costTotal=0,profitTotal=0,missing=0;
    for (const order of orders||[]) {
      const lines=Array.isArray(order.items)?order.items as Record<string,unknown>[]:[];
      const subtotal=lines.reduce((sum,item)=>sum+Math.max(0,Number(item.price)||0)*Math.max(0,Number(item.qty)||0),0);
      const discount=Math.min(subtotal,Math.max(0,Number(order.discount_amount)||0));
      for (const item of lines) {
        const id=String(item.product_id||productIdByName.get(String(item.name||''))||''); if (!id) continue;
        const qty=Math.max(0,Number(item.qty)||0),gross=Math.max(0,Number(item.price)||0)*qty;
        const net=gross-(subtotal?discount*gross/subtotal:0),unitCost=item.cost_at_sale==null?null:Number(item.cost_at_sale);
        const entry=aggregates.get(id)||{quantity_sold:0,revenue:0,profit:0};
        entry.quantity_sold+=qty;entry.revenue+=net;
        if (unitCost===null||!Number.isFinite(unitCost)) { entry.profit=null;missing+=qty; }
        else { const lineCost=unitCost*qty;costTotal+=lineCost; if(entry.profit!==null)entry.profit+=net-lineCost;profitTotal+=net-lineCost; }
        aggregates.set(id,entry);revenueTotal+=net;
      }
    }
    const rows=(products||[]).map(product=>({id:product.id,name:product.name,quantity_sold:aggregates.get(product.id)?.quantity_sold||0,revenue:aggregates.get(product.id)?.revenue||0,profit:aggregates.get(product.id)?.profit??(aggregates.has(product.id)?null:0)}));
    return json({products:rows,totals:{revenue:revenueTotal,cost:costTotal,profit:missing?null:profitTotal,missing_cost_items:missing}});
  }
  if (action === 'staff-users') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const {data:users,error}=await db.from('staff_accounts').select('username,role,active,created_at').order('username');
    if (error) return json({error:'Não foi possível carregar os usuários.'},500);
    return json({users});
  }
  if (action === 'create-staff-user') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const username=String(body.username||'').trim().toLowerCase(),password=String(body.password||'');
    if (!/^[a-z0-9._-]{3,40}$/.test(username)||username==='admin'||password.length<8||password.length>256) return json({error:'Use um usuário válido e uma senha com pelo menos 8 caracteres.'},400);
    const {data:created,error}=await db.rpc('admin_create_staff_account',{p_username:username,p_password:password});
    if (error) return json({error:'Não foi possível criar o usuário.'},500);
    if (!created) return json({error:'Esse nome de usuário já está cadastrado.'},409);
    return json({ok:true});
  }
  if (action === 'reset-staff-password') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const username=String(body.username||'').trim().toLowerCase(),password=String(body.password||'');
    if (!/^[a-z0-9._-]{3,40}$/.test(username)||username==='admin'||password.length<8||password.length>256) return json({error:'Selecione uma conta da equipe e use uma senha com pelo menos 8 caracteres.'},400);
    const {data:updated,error}=await db.rpc('admin_reset_staff_password',{p_username:username,p_password:password});
    if (error) return json({error:'Não foi possível redefinir a senha.'},500);
    if (!updated) return json({error:'Conta da equipe não encontrada.'},404);
    await db.from('staff_sessions').delete().eq('username',username);
    return json({ok:true});
  }
  if (action === 'set-staff-active') {
    if (!isAdmin) return json({error:'Ação exclusiva do administrador.'},403);
    const username=String(body.username||'').trim().toLowerCase(),active=body.active===true;
    if (!/^[a-z0-9._-]{3,40}$/.test(username)||username==='admin') return json({error:'Conta inválida.'},400);
    const {data:updated,error}=await db.from('staff_accounts').update({active}).eq('username',username).eq('role','staff').select('username').maybeSingle();
    if (error) return json({error:'Não foi possível atualizar a conta.'},500);
    if (!updated) return json({error:'Conta da equipe não encontrada.'},404);
    if (!active) await db.from('staff_sessions').delete().eq('username',username);
    return json({ok:true});
  }
  if (action === 'save-order') {
    const order = body.order as Record<string,unknown> | undefined;
    const table = Number(order?.table_number);
    const items = order?.items;
    if (!order || !/^[0-9a-f-]{36}$/i.test(String(order.id || '')) || !Number.isSafeInteger(table) || table < 1 || table > 2147483647 || !Array.isArray(items)) return json({error:'Dados do pedido inválidos.'},400);
    const closed=order.closed===true;
    const subtotal=items.reduce((sum,item)=>sum+Math.max(0,Number(item?.price)||0)*Math.max(0,Number(item?.qty)||0),0);
    const discount=Number(order.discount_amount||0);
    const payment=order.payment_method==null?'':String(order.payment_method);
    if (!Number.isFinite(discount)||discount<0||discount>subtotal||(!closed&&(discount!==0||payment))||(closed&&items.length>0&&!['dinheiro','cartao','pix'].includes(payment))) return json({error:'Confira o desconto e a forma de pagamento.'},400);
    const [{data:previous},{data:catalog}]=await Promise.all([
      db.from('orders').select('items,created_by').eq('id',order.id).maybeSingle(),
      db.from('restaurant_products').select('id,name,cost_price').eq('active',true),
    ]);
    const oldItems=Array.isArray(previous?.items)?previous.items as Record<string,unknown>[]:[];
    const catalogById=new Map((catalog||[]).map(product=>[product.id,product]));
    const normalizedItems=(items as Record<string,unknown>[]).map(item=>{
      const productId=String(item.product_id||'');
      const product=catalogById.get(productId)|| (catalog||[]).find(candidate=>candidate.name===String(item.name||''));
      const old=oldItems.find(line=>String(line.product_id||'')===(product?.id||productId)||String(line.name||'')===String(item.name||''));
      return {...item,...(product?{product_id:product.id}:{}),cost_at_sale:old?.cost_at_sale??product?.cost_price??null};
    });
    const customerName=String(order.customer_name||'').trim().slice(0,80);
    const row = {id:order.id,restaurant_id:RESTAURANT_ID,table_number:table,customer_name:customerName,items:normalizedItems,created_by:previous?previous.created_by||null:session.username,note:String(order.note || '').slice(0,1000),closed,discount_amount:discount,payment_method:payment||null,updated_at:new Date().toISOString()};
    const {error} = await db.from('orders').upsert(row,{onConflict:'id'});
    if (error) return json({error:'Não foi possível salvar o pedido.'},500);
    return json({ok:true});
  }
  return json({error:'Ação desconhecida.'},400);
});
