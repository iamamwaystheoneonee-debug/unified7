import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe,it,expect } from 'vitest';
import { HistoricalVerificationView } from './HistoricalVerificationPanel';
import type { HistoricalEvidenceRegister } from '../lib/private-historical-evidence';

const register:HistoricalEvidenceRegister={schema:'UNIFIED7_HISTORICAL_VERIFICATION_V1',asOf:'2026-12-27',sections:[
  {title:'Account',entries:[{date:'2026-12-27',classification:'RECORDED_STATUS',record:'SPENDABLE_ACTIVE',source:'Example register'}]},
  {title:'Signer',entries:[{date:'2026-12-02',classification:'HISTORICAL_PROOF_REVALIDATED',record:'Separate historical signer',source:'Example proof'}]}
]};
describe('historical verification display',()=>{
  it('labels recorded status as historical and keeps current spendability and authorization separate',()=>{
    const html=renderToStaticMarkup(<HistoricalVerificationView register={register} origin="server"/>);
    expect(html).toContain('Historical record only');
    expect(html).toContain('SPENDABLE_ACTIVE');
    expect(html).toContain('Recorded historical status');
    expect(html).toContain('Current spendability is not asserted');
    expect(html).toContain('Separate historical signer');
    expect(html).not.toContain('<button');
  });
  it('identifies browser-local records as locally selected and renders text safely',()=>{
    const html=renderToStaticMarkup(<HistoricalVerificationView origin="local" register={{...register,sections:[{title:'<script>',entries:register.sections[0].entries}]}}/>);
    expect(html).toContain('Locally selected');
    expect(html).toContain('this app has not independently verified them');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });
});
