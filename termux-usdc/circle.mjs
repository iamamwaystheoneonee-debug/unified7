import {fetchCircleProductionWalletBalances} from './circle-wallet-readonly.ts'

function field(fields,...aliases) {
  const values = aliases.map(name=>fields[name]).filter(value=>value != null && value !== '')
  if (new Set(values).size > 1 || values.some(value=>typeof value !== 'string' || /\s/.test(value)))
    throw Error('CIRCLE_CONFIGURATION_INVALID')
  return values[0]
}

// Credentials are read only from the already unlocked encrypted vault.
export async function circleBalances(secrets) {
  const fields = secrets?.customFields ?? {}
  const apiKey = field(fields,'circleApiKey','circleProductionApiKey','CIRCLE_PRODUCTION_API_KEY')
  const walletId = field(fields,'circleWalletId','circleProductionWalletId','CIRCLE_PRODUCTION_WALLET_ID')
  if (apiKey || walletId) {
    if (!apiKey || !walletId) throw Error('CIRCLE_CONFIGURATION_INCOMPLETE')
    return fetchCircleProductionWalletBalances({apiKey,walletId,
      fetcher:(url,options)=>fetch(url,{...options,redirect:'error',cache:'no-store'})})
  }

  const session = field(fields,'u7SessionToken','U7_SESSION_TOKEN')
  if (!session) throw Error('CIRCLE_CONFIGURATION_INCOMPLETE')
  const response = await fetch('https://sovereigns.ca/api/circle/balances',{
    method:'GET',headers:{Authorization:'Bearer '+session,Accept:'application/json'},
    redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)
  })
  if (!response.ok) throw Error('CIRCLE_BALANCE_READ_FAILED')
  const data = await response.json()
  if (data?.success !== true || data.status !== 'LIVE_PROVIDER_RESPONSE' ||
      !Array.isArray(data.balances) || data.balances.length > 10000)
    throw Error('CIRCLE_BALANCE_SNAPSHOT_INVALID')
  return data.balances.map(row=>{
    const {profileType,currency,available} = row
    if (row.provider !== 'Circle' || typeof profileType !== 'string' || !/^[A-Z0-9]{2,12}$/.test(profileType) ||
        typeof currency !== 'string' || !/^[A-Z0-9]{2,12}$/.test(currency) ||
        typeof available !== 'string' || available.length > 80 || !/^\d+(\.\d+)?$/.test(available))
      throw Error('CIRCLE_BALANCE_SNAPSHOT_INVALID')
    return {profileType,currency,available}
  })
}
