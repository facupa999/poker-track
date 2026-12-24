import { httpsCallable } from 'firebase/functions'
import { functions } from '../firebase.js'

/** @param {string} sessionId @param {string} [settlementId] */
export async function getSettlementAlias(sessionId, settlementId) {
  const data = settlementId === undefined ? { sessionId } : { sessionId, settlementId }
  const result = await httpsCallable(functions, 'getSettlementAlias')(data)
  return /** @type {{ alias: string }} */ (result.data).alias
}

/** @param {string} sessionId @param {string} alias */
export async function setSettlementAlias(sessionId, alias) {
  const result = await httpsCallable(functions, 'setSettlementAlias')({ sessionId, alias })
  return /** @type {{ alias: string }} */ (result.data).alias
}
