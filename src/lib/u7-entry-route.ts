/** The Termux U7 entry opens the existing wallet view, never a separate app. */
export function initialAppTab(pathname: string): 'wallet' | 'dashboard' {
  return /^\/u7\/?$/.test(pathname) ? 'wallet' : 'dashboard';
}
