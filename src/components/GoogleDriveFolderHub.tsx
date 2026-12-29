import React, { useState } from 'react';
import { ExternalLink, FolderOpen, RefreshCw } from 'lucide-react';

type DriveFile = { id: string; name: string; mimeType: string };
type Listing = { files: DriveFile[]; listedAt: string; folderId: string };

export default function GoogleDriveFolderHub({ folderId = '1ABPIEmoPH_OWpSjHYu1DzjPRPlk3i8QM' }: { folderId?: string }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const current = listing?.folderId === folderId ? listing : null;

  async function refresh() {
    if (loading) return;
    setLoading(true);
    setError('');
    setListing(null);
    try {
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const response = await fetch('/api/drive/folder?folderId=' + encodeURIComponent(folderId), {
        credentials: 'same-origin', cache: 'no-store',
        headers: token ? { Authorization: 'Bearer ' + token } : {}
      });
      const result = await response.json();
      if (!response.ok || result.success !== true || result.folderId !== folderId ||
          !Array.isArray(result.files) || !Number.isFinite(Date.parse(result.listedAt))) {
        if (response.status === 503) setError('The server needs separate Google Drive authorization.');
        else if (result.error === 'DRIVE_FOLDER_UNAVAILABLE') setError('Google Drive did not grant access to this folder.');
        else if ([401, 403].includes(response.status)) setError('Sign in with the registered owner account and complete MFA.');
        else setError('Could not verify the complete folder listing. Check Drive access and retry.');
        return;
      }
      setListing(result);
    } catch {
      setError('Could not load the Drive folder. Please retry.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-5 rounded-2xl border border-white/10 bg-slate-950 p-6 text-slate-100">
      <h2 className="flex items-center gap-3 text-xl font-semibold"><FolderOpen />Google Drive</h2>
      <p className="text-sm text-slate-300">View file names in the configured folder. Refreshing does not import files or change your ledger.</p>
      <div className="flex flex-wrap items-center gap-5">
        <button type="button" disabled={loading} onClick={refresh}
          className="flex items-center gap-2 rounded-lg bg-cyan-300 px-4 py-2 font-medium text-slate-950 disabled:opacity-60">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          {loading ? 'Loading…' : current ? 'Refresh listing' : 'Load files'}
        </button>
        <a href={'https://drive.google.com/drive/folders/' + encodeURIComponent(folderId)}
          className="flex items-center gap-2 text-cyan-200" target="_blank" rel="noopener noreferrer">
          Open in Drive <ExternalLink size={15} />
        </a>
      </div>
      {error && <p role="alert" className="text-amber-300">{error}</p>}
      {current && <>
        <p role="status" className="text-sm text-slate-300">{current.files.length} items · Listed {new Date(current.listedAt).toLocaleString()}</p>
        <ul className="divide-y divide-white/10">
          {current.files.map(file => <li key={file.id} className="py-3">
            <a target="_blank" rel="noopener noreferrer" className="break-all text-cyan-200 hover:underline"
              href={'https://drive.google.com/open?id=' + encodeURIComponent(file.id)}>{file.name}</a>
          </li>)}
        </ul>
      </>}
    </section>
  );
}
