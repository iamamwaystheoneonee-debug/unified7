import express from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { accounts, accountToken, addAccount, audit, disconnectAccount, type Provider } from "./store.js";
import { constantTimeBearer, encryptionKey } from "./security.js";

const required = ["HUB_ADMIN_TOKEN","HUB_ENCRYPTION_KEY"];
for (const key of required) if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
encryptionKey();
const app = express();
app.disable("x-powered-by");
app.use(express.json({limit:"256kb"}));
const adminAuth: express.RequestHandler = (req,res,next) => {
  if (!constantTimeBearer(req.header("authorization"), process.env.HUB_ADMIN_TOKEN!)) return res.status(401).json({error:"UNAUTHORIZED"});
  next();
};
app.get("/healthz",(_req,res)=>res.json({ok:true,service:"unified-ai-integration-hub",version:"0.1.0"}));
app.get("/admin/accounts",adminAuth,(_req,res)=>res.json({accounts:accounts()}));
app.post("/admin/accounts",adminAuth,(req,res)=>{
  const {provider,label,externalAccountId,token,scopes=[]} = req.body ?? {};
  if (!["github","render","google_drive"].includes(provider) || !label || !externalAccountId || !token) return res.status(400).json({error:"INVALID_ACCOUNT_INPUT"});
  const id=randomUUID();
  addAccount({id,provider:provider as Provider,label:String(label),externalAccountId:String(externalAccountId),token:String(token),scopes:Array.isArray(scopes)?scopes.map(String):[]});
  audit(id,"admin","account.connect","success",{provider,label});
  res.status(201).json({id,provider,label,externalAccountId});
});
app.delete("/admin/accounts/:id",adminAuth,(req,res)=>{
  const ok=disconnectAccount(req.params.id);
  if(ok) audit(req.params.id,"admin","account.disconnect","success");
  res.status(ok?200:404).json({disconnected:ok});
});
function requireMcpAuth(req:express.Request,res:express.Response):boolean {
  if(constantTimeBearer(req.header("authorization"),process.env.HUB_ADMIN_TOKEN!)) return true;
  res.status(401).json({error:"UNAUTHORIZED"}); return false;
}
function createServer() {
  const server=new McpServer({name:"unified-ai-integration-hub",version:"0.1.0"});
  server.tool("hub_list_accounts","List connected provider accounts without exposing credentials.",{},async()=>{
    audit(null,"mcp","accounts.list","success");
    return {content:[{type:"text",text:JSON.stringify(accounts())}]};
  });
  server.tool("hub_disconnect_account","Disconnect one selected account.",{accountId:z.string()},async({accountId})=>{
    const ok=disconnectAccount(accountId); audit(accountId,"mcp","account.disconnect",ok?"success":"not_found");
    return {content:[{type:"text",text:JSON.stringify({disconnected:ok})}]};
  });
  server.tool("github_list_repositories","List repositories for one explicitly selected GitHub account.",{accountId:z.string()},async({accountId})=>{
    const account=accountToken(accountId); if(account.provider!=="github") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
    const response=await fetch("https://api.github.com/user/repos?per_page=100&sort=updated",{headers:{Authorization:`Bearer ${account.token}`,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
    const body=await response.json(); audit(accountId,"mcp","github.repositories.list",response.ok?"success":"error");
    if(!response.ok) throw new Error("GITHUB_API_ERROR");
    return {content:[{type:"text",text:JSON.stringify(body)}]};
  });
  server.tool("render_list_services","List services in one explicitly selected Render account.",{accountId:z.string()},async({accountId})=>{
    const account=accountToken(accountId); if(account.provider!=="render") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
    const response=await fetch("https://api.render.com/v1/services?limit=100",{headers:{Authorization:`Bearer ${account.token}`,"Accept":"application/json"}});
    const body=await response.json(); audit(accountId,"mcp","render.services.list",response.ok?"success":"error");
    if(!response.ok) throw new Error("RENDER_API_ERROR");
    return {content:[{type:"text",text:JSON.stringify(body)}]};
  });
  server.tool("google_drive_search","Search files in one explicitly selected Google Drive account.",{accountId:z.string(),query:z.string().default("trashed = false")},async({accountId,query})=>{
    const account=accountToken(accountId); if(account.provider!=="google_drive") throw new Error("ACCOUNT_PROVIDER_MISMATCH");
    const url=new URL("https://www.googleapis.com/drive/v3/files"); url.searchParams.set("q",query); url.searchParams.set("pageSize","100"); url.searchParams.set("fields","files(id,name,mimeType,modifiedTime,webViewLink)");
    const response=await fetch(url,{headers:{Authorization:`Bearer ${account.token}`}});
    const body=await response.json(); audit(accountId,"mcp","google_drive.search",response.ok?"success":"error");
    if(!response.ok) throw new Error("GOOGLE_DRIVE_API_ERROR");
    return {content:[{type:"text",text:JSON.stringify(body)}]};
  });
  return server;
}
app.post("/mcp",async(req,res)=>{
  if(!requireMcpAuth(req,res)) return;
  const server=createServer();
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
  res.on("close",()=>{void transport.close();void server.close();});
  try { await server.connect(transport); await transport.handleRequest(req,res,req.body); }
  catch { if(!res.headersSent) res.status(500).json({error:"MCP_REQUEST_FAILED"}); }
});
const port=Number(process.env.PORT||10000);
app.listen(port,"0.0.0.0",()=>console.log(`Unified AI Integration Hub listening on ${port}`));
