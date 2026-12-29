import { useEffect, useRef, useState } from 'react';
import { buildApiUrl } from './api-client';
import { mergeSync, type SyncPage } from './merge-sync';
import { startOwnerSync } from './owner-sync-scheduler';
import { registeredEvmAddresses } from './local-vault-startup';

import { readExistingVaultStartup } from './existing-vault-startup';
import { listVaultMetadata } from './vault-storage';
import { projectOwnershipEvidence, projectSpendabilityEvidence } from './ownership-signing-readiness';

type Scope = { authenticated: boolean; email: string };
type State = { scope: Scope; status: string; connections?: SyncPage; updated?: Date; registeredAddresses?: string[] };
export function useOwnerSync(scope: Scope, auth: () => Record<string,string>, valid: () => boolean,
  expired: () => Promise<void>, publish: (data: any) => void, stale: () => void) {
  const [state, set] = useState<State>();
  const control = useRef<ReturnType<typeof startOwnerSync> | null>(null);
  useEffect(() => {
    publish(null);
    set(undefined);
    if (!scope.authenticated || !valid()) return;
    const authorization = auth().Authorization;
    let inventory: SyncPage | undefined;
    let connections: SyncPage | undefined;
    let updated: Date | undefined;
    let registeredAddresses: string[] | undefined;
    const current = () => valid() && auth().Authorization === authorization;
    const scheduler = startOwnerSync(async signal => {
      if (!current()) {
        publish(null);
        set(undefined);
        return;
      }
      const active = () => !signal.aborted && current();
      let evidenceRows: Array<{id:string; status:string}> = [];
      const show = (status: string) => {
        let deviceVoice = 'Browser settings inaccessible';
        try { deviceVoice = localStorage.getItem('u7_avery_voice_settings') ? 'Saved on device' : 'Device defaults'; }
        catch { /* Browser privacy mode can disable storage. */ }
        set({ scope, status, updated, registeredAddresses: status === 'Refreshed' ? registeredAddresses : undefined, connections: connections && {
          ...connections, rows: [...connections.rows, {id:'deviceVoice', status:deviceVoice}, ...(status === 'Refreshed' ? evidenceRows : [])]
        } });
      };
      show('Refreshing');
      signal.addEventListener('abort', () => {
        if (control.current === scheduler && current()) {
          stale();
          show('Timed out · retry scheduled');
        }
      }, { once: true });
      async function read(path: string, previous?: SyncPage) {
        const query = new URLSearchParams({sync:'1'});
        if (previous) query.set('since', previous.revision);
        const response = await fetch(buildApiUrl('/api/assets/' + path + '?' + query), {
          signal, headers: auth(), credentials: 'include', cache: 'no-store', redirect: 'error'
        });
        if (!active()) throw Error('CANCELLED');
        if (!response.ok) throw Error(String(response.status));
        return response.json();
      }
      const [assets, refs] = await Promise.allSettled([read('unified', inventory), read('connections', connections)]);
      if (!active()) return;
      if ([assets, refs].some(r => r.status === 'rejected' && r.reason?.message === '401')) {
        inventory = undefined;
        connections = undefined;
        updated = undefined;
        publish(null);
        show('Checking session');
        await expired();
        if (active()) show('Session check required');
        return;
      }
      let publishedSnapshot: unknown;
      let failed = false;
      let conflict = false;
      try {
        if (refs.status === 'rejected') throw refs.reason;
        connections = mergeSync(connections, refs.value);
      } catch (error) {
        failed = true;
        if ((error as Error).message === 'SYNC_CONFLICT') { connections = undefined; conflict = true; }
      }
      try {
        if (assets.status === 'rejected') throw assets.reason;
        const {page, ...metadata} = assets.value;
        if (!metadata.success) throw Error('Unavailable');
        // A rolling deployment can still serve the original full snapshot.
        if (!page && Array.isArray(metadata.observations)) {
          inventory = undefined;
          registeredAddresses = registeredEvmAddresses(metadata);
          publishedSnapshot = metadata;
          publish(metadata);
        } else {
          inventory = mergeSync(inventory, page);
          const snapshot = {...metadata, observations:inventory.rows};
          registeredAddresses = registeredEvmAddresses(snapshot);
          publishedSnapshot = snapshot;
          publish(snapshot);
        }
      } catch (error) {
        stale();
        failed = true;
        if (['409','SYNC_CONFLICT'].includes((error as Error).message)) { inventory = undefined; conflict = true; }
      }
      if (failed) {
        show(conflict ? 'Revision conflict · retry scheduled' : 'Partial refresh · retry scheduled');
        throw Error('SYNC_INCOMPLETE');
      }
      // Supplemental account-scoped reads never retrieve credentials or issue signing requests.
      // Require the current MFA session and configured principal match before inspecting vault metadata.
      const principalMatches = connections?.rows.some(row => row.id === 'ownerBinding' &&
        row.status === 'Authenticated account matches configured principal; asset ownership not asserted');
      const mfaVerified = connections?.rows.some(row => row.id === 'sessionMfa' && row.status === 'verified');
      if (principalMatches && mfaVerified) {
        async function readEvidence(path: string) {
          const response = await fetch(buildApiUrl(path), {
            signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]), headers: auth(),
            credentials: 'include', cache: 'no-store', redirect: 'error'
          });
          if (!active() || !response.ok) throw Error('EVIDENCE_UNAVAILABLE');
          return response.json();
        }
        const [vault, rails] = await Promise.allSettled([
          readExistingVaultStartup({
            scopeEmail: scope.email, isCurrent: active,
            readRegistered: () => readEvidence('/api/assets/registered-wallets'),
            listMetadata: () => listVaultMetadata({requireRecordIdentity:true})
          }),
          readEvidence('/api/transactions/spendability')
        ]);
        if (!active()) return;
        const values = {
          ...projectOwnershipEvidence(vault.status === 'fulfilled' ? vault.value : null, publishedSnapshot),
          ...projectSpendabilityEvidence(rails.status === 'fulfilled' ? rails.value : null)
        };
        evidenceRows = Object.entries(values).map(([id,status]) => ({id,status}));
      }
      updated = new Date();
      show('Refreshed');
    });
    control.current = scheduler;
    const storage = (e: StorageEvent) => {
      if (!current()) { scheduler.stop(); publish(null); set(undefined); }
      else if (e.key === 'u7_avery_voice_settings' || e.key === 'cb_marshall_config') scheduler.request();
    };
    window.addEventListener('storage', storage);
    return () => {
      control.current = null;
      scheduler.stop();
      window.removeEventListener('storage', storage);
    };
  }, [scope]);
  return {state: state?.scope === scope ? state : undefined, request: () => control.current?.request()};
}
