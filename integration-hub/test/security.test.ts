import test from "node:test";
import assert from "node:assert/strict";
import { constantTimeBearer, createIpRateLimiter, decryptSecret, encryptSecret } from "../src/security.js";

test("AES-256-GCM encrypts and decrypts credentials", () => {
  process.env.HUB_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
  const encrypted = encryptSecret("provider-token-secret");
  assert.notEqual(encrypted, "provider-token-secret");
  assert.equal(decryptSecret(encrypted), "provider-token-secret");
});

test("AES-256-GCM rejects modified ciphertext", () => {
  process.env.HUB_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
  const encrypted = encryptSecret("provider-token-secret");
  const parts = encrypted.split(".");
  const body = parts[2] ?? "";
  parts[2] = (body.startsWith("A") ? "B" : "A") + body.slice(1);
  assert.throws(() => decryptSecret(parts.join(".")));
});

test("encryption key must be exactly 32 bytes encoded as hex", () => {
  process.env.HUB_ENCRYPTION_KEY = "not-a-valid-key";
  assert.throws(() => encryptSecret("provider-token-secret"), /64 hex characters/);
  process.env.HUB_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
});

test("bearer comparison accepts only exact credentials", () => {
  assert.equal(constantTimeBearer("Bearer abc123", "abc123"), true);
  assert.equal(constantTimeBearer("Bearer abc124", "abc123"), false);
  assert.equal(constantTimeBearer("abc123", "abc123"), false);
  assert.equal(constantTimeBearer(undefined, "abc123"), false);
});

test("per-IP rate limiter blocks excess requests and keeps IP buckets separate", () => {
  const limiter=createIpRateLimiter(2,60_000);
  const run=(ip:string)=>{
    let nextCalled=false;
    const response:any={headers:{} as Record<string,string>,statusCode:200,body:null,setHeader(name:string,value:string){this.headers[name]=value;},status(code:number){this.statusCode=code;return this;},json(body:unknown){this.body=body;return this;}};
    limiter({ip,socket:{remoteAddress:ip}} as any,response,()=>{nextCalled=true;});
    return {nextCalled,response};
  };
  assert.equal(run("192.0.2.1").nextCalled,true);
  assert.equal(run("192.0.2.1").nextCalled,true);
  const blocked=run("192.0.2.1");
  assert.equal(blocked.nextCalled,false);
  assert.equal(blocked.response.statusCode,429);
  assert.equal(blocked.response.body.error,"RATE_LIMITED");
  assert.equal(run("192.0.2.2").nextCalled,true);
});

test("rate limiter rejects invalid configuration", () => {
  assert.throws(()=>createIpRateLimiter(0,60_000),/Invalid rate-limit configuration/);
  assert.throws(()=>createIpRateLimiter(5,0),/Invalid rate-limit configuration/);
});
