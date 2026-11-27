import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Response } from "express";
import type { OAuthServerProvider, AuthorizationParams } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { OAuthClientInformationFull, OAuthTokens, OAuthTokenRevocationRequest } from "@modelcontextprotocol/sdk/shared/auth.js";
import { db, storageDurable } from "./store.js";
import { constantTimeBearer } from "./security.js";

const now = () => Math.floor(Date.now() / 1000);
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const opaque = () => randomBytes(32).toString("base64url");

const clientsStore: OAuthRegisteredClientsStore = {
  getClient(clientId) {
    const row = db.prepare("SELECT client_json FROM oauth_clients WHERE client_id=?").get(clientId) as {client_json:string}|undefined;
    return row ? JSON.parse(row.client_json) as OAuthClientInformationFull : undefined;
  },
  registerClient(client) {
    if(!storageDurable) throw new Error("DURABLE_STORAGE_REQUIRED");
    const full = {...client, client_id:randomUUID(), client_id_issued_at:now()} as OAuthClientInformationFull;
    db.prepare("INSERT INTO oauth_clients(client_id,client_json) VALUES(?,?)").run(full.client_id,JSON.stringify(full));
    return full;
  }
};

const provider: OAuthServerProvider = {
  clientsStore,
  async authorize(client:OAuthClientInformationFull, params:AuthorizationParams, res:Response) {
    if(!storageDurable || !process.env.HUB_ADMIN_TOKEN) { res.status(503).send("OAuth is unavailable until secure credentials and durable storage are configured."); return; }
    const expectedResource=new URL((process.env.HUB_PUBLIC_URL||"https://unified-ai-integration-hub.onrender.com").replace(/\/$/,"")+"/mcp").href;
    if(params.resource && params.resource.href!==expectedResource) { res.status(400).send("Invalid resource indicator."); return; }
    if((params.scopes??[]).some(scope=>scope!=="mcp:read")) { res.status(400).send("Unsupported scope requested."); return; }
    const grantedScopes=["mcp:read"];
    const flow=randomUUID();
    db.prepare("INSERT INTO oauth_flows(id,client_id,redirect_uri,code_challenge,state,scopes_json,resource,expires_at) VALUES(?,?,?,?,?,?,?,?)")
      .run(flow,client.client_id,params.redirectUri,params.codeChallenge,params.state??null,JSON.stringify(grantedScopes),expectedResource,now()+600);
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    res.status(200).type("html").send("<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Authorize UNIFIED Hub</title><style>body{font:16px system-ui;max-width:560px;margin:12vh auto;padding:24px;background:#101827;color:#f4f6fb}form{display:grid;gap:14px}input{padding:12px;border-radius:8px;border:1px solid #65728a}button{padding:12px;border:0;border-radius:8px;background:#4d83ef;color:white;font-weight:700}small{color:#b9c4d6}</style></head><body><h1>Authorize UNIFIED AI Integration Hub</h1><p>Enter the hub owner credential to approve this ChatGPT connection. This grants the MCP client access only to the tools and provider accounts you separately connect.</p><form method='post' action='/oauth/consent'><input type='hidden' name='flow' value='"+flow+"'><label>Hub owner credential<input name='ownerToken' type='password' autocomplete='current-password' required></label><button type='submit'>Approve connection</button></form><small>Credentials are checked server-side and are never sent to the MCP client.</small></body></html>");
  },
  async challengeForAuthorizationCode(client, code) {
    const row=db.prepare("SELECT code_challenge,client_id,expires_at FROM oauth_codes WHERE code=?").get(code) as {code_challenge:string;client_id:string;expires_at:number}|undefined;
    if(!row||row.client_id!==client.client_id||row.expires_at<now()) throw new Error("INVALID_AUTHORIZATION_CODE");
    return row.code_challenge;
  },
  async exchangeAuthorizationCode(client, code, _codeVerifier, redirectUri, resource):Promise<OAuthTokens> {
    const row=db.prepare("SELECT * FROM oauth_codes WHERE code=?").get(code) as any;
    if(!row||row.client_id!==client.client_id||row.expires_at<now()||(redirectUri&&row.redirect_uri!==redirectUri)||(resource&&row.resource&&resource.href!==row.resource)) throw new Error("INVALID_AUTHORIZATION_CODE");
    db.prepare("DELETE FROM oauth_codes WHERE code=?").run(code);
    const accessToken=opaque();
    const refreshToken=opaque();
    const scopes=JSON.parse(row.scopes_json) as string[];
    db.prepare("INSERT INTO oauth_tokens(token_hash,client_id,scopes_json,resource,expires_at) VALUES(?,?,?,?,?)")
      .run(hash(accessToken),client.client_id,JSON.stringify(scopes),row.resource,now()+3600);
    db.prepare("INSERT INTO oauth_refresh_tokens(token_hash,client_id,scopes_json,resource,expires_at) VALUES(?,?,?,?,?)")
      .run(hash(refreshToken),client.client_id,JSON.stringify(scopes),row.resource,now()+30*24*3600);
    return {access_token:accessToken,refresh_token:refreshToken,token_type:"Bearer",expires_in:3600,scope:scopes.join(" ")};
  },
  async exchangeRefreshToken(client, refreshToken, requestedScopes, resource):Promise<OAuthTokens> {
    const row=db.prepare("SELECT * FROM oauth_refresh_tokens WHERE token_hash=? AND revoked_at IS NULL").get(hash(refreshToken)) as any;
    if(!row||row.client_id!==client.client_id||row.expires_at<now()||(resource&&row.resource&&resource.href!==row.resource)) throw new Error("INVALID_REFRESH_TOKEN");
    const storedScopes=JSON.parse(row.scopes_json) as string[];
    const scopes=requestedScopes?.length?requestedScopes:storedScopes;
    if(scopes.some(scope=>!storedScopes.includes(scope))) throw new Error("INVALID_REFRESH_SCOPE");
    db.prepare("UPDATE oauth_refresh_tokens SET revoked_at=? WHERE token_hash=?").run(now(),hash(refreshToken));
    const nextAccess=opaque();
    const nextRefresh=opaque();
    db.prepare("INSERT INTO oauth_tokens(token_hash,client_id,scopes_json,resource,expires_at) VALUES(?,?,?,?,?)")
      .run(hash(nextAccess),client.client_id,JSON.stringify(scopes),row.resource,now()+3600);
    db.prepare("INSERT INTO oauth_refresh_tokens(token_hash,client_id,scopes_json,resource,expires_at) VALUES(?,?,?,?,?)")
      .run(hash(nextRefresh),client.client_id,JSON.stringify(scopes),row.resource,now()+30*24*3600);
    return {access_token:nextAccess,refresh_token:nextRefresh,token_type:"Bearer",expires_in:3600,scope:scopes.join(" ")};
  },
  async verifyAccessToken(token):Promise<AuthInfo> {
    const row=db.prepare("SELECT * FROM oauth_tokens WHERE token_hash=? AND revoked_at IS NULL").get(hash(token)) as any;
    if(!row||row.expires_at<now()) throw new Error("INVALID_ACCESS_TOKEN");
    return {token,clientId:row.client_id,scopes:JSON.parse(row.scopes_json),expiresAt:row.expires_at,resource:row.resource?new URL(row.resource):undefined};
  },
  async revokeToken(_client, request:OAuthTokenRevocationRequest) {
    db.prepare("UPDATE oauth_tokens SET revoked_at=? WHERE token_hash=?").run(now(),hash(request.token));
    db.prepare("UPDATE oauth_refresh_tokens SET revoked_at=? WHERE token_hash=?").run(now(),hash(request.token));
  }
};

export function authorizeConsent(flowId:string, ownerToken:string) {
  if(!process.env.HUB_ADMIN_TOKEN || !constantTimeBearer("Bearer "+ownerToken,process.env.HUB_ADMIN_TOKEN)) return {ok:false as const};
  const flow=db.prepare("SELECT * FROM oauth_flows WHERE id=? AND expires_at>=?").get(flowId,now()) as any;
  if(!flow) return {ok:false as const};
  db.prepare("DELETE FROM oauth_flows WHERE id=?").run(flowId);
  const code=opaque();
  db.prepare("INSERT INTO oauth_codes(code,client_id,redirect_uri,code_challenge,scopes_json,resource,expires_at) VALUES(?,?,?,?,?,?,?)")
    .run(code,flow.client_id,flow.redirect_uri,flow.code_challenge,flow.scopes_json,flow.resource,now()+120);
  const target=new URL(flow.redirect_uri);
  target.searchParams.set("code",code);
  if(flow.state) target.searchParams.set("state",flow.state);
  return {ok:true as const,redirect:target.href};
}

export { provider as oauthProvider };
