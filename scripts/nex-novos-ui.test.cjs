const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4500);
    page.on('dialog',d=>d.accept());
    const html=fs.readFileSync('admin/index.html','utf8');
    await page.setContent(html.match(/<style>[\s\S]*?<\/style>/)[0]+'<main class="pg nn-page"></main>');
    await page.addStyleTag({path:'admin/nex-novos.css'});
    await page.addScriptTag({content:fs.readFileSync('admin/nex-novos.js','utf8').replace('export async function mount','async function mount')});
    await page.evaluate(async ()=>{
      const excluded=new Set();
      let rows=Array.from({length:586},(_,i)=>({name:i===0?'Água Mineral':i<26?'Produto '+i:'Combo '+i,code:String(i),stock:i%2?0:3,price:20,combo:i>=26}));
      const sb={from(table){
        return {
          select(){return this;},
          order(){return table==='categories'?{data:[{id:'c',name:'Bebidas'}]}:this;},
          range(){return {data:[...excluded].map(code=>({code}))};},
          upsert(items){items.forEach(x=>excluded.add(x.code));return {};},
          delete(){return {eq:(_,code)=>{excluded.delete(code);return {};}};}
        };
      }};
      const call=async ({action,items})=>{
        if(action==='list-unmatched') return {candidatos:rows};
        window.imported=items;
        rows=rows.filter(p=>!items.some(d=>d.code===p.code));
        return {importados:items.length};
      };
      await mount(document.querySelector('main'),{sb,call,brl:n=>'R$ '+n,esc:String});
    });
    const count=()=>page.locator('.nn-row').count();
    assert.equal(await count(),26);
    await page.fill('#nnFind','agua');
    assert.equal(await count(),1);
    await page.check('[data-pick]');
    await page.uncheck('[data-publish]');
    await page.click('[data-tab=combos]');
    assert.equal(await count(),30);
    await page.click('.nn-pages button:last-child');
    await page.click('#nnRefresh');
    await page.click('[data-tab=selected]');
    assert.equal(await count(),1);
    assert(await page.isDisabled('#nnImport'));
    for(const width of [1280,768,390,320]){
      await page.setViewportSize({width,height:800});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.selectOption('#nnCategory','c');
    await page.click('#nnApply');
    await page.click('#nnImport');
    assert.deepEqual(await page.evaluate(()=>window.imported),[{code:'0',category_id:'c',publish:false}]);
    await page.check('#nnAll');
    await page.click('#nnHide');
    await page.click('#nnRefresh');
    await page.click('[data-tab=hidden]');
    assert.equal(await count(),25);
    await page.locator('.nn-ignore').first().click();
    await page.click('[data-tab=items]');
    assert.equal(await count(),1);
    console.log('Importação, seleção, paginação, ignorar e restaurar OK');
  } finally {await browser.close();}
})();
