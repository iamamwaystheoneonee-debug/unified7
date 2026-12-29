// Read-only operational awareness primitives. No execution authority.
export function summarizeAwareness(observations, now = Date.now()) {
  const domains = ['runtime','memory','digital-twin','voice-motion','assets','finance','marketing','seo','partnerships','contracts','agents'];
  return domains.map(domain => {
    const latest = observations.filter(o => o.domain === domain && typeof o.source === 'string' && o.source.trim() && Number.isFinite(o.observedAt) && o.observedAt <= now && Number.isFinite(o.ttlMs) && o.ttlMs > 0).sort((a,b)=>b.observedAt-a.observedAt)[0];
    if (!latest) return {domain,status:'unknown'};
    return {domain,source:latest.source,observedAt:latest.observedAt,status:now-latest.observedAt >= latest.ttlMs ? 'stale' : ['healthy','degraded','blocked'].includes(latest.status) ? latest.status : 'unknown'};
  });
}
