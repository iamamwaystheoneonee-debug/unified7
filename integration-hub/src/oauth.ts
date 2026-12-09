import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Response } from "express";
import type { OAuthServerProvider, AuthorizationParams } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { OAuthClientInformationFull, OAuthTokens, OAuthTokenRevocationRequest } from "@modelcontextprotocol/sdk/shared/auth.js";
import { query, queryOne, transaction, storageDurable, isStoreReady, accounts } from "./store.js";
import { constantTimeBearer } from "./security.js";

const now = () => Math.floor(Date.now() / 1000);
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const opaque = () => randomBytes(32).toString("base64url");

const clientsStore: OAuthRegisteredClientsStore = {
  async getClient(clientId) {
    const row=await queryOne("SELECT client_json FROM oauth_clients WHERE client_id=$1",[clientId]);
    return row ? row.client_json as OAuthClientInformationFull : undefined;
  },
  async registerClient(client) {
    if(!storageDurable || !isStoreReady()) throw new Error("DURABLE_STORAGE_REQUIRED");
    const full = {...client, client_id:randomUUID(), client_id_issued_at:now()} as OAuthClientInformationFull;
    await query("INSERT INTO oauth_clients(client_id,client_json) VALUES($1,$2::jsonb)",[full.client_id,JSON.stringify(full)]);
    return full;
  }
};

const provider: OAuthServerProvider = {
  clientsStore,
  async authorize(client:OAuthClientInformationFull, params:AuthorizationParams, res:Response) {
    if(!storageDurable || !isStoreReady() || !process.env.HUB_ADMIN_TOKEN) { res.status(503).send("OAuth is unavailable until secure credentials and durable storage are configured."); return; }
    const expectedResource=new URL((process.env.HUB_PUBLIC_URL||"https://unified-ai-integration-hub.onrender.com").replace(/\/$/,"")+"/mcp").href;
    if(params.resource && params.resource.href!==expectedResource) { res.status(400).send("Invalid resource indicator."); return; }
    if((params.scopes??[]).some(scope=>scope!=="mcp:read")) { res.status(400).send("Unsupported scope requested."); return; }
    const grantedScopes=["mcp:read"];
    const flow=randomUUID();
    const connected=await accounts();
    const escapeHtml=(value:unknown)=>String(value??"").replace(/[&<>"']/g,(ch)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]!));
    const accountOptions=connected.map((account:any)=>"<label class='account'><input type='checkbox' name='accountIds' value='"+escapeHtml(account.id)+"'><span><strong>"+escapeHtml(account.provider)+" · "+escapeHtml(account.label)+"</strong><br><small>"+escapeHtml(account.external_account_id)+"</small></span></label>").join("");
    await query("INSERT INTO oauth_flows(id,client_id,redirect_uri,code_challenge,state,scopes_json,resource,expires_at) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8)",
      [flow,client.client_id,params.redirectUri,params.codeChallenge,params.state??null,JSON.stringify(grantedScopes),expectedResource,now()+600]);
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    res.status(200).type("html").send("<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Authorize UNIFIED Hub</title><style>body{font:16px system-ui;max-width:560px;margin:8vh auto;padding:24px;background:#101827;color:#f4f6fb}form{display:grid;gap:14px}input{padding:12px;border-radius:8px;border:1px solid #65728a}button{padding:12px;border:0;border-radius:8px;background:#4d83ef;color:white;font-weight:700}.account{display:flex;gap:12px;align-items:center;padding:10px;border:1px solid #35445d;border-radius:8px}small{color:#b9c4d6}</style></head><body><h1>Authorize UNIFIED AI Integration Hub</h1><p>Select only the provider accounts this ChatGPT connection may access. Unselected accounts remain inaccessible, including accounts connected later. You can authorize zero accounts now and reconnect later.</p><form method='post' action='/oauth/consent'><input type='hidden' name='flow' value='"+flow+"'><h2>Approved accounts</h2>"+(accountOptions||"<p>No provider accounts are connected yet.</p>")+"<label>Hub owner credential<input name='ownerToken' type='password' autocomplete='current-password' required></label><button type='submit'>Approve selected accounts</button></form><small>Credentials are checked server-side and are never sent to the MCP client.</small></body></html>");
  },
  async challengeForAuthorizationCode(client, code) {
    const row=await queryOne("SELECT code_challenge,client_id,expires_at FROM oauth_codes WHERE code=$1",[code]);
    if(!row||row.client_id!==client.client_id||Number(row.expires_at)<now()) throw new Error("INVALID_AUTHORIZATION_CODE");
    return String(row.code_challenge);
  },
  async exchangeAuthorizationCode(client, code, _codeVerifier, redirectUri, resource):Promise<OAuthTokens> {
    const accessToken=opaque();
    const refreshToken=opaque();
    const issuedAt=now();
    const scopes=await transaction(async(db)=>{
      // Validate and lock before consuming the one-time code. The delete and
      // both token inserts commit together, so a partial issuance is impossible.
      const result=await db.query(
        "SELECT * FROM oauth_codes WHERE code=$1 AND client_id=$2 AND expires_at >= $3 FOR UPDATE",
        [code,client.client_id,issuedAt]
      );
      const row=result.rows[0];
      if(!row||(redirectUri&&row.redirect_uri!==redirectUri)||(resource&&row.resource&&resource.href!==row.resource)) {
        throw new Error("INVALID_AUTHORIZATION_CODE");
      }
      const granted=row.scopes_json as string[];
      await db.query("DELETE FROM oauth_codes WHERE code=$1 AND client_id=$2",[code,client.client_id]);
      const familyId=randomUUID();
      await db.query("INSERT INTO oauth_tokens(token_hash,client_id,scopes_json,resource,family_id,expires_at) VALUES($1,$2,$3::jsonb,$4,$5,$6)",
        [hash(accessToken),client.client_id,JSON.stringify(granted),row.resource,familyId,issuedAt+3600]);
      await db.query("INSERT INTO oauth_refresh_tokens(token_hash,client_id,scopes_json,resource,family_id,expires_at) VALUES($1,$2,$3::jsonb,$4,$5,$6)",
        [hash(refreshToken),client.client_id,JSON.stringify(granted),row.resource,familyId,issuedAt+30*24*3600]);
      return granted;
    });
    return {access_token:accessToken,refresh_token:refreshToken,token_type:"Bearer",expires_in:3600,scope:scopes.join(" ")};
  },
  async exchangeRefreshToken(client, refreshToken, requestedScopes, resource):Promise<OAuthTokens> {
    const nextAccess=opaque();
    const nextRefresh=opaque();
    const issuedAt=now();
    const scopes=await transaction(async(db)=>{
      // Lock before consuming: concurrent refresh attempts serialize, and an
      // invalid resource/scope request rolls back without burning the token.
      const result=await db.query(
        "SELECT * FROM oauth_refresh_tokens WHERE token_hash=$1 AND client_id=$2 AND revoked_at IS NULL AND expires_at >= $3 FOR UPDATE",
        [hash(refreshToken),client.client_id,issuedAt]
      );
      const row=result.rows[0];
      if(!row||(resource&&row.resource&&resource.href!==row.resource)) throw new Error("INVALID_REFRESH_TOKEN");
      const storedScopes=row.scopes_json as string[];
      const granted=requestedScopes?.length?requestedScopes:storedScopes;
      if(granted.some(scope=>!storedScopes.includes(scope))) throw new Error("INVALID_REFRESH_SCOPE");
      const familyId=String(row.family_id??randomUUID());
      await db.query("UPDATE oauth_refresh_tokens SET revoked_at=$3 WHERE token_hash=$1 AND client_id=$2",[hash(refreshToken),client.client_id,issuedAt]);
      await db.query("INSERT INTO oauth_tokens(token_hash,client_id,scopes_json,resource,family_id,expires_at) VALUES($1,$2,$3::jsonb,$4,$5,$6)",
        [hash(nextAccess),client.client_id,JSON.stringify(granted),row.resource,familyId,issuedAt+3600]);
      await db.query("INSERT INTO oauth_refresh_tokens(token_hash,client_id,scopes_json,resource,family_id,expires_at) VALUES($1,$2,$3::jsonb,$4,$5,$6)",
        [hash(nextRefresh),client.client_id,JSON.stringify(granted),row.resource,familyId,issuedAt+30*24*3600]);
      return granted;
    });
    return {access_token:nextAccess,refresh_token:nextRefresh,token_type:"Bearer",expires_in:3600,scope:scopes.join(" ")};
  },
  async verifyAccessToken(token):Promise<AuthInfo> {
    const row=await queryOne("SELECT * FROM oauth_tokens WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at >= $2",[hash(token),now()]);
    if(!row) throw new Error("INVALID_ACCESS_TOKEN");
    return {token,clientId:String(row.client_id),scopes:row.scopes_json as string[],expiresAt:Number(row.expires_at),resource:row.resource?new URL(String(row.resource)):undefined};
  },
  async revokeToken(client, request:OAuthTokenRevocationRequest) {
    const tokenHash=hash(request.token);
    const revokedAt=now();
    await transaction(async(db)=>{
      // Lock and scope lookup to the authenticated client before revoking the
      // whole family. Both token tables are updated atomically.
      const access=await db.query("SELECT family_id FROM oauth_tokens WHERE token_hash=$1 AND client_id=$2 FOR UPDATE",[tokenHash,client.client_id]);
      const refresh=access.rows.length?{rows:[]} : await db.query("SELECT family_id FROM oauth_refresh_tokens WHERE token_hash=$1 AND client_id=$2 FOR UPDATE",[tokenHash,client.client_id]);
      const row=access.rows[0]??refresh.rows[0];
      if(!row) return;
      if(row.family_id) {
        await db.query("UPDATE oauth_tokens SET revoked_at=$1 WHERE family_id=$2 AND client_id=$3",[revokedAt,row.family_id,client.client_id]);
        await db.query("UPDATE oauth_refresh_tokens SET revoked_at=$1 WHERE family_id=$2 AND client_id=$3",[revokedAt,row.family_id,client.client_id]);
      } else {
        await db.query("UPDATE oauth_tokens SET revoked_at=$1 WHERE token_hash=$2 AND client_id=$3",[revokedAt,tokenHash,client.client_id]);
        await db.query("UPDATE oauth_refresh_tokens SET revoked_at=$1 WHERE token_hash=$2 AND client_id=$3",[revokedAt,tokenHash,client.client_id]);
      }
    });
  }
};

export { provider as oauthProvider };

export async function authorizeConsent(flowId:string, ownerToken:string, accountIds:string[]) {
  if(!storageDurable || !isStoreReady() || !process.env.HUB_ADMIN_TOKEN || !constantTimeBearer("Bearer "+ownerToken,process.env.HUB_ADMIN_TOKEN)) return {ok:false as const};
  if(!Array.isArray(accountIds) || !accountIds.every(id=>typeof id==="string")) return {ok:false as const};
  const code=opaque();
  const issuedAt=now();
  const redirect=await transaction(async(db)=>{
    const found=await db.query("SELECT * FROM oauth_flows WHERE id=$1 AND expires_at >= $2 FOR UPDATE",[flowId,issuedAt]);
    const flow=found.rows[0];
    if(!flow) return null;
    const ids=[...new Set(accountIds)];
    const selected=await db.query("SELECT id FROM accounts WHERE id=ANY($1::text[]) AND disconnected_at IS NULL",[ids]);
    if(selected.rowCount!==ids.length) return null;
    // Account grants, one-time flow consumption, and code issuance are one
    // transaction; a failed step leaves the user able to retry the consent.
    await db.query("DELETE FROM oauth_account_grants WHERE client_id=$1 AND NOT (account_id=ANY($2::text[]))",[flow.client_id,ids]);
    if(ids.length) await db.query("INSERT INTO oauth_account_grants(client_id,account_id) SELECT $1,UNNEST($2::text[]) ON CONFLICT DO NOTHING",[flow.client_id,ids]);
    await db.query("DELETE FROM oauth_flows WHERE id=$1",[flowId]);
    await db.query("INSERT INTO oauth_codes(code,client_id,redirect_uri,code_challenge,scopes_json,resource,expires_at) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7)",
      [code,flow.client_id,flow.redirect_uri,flow.code_challenge,JSON.stringify(flow.scopes_json),flow.resource,issuedAt+120]);
    const target=new URL(String(flow.redirect_uri));
    target.searchParams.set("code",code);
    if(flow.state) target.searchParams.set("state",String(flow.state));
    return target.href;
  });
  return redirect ? {ok:true as const,redirect} : {ok:false as const};
}
