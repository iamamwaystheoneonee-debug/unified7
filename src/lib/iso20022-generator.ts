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
  uetr: string;
  pcrn: string;
}

export function generateIso20022Pacs008Xml(payload: Iso20022Pacs008Payload): string {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">
  <FIToFICstmrCdtTrf>
    <GrpHdr>
      <MsgId>${payload.msgId}</MsgId>
      <CreDtTm>${payload.timestamp}</CreDtTm>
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
        <EndToEndId>${payload.msgId}</EndToEndId>
        <UETR>${payload.uetr}</UETR>
        <ClrSysRef>${payload.pcrn}</ClrSysRef>
      </PmtId>
      <IntrBkSttlmAmt Ccy="CAD">${payload.amountCad.toFixed(2)}</IntrBkSttlmAmt>
      <Dbtr>
        <Nm>${payload.debtorName}</Nm>
        <CtctDtls>
          <EmailAdr>${payload.debtorEmail}</EmailAdr>
        </CtctDtls>
      </Dbtr>
      <CdtrAgt>
        <FinInstnId>
          <BICFI>${payload.intermediarySwift}</BICFI>
          <ClrSysMmbId>
            <MmbId>${payload.intermediaryBankId}</MmbId>
          </ClrSysMmbId>
          <Nm>Royal Bank of Canada (Intermediary for Manulife Bank)</Nm>
        </FinInstnId>
      </CdtrAgt>
      <Cdtr>
        <Nm>${payload.creditorName}</Nm>
      </Cdtr>
      <CdtrAcct>
        <Id>
          <Othr>
            <Id>${payload.creditorAccount}</Id>
            <SchmeNm>
              <Prtry>MANULIFE_PRIMARY_CHEQUING</Prtry>
            </SchmeNm>
          </Othr>
        </Id>
      </CdtrAcct>
      <RmtInf>
        <Ustrd>Interbank Treasury Settlement to Manulife Bank Transit ${payload.creditorTransit} Inst ${payload.creditorInstitution} Acct ${payload.creditorAccount}</Ustrd>
      </RmtInf>
    </CdtTrfTxInf>
  </FIToFICstmrCdtTrf>
</Document>`;

  return xml.trim();
}
