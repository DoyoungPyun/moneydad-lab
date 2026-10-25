"""Optional real Chrome checks using an already-installed Playwright (no downloads).
Run: python tests/browser_stability.py
Artifacts: .artifacts/v1.2.3/browser-results.json, screenshots and XLSX files.
"""
import json
from pathlib import Path
import re
import secrets
import sys
import tempfile
import threading
import zipfile
import xml.etree.ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from server import FeedbackServer
from playwright.sync_api import sync_playwright


def main():
    output=ROOT/'.artifacts'/'v1.2.3'
    output.mkdir(parents=True,exist_ok=True)
    sources={str(p.relative_to(ROOT)).replace('\\','/'):p.read_text(encoding='utf-8') for p in list((ROOT/'static').glob('*.js'))+list((ROOT/'tests').glob('*.js'))}
    sources['static/index.html']=(ROOT/'static/index.html').read_text(encoding='utf-8')
    report={'javascript':{},'browser':[],'layouts':[],'errors':[]}
    with tempfile.TemporaryDirectory() as temp:
        admin_password=secrets.token_urlsafe(24)
        server=FeedbackServer(('127.0.0.1',0),Path(temp)/'feedback.sqlite3',admin_password)
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        origin=f'http://127.0.0.1:{server.server_address[1]}'
        try:
            with sync_playwright() as p:
                chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
                browser=p.chromium.launch(headless=True,executable_path=str(chrome) if chrome.exists() else None)
                context=browser.new_context(viewport={'width':1920,'height':1080},accept_downloads=True,bypass_csp=True)
                page=context.new_page();page.on('pageerror',lambda error:report['errors'].append(str(error)))
                page.goto(origin,wait_until='networkidle')
                for file,function in [('allocation-tests.js','runAllocationTests'),('feedback-ui-tests.js','runFeedbackUITests'),('stability-tests.js','runStabilityTests')]:
                    names=page.evaluate('(arg)=>new Function("sources",arg.code+";return "+arg.function+"(sources);")(arg.sources)',{'code':sources['tests/'+file],'function':function,'sources':sources})
                    report['javascript'][file]={'count':len(names),'passed':names}
                def check(value,name):
                    if not value:raise AssertionError(name)
                    report['browser'].append(name)
                def tab(name):page.locator(f'[data-tab="{name}"]').click()
                def fill(id,value):page.locator('#'+id).fill(str(value))
                def reset(id,accept=True):
                    page.once('dialog',lambda d:d.accept() if accept else d.dismiss())
                    page.locator('#'+id).click()
                check(page.locator('#portfolioExample').is_visible(),'default portfolio explicitly marked as example')
                page.locator('#portfolioFields input').nth(1).fill('1234')
                check(not page.locator('#portfolioExample').is_visible(),'editing hides example label')
                page.locator('#portfolioFields input').nth(1).blur()
                check(page.locator('#portfolioFields input').nth(1).input_value()=='1,234','money input thousands separators')
                tab('dca');fill('dMonthly',123)
                reset('resetDca',False);check(page.locator('#dMonthly').input_value()=='123','cancel reset preserves values')
                reset('resetDca');check(page.locator('#dMonthly').input_value()=='100','DCA reset defaults')
                check(page.evaluate('JSON.parse(localStorage.getItem("moneydad-free-1-inputs")).portfolio[0].amount')=='1234','DCA reset preserves dashboard input')
                fill('dInitial','2,345');page.reload(wait_until='networkidle');tab('dca')
                check(page.locator('#dInitial').input_value()=='2,345','DCA formatted money reload preserved')
                reset('resetDca')
                fill('dRateA',0);fill('dRateB',0)
                check(page.locator('#dResultA').inner_text()=='13,000만원','actual DCA zero return')
                check(page.locator('#dSummaryTotalA').inner_text()=='0.0%','total return displayed')
                fill('dInitial','NaN')
                check(page.locator('#dResultA').inner_text()=='—' and bool(page.locator('#dSummaryPlan').inner_text()),'invalid money produces visible error')
                reset('resetDca')
                page.set_viewport_size({'width':390,'height':844})
                fill('dInitial','1,000,000,000,000');fill('dMonthly','0');fill('dYears','1');fill('dRateA','0');fill('dRateB','0')
                fits=page.evaluate('''()=>{const canvas=document.getElementById('dChart'),ctx=canvas.getContext('2d'),original=ctx.fillText,rect=canvas.getBoundingClientRect(),points=[];ctx.fillText=function(text,x,y){const width=this.measureText(text).width,align=this.textAlign;points.push({left:x-(align==='right'?width:align==='center'?width/2:0),right:x+(align==='left'?width:align==='center'?width/2:0)});return original.call(this,text,x,y)};dca();ctx.fillText=original;return points.every(p=>p.left>=-1&&p.right<=rect.width+1)}''')
                check(fits,'extreme valid mobile chart labels stay within canvas')
                reset('resetDca');page.set_viewport_size({'width':1920,'height':1080})
                tab('allocation')
                def add(ticker):page.locator('#etfSearchResults button').filter(has_text=re.compile('^'+ticker+'$')).click()
                add('VOO');page.locator('#etfRows input[type=number]').nth(0).fill('100');page.locator('#etfRows input[type=number]').nth(1).fill('5')
                page.locator('#etfTarget').select_option('B');add('SGOV');page.locator('#etfRowsB input[type=number]').nth(0).fill('100');page.locator('#etfRowsB input[type=number]').nth(1).fill('0')
                fill('aInitial','1,000');fill('aMonthly','100');fill('aYears','10')
                check(page.locator('#aResultAssetB').inner_text()=='13,000만원','A/B common input amounts in manwon')
                check(not page.locator('[data-export="allocation"]').is_disabled(),'valid comparison export enabled')
                with page.expect_download() as download_event:page.locator('[data-export="allocation"]').click()
                download=download_event.value;target=output/'allocation-v1.2.3.xlsx';download.save_as(target)
                with zipfile.ZipFile(target) as archive:
                    check(archive.testzip() is None,'XLSX ZIP CRC integrity')
                    for name in archive.namelist():
                        if name.endswith('.xml') or name.endswith('.rels'):ET.fromstring(archive.read(name))
                    root=ET.fromstring(archive.read('xl/workbook.xml'));ns={'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
                    check('v1.2.3' in archive.read('docProps/core.xml').decode('utf-8'),'XLSX core metadata version')
                    check(len(root.find('s:sheets',ns))==4,'XLSX has summary, annual results, A and B sheets')
                    sheet=ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
                    parsed=[]
                    for row in sheet.findall('.//s:row',ns):
                        values=[]
                        for cell in row:
                            text=cell.find('s:is/s:t',ns);number=cell.find('s:v',ns);values.append(text.text if text is not None else float(number.text) if number is not None else None)
                        parsed.append(values)
                    exported=next(r for r in parsed if r[0]=='종료 가정 자산 (만원)')
                    check(exported[2]==13000,'XLSX final asset matches screen in manwon')
                before=page.locator('#aResultAsset').inner_text();page.reload(wait_until='networkidle');tab('allocation')
                check(page.locator('#aResultAsset').inner_text()==before,'A/B input reload persistence')
                check(page.locator('#aInitial').input_value()=='1,000','A/B formatted money input remains visible after reload')
                reset('resetAllocation');check(page.locator('#etfRows .etf-row').count()==0 and page.locator('#etfRowsB .etf-row').count()==0,'allocation reset both portfolios')
                check(page.evaluate('JSON.parse(localStorage.getItem("moneydad-free-etf-allocation-1")).amountUnit')=='MANWON','reset persists explicit unit schema')
                check(page.evaluate('JSON.parse(localStorage.getItem("moneydad-free-1-inputs")).portfolio[0].amount')=='1234','allocation reset preserves other menu')
                tab('retirement');fill('rSpend',123);reset('resetRetirement');check(page.locator('#rSpend').input_value()=='300','retirement reset')
                for id,value in {'rAge':18,'rRetire':19,'rEnd':20,'rAsset':24,'rSave':0,'rSpend':24,'rReturn':0,'rInflation':0}.items():fill(id,value)
                check(page.locator('#rFail').inner_text()=='19.1세','shortfall month matches start-of-month model')
                check('19.0세' in page.locator('#rSummaryRows').inner_text(),'depletion distinct from shortfall')
                reset('resetRetirement')
                fill('rAsset','45,678');page.reload(wait_until='networkidle');tab('retirement')
                check(page.locator('#rAsset').input_value()=='45,678' and page.locator('#rFinal').inner_text()!='—','retirement formatted money reload preserved')
                reset('resetRetirement')
                for name in ['dashboard','dca','retirement']:
                    tab(name)
                    with page.expect_download() as event:page.locator(f'[data-export="{name}"]').click()
                    path=output/f'{name}-v1.2.3.xlsx';event.value.save_as(path)
                    with zipfile.ZipFile(path) as archive:
                        valid=archive.testzip() is None
                        for entry in archive.namelist():
                            if entry.endswith('.xml') or entry.endswith('.rels'):ET.fromstring(archive.read(entry))
                        check(valid,f'{name} actual XLSX integrity and OOXML parse')
                # Same browser receives older KRW settings. Conversion must happen once.
                page.evaluate('localStorage.setItem("moneydad-free-etf-allocation-1",JSON.stringify({items:[{ticker:"VOO",weight:"100",rate:"5"}],initial:"10000000",monthly:"100000",years:"10",useAverage:true}))')
                page.reload(wait_until='networkidle');tab('allocation')
                check(page.locator('#aInitial').input_value()=='1,000' and page.locator('#aMonthly').input_value()=='10','legacy KRW -> manwon migration')
                fill('aYears',9);page.reload(wait_until='networkidle');tab('allocation');check(page.locator('#aInitial').input_value()=='1,000','migration does not double divide')
                for width,height in [(1920,1080),(1366,768),(768,1024),(390,844)]:
                    page.set_viewport_size({'width':width,'height':height})
                    for name in ['dashboard','dca','allocation','retirement','feedback']:
                        tab(name);page.wait_for_timeout(150)
                        metrics=page.evaluate('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight})')
                        if metrics['scrollWidth']>width:raise AssertionError(f'horizontal overflow {width} {name}: {metrics}')
                        report['layouts'].append({'viewport':f'{width}x{height}','tab':name,**metrics})
                        if width in [1920,390]:page.screenshot(path=str(output/f'{width}-{name}.png'),full_page=True)
                page.goto(origin+'/contact.html');page.locator('a[href="index.html#feedback"]').click();page.wait_for_timeout(200)
                check(page.locator('#feedback').is_visible(),'contact link opens feedback tab')
                fill('feedbackNickname','검증별명');fill('feedbackTitle','임시 DB 검증 요청');fill('feedbackContent','실제 고객 데이터가 아닌 자동 테스트입니다.')
                page.locator('#feedbackConsent').check();page.locator('#feedbackSubmit').click();page.locator('.feedback-item').wait_for()
                check(page.locator('.feedback-item h3').inner_text()=='임시 DB 검증 요청','actual browser anonymous feedback registration')
                page.locator('.feedback-admin summary').click();fill('feedbackPassword',admin_password);page.locator('#feedbackLoginButton').click();page.locator('.feedback-reply-form').wait_for()
                page.locator('.feedback-reply-form textarea').fill('확인한 테스트 답변');page.locator('.feedback-reply-form button').click();page.locator('.feedback-reply').wait_for()
                check('확인한 테스트 답변' in page.locator('.feedback-reply').inner_text(),'actual browser operator reply')
                page.locator('#feedbackAdminLogout').click();page.locator('#feedbackAdminLogin').wait_for(state='visible')
                page.once('dialog',lambda dialog:dialog.accept());page.get_by_role('button',name='내 요청 삭제',exact=True).click();page.locator('.feedback-item').wait_for(state='detached')
                check(page.locator('.feedback-item').count()==0,'actual browser author deletion after operator logout')
                check(not report['errors'],'no uncaught browser JavaScript errors')
                browser.close()
        finally:
            server.shutdown();server.server_close();thread.join()
            (output/'browser-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'javascript':sum(v['count'] for v in report['javascript'].values()),'browser':len(report['browser']),'layouts':len(report['layouts']),'errors':report['errors']},ensure_ascii=False))


if __name__=='__main__':main()
