import React, { useCallback, useEffect, useState } from 'react';
import {
  FolderGit2, ExternalLink, RefreshCw, FileText, HardDrive, AlertCircle, ShieldAlert
} from 'lucide-react';

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

interface GoogleDriveFolderHubProps {
  folderId?: string;
}

export default function GoogleDriveFolderHub({ folderId = '' }: GoogleDriveFolderHubProps) {
  const [loading, setLoading] = useState(false);
  const [querying, setQuerying] = useState(false);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [liveStatus, setLiveStatus] = useState('NOT_VERIFIED');
  const [lastQueried, setLastQueried] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const getHeaders = () => {
    const appToken = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
    const googleToken = sessionStorage.getItem('google_drive_access_token') || localStorage.getItem('google_drive_access_token');
    return {
      'Content-Type': 'application/json',
      ...(appToken ? { Authorization: `Bearer ${appToken}` } : {}),
      ...(googleToken ? { 'x-google-access-token': googleToken } : {})
    };
  };

  const fetchDriveFolderData = useCallback(async () => {
    if (!folderId.trim()) {
      setFiles([]);
      setLiveStatus('FOLDER_ID_REQUIRED');
      setMessage('Choose the intended Google Drive folder before querying it.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`/api/drive/folder?folderId=${encodeURIComponent(folderId)}`, {
        credentials: 'same-origin',
        headers: getHeaders(),
        signal: AbortSignal.timeout(10000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success !== true || data.liveApiStatus !== 'ACTIVE') {
        setFiles([]);
        setLiveStatus(data.error || `HTTP_${response.status}`);
        setMessage(data.message || 'Google Drive did not return verified folder contents.');
        return;
      }
      setFiles(Array.isArray(data.files) ? data.files : []);
      setLiveStatus('AUTHENTICATED_READ_ONLY');
      setLastQueried(data.syncedAt || new Date().toISOString());
      setMessage('Google Drive returned live folder metadata. No files were changed.');
    } catch (error: any) {
      setFiles([]);
      setLiveStatus('PROVIDER_UNREACHABLE');
      setMessage(error?.message || 'Google Drive query failed.');
    } finally {
      setLoading(false);
    }
  }, [folderId]);

  useEffect(() => {
    void fetchDriveFolderData();
  }, [fetchDriveFolderData]);

  const handleManualQuery = async () => {
    if (!folderId.trim()) {
      setMessage('Choose the intended Google Drive folder first.');
      return;
    }
    setQuerying(true);
    setMessage(null);
    try {
      const response = await fetch('/api/drive/sync', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getHeaders(),
        body: JSON.stringify({ folderId }),
        signal: AbortSignal.timeout(10000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success !== true || data.syncPerformed !== false) {
        setFiles([]);
        setLiveStatus(data.error || `HTTP_${response.status}`);
        setMessage(data.message || 'Google Drive read-only query failed.');
        return;
      }
      setFiles(Array.isArray(data.files) ? data.files : []);
      setLiveStatus(data.status || 'READ_ONLY_PROVIDER_QUERY_COMPLETE');
      setLastQueried(data.queriedAt || new Date().toISOString());
      setMessage('Read-only provider query completed. No Drive files or local ledger records were modified.');
    } catch (error: any) {
      setLiveStatus('PROVIDER_UNREACHABLE');
      setMessage(error?.message || 'Google Drive query failed.');
    } finally {
      setQuerying(false);
    }
  };

  const formatFileSize = (bytesStr?: string) => {
    if (!bytesStr) return 'Unknown size';
    const bytes = Number.parseInt(bytesStr, 10);
    if (!Number.isFinite(bytes)) return 'Unknown size';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const folderUrl = folderId
    ? `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`
    : 'https://drive.google.com/drive/my-drive';

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="rounded-2xl border border-slate-700 bg-slate-950 p-6 text-white space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300">
              <HardDrive className="h-4 w-4" />
              Google Drive · read-only provider query
            </div>
            <h1 className="text-2xl font-bold flex items-center gap-3">
              <FolderGit2 className="h-7 w-7 text-blue-400" />
              Google Drive Folder
            </h1>
            <p className="text-sm text-slate-400">
              Folder: <code className="font-mono">{folderId || 'Not selected'}</code>
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={handleManualQuery} disabled={querying || !folderId.trim()} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
              <RefreshCw className={`h-4 w-4 ${querying ? 'animate-spin' : ''}`} />
              {querying ? 'Querying...' : 'Run read-only query'}
            </button>
            <a href={folderUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-3 text-sm font-bold text-white">
              Open Drive <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
          <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
            <ShieldAlert className="h-4 w-4" /> No write sync or production backup is claimed
          </div>
          <p className="mt-2 text-sm text-slate-300">
            This screen can query folder metadata only when an app session and Google Drive OAuth access token are supplied. It does not upload, download, synchronize, or back up ledger records.
          </p>
          <p className="mt-2 text-xs font-mono text-slate-400">Provider status: {liveStatus}</p>
          {lastQueried && <p className="mt-1 text-xs text-slate-500">Last provider query: {new Date(lastQueried).toLocaleString()}</p>}
        </div>
        {message && <p className="text-sm text-slate-300">{message}</p>}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
          <FolderGit2 className="h-5 w-5 text-blue-600" /> Provider-returned files
        </h2>
        {loading ? (
          <div className="py-10 text-center text-slate-500"><RefreshCw className="mx-auto h-6 w-6 animate-spin" />Querying Google Drive...</div>
        ) : files.length === 0 ? (
          <div className="py-10 text-center text-slate-500 space-y-2">
            <AlertCircle className="mx-auto h-7 w-7" />
            <p className="text-sm">No verified folder contents are available.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {files.map((file) => (
              <div key={file.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="h-5 w-5 shrink-0 text-blue-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{file.name}</p>
                    <p className="text-xs text-slate-500">{file.mimeType} · {formatFileSize(file.size)}</p>
                  </div>
                </div>
                {file.webViewLink && (
                  <a href={file.webViewLink} target="_blank" rel="noopener noreferrer" className="rounded-lg p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-600" title="Open file">
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
