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
    root.replaceChildren(node('h3','Evolução do resultado'));
    const points=[],table=node('table');let total=0,pending=0;
    for(const k of months){
      const c=closed.get(k), h=history.get(k);
      const result=c?c.faturamento-c.cmv-c.despesas:h?h.gross-cost:NaN;
      if(!c) pending++;
      total+=result;
      points.push({date:k,value:total});
      const tr=node('tr'); for(const v of [k,money(result),money(total),c?'Fechado':h?'Estimado com despesas atuais':'Sem dados'])tr.append(node('td',v)); table.append(tr);
    }
    const summary=node('p'); summary.append(node('strong','P&L acumulado '+money(total)),document.createTextNode(' · '+pending+' período(s) sem fechamento'));root.append(summary);
    root.append(node('p','Resultado do mês até a última importação: '+money(current?current.gross-cost:NaN)+' · Margem bruta: '+(current?.sales?(100*current.gross/current.sales).toFixed(1)+'%':'—')));
    let projected=total;
    const future=[];
    if(last && Number.isFinite(total)&&Number.isFinite(rhythm)&&margin>0){
      for(let d=addCalendarDays(last,1);d<=addCalendarDays(today,90);d=addCalendarDays(d,1)){
        if(d.endsWith('-01')) projected-=cost;
        projected+=rhythm*weights[new Date(d).getUTCDay()]*margin;
        if([30,60,90].some(n=>d===addCalendarDays(today,n)))future.push({date:d,value:projected});
      }
    }
    root.append(node('p',future.length?'P&L acumulado projetado · '+future.map((p,i)=>(i+1)*30+' dias: '+money(p.value)).join(' · '):'Projeção indisponível até completar os dados.'));
    if(future.length)root.append(node('small','Cenário de '+money(rhythm)+'/dia, com margem e despesas mensais atuais. O mês em curso já inclui as despesas do mês inteiro.'));
    const series=[...points,...future], finite=series.filter(p=>Number.isFinite(p.value));
    if(finite.length){
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 700 110');svg.style.cssText='width:100%;max-height:150px';svg.setAttribute('role','img');svg.setAttribute('aria-label','P&L acumulado por período. Trecho tracejado projetado. Valores na tabela.');
      const low=Math.min(0,...finite.map(p=>p.value)),high=Math.max(1,...finite.map(p=>p.value));
      const coords=(p,i)=>[8+684*i/Math.max(1,series.length-1),100-90*(p.value-low)/(high-low)];
      finite.forEach((p,i)=>{const [x,y]=coords(p,i),dot=document.createElementNS(svg.namespaceURI,'circle');dot.setAttribute('cx',x);dot.setAttribute('cy',y);dot.setAttribute('r','3');dot.setAttribute('fill','#906a23');svg.append(dot);
        if(!i)return;const [a,b]=coords(finite[i-1],i-1),line=document.createElementNS(svg.namespaceURI,'line');Object.entries({x1:a,y1:b,x2:x,y2:y,stroke:'#906a23','stroke-width':2}).forEach(([k,v])=>line.setAttribute(k,v));if(i>=points.length)line.setAttribute('stroke-dasharray','5 4');svg.append(line);});root.append(svg);
    }
    const details=node('details');details.append(node('summary','Consultar valores e fechar um mês'));
    const head=table.createTHead().insertRow();for(const t of ['Mês','Resultado','Acumulado','Origem'])head.append(node('th',t));details.append(table);
    const form=node('form'),select=node('select');select.setAttribute('aria-label','Mês do fechamento');
    for(const k of months.filter(k=>k<month).reverse())select.append(node('option',k));
    form.append(select);const fields={};
    for(const [key,title] of [['faturamento','Faturamento'],['cmv','Custo das mercadorias vendidas'],['despesas','Despesas do mês']]){
      const label=node('label',title+' (R$) '),input=node('input');input.required=true;input.inputMode='decimal';label.append(input);form.append(label);fields[key]=input;
    }
    function fill(){const c=closed.get(select.value),h=history.get(select.value);
      const values=c||{faturamento:h?.sales,cmv:h?h.sales-h.gross:null};
      for(const [key,input] of Object.entries(fields))input.value=Number.isFinite(values[key])?values[key].toFixed(2).replace('.',','):'';
    }
    select.onchange=fill;fill();
    const save=node('button','Confirmar fechamento'),status=node('p');save.disabled=!select.value;status.setAttribute('role','status');form.append(save,status);details.append(form);root.append(details);
    form.onsubmit=async event=>{event.preventDefault();save.disabled=true;
      try{const row={mes:select.value+'-01'};for(const [key,input] of Object.entries(fields)){row[key]=parseAmount(input.value);if(row[key]<0)throw Error('Informe valores positivos ou zero.');}
        const {error}=await client.from('financeiro_fechamentos').upsert(row);if(error)throw Error('Falha ao salvar o fechamento.');closed.set(select.value,row);render();
      }catch(e){status.textContent=e.message;}finally{save.disabled=false;}
    };
  }
  render();
}
