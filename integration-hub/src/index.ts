import express from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { accounts, accountToken, addAccount, audit, disconnectAccount, storageDurable, isStoreReady, initStore, query, type Provider } from "./store.js";
import { constantTimeBearer } from "./security.js";
import { mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { authorizeConsent, oauthProvider } from "./oauth.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({limit:"256kb"}));
app.use(express.urlencoded({extended:false,limit:"16kb"}));
const adminAuth: express.RequestHandler = (req,res,next) => {
  if (!process.env.HUB_ADMIN_TOKEN || !constantTimeBearer(req.header("authorization"), process.env.HUB_ADMIN_TOKEN)) return res.status(401).json({error:"UNAUTHORIZED"});
  next();
};
app.get("/healthz",async(_req,res)=>{
  let databaseOk=false;
  if(isStoreReady()) { try { await query("SELECT 1"); databaseOk=true; } catch { databaseOk=false; } }
  res.json({ok:true,service:"unified-ai-integration-hub",version:"0.2.0",credentialsConfigured:Boolean(process.env.HUB_ADMIN_TOKEN&&process.env.HUB_ENCRYPTION_KEY),durableStorage:storageDurable,databaseReady:databaseOk,accountConnectionsReady:Boolean(process.env.HUB_ADMIN_TOKEN&&process.env.HUB_ENCRYPTION_KEY&&storageDurable&&databaseOk)});
});
app.get("/admin/accounts",adminAuth,async(_req,res)=>res.json({accounts:await accounts()}));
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
  const accountId=String(req.params.id);
  const ok=await disconnectAccount(accountId);
  if(ok) await audit(accountId,"admin","account.disconnect","success");
  res.status(ok?200:404).json({disconnected:ok});
});
async function requireMcpAuth(req:express.Request,res:express.Response):Promise<boolean> {
  if(!isStoreReady()) { res.status(503).json({error:"DATABASE_NOT_READY"}); return false; }
  const header=req.header("authorization")??"";
  if(!header.startsWith("Bearer ")) { res.status(401).json({error:"UNAUTHORIZED"}); return false; }
  try {
    const info=await oauthProvider.verifyAccessToken(header.slice(7));
    if(!info.scopes.includes("mcp:read")) { res.status(403).json({error:"INSUFFICIENT_SCOPE"}); return false; }
    const expectedResource=new URL((process.env.HUB_PUBLIC_URL||"https://unified-ai-integration-hub.onrender.com").replace(/\/$/,"")+"/mcp").href;
    if(info.resource && info.resource.href!==expectedResource) { res.status(401).json({error:"INVALID_RESOURCE"}); return false; }
    return true;
  } catch {
    res.status(401).json({error:"UNAUTHORIZED"}); return false;
  }
}
function createServer() {
  const server=new McpServer({name:"unified-ai-integration-hub",version:"0.1.0"});
  server.tool("hub_list_accounts","List connected provider accounts without exposing credentials.",{},async()=>{
    const list=await accounts(); await audit(null,"mcp","accounts.list","success");
    return {content:[{type:"text",text:JSON.stringify(list)}]};
  });
  server.tool("github_list_repositories","List repositories for one explicitly selected GitHub account.",{accountId:z.string()},async({accountId})=>{
    const account=await accountToken(accountId); if(account.provider!=="github") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
    const response=await fetch("https://api.github.com/user/repos?per_page=100&sort=updated",{headers:{Authorization:`Bearer ${account.token}`,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
    const body=await response.json(); await audit(accountId,"mcp","github.repositories.list",response.ok?"success":"error");
    if(!response.ok) throw new Error("GITHUB_API_ERROR");
    return {content:[{type:"text",text:JSON.stringify(body)}]};
  });
  server.tool("render_list_services","List services in one explicitly selected Render account.",{accountId:z.string()},async({accountId})=>{
    const account=await accountToken(accountId); if(account.provider!=="render") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
    const response=await fetch("https://api.render.com/v1/services?limit=100",{headers:{Authorization:`Bearer ${account.token}`,"Accept":"application/json"}});
    const body=await response.json(); await audit(accountId,"mcp","render.services.list",response.ok?"success":"error");
    if(!response.ok) throw new Error("RENDER_API_ERROR");
    return {content:[{type:"text",text:JSON.stringify(body)}]};
  });
  server.tool("google_drive_search","Search files in one explicitly selected Google Drive account.",{accountId:z.string(),query:z.string().default("trashed = false")},async({accountId,query})=>{
    const account=await accountToken(accountId); if(account.provider!=="google_drive") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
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
  const result=await authorizeConsent(flow,ownerToken);
  if(!result.ok) return res.status(401).type("text").send("Authorization failed. Check the owner credential or restart the authorization flow.");
  res.redirect(302,result.redirect);
});
const publicBase=process.env.HUB_PUBLIC_URL||"https://unified-ai-integration-hub.onrender.com";
app.use(mcpAuthRouter({provider:oauthProvider,issuerUrl:new URL(publicBase),resourceServerUrl:new URL(publicBase+"/mcp"),scopesSupported:["mcp:read"],resourceName:"UNIFIED AI Integration Hub"}));
app.all("/mcp",async(req,res)=>{
  if(!(await requireMcpAuth(req,res))) return;
  const server=createServer();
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