import {setTimeout as sleep} from 'node:timers/promises';
export async function retryTransient(operation,{attempts=3,delayMs=1000,wait=sleep}={}){
 if(!Number.isInteger(attempts)||attempts<1||attempts>5||!Number.isFinite(delayMs)||delayMs<0||delayMs>5000) throw new Error('Invalid retry policy');
 for(let i=0;i<attempts;i++){
  try{return await operation();}
  catch(error){
   const code=error?.cause?.code??error?.code;
   const transient=['ECONNRESET','ETIMEDOUT','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','40001','40P01'].includes(code)||error?.name==='TimeoutError'||[429,502,503,504].includes(error?.status);
   if(!transient||i===attempts-1)throw error;
   await wait(delayMs*2**i);
  }
 }
}
