import { brazilDate, addCalendarDays, parseAmount } from './cfo-financial.js';
const accounts = [['infinitepay', 'InfinitePay'], ['mercado_pago', 'Mercado Pago'], ['dinheiro', 'Dinheiro']];
const money = value => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const formatDate = value => value.split('-').reverse().join('/');
const instances = new WeakMap();
function el(tag, cls = '', text) { const node = document.createElement(tag); node.className = cls; if (text !== undefined) node.textContent = text; return node; }
export function cashTotal(row) {
  const values = accounts.map(([key]) => parseAmount(row[key] ?? ''));
  if (values[2] < 0) throw new Error('O dinheiro em espécie não pode ser negativo.');
  const total = values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;
  if (Math.abs(total) > 1e9) throw new Error('Total fora do limite permitido.');
  return total;
}
export function cashScenario(snapshot, bills, period, date = brazilDate()) {
  if (!snapshot || snapshot.dia !== date || period < date.slice(0, 7)) return [];
  const end = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const start = period === date.slice(0, 7) ? date : period + '-01';
  const total = Math.round(cashTotal(snapshot) * 100), points = [];
  for (let day = start; day <= end; day = addCalendarDays(day, 1)) {
    const commitments = bills.filter(b => b.status === 'aberto' && b.dataVencimento <= day).reduce((sum, b) => sum + Math.round(b.valor * 100), 0);
    points.push({ dia: day, saldo: (total - commitments) / 100 });
  }
  return points;
}
export async function mountCash(options, bills) {
  const root = options.anchor.closest('.pg')?.querySelector('#ovLucro'); if (!root) return;
  let state = instances.get(root);
  if (!state) {
    state = new CashPanel(root, options); instances.set(root, state);
    await state.load();
  }
  if (bills) state.bills = bills;
  state.mount(); return state;
}
export function currentCash(options) {
  const state = instances.get(options?.anchor?.closest('.pg')?.querySelector('#ovLucro'));
  const row = state?.rows.find(r => r.dia === brazilDate());
  return row ? { saldoRealCaixaHoje: cashTotal(row), saldoInformadoEm: row.dia } : {};
}
class CashPanel {
  constructor(root, options) {
    this.root = root; this.options = options; this.rows = []; this.bills = null; this.formDate = brazilDate();
    if (!document.querySelector('link[data-cash-styles]')) {
      const link = el('link'); link.rel = 'stylesheet'; link.href = new URL('./financeiro-caixa.css', import.meta.url).href; link.dataset.cashStyles = ''; document.head.append(link);
    }
    this.panel = el('section', 'financeiro-caixa'); this.panel.setAttribute('aria-label', 'Saldos disponíveis em caixa');
    this.panel.append(el('h3', '', 'Saldo disponível em caixa'), el('p', 'fc-note', 'Informe apenas valores já disponíveis, sem recebíveis pendentes. Preencha 0 nas contas sem saldo.'));
    this.form = el('form', 'fc-form'); this.inputs = {};
    for (const [key, name] of accounts) {
      const label = el('label', '', name + ' (R$)'), input = el('input'); input.name = key; input.type = 'text'; input.inputMode = 'decimal'; input.required = true; input.maxLength = 16;
      input.addEventListener('input', () => { this.dirty = true; this.preview(); }); this.inputs[key] = input; label.append(input); this.form.append(label);
    }
    this.save = el('button', '', 'Salvar saldos de hoje'); this.save.type = 'submit'; this.save.disabled = true; this.form.append(this.save);
    this.total = el('strong', 'fc-total'); this.status = el('p', 'fc-note'); this.status.setAttribute('role', 'status');
    this.panel.append(this.form, this.total, this.status);
    this.form.onsubmit = event => { event.preventDefault(); this.persist(); };
    this.graph = el('section', 'financeiro-caixa fc-graph'); this.graph.setAttribute('aria-label', 'Caixa e compromissos cadastrados');
    this.observer = new MutationObserver(records => {
      if (!options.anchor.isConnected) { this.observer.disconnect(); return; }
      if (records.some(r => !r.target.closest?.('.financeiro-caixa'))) this.mount();
    });
    this.observer.observe(root, { childList: true, subtree: true });
  }
  async load() {
    try {
      const { data, error } = await this.options.client.from('financeiro_saldos_caixa').select('*').lte('dia', brazilDate()).order('dia', { ascending: false }).limit(3660);
      if (error) throw error;
      this.rows = (data || []).filter(row => { try { cashTotal(row); return /^\d{4}-\d{2}-\d{2}$/.test(row.dia); } catch { return false; } });
      const current = this.rows.find(row => row.dia === brazilDate());
      if (current) accounts.forEach(([key]) => { this.inputs[key].value = parseAmount(current[key]).toFixed(2).replace('.', ','); });
      this.loaded = true; this.save.disabled = false; this.preview(); this.savedStatus();
    } catch { this.status.textContent = 'Não foi possível carregar os saldos. Atualize a página para tentar novamente.'; }
    this.mount();
  }
  savedStatus() {
    const current = this.rows.find(row => row.dia === brazilDate());
    this.status.textContent = current ? `Saldo de ${formatDate(current.dia)} salvo para a gestão. Atualizado às ${new Date(current.atualizado_em).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })} (Brasília).` : `Sem saldo informado hoje (${formatDate(brazilDate())}). Saldos anteriores não são usados como caixa de hoje.`;
  }
  preview() {
    try { this.total.textContent = `Total informado: ${money(cashTotal(Object.fromEntries(accounts.map(([key]) => [key, this.inputs[key].value]))))}${this.dirty ? ' · não salvo' : ''}`; }
    catch { this.total.textContent = 'Preencha as três contas para calcular o total.'; }
  }
  async persist() {
    if (!this.loaded || this.saving) return;
    try {
      if (this.formDate !== brazilDate()) throw new Error('O dia mudou. Atualize a página e confira os saldos de hoje antes de salvar.');
      const row = { dia: brazilDate(), ...Object.fromEntries(accounts.map(([key]) => [key, parseAmount(this.inputs[key].value)])) }; cashTotal(row);
      this.saving = true; this.save.disabled = true; this.status.textContent = 'Salvando saldos…';
      const { data, error } = await this.options.client.from('financeiro_saldos_caixa').upsert(row, { onConflict: 'dia' }).select('*').single();
      if (error || !data || data.dia !== row.dia) throw new Error('save');
      cashTotal(data); this.rows = [data, ...this.rows.filter(r => r.dia !== data.dia)]; this.dirty = false; this.preview(); this.savedStatus(); this.mount();
    } catch (error) { this.status.textContent = error.message === 'save' || this.saving ? 'Não foi possível salvar. O gráfico mantém o último saldo confirmado. Tente novamente.' : error.message; }
    finally { this.saving = false; this.save.disabled = !this.loaded; }
  }
  mount() {
    if (!this.root.isConnected) return;
    const target = this.root.querySelector('#lcGraf'); if (!target) return;
    const evolution = this.root.querySelector('#fnEvolucao');
    if (!this.panel.isConnected) (evolution || target).insertAdjacentElement(evolution ? 'afterend' : 'beforebegin', this.panel);
    const snapshot = this.rows.find(row => row.dia === brazilDate());
    const balance = snapshot ? cashTotal(snapshot) : null;
    const cutoff = addCalendarDays(brazilDate(), 10);
    const reserved = this.bills?.filter(b => b.status === 'aberto' && b.dataVencimento <= cutoff).reduce((sum,b)=>sum+Math.round(b.valor*100),0);
    for (const [selector,value] of [['[data-cash-total]',balance],['[data-cash-net]',balance != null && reserved != null ? (Math.round(balance*100)-reserved)/100 : null]]) {
      const field=evolution?.querySelector(selector), label=value == null ? '—' : money(value);
      if(field && field.textContent !== label) field.textContent=label;
    }
    const term = target.querySelector('.eq-term'); if (!term) return;
    if (!term._cashBound) { term._cashBound = true; term.addEventListener('cfo-month-change', () => this.renderGraph(term)); }
    if (this.graph.parentNode !== term) term.append(this.graph);
    this.renderGraph(term);
  }
  renderGraph(term) {
    const date = brazilDate(), period = term.dataset.cfoPeriod || date.slice(0, 7), snapshot = this.rows.find(r => r.dia === date);
    const history = this.rows.filter(r => r.dia.startsWith(period)).sort((a, b) => a.dia.localeCompare(b.dia));
    const signature = JSON.stringify([period, date, this.rows, this.bills]); if (this.graph.dataset.signature === signature) return;
    this.graph.dataset.signature = signature; this.graph.replaceChildren(el('h4', '', 'Caixa · saldos e compromissos'));
    const scenario = this.bills ? cashScenario(snapshot, this.bills, period, date) : [];
    const points = scenario.length ? scenario : history.map(r => ({ dia: r.dia, saldo: cashTotal(r) }));
    if (!points.length) { this.graph.append(el('p', 'fc-note', this.loaded ? 'Sem saldos registrados para este período. Informe o saldo de hoje para projetar compromissos futuros.' : 'Caixa indisponível: não foi possível carregar os saldos.')); return; }
    this.graph.append(el('p', 'fc-summary', scenario.length ? `Saldo de hoje: ${money(cashTotal(snapshot))} · Após boletos até ${formatDate(points.at(-1).dia)}: ${money(points.at(-1).saldo)}` : 'Saldos efetivamente informados nos dias abaixo. Sem extrapolação entre meses.'));
    const min = Math.min(0, ...points.map(p => p.saldo)), max = Math.max(1, ...points.map(p => p.saldo)), start = Date.parse(period + '-01'), end = Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0);
    const x = day => 85 + (Date.parse(day) - start) / Math.max(86400000, end - start) * 790, y = value => 130 - (value - min) / (max - min) * 100;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 900 170'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', scenario.length ? 'Cenário de saldo após boletos em aberto, sem novas entradas' : 'Histórico dos saldos registrados');
    const shape = (tag, attrs, text) => { const node = document.createElementNS(svg.namespaceURI, tag); Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value)); if (text) node.textContent = text; svg.append(node); };
    for (const value of [min, max]) { shape('line', { x1: 85, x2: 875, y1: y(value), y2: y(value), stroke: 'currentColor', opacity: '.15' }); shape('text', { x: 2, y: y(value) + 4, fill: 'currentColor', 'font-size': 12 }, money(value)); }
    if (scenario.length) {
      let path = `M${x(points[0].dia)},${y(points[0].saldo)}`;
      for (const p of points.slice(1)) path += `H${x(p.dia)}V${y(p.saldo)}`;
      shape('path', { d: path, fill: 'none', stroke: '#66d6bf', 'stroke-width': 3 });
    }
    for (const p of points.filter((p, i) => !scenario.length || i === 0 || i === points.length - 1 || p.saldo !== points[i - 1].saldo)) shape('circle', { cx: x(p.dia), cy: y(p.saldo), r: 4, fill: '#66d6bf' });
    shape('text', { x: 85, y: 160, fill: 'currentColor', 'font-size': 12 }, formatDate(points[0].dia));
    shape('text', { x: 875, y: 160, fill: 'currentColor', 'font-size': 12, 'text-anchor': 'end' }, formatDate(points.at(-1).dia)); this.graph.append(svg);
    const details = el('details'), summary = el('summary', '', 'Ver valores por data'); details.append(summary);
    for (const p of points.filter((p, i) => !scenario.length || i === 0 || i === points.length - 1 || p.saldo !== points[i - 1].saldo)) details.append(el('p', 'fc-note', `${formatDate(p.dia)} · ${money(p.saldo)}`)); this.graph.append(details);
    this.graph.append(el('p', 'fc-note', scenario.length ? `Cenário sem novas entradas, a partir de ${formatDate(date)}. Desconta uma única vez boletos em aberto deste navegador, incluindo vencidos. Pagos já estão refletidos no saldo informado. Não inclui contas não cadastradas; não altera faturamento, lucro ou ponto de equilíbrio.` : 'Registros manuais compartilhados com a gestão. Faturamento e lucro não são saldo em caixa.'));
  }
}
