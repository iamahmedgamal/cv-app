from pathlib import Path
import tempfile,threading,os
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from server import make_handler
from policy import Ledger
BASE=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as d:
 db=Ledger(Path(d)/"ui.sqlite")
 token="synthetic-ui-admin-token-00000000"
 server=ThreadingHTTPServer(("127.0.0.1",0),make_handler(db,token));th=threading.Thread(target=server.serve_forever,daemon=True);th.start()
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get("CVLINEO_TEST_CHROMIUM") or None,args=["--no-sandbox"],headless=True)
   page=browser.new_page(viewport={"width":1230,"height":980},device_scale_factor=1)
   errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
   page.goto(f"http://127.0.0.1:{server.server_port}/")
   page.locator("#token").fill(token);page.locator("#login button").click()
   page.locator("#panel").wait_for(state="visible")
   assert page.locator("#revision").inner_text()=="1"
   assert page.locator("html").get_attribute("dir")=="rtl"
   page.screenshot(path=str(BASE/"dashboard-ar.png"),full_page=True)
   page.locator("#lang").click();assert page.locator("html").get_attribute("dir")=="ltr"
   assert "Credits & passes" in page.locator("h1").inner_text()
   page.screenshot(path=str(BASE/"dashboard-en.png"),full_page=True)
   for k in ["provider_enabled","rewards_enabled","sales_enabled","android"]:page.locator("#"+k).check()
   page.locator("#reason").fill("Synthetic UI test only")
   page.locator("#policy button[type=submit]").click()
   page.wait_for_function("document.getElementById('revision').textContent === '2'")
   page.locator("#seed").click();page.locator("#testbox").wait_for(state="visible")
   page.locator("#trial").click();page.wait_for_function("document.getElementById('testBalance').textContent === '1'")
   page.locator("#trial").click();page.wait_for_function("document.getElementById('message').textContent.includes('already claimed')")
   page.locator("#reward").click();page.wait_for_function("document.getElementById('testBalance').textContent === '2'")
   page.locator("#packBuy").click();page.wait_for_function("document.getElementById('testBalance').textContent === '12'")
   page.locator("#passBuy").click();page.wait_for_function("document.getElementById('testBalance').textContent === '47'")
   page.locator("#run").click();page.wait_for_function("document.getElementById('testBalance').textContent === '46'")
   page.locator("#target").fill("1");page.locator("#rollbackReason").fill("Synthetic rollback")
   page.locator("#rollback").click();page.wait_for_function("document.getElementById('revision').textContent === '3'")
   page.locator("#run").click();page.wait_for_function("document.getElementById('message').textContent.includes('AI unavailable')")
   assert page.locator("#testBalance").inner_text()=="46"
   page.set_viewport_size({"width":320,"height":800})
   page.locator("#lang").click()
   assert page.locator("html").get_attribute("dir")=="rtl"
   assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
   page.screenshot(path=str(BASE/"dashboard-320-ar.png"),full_page=True)
   page.locator("#lang").click()
   assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
   page.screenshot(path=str(BASE/"dashboard-320-en.png"),full_page=True)
   assert not errors,errors
   print("PASS Chromium desktop Arabic/English, 320px RTL/LTR no horizontal overflow, policy save version 2, seed, one-time trial, reward, 10-pack, 35-pass, debit, rollback revision 3, provider-off no debit, zero page errors")
   browser.close()
 finally:server.shutdown();server.server_close();th.join()
