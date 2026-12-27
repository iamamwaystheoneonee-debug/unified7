import { useEffect, useRef, useState } from 'react';
import { buildApiUrl } from './api-client';
import { mergeSync, type SyncPage } from './merge-sync';
import { startOwnerSync } from './owner-sync-scheduler';
import { registeredEvmAddresses } from './local-vault-startup';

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
      const show = (status: string) => {
        let deviceVoice = 'Browser settings inaccessible';
        try { deviceVoice = localStorage.getItem('u7_avery_voice_settings') ? 'Saved on device' : 'Device defaults'; }
        catch { /* Browser privacy mode can disable storage. */ }
        set({ scope, status, updated, registeredAddresses: status === 'Refreshed' ? registeredAddresses : undefined, connections: connections && {
          ...connections, rows: [...connections.rows, {id:'deviceVoice', status:deviceVoice}]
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
          publish(metadata);
        } else {
          inventory = mergeSync(inventory, page);
          const snapshot = {...metadata, observations:inventory.rows};
          registeredAddresses = registeredEvmAddresses(snapshot);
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
