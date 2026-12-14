// A module-local adapter keeps the public studio independent of private endpoints.
export const studioFetch: typeof globalThis.fetch = async () => {
  const message = 'Unavailable in public studio. No request sent.';
  return Response.json({ok:false, success:false, message, error:message}, {status:403});
};

// Conversation state lives only for the current page lifetime.
const session = new Map<string, string>();
export const volatileMemory = {
  getItem: (key: string) => session.get(key) ?? null,
  setItem: (key: string, value: string) => { session.set(key, value); },
  removeItem: (key: string) => { session.delete(key); }
};
