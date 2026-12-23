const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const limit = 30;
const tabs = {items:'Produtos', combos:'Combos', hidden:'Ignorados', selected:'Selecionados'};

export async function mount(root, {sb, call, esc, brl}) {
  root.innerHTML = `
    <div class="nn-head"><div><h2 class="pg-t">Produtos novos do NEX</h2>
      <p class="pg-d">Selecione os produtos e escolha a categoria no site. Desmarque Publicar para importar como inativo.</p></div>
      <button class="btn-ghost" id="nnRefresh">Atualizar lista</button></div>
    <div class="nn-feedback" role="status" hidden></div>
    <div id="nnBody" hidden>
      <div class="nn-tabs" role="group" aria-label="Listas de produtos"></div>
      <div class="nn-tools">
        <input type="search" id="nnFind" aria-label="Buscar na lista" placeholder="Buscar por nome, código ou EAN">
        <select id="nnStock" aria-label="Filtrar estoque"><option value="all">Todo o estoque</option><option value="yes">Com estoque</option><option value="no">Sem estoque</option></select>
        <select id="nnSort" aria-label="Ordenar produtos"><option value="available">Com estoque primeiro</option><option value="name">Nome de A a Z</option><option value="stock">Maior estoque</option><option value="price">Maior preço</option></select>
      </div>
      <div class="nn-status" role="status"></div>
      <div class="nn-bulk">
        <label><input type="checkbox" id="nnAll"> Selecionar página</label>
        <select id="nnCategory" aria-label="Categoria em lote"></select>
        <button id="nnApply" class="btn-ghost">Aplicar categoria</button>
        <button id="nnHide" class="btn-ghost">Ignorar lote</button>
      </div>
      <div class="nn-list"></div>
      <div class="nn-pages"><button class="btn-ghost">Anterior</button><span></span><button class="btn-ghost">Próxima</button></div>
      <div class="nn-footer"><span aria-live="polite"></span><button class="btn-gold" id="nnImport">Importar</button></div>
    </div>`;
  const $ = s => root.querySelector(s);
  const list = $('.nn-list'), search = $('#nnFind'), stock = $('#nnStock'), order = $('#nnSort');
  const all = $('#nnAll'), bulk = $('#nnCategory'), feedback = $('.nn-feedback');
  const chosen = new Set(), drafts = new Map();
  let products = [], ignored = new Set(), options = '', tab = 'items', page = 0, visible = [];
  const group = p => ignored.has(p.code) ? 'hidden' : p.combo ? 'combos' : 'items';
  const draft = code => {
    if (!drafts.has(code)) drafts.set(code, {code, category_id:'', publish:true});
    return drafts.get(code);
  };
  function say(message) {
    feedback.textContent = message;
    feedback.hidden = !message;
  }
  function counts() {
    $('.nn-tabs').innerHTML = Object.entries(tabs).map(([id,label]) =>
      `<button data-tab="${id}" aria-pressed="${tab===id}">${label} <span>${id==='selected' ? chosen.size : products.filter(p=>group(p)===id).length}</span></button>`).join('');
    const n = chosen.size, missing = [...chosen].filter(c=>!draft(c).category_id).length;
    const marked = visible.filter(p=>chosen.has(p.code)).length;
    all.checked = !!marked && marked===visible.length;
    all.indeterminate = !!marked && !all.checked;
    all.disabled = !visible.length;
    $('#nnHide').disabled = !n;
    $('#nnApply').disabled = !n || !bulk.value;
    $('.nn-footer span').textContent = `${n} de ${limit} selecionados${missing ? ' · Sem categoria (' + missing + ')' : ''}`;
    $('#nnImport').disabled = !n || !!missing;
    $('#nnImport').textContent = n ? `Importar (${n})` : 'Importar';
    $('.nn-footer').hidden = !n;
  }
  function draw() {
    const term = normalize(search.value);
    const filtered = products.filter(p => (tab==='selected' ? chosen.has(p.code) : group(p)===tab)
      && (stock.value==='all' || (stock.value==='yes')===(p.stock>0))
      && normalize([p.name,p.code,p.ean].join(' ')).includes(term));
    const rank = p => order.value==='available' ? Number(p.stock>0) : order.value==='name' ? 0 : p[order.value];
    filtered.sort((a,b)=>rank(b)-rank(a) || a.name.localeCompare(b.name,'pt-BR'));
    const total = filtered.length, pages = Math.max(1,Math.ceil(total/limit));
    page = Math.max(0,Math.min(page,pages-1));
    visible = filtered.slice(page*limit,(page+1)*limit);
    const hidden = tab==='hidden';
    $('.nn-bulk').hidden = hidden || !total;
    $('.nn-pages').hidden = pages===1;
    $('.nn-pages span').textContent = `Página ${page+1} de ${pages}`;
    $('.nn-pages button').disabled = page===0;
    $('.nn-pages button:last-child').disabled = page===pages-1;
    $('.nn-status').textContent = hidden ? 'Ignorados pela equipe. Restaurar devolve o item à lista de importação.' :
      `${total} resultado(s) · ${filtered.filter(p=>p.stock>0).length} com estoque`;
    list.innerHTML = visible.map((p,i) => {
      const selected = chosen.has(p.code), d = draft(p.code);
      return `<article data-index="${i}" class="nn-row${hidden?' is-hidden':selected?' is-selected':''}">
        <label class="nn-product">${hidden?'':`<input type="checkbox" data-pick ${selected?'checked':''} aria-label="Selecionar ${esc(p.name)}">`}
          <div><strong>${esc(p.name)}</strong><small>${esc(p.code)}${p.ean?' · EAN '+esc(p.ean):''}</small></div></label>
        <div class="nn-numbers"><strong>${brl(p.promo??p.price)}</strong><small>${p.stock>0 ? esc(p.stock)+' em estoque':'Sem estoque'}</small></div>
        ${hidden?'':`<select aria-label="Categoria de ${esc(p.name)}">${options}</select>
        <label class="nn-publish"><input type="checkbox" data-publish ${d.publish?'checked':''}> Publicar</label>`}
        <button class="nn-ignore" title="Remover da fila ou restaurar para toda a equipe">${hidden?'Restaurar':'Ignorar'}</button></article>`;
    }).join('') || '<div class="empty">Nenhum item nesta lista com os filtros atuais.</div>';
    list.querySelectorAll('select').forEach((el,i)=>el.value=draft(visible[i].code).category_id);
    counts();
  }
  function reset() {
    page=0;
    search.value='';
    stock.value='all';
    draw();
  }
  $('.nn-tabs').onclick = e => {
    const button = e.target.closest('[data-tab]');
    if (button) { tab=button.dataset.tab; reset(); $('.nn-tabs [aria-pressed=true]').focus(); }
  };
  for (const el of [search,stock,order]) el.oninput = ()=>{ page=0; draw(); };
  $('.nn-pages').onclick = e => {
    if (!e.target.matches('button')) return;
    page += e.target.matches(':last-child') ? 1 : -1;
    draw();
    $('.nn-tools').scrollIntoView({block:'center'});
  };
  function select(codes, checked) {
    if (checked && new Set([...chosen,...codes]).size>limit) {
      alert('O limite é de 30 produtos por importação. Confira a aba Selecionados.');
      draw(); return;
    }
    for (const code of codes) checked ? chosen.add(code) : chosen.delete(code);
    draw();
  }
  all.onchange = ()=>select(visible.map(p=>p.code),all.checked);
  bulk.onchange = counts;
  $('#nnApply').onclick = ()=>{
    for (const code of chosen) draft(code).category_id=bulk.value;
    draw();
  };
  list.onchange = e=>{
    const row=e.target.closest('article'), code=visible[row.dataset.index].code;
    if (e.target.matches('[data-pick]')) {
      select([code],e.target.checked);
      list.querySelector(`[data-index="${row.dataset.index}"] [data-pick]`)?.focus({preventScroll:true});
    } else {
      if (e.target.matches('select')) draft(code).category_id=e.target.value;
      else draft(code).publish=e.target.checked;
      counts();
    }
  };
  async function run(action) {
    if (root.inert) return;
    root.inert=true;
    root.setAttribute('aria-busy','true');
    try { await action(); }
    catch(e) { say(e.message); feedback.scrollIntoView({block:'center'}); }
    finally { root.inert=false; root.removeAttribute('aria-busy'); }
  }
  function ignore(codes,restore=false) {
    if (!restore && codes.length>1 && !confirm(`Ignorar ${codes.length} itens para toda a equipe? Você pode restaurá-los em Ignorados. Nenhum produto será apagado do Nex.`)) return;
    return run(async ()=>{
      const table=sb.from('nex_ignorados');
      const {error}=await (restore ? table.delete().eq('code',codes[0]) :
        table.upsert(codes.map(code=>({code})),{ignoreDuplicates:true,onConflict:'code'}));
      if (error) throw new Error('Não foi possível salvar a alteração. Atualize a lista e tente novamente.');
      for (const c of codes) {
        restore ? ignored.delete(c) : ignored.add(c);
        chosen.delete(c);
      }
      say(restore?'Item restaurado.':`${codes.length} item(ns) removido(s) da fila da equipe. Para desfazer, abra Ignorados.`);
      draw();
    });
  }
  list.onclick=e=>{
    if (e.target.matches('.nn-ignore')) ignore([visible[e.target.closest('article').dataset.index].code],tab==='hidden');
  };
  $('#nnHide').onclick=()=>ignore([...chosen]);
  async function readIgnored() {
    const result=new Set();
    for (;;) {
      const {data,error}=await sb.from('nex_ignorados').select('code').order('code').range(result.size,result.size+499);
      if (error) throw new Error('Não foi possível carregar os itens ignorados. Tente atualizar a lista.');
      for (const row of data) result.add(row.code);
      if (data.length<500) return result;
    }
  }
  async function load(message='') {
    say(message+' Consultando o Nex…');
    const [response,categories,excluded]=await Promise.all([
      call({action:'list-unmatched'}),sb.from('categories').select('id,name,parent_id').order('name'),readIgnored()
    ]);
    if (categories.error) throw new Error('Não foi possível carregar as categorias.');
    if (!Array.isArray(response.candidatos)) throw new Error('A função sync-nex não retornou a lista de produtos.');
    const names=new Map(categories.data.map(c=>[c.id,c.name]));
    options='<option value="">Escolher categoria</option>'+categories.data.map(c=>
      `<option value="${esc(c.id)}">${esc(names.has(c.parent_id)?names.get(c.parent_id)+' / '+c.name:c.name)}</option>`).join('');
    bulk.innerHTML=options;
    const current=new Map(response.candidatos.map(p=>[p.code,p]));
    for (const [code,d] of drafts) {
      const p=current.get(code);
      if (!p || excluded.has(code) || products.find(old=>old.code===code)?.name!==p.name) {
        drafts.delete(code); chosen.delete(code);
      } else if (!names.has(d.category_id)) d.category_id='';
    }
    ignored=excluded;
    products=response.candidatos;
    $('#nnBody').hidden=false;
    say(message);
    draw();
  }
  $('#nnRefresh').onclick=()=>run(()=>load());
  $('#nnImport').onclick=()=>run(async ()=>{
    const items=[...chosen].map(draft);
    const publishing=items.filter(d=>d.publish).length;
    if (!confirm(`Importar ${items.length} produto(s) com preço e estoque do Nex?\n\nPublicar agora: ${publishing}\nManter inativos: ${items.length-publishing}`)) return;
    const result=await call({action:'import-unmatched',items});
    const message=`Importados: ${result.importados||0}. ${(result.erros||[]).join(' · ')}`;
    $('#nnBody').hidden=true;
    feedback.scrollIntoView({block:'center'});
    try { await load(message); }
    catch(e) { throw new Error(message+' '+e.message); }
    if (tab==='selected' && !chosen.size) { tab='items'; reset(); }
    feedback.scrollIntoView({block:'center'});
  });
  await run(()=>load());
}
