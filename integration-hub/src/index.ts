import express from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { accounts, accountsForClient, accountToken, addAccount, audit, disconnectAccount, storageDurable, isStoreReady, initStore, query, type Provider } from "./store.js";
import { constantTimeBearer, createIpRateLimiter } from "./security.js";
import { mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { authorizeConsent, oauthProvider } from "./oauth.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy",1);
app.use(express.json({limit:"256kb"}));
app.use(express.urlencoded({extended:false,limit:"16kb"}));
app.use("/admin/accounts",createIpRateLimiter(20,60_000));
app.use(["/oauth/consent","/register","/authorize","/token","/revoke"],createIpRateLimiter(60,60_000));
app.use("/mcp",createIpRateLimiter(300,60_000));
const adminAuth: express.RequestHandler = (req,res,next) => {
  if (!process.env.HUB_ADMIN_TOKEN || !constantTimeBearer(req.header("authorization"), process.env.HUB_ADMIN_TOKEN)) return res.status(401).json({error:"UNAUTHORIZED"});
  next();
};
app.get("/admin",(_req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  res.type("html").send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UNIFIED Hub Admin</title><style>body{font:16px system-ui;max-width:760px;margin:6vh auto;padding:24px;background:#101827;color:#f4f6fb}input,select,button{font:inherit;padding:11px;border-radius:8px;border:1px solid #65728a;background:#172338;color:#f4f6fb}button{cursor:pointer;background:#356fe0;border:0;font-weight:650}form{display:grid;gap:12px;margin:18px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.account{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px;border:1px solid #35445d;border-radius:8px;margin:8px 0}.muted{color:#b8c5d9}#panel{display:none}@media(max-width:600px){.grid{grid-template-columns:1fr}.account{align-items:flex-start;flex-direction:column}}</style></head><body><h1>UNIFIED AI Integration Hub</h1><p class="muted">Owner console. Provider credentials are sent directly to this service over HTTPS and are never stored in this browser.</p><section id="login"><form id="loginForm"><label>Hub admin credential<input id="adminToken" type="password" autocomplete="current-password" required></label><button type="submit">Unlock owner console</button></form></section><section id="panel"><h2>Connected accounts</h2><div id="accounts"></div><h2>Add a provider account</h2><form id="accountForm"><div class="grid"><label>Provider<select id="provider"><option value="github">GitHub</option><option value="render">Render</option><option value="google_drive">Google Drive</option></select></label><label>Account label<input id="label" placeholder="e.g. Main GitHub" required></label></div><label>Provider account identifier (GitHub ID/login, Google ID/email; Render reference)<input id="externalAccountId" required></label><p class="muted">Render access is checked with the token, but this hub cannot independently confirm the Render account identity; the reference you enter is for your own account selection.</p><label>Access token<input id="providerToken" type="password" autocomplete="off" required></label><label>Scope labels (optional; informational only, not independently verified)<input id="scopes" placeholder="e.g. metadata:read (unverified)"></label><p class="muted">Only read operations are exposed by this hub. Use least-privilege credentials: GitHub fine-grained token with Metadata read-only for selected repositories; Render scoped API key with only Services read permission and no environment/secret-value access; Google Drive metadata.readonly plus openid, email and profile for account identification. Scope labels are metadata, not proof of provider-side permissions.</p><button type="submit">Verify and connect account</button></form><button id="logout" type="button">Lock console</button></section><p id="status" class="muted" role="status"></p><script>
let adminToken="";
function setStatus(message){document.getElementById("status").textContent=message;}
async function api(path,options){options=options||{};const headers=Object.assign({},options.headers||{},{Authorization:"Bearer "+adminToken});if(options.body)headers["Content-Type"]="application/json";return fetch(path,Object.assign({},options,{headers:headers}));}
async function loadAccounts(){const response=await api("/admin/accounts");if(!response.ok){setStatus("Could not load accounts. Check the credential and confirm database readiness.");return false;}const data=await response.json();const list=document.getElementById("accounts");list.replaceChildren();(data.accounts||[]).forEach(function(account){const row=document.createElement("div");row.className="account";const label=document.createElement("span");label.textContent=account.provider+" · "+account.label+" · "+account.external_account_id;const button=document.createElement("button");button.type="button";button.textContent="Disconnect";button.addEventListener("click",async function(){if(!window.confirm("Disconnect "+account.label+"?"))return;const result=await api("/admin/accounts/"+encodeURIComponent(account.id),{method:"DELETE"});setStatus(result.ok?"Account disconnected.":"Disconnect failed.");if(result.ok)await loadAccounts();});row.append(label,button);list.append(row);});return true;}
document.getElementById("loginForm").addEventListener("submit",async function(event){event.preventDefault();adminToken=document.getElementById("adminToken").value;const ok=await loadAccounts();if(ok){document.getElementById("login").style.display="none";document.getElementById("panel").style.display="block";document.getElementById("adminToken").value="";setStatus("Owner console unlocked.");}else{adminToken="";}});
document.getElementById("accountForm").addEventListener("submit",async function(event){event.preventDefault();const payload={provider:document.getElementById("provider").value,label:document.getElementById("label").value,externalAccountId:document.getElementById("externalAccountId").value,token:document.getElementById("providerToken").value,scopes:document.getElementById("scopes").value.split(",").map(function(x){return x.trim();}).filter(Boolean)};const response=await api("/admin/accounts",{method:"POST",body:JSON.stringify(payload)});document.getElementById("providerToken").value="";if(response.ok){document.getElementById("accountForm").reset();setStatus("Provider token accepted and account connected. GitHub/Google identity is checked; Render identity is not independently confirmed.");await loadAccounts();}else{const result=await response.json().catch(function(){return {};});setStatus("Connection blocked: "+(result.error||"REQUEST_FAILED"));}});
document.getElementById("logout").addEventListener("click",function(){adminToken="";document.getElementById("panel").style.display="none";document.getElementById("login").style.display="block";setStatus("Console locked.");});
</script></body></html>`);
});
app.get("/healthz",async(_req,res)=>{
  let databaseOk=false;
  if(isStoreReady()) { try { await query("SELECT 1"); databaseOk=true; } catch { databaseOk=false; } }
  res.json({ok:true,service:"unified-ai-integration-hub",version:"0.2.0",credentialsConfigured:Boolean(process.env.HUB_ADMIN_TOKEN&&process.env.HUB_ENCRYPTION_KEY),durableStorage:storageDurable,databaseReady:databaseOk,accountConnectionsReady:Boolean(process.env.HUB_ADMIN_TOKEN&&process.env.HUB_ENCRYPTION_KEY&&storageDurable&&databaseOk)});
});
app.get("/admin/accounts",adminAuth,async(_req,res)=>{if(!isStoreReady())return res.status(503).json({error:"DATABASE_NOT_READY"});res.json({accounts:await accounts()});});
app.post("/admin/accounts",adminAuth,async(req,res)=>{
  const {provider,label,externalAccountId,token,scopes=[]} = req.body ?? {};
  if (![ "github","render","google_drive" ].includes(provider) || typeof label!=="string" || !label.trim() || typeof externalAccountId!=="string" || !externalAccountId.trim() || typeof token!=="string" || token.length<12 || !Array.isArray(scopes) || !scopes.every((v:unknown)=>typeof v==="string")) return res.status(400).json({error:"INVALID_ACCOUNT_INPUT"});
  if (!storageDurable || !isStoreReady()) return res.status(503).json({error:"DURABLE_STORAGE_REQUIRED",message:"Account connections are disabled until persistent storage is configured."});
  if (!process.env.HUB_ENCRYPTION_KEY) return res.status(503).json({error:"ENCRYPTION_NOT_CONFIGURED"});
  try {
    let verifiedId="";
    if(provider==="github"){
      const check=await fetch("https://api.github.com/user",{headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
      if(!check.ok) return res.status(422).json({error:"PROVIDER_TOKEN_REJECTED"});
      const profile:any=await check.json(); verifiedId=String(profile.id);
      if(externalAccountId!==verifiedId && externalAccountId!==String(profile.login)) return res.status(422).json({error:"ACCOUNT_ID_MISMATCH"});
    } else if(provider==="google_drive"){
      const check=await fetch("https://www.googleapis.com/oauth2/v2/userinfo",{headers:{Authorization:"Bearer "+token}});
      if(!check.ok) return res.status(422).json({error:"PROVIDER_TOKEN_REJECTED"});
      const profile:any=await check.json(); verifiedId=String(profile.id);
      if(externalAccountId!==verifiedId && externalAccountId!==String(profile.email)) return res.status(422).json({error:"ACCOUNT_ID_MISMATCH"});
    } else {
      const check=await fetch("https://api.render.com/v1/services?limit=1",{headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
      if(!check.ok) return res.status(422).json({error:"PROVIDER_TOKEN_REJECTED"});
      verifiedId=externalAccountId;
    }
    const id=randomUUID();
    await addAccount({id,provider:provider as Provider,label:label.trim(),externalAccountId:verifiedId||externalAccountId,token,scopes:scopes.map(String)});
    await audit(id,"admin","account.connect","success",{provider,label:label.trim()});
    res.status(201).json({id,provider,label:label.trim(),externalAccountId:verifiedId||externalAccountId});
  } catch {
    res.status(502).json({error:"PROVIDER_VERIFICATION_FAILED"});
  }
});
app.delete("/admin/accounts/:id",adminAuth,async(req,res)=>{
  if(!isStoreReady()) return res.status(503).json({error:"DATABASE_NOT_READY"});
  const accountId=String(req.params.id);
  const ok=await disconnectAccount(accountId);
  if(ok) await audit(accountId,"admin","account.disconnect","success");
  res.status(ok?200:404).json({disconnected:ok});
});
async function requireMcpAuth(req:express.Request,res:express.Response):Promise<AuthInfo|null> {
  if(!isStoreReady()) { res.status(503).json({error:"DATABASE_NOT_READY"}); return null; }
  const header=req.header("authorization")??"";
  if(!header.startsWith("Bearer ")) { res.status(401).json({error:"UNAUTHORIZED"}); return null; }
  try {
    const info=await oauthProvider.verifyAccessToken(header.slice(7));
    if(!info.scopes.includes("mcp:read")) { res.status(403).json({error:"INSUFFICIENT_SCOPE"}); return null; }
    const expectedResource=new URL((process.env.HUB_PUBLIC_URL||"https://unified-ai-integration-hub.onrender.com").replace(/\/$/,"")+"/mcp").href;
    if(info.resource && info.resource.href!==expectedResource) { res.status(401).json({error:"INVALID_RESOURCE"}); return null; }
    return info;
  } catch {
    res.status(401).json({error:"UNAUTHORIZED"}); return null;
  }
}
function createServer(clientId:string) {
  const server=new McpServer({name:"unified-ai-integration-hub",version:"0.1.0"});
  server.tool("hub_list_accounts","List connected provider accounts without exposing credentials.",{},async()=>{
    const list=await accountsForClient(clientId); await audit(null,"mcp","accounts.list","success",{clientId});
    return {content:[{type:"text",text:JSON.stringify(list)}]};
  });
  server.tool("github_list_repositories","List repositories for one explicitly selected GitHub account.",{accountId:z.string()},async({accountId})=>{
    const account=await accountToken(accountId,clientId); if(account.provider!=="github") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
    const response=await fetch("https://api.github.com/user/repos?per_page=100&sort=updated",{headers:{Authorization:`Bearer ${account.token}`,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
    const body=await response.json(); await audit(accountId,"mcp","github.repositories.list",response.ok?"success":"error");
    if(!response.ok) throw new Error("GITHUB_API_ERROR");
    return {content:[{type:"text",text:JSON.stringify(body)}]};
  });
  server.tool("render_list_services","List services in one explicitly selected Render account.",{accountId:z.string()},async({accountId})=>{
    const account=await accountToken(accountId,clientId); if(account.provider!=="render") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
    const response=await fetch("https://api.render.com/v1/services?limit=100",{headers:{Authorization:`Bearer ${account.token}`,"Accept":"application/json"}});
    const body=await response.json(); await audit(accountId,"mcp","render.services.list",response.ok?"success":"error");
    if(!response.ok) throw new Error("RENDER_API_ERROR");
    return {content:[{type:"text",text:JSON.stringify(body)}]};
  });
  server.tool("google_drive_search","Search files in one explicitly selected Google Drive account.",{accountId:z.string(),query:z.string().default("trashed = false")},async({accountId,query})=>{
    const account=await accountToken(accountId,clientId); if(account.provider!=="google_drive") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
    const url=new URL("https://www.googleapis.com/drive/v3/files"); url.searchParams.set("q",query); url.searchParams.set("pageSize","100"); url.searchParams.set("fields","files(id,name,mimeType,modifiedTime,webViewLink)");
    const response=await fetch(url,{headers:{Authorization:`Bearer ${account.token}`}});
    const body=await response.json(); await audit(accountId,"mcp","google_drive.search",response.ok?"success":"error");
    if(!response.ok) throw new Error("GOOGLE_DRIVE_API_ERROR");
    return {content:[{type:"text",text:JSON.stringify(body)}]};
  });
  return server;
}
app.post("/oauth/consent",async(req,res)=>{
  const flow=String(req.body?.flow??"");
  const ownerToken=String(req.body?.ownerToken??"");
  const rawAccountIds=req.body?.accountIds;
  const accountIds=rawAccountIds===undefined?[]:(Array.isArray(rawAccountIds)?rawAccountIds:[rawAccountIds]);
  const result=await authorizeConsent(flow,ownerToken,accountIds);
  if(!result.ok) return res.status(401).type("text").send("Authorization failed. Check the owner credential or restart the authorization flow.");
  res.redirect(302,result.redirect);
});
const publicBase=process.env.HUB_PUBLIC_URL||"https://unified-ai-integration-hub.onrender.com";
app.use(mcpAuthRouter({provider:oauthProvider,issuerUrl:new URL(publicBase),resourceServerUrl:new URL(publicBase+"/mcp"),scopesSupported:["mcp:read"],resourceName:"UNIFIED AI Integration Hub"}));
app.all("/mcp",async(req,res)=>{
  const auth=await requireMcpAuth(req,res);
  if(!auth) return;
  const server=createServer(auth.clientId);
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
  res.on("close",()=>{void transport.close();void server.close();});
  try { await server.connect(transport); await transport.handleRequest(req,res,req.body); }
  catch { if(!res.headersSent) res.status(500).json({error:"MCP_REQUEST_FAILED"}); }
});
const port=Number(process.env.PORT||10000);
if(storageDurable) {
  try { await initStore(); console.log("Durable PostgreSQL store initialized"); }
  catch(error) { console.error("Database initialization failed; account and OAuth operations remain disabled.",error); }
}
app.listen(port,"0.0.0.0",()=>console.log(`Unified AI Integration Hub listening on ${port}`));