import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import solc from 'solc';

const entry = 'contracts/U7DReserveToken.sol';
const contractName = 'U7DReserveToken';
const require = createRequire(import.meta.url);

export function compileU7dContract() {
  const input = {
    language: 'Solidity',
    sources: { [entry]: { content: readFileSync(new URL('../' + entry, import.meta.url), 'utf8') } },
    settings: {
      evmVersion: 'cancun',
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { '*': ['abi', 'metadata', 'evm.bytecode', 'evm.deployedBytecode'] } },
    },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input), {
    import(path) {
      if (!path.startsWith('@openzeppelin/contracts/')) return { error: 'Unexpected import: ' + path };
      return { contents: readFileSync(require.resolve(path), 'utf8') };
    },
  }));
  const diagnostics = output.errors ?? [];
  for (const diagnostic of diagnostics) console.error(diagnostic.formattedMessage);
  if (diagnostics.some(diagnostic => diagnostic.severity === 'error')) {
    throw new Error('U7D Solidity compilation failed.');
  }
  const compiled = output.contracts[entry][contractName];
  return {
    contractName,
    compiler: solc.version(),
    abi: compiled.abi,
    bytecode: '0x' + compiled.evm.bytecode.object,
    runtimeTemplate: '0x' + compiled.evm.deployedBytecode.object,
    immutableReferences: compiled.evm.deployedBytecode.immutableReferences,
    metadata: JSON.parse(compiled.metadata),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const compiled = compileU7dContract();
  console.log(JSON.stringify({
    contractName: compiled.contractName,
    compiler: compiled.compiler,
    creationBytecodeBytes: (compiled.bytecode.length - 2) / 2,
    runtimeTemplateBytes: (compiled.runtimeTemplate.length - 2) / 2,
    abiEntries: compiled.abi.length,
    evmVersion: compiled.metadata.settings.evmVersion,
  }, null, 2));
}
