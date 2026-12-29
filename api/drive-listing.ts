import type { Request, Response } from 'express';

const folder = '1ABPIEmoPH_OWpSjHYu1DzjPRPlk3i8QM';
const endpoint = 'https://www.googleapis.com/drive/v3/files';
const folderType = 'application/vnd.google-apps.folder';

export function driveListing(env: NodeJS.ProcessEnv, request = fetch) {
  return async (req: Request & { user?: { id: string } }, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const fail = (status: number, error: string) => res.status(status).json({ success: false, error });
    const owner = env.UNIFIED7_EXISTING_ACCOUNT_ID?.trim();
    if (!owner || req.user?.id !== owner) return fail(403, 'DRIVE_OWNER_REQUIRED');
    const selected = req.method === 'GET' ? req.query.folderId : req.body?.folderId;
    if (selected !== undefined && selected !== folder) return fail(400, 'INVALID_DRIVE_FOLDER');
    const token = env.UNIFIED7_DRIVE_ACCESS_TOKEN?.trim();
    if (!token) return fail(503, 'DRIVE_AUTHORIZATION_REQUIRED');

    // Only the dedicated provider credential may leave the server.
    const options = {
      headers: { Authorization: 'Bearer ' + token },
      redirect: 'error' as const,
      signal: AbortSignal.timeout(12000)
    };
    const read = async (url: URL) => {
      const response = await request(url, options);
      if (!response.ok) throw new Error('Drive unavailable');
      return response.json();
    };
    try {
      const meta = new URL(endpoint + '/' + folder);
      meta.searchParams.set('fields', 'id,mimeType,trashed,capabilities(canListChildren)');
      const info = await read(meta);
      if (info.id !== folder || info.mimeType !== folderType || info.trashed !== false ||
          info.capabilities?.canListChildren !== true) return fail(403, 'DRIVE_FOLDER_UNAVAILABLE');

      const url = new URL(endpoint);
      url.searchParams.set('q', "'" + folder + "' in parents and trashed = false");
      url.searchParams.set('fields', 'nextPageToken,incompleteSearch,files(id,name,mimeType)');
      url.searchParams.set('pageSize', '100');
      const files: { id: string; name: string; mimeType: string }[] = [];
      for (let page = 0; page < 20; page++) {
        const data = await read(url);
        if (!Array.isArray(data.files) || data.incompleteSearch) break;
        for (const file of data.files) {
          if (typeof file.id !== 'string' || !/^[\w-]+$/.test(file.id) ||
              typeof file.name !== 'string' || !file.name || typeof file.mimeType !== 'string') {
            return fail(502, 'DRIVE_INVALID_RESPONSE');
          }
          files.push({ id: file.id, name: file.name, mimeType: file.mimeType });
        }
        if (data.nextPageToken === undefined) {
          return res.json({ success: true, folderId: folder, files, listedAt: new Date().toISOString() });
        }
        if (typeof data.nextPageToken !== 'string' || !data.nextPageToken) break;
        url.searchParams.set('pageToken', data.nextPageToken);
      }
      return fail(502, 'DRIVE_INCOMPLETE_LISTING');
    } catch {
      return fail(502, 'DRIVE_READ_FAILED');
    }
  };
}
