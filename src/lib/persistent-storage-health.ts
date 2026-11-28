import path from 'node:path';

export interface PersistentStorageHealthInput {
  mountInfo: string;
  dataWritable: boolean;
  jsonLedgerPath: string;
  transactionalLedgerPath: string;
  jsonLedgerExists: boolean;
  transactionalLedgerExists: boolean;
  resolveRealPath?: (candidatePath: string) => string;
}

function safeResolvedPath(candidatePath: string, resolveRealPath: (candidatePath: string) => string): string {
  try {
    return path.resolve(resolveRealPath(candidatePath));
  } catch {
    return path.resolve(candidatePath);
  }
}

function isInsideDataMount(candidatePath: string, resolveRealPath?: (candidatePath: string) => string): boolean {
  let resolved = path.resolve(candidatePath);
  if (resolveRealPath) {
    try {
      resolved = path.resolve(resolveRealPath(candidatePath));
    } catch {
      // Missing paths remain lexically classified, but their existence check
      // keeps the overall storage status unready.
    }
  }
  return resolved === '/data' || resolved.startsWith('/data/');
}

export function isPathOnPersistentDataMount(mountInfo: string, candidatePath: string, resolveRealPath?: (candidatePath: string) => string): boolean {
  const dataMountPresent = mountInfo.split('\n').some((line) => {
    const fields = line.split(' ');
    return fields[4] === '/data';
  });
  return dataMountPresent && isInsideDataMount(candidatePath, resolveRealPath);
}

export function inspectPersistentLedgerStorage(input: PersistentStorageHealthInput) {
  const dataMountPresent = input.mountInfo.split('\n').some((line) => {
    const fields = line.split(' ');
    return fields[4] === '/data';
  });
  const jsonLedgerOnPersistentDisk = isInsideDataMount(input.jsonLedgerPath, input.resolveRealPath);
  const transactionalLedgerOnPersistentDisk = isInsideDataMount(input.transactionalLedgerPath, input.resolveRealPath);
  const ready =
    dataMountPresent &&
    input.dataWritable &&
    jsonLedgerOnPersistentDisk &&
    transactionalLedgerOnPersistentDisk &&
    input.jsonLedgerExists &&
    input.transactionalLedgerExists;

  return {
    status: ready ? 'MOUNTED_READ_WRITE' : 'VOLUME_MISSING_OR_NON_PERSISTENT',
    dataMountPresent,
    dataWritable: input.dataWritable,
    jsonLedgerPath: input.resolveRealPath ? safeResolvedPath(input.jsonLedgerPath, input.resolveRealPath) : path.resolve(input.jsonLedgerPath),
    jsonLedgerExists: input.jsonLedgerExists,
    jsonLedgerOnPersistentDisk,
    transactionalLedgerPath: input.resolveRealPath ? safeResolvedPath(input.transactionalLedgerPath, input.resolveRealPath) : path.resolve(input.transactionalLedgerPath),
    transactionalLedgerExists: input.transactionalLedgerExists,
    transactionalLedgerOnPersistentDisk
  } as const;
}
