import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hash = '0x' + '1'.repeat(64);
const blockHash = '0x' + '2'.repeat(64);
const tx = {hash, blockHash, blockNumber:'0xa'};
const block = {hash:blockHash, number:'0xa', transactions:[hash]};
const receipt = {...tx, transactionHash:hash, status:'0x1'};
function run(network, results, expected, code = 0) {
  const input = ['bitcoin','tron'].includes(network) ? hash.slice(2) : hash;
  const script = `
    const queue = ${JSON.stringify(results)};
    global.fetch = async (_, options) => {
      const body = options.body && JSON.parse(options.body);
      if (!queue.length) throw new Error();
      const result = queue.shift();
      if (typeof result === 'string' && !body) return new Response(result);
      return Response.json(body?.jsonrpc ? {id:1, result} : result);
    };
    await import('./u7.mjs');
  `;
  const result = spawnSync(process.execPath, ['--input-type=module','-e',script,'u7','tx',network,input],
    {cwd:fileURLToPath(new URL('.', import.meta.url)), encoding:'utf8',timeout:5000});
  assert.equal(result.status, code, result.stderr);
  assert.match(result.stdout + result.stderr, expected);
}
test('pending and unknown are distinct', () => {
  run('ethereum',['0x1',null],/Unknown/);
  run('ethereum',['0x1',{hash,blockNumber:null,blockHash:null}],/Pending/);
});
test('execution is separate from finality', () => {
  run('ethereum',['0x1',tx,receipt,'0xc',block,block],/Block 10 .*confirmations 3 .*success .*finalized/);
  run('avalanche',['0xa86a',tx,{...receipt,status:'0x0'},'0xc',null,block],/reverted .*unknown/);
});
test('wrong chain and replaced blocks are rejected', () => {
  run('ethereum',['0x2'],/Stopped/,3);
  run('ethereum',['0x1',tx,receipt,'0xc',block,{...block,hash}],/Stopped/,3);
});
test('bitcoin block confirmation count', () => {
  run('bitcoin',[{txid:hash.slice(2),status:{confirmed:true,block_height:10,block_hash:blockHash.slice(2)}},'12',blockHash.slice(2)],/confirmations 3 .*probabilistic/);
});
test('tron solidified failure', () => {
  const info = {id:hash.slice(2),blockNumber:10,result:'FAILED'};
  run('tron',[info,{block_header:{raw_data:{number:12}}},info],/failed .*solidified/);
});

test('unsupported or malformed commands never enter the transfer flow', () => {
  for (const args of [['local','send'],['send','--force'],['buy'],['resume'],['trade']]) {
    const result = spawnSync(process.execPath,['u7.mjs',...args], {
      cwd:fileURLToPath(new URL('.',import.meta.url)),encoding:'utf8',timeout:5000
    });
    assert.equal(result.status,1);
    assert.match(result.stderr,/u7 doctor|doctor/);
  }
});
