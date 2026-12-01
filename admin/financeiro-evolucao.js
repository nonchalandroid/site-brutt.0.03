import { brazilDate, addCalendarDays, parseAmount } from './cfo-financial.js';
const money = n => Number.isFinite(n) ? n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}) : '—';
function node(tag,text){ const el=document.createElement(tag); if(text!=null) el.textContent=text; return el; }
export async function mount(root,client,days,cost,margin,forecast,weights){
  if(!root?.isConnected) return;
  const {data,error}=await client.from('financeiro_fechamentos').select('*').order('mes');
  if(!root.isConnected) return;
  if(error){root.textContent='Não foi possível carregar os fechamentos.';return;}
  const today=brazilDate(), month=today.slice(0,7), closed=new Map((data||[]).map(r=>[r.mes.slice(0,7),r]));
  const history=new Map();
  for(const row of days){
    if(row.dia>today) continue;
    const key=row.dia.slice(0,7), item=history.get(key)||{sales:0,gross:0,count:0};
    item.sales+=Number(row.faturamento); item.gross+=row.lucro_bruto==null?NaN:Number(row.lucro_bruto); item.count++;
    history.set(key,item);
  }
  const keys=[...new Set([...history.keys(),...closed.keys(),month])].sort();
  const months=[];
  for(let date=keys[0]+'-01';date.slice(0,7)<=month;){
    months.push(date.slice(0,7)); const next=new Date(date+'T12:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);date=next.toISOString().slice(0,10);
  }
  const length=k=>new Date(Date.UTC(+k.slice(0,4),+k.slice(5),0)).getUTCDate();
  const current=history.get(month), last=days.filter(r=>r.dia.startsWith(month)&&r.dia<=today).at(-1)?.dia;
  const rhythm=forecast>0?forecast/length(month):last?current.sales/Number(last.slice(-2)):NaN;
  function render(){
    root.replaceChildren(node('h3','Resultado e caixa'));
    const table=node('table');
    let total=0, estimated=0, missing=0, included=0;
    for(const k of months){
      const c=closed.get(k), h=history.get(k);
      const result=c?c.faturamento-c.cmv-c.despesas:h?h.gross-cost:NaN;
      const available=Number.isFinite(result);
      if(available){ total+=result; included++; }
      if(k<month && !c){
        if(available) estimated++;
        else missing++;
      }
      const origin=c?'Fechamento confirmado':!available?'Dados insuficientes':k===month?'Mês em andamento':'Fechamento automático · despesas estimadas';

      const tr=node('tr'); for(const v of [k,money(result),money(included?total:NaN),origin])tr.append(node('td',v)); table.append(tr);
    }
    const board=node('div'); board.className='pnl-board';root.append(board);
    function metric(label,value,detail,group=board){
      const item=node('div'),number=node('strong',value);
      item.append(node('small',label),number); if(detail) item.append(node('small',detail));group.append(item);return number;
    }
    const cash=metric('Caixa disponível hoje','—','InfinitePay + Mercado Pago + dinheiro');
    cash.dataset.cashTotal='';
    const coverage=[estimated ? estimated+' automáticos com despesas estimadas' : '', missing ? missing+' sem dados' : ''].filter(Boolean);
    metric('P&L acumulado',money(included?total:NaN),coverage.join(' · '));
    metric('Resultado do mês',money(current?current.gross-cost:NaN),last?'Nex até '+last.split('-').reverse().join('/')+' · margem '+(current?.sales?(100*current.gross/current.sales).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—'):'Sem importação');

    const headroom=metric('Caixa após boletos','—','Vencidos e próximos 10 dias neste navegador'); headroom.dataset.cashNet='';
    let projected=total;
    const future=[];
    if(last && Number.isFinite(current?.gross) && Number.isFinite(total)&&Number.isFinite(rhythm)&&margin>0){
      for(let d=addCalendarDays(last,1);d<=addCalendarDays(today,90);d=addCalendarDays(d,1)){
        if(d.endsWith('-01')) projected-=cost;
        projected+=rhythm*weights[new Date(d).getUTCDay()]*margin;
        if([30,60,90].some(n=>d===addCalendarDays(today,n)))future.push({date:d,value:projected});
      }
    }
    const outlook=node('div'); outlook.className='pnl-outlook';
    const projection=node('section'); projection.className='pnl-projection';
    projection.append(node('h4','Projeção do resultado acumulado'),outlook);
    for(const [index,horizon] of [30,60,90].entries()){
      metric(horizon+' dias',money(future[index]?.value),'',outlook);
    }
    projection.append(node('small',future.length?'Cenário a '+money(rhythm)+'/dia'+(missing?' · exclui meses sem dados':''):'Projeção indisponível para os dados atuais'));
    root.append(projection);
    const details=node('details');details.className='pnl-closing';details.append(node('summary','Revisar e confirmar fechamentos'));
    const head=table.createTHead().insertRow();for(const t of ['Mês','Resultado','Acumulado','Origem'])head.append(node('th',t));const historyView=node('div');historyView.className='pnl-closing-history';
    historyView.tabIndex=0;historyView.setAttribute('role','region');historyView.setAttribute('aria-label','Histórico dos fechamentos');
    historyView.append(table);details.append(historyView);
    const form=node('form'),select=node('select');select.setAttribute('aria-label','Mês do fechamento');
    for(const k of months.filter(k=>k<month).reverse())select.append(node('option',k));
    const periodLabel=node('label','Mês do fechamento');periodLabel.append(select);form.append(periodLabel);const fields={};
    for(const [key,title] of [['faturamento','Faturamento'],['cmv','Custo das mercadorias vendidas'],['despesas','Despesas do mês']]){
      const label=node('label',title+' (R$) '),input=node('input');input.required=true;input.inputMode='decimal';label.append(input);form.append(label);fields[key]=input;
    }
    function fill(){const c=closed.get(select.value),h=history.get(select.value);
      const values=c||{faturamento:h?.sales,cmv:h?h.sales-h.gross:null};
      for(const [key,input] of Object.entries(fields))input.value=Number.isFinite(values[key])?values[key].toFixed(2).replace('.',','):'';
    }
    select.onchange=fill;fill();
    const save=node('button','Confirmar fechamento'),status=node('p');save.className='btn-gold';save.disabled=!select.value;status.setAttribute('role','status');form.append(save,status);details.append(form);root.append(details);
    form.onsubmit=async event=>{event.preventDefault();save.disabled=true;
      try{const row={mes:select.value+'-01'};for(const [key,input] of Object.entries(fields)){row[key]=parseAmount(input.value);if(row[key]<0)throw Error('Informe valores positivos ou zero.');}
        const {error}=await client.from('financeiro_fechamentos').upsert(row);if(error)throw Error('Falha ao salvar o fechamento.');closed.set(select.value,row);render();
      }catch(e){status.textContent=e.message;}finally{save.disabled=false;}
    };
  }
  render();
}
