/**
 * ISO 20022 pacs.008.001.08 Financial Institution Customer Credit Transfer XML Generator
 * Generates official XML payloads for interbank wire transfers sent to Manulife Bank & Payments Canada Lynx.
 */

export interface Iso20022Pacs008Payload {
  msgId: string;
  timestamp: string;
  amountCad: number;
  debtorName: string;
  debtorEmail: string;
  creditorName: string;
  creditorAccount: string;
  creditorTransit: string;
  creditorInstitution: string;
  intermediarySwift: string;
  intermediaryBankId: string;
  intermediaryBankName: string;
  uetr: string;
  pcrn: string;
}

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateIso20022Pacs008Xml(payload: Iso20022Pacs008Payload): string {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">
  <FIToFICstmrCdtTrf>
    <GrpHdr>
      <MsgId>${escapeXml(payload.msgId)}</MsgId>
      <CreDtTm>${escapeXml(payload.timestamp)}</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <SttlmInf>
        <SttlmMtd>CLRG</SttlmMtd>
        <ClrSys>
          <Prtry>LYNX_RTGS</Prtry>
        </ClrSys>
      </SttlmInf>
    </GrpHdr>
    <CdtTrfTxInf>
      <PmtId>
        <EndToEndId>${escapeXml(payload.msgId)}</EndToEndId>
        <UETR>${escapeXml(payload.uetr)}</UETR>
        <ClrSysRef>${escapeXml(payload.pcrn)}</ClrSysRef>
      </PmtId>
      <IntrBkSttlmAmt Ccy="CAD">${payload.amountCad.toFixed(2)}</IntrBkSttlmAmt>
      <Dbtr>
        <Nm>${escapeXml(payload.debtorName)}</Nm>
        <CtctDtls>
          <EmailAdr>${escapeXml(payload.debtorEmail)}</EmailAdr>
        </CtctDtls>
      </Dbtr>
      <CdtrAgt>
        <FinInstnId>
          <BICFI>${escapeXml(payload.intermediarySwift)}</BICFI>
          <ClrSysMmbId>
            <MmbId>${escapeXml(payload.intermediaryBankId)}</MmbId>
          </ClrSysMmbId>
          <Nm>${escapeXml(payload.intermediaryBankName)}</Nm>
        </FinInstnId>
      </CdtrAgt>
      <Cdtr>
        <Nm>${escapeXml(payload.creditorName)}</Nm>
      </Cdtr>
      <CdtrAcct>
        <Id>
          <Othr>
            <Id>${escapeXml(payload.creditorAccount)}</Id>
            <SchmeNm>
              <Prtry>ACCOUNT</Prtry>
            </SchmeNm>
          </Othr>
        </Id>
      </CdtrAcct>
      <RmtInf>
        <Ustrd>Interbank Treasury Settlement to Manulife Bank Transit ${escapeXml(payload.creditorTransit)} Inst ${escapeXml(payload.creditorInstitution)} Acct ${escapeXml(payload.creditorAccount)}</Ustrd>
      </RmtInf>
    </CdtTrfTxInf>
  </FIToFICstmrCdtTrf>
</Document>`;

  return xml.trim();
}
