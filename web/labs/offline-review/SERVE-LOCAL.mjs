import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const site=fileURLToPath(new URL('site/',import.meta.url)),port=4179,host='127.0.0.1';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.json':'application/json','.wasm':'application/wasm','.ttf':'font/ttf','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.gz':'application/octet-stream','.typ':'text/plain; charset=utf-8'};
const headers={'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",'Permissions-Policy':'camera=(), microphone=(), geolocation=()','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'};
const server=http.createServer(async(req,res)=>{try{
 if(req.headers.host!==host+':'+port||!['GET','HEAD'].includes(req.method)){res.writeHead(403,headers).end();return}
 const u=new URL(req.url,'http://'+host+':'+port),rel=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname).replace(/^\/+/,''),file=path.resolve(site,rel);
 if(!file.startsWith(site)||file===site){res.writeHead(403,headers).end();return}
 const body=await fs.readFile(file);res.writeHead(200,{...headers,'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(req.method==='HEAD'?undefined:body);
 }catch{res.writeHead(404,headers).end()}});
server.on('error',e=>{console.error('Port 4179 unavailable. Close any earlier local review window; no other service was changed.',e.code);process.exitCode=1});
server.listen(port,host,()=>{console.log('Private fictional demo: http://127.0.0.1:4179/app.html?lang=ar (Ctrl+C to stop)');if(process.platform==='win32'&&process.argv.includes('--open'))spawn('cmd.exe',['/d','/c','start','','http://127.0.0.1:4179/app.html?lang=ar'],{windowsHide:true,stdio:'ignore'}).unref();});
