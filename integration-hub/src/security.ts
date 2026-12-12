import type { RequestHandler } from "express";
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";

export function encryptionKey(): Buffer {
  const keyText = process.env.HUB_ENCRYPTION_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(keyText)) throw new Error("HUB_ENCRYPTION_KEY must be 32 bytes encoded as 64 hex characters");
  return Buffer.from(keyText, "hex");
}
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}
export function decryptSecret(value: string): string {
  const [ivText, tagText, bodyText] = value.split(".");
  if (!ivText || !tagText || !bodyText) throw new Error("Invalid encrypted secret envelope");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(bodyText, "base64url")), decipher.final()]).toString("utf8");
}
export function constantTimeBearer(reqHeader: string | undefined, expected: string): boolean {
  if (!reqHeader?.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(reqHeader.slice(7));
  const target = Buffer.from(expected);
  return supplied.length === target.length && timingSafeEqual(supplied, target);
}

export function createIpRateLimiter(maxRequests:number, windowMs:number):RequestHandler {
  if(!Number.isInteger(maxRequests)||maxRequests<1||!Number.isFinite(windowMs)||windowMs<1) throw new Error("Invalid rate-limit configuration");
  const buckets=new Map<string,{count:number;resetAt:number}>();
  return (req,res,next)=>{
    const now=Date.now();
    const key=req.ip||req.socket.remoteAddress||"unknown";
    let bucket=buckets.get(key);
    if(!bucket||bucket.resetAt<=now) {
      if(buckets.size>=10_000) {
        for(const [ip,entry] of buckets) if(entry.resetAt<=now) buckets.delete(ip);
        if(buckets.size>=10_000) {
          res.setHeader("Retry-After",String(Math.ceil(windowMs/1000)));
          return res.status(429).json({error:"RATE_LIMITED"});
        }
      }
      bucket={count:0,resetAt:now+windowMs};
      buckets.set(key,bucket);
    }
    bucket.count+=1;
    if(bucket.count>maxRequests) {
      res.setHeader("Retry-After",String(Math.max(1,Math.ceil((bucket.resetAt-now)/1000))));
      return res.status(429).json({error:"RATE_LIMITED"});
    }
    next();
  };
}
