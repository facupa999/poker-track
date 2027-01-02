import { formatMoney } from './format.js'
import { timestampMillis } from './playerStats.js'

/** @type {Record<string, string>} */
const titles = {
  session_created: 'Partida creada', session_closed: 'Partida cerrada', session_cancelled: 'Partida anulada',
  session_unrecorded: 'Partida cerrada sin fichas finales',
  player_added: 'Jugador agregado', player_removed: 'Jugador quitado de la mesa',
  guest_linked: 'Asiento de invitado vinculado',
  admin_changed: 'Administración transferida', player_reactivated: 'Jugador reactivado',
  closing_started: 'Cierre iniciado', closing_cancelled: 'Cierre cancelado', cashouts_saved: 'Fichas finales guardadas',
  buyin_created: 'Compra registrada', buyin_confirmed: 'Compra confirmada', buyin_rejected: 'Compra rechazada', buyin_cancelled: 'Compra anulada',
  exit_created: 'Salida solicitada', exit_confirmed: 'Salida confirmada', exit_rejected: 'Salida rechazada', exit_corrected: 'Fichas de salida corregidas',
  advance_created: 'Pago anticipado declarado', advance_confirmed: 'Pago anticipado recibido', advance_cancelled: 'Pago anticipado cancelado', advance_corrected: 'Receptor del pago corregido',
  settlement_paid: 'Transferencia marcada como pagada', settlement_reopened: 'Marca de pago deshecha',
  settlement_cash_recorded: 'Pago en efectivo registrado', settlement_cash_cancelled: 'Registro de efectivo anulado',
}
/** @param {ActivityEvent} event */
export const activityTitle = (event) => titles[event.type] || 'Movimiento registrado'
/** @param {string} type */
export const activityCategory = (type) => type.startsWith('buyin_') ? 'buyins' : type.startsWith('exit_') ? 'exits' : /^(advance|settlement)_/.test(type) ? 'payments' : 'table'

/** @param {Pick<ActivityEvent, 'type'|'details'|'legacy'>} event */
export function activityDescription(event) {
  const d = event.details || {}
  const parts = []
  if (d.playerName) parts.push(d.playerName)
  if (d.toName) parts.push(d.fromName ? `Receptor: ${d.fromName} → ${d.toName}` : `Para: ${d.toName}`)
  if (typeof d.amount === 'number') parts.push(typeof d.previousAmount === 'number' ? `${formatMoney(d.previousAmount)} → ${formatMoney(d.amount)}` : formatMoney(d.amount))
  if (d.initial) parts.push('Entrada inicial automática')
  else if (event.type === 'buyin_created' && !event.legacy) parts.push(d.status === 'confirmed' ? 'Confirmada al cargar' : 'Solicitud registrada')
  if (typeof d.transfers === 'number') parts.push(`${d.transfers} transferencias`)
  if (d.preservedCashouts) parts.push(`${d.preservedCashouts} ${d.preservedCashouts === 1 ? 'monto conservado' : 'montos conservados'} como borrador`)
  if (d.discardedCashouts) parts.push(`${d.discardedCashouts} montos descartados`)
  return parts.join(' · ')
}

// Legacy records only expose known facts. Missing actors/timestamps remain unknown.
/** @param {{ events: ActivityEvent[], session: Partial<PokerSession> & { id: string }, buyins?: (Partial<Buyin> & {id: string})[], cashouts?: Cashout[], earlyExits?: ExitRecord[], advancePayments?: PaymentRecord[], settlements?: (Partial<Payment> & {id: string})[] }} options */
export function buildActivity({ events, session, buyins = [], cashouts = [], earlyExits = [], advancePayments = [], settlements = [] }) {
  /** @type {ActivityEvent[]} */
  const legacy = []
  /** @param {string | null | undefined} id */
  const name = (id) => session.players?.find((player) => (player.userId || player.playerId || player.displayName) === id)?.displayName || ''
  /** @param {string} type @param {string} entityId @param {DateValue} occurredAt @param {string | null | undefined} actorId @param {ActivityDetails} [details] */
  const add = (type, entityId, occurredAt, actorId, details = {}) => legacy.push({
    id: `legacy:${type}:${entityId}`, type, entityId, occurredAt: occurredAt || null,
    actorId: actorId || null, actorName: name(actorId) || 'Autor no registrado', details, legacy: true,
  })
  add('session_created', session.id, session.createdAt, session.createdBy)
  if (session.status === 'closed') add('session_closed', session.id, session.closedAt, session.closedBy)
  for (const item of buyins) {
    const details = { playerName: name(item.playerId) || item.playerDisplayName || 'Jugador', amount: item.amount, initial: Boolean(item.isInitial) }
    add('buyin_created', item.id, item.createdAt, item.addedBy, details)
    if (item.resolvedAt || (!item.isInitial && item.confirmedAt && timestampMillis(item.confirmedAt) !== timestampMillis(item.createdAt))) {
      add(item.status === 'rejected' ? 'buyin_rejected' : 'buyin_confirmed', item.id, item.resolvedAt || item.confirmedAt, item.resolvedBy, details)
    } else if (item.status === 'rejected') add('buyin_rejected', item.id, null, null, details)
    if (item.status === 'cancelled') add('buyin_cancelled', item.id, item.cancelledAt, item.cancelledBy, { ...details, reason: item.cancelReason || '' })
  }
  for (const item of earlyExits) {
    const details = { playerName: name(item.playerId) || item.playerDisplayName || 'Jugador', amount: item.cashoutAmount }
    add(item.correctionOf ? 'exit_corrected' : 'exit_created', item.id, item.createdAt, item.createdBy, details)
    if (item.confirmedAt && !item.correctionOf) add(item.status === 'rejected' ? 'exit_rejected' : 'exit_confirmed', item.id, item.confirmedAt, item.confirmedBy, details)
  }
  for (const item of advancePayments) {
    const details = { playerName: name(item.fromPlayerId) || item.fromPlayerDisplayName || 'Jugador', toName: name(item.toPlayerId) || item.toPlayerDisplayName || 'Jugador', amount: item.amount }
    if (item.method === 'cash' && item.sourceSettlementId) {
      add('settlement_cash_recorded', item.sourceSettlementId, item.createdAt, item.createdBy, details)
      continue
    }
    add(item.correctionOf ? 'advance_corrected' : 'advance_created', item.id, item.createdAt, item.createdBy, details)
    if (item.resolvedAt) add(item.status === 'cancelled' ? 'advance_cancelled' : 'advance_confirmed', item.id, item.resolvedAt, item.resolvedBy, details)
  }
  // A cash-out set can be replaced: use server events when available, otherwise show only the saved snapshot.
  if (!events.some((event) => event.type === 'cashouts_saved') && cashouts.length) {
    add('cashouts_saved', session.id, cashouts[0].createdAt, cashouts[0].addedBy, {
      amounts: cashouts.map((item) => ({ playerName: name(item.playerId) || 'Jugador', amount: item.amount })),
    })
  }
  for (const item of settlements) {
    if (events.some((event) => event.entityId === item.id && event.type.startsWith('settlement_'))) continue
    if (item.status === 'paid') add(item.method === 'cash' ? 'settlement_cash_recorded' : 'settlement_paid', item.id, item.updatedAt, item.updatedBy, { playerName: name(item.fromPlayerId), toName: name(item.toPlayerId), amount: item.amount })
  }
  const recorded = new Set(events.map((event) => `${event.type}:${event.entityId}`))
  return [...events, ...legacy.filter((event) => !recorded.has(`${event.type}:${event.entityId}`))]
    .sort((a, b) => (timestampMillis(b.occurredAt) ?? -Infinity) - (timestampMillis(a.occurredAt) ?? -Infinity) || a.id.localeCompare(b.id))
}
