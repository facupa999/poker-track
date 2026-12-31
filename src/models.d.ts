type DbTime = import('firebase/firestore').Timestamp
type DateValue = Date | { seconds: number, toMillis?: () => number } | null | undefined
type ErrorHandler = (error: Error & { code?: string }) => void
type Listener<T> = (data: T, metadata: import('firebase/firestore').SnapshotMetadata) => void
type ProfileOption = { id: string, displayName: string }
type Player = {
  userId?: string | null
  playerId?: string
  clientKey?: string
  displayName: string
  seatNumber?: number
  latestExitId?: string
  state?: string
}
type Movement = { playerId: string, sessionId?: string, playerDisplayName?: string, createdAt?: DateValue }
type Cashout = Movement & { amount: number, addedBy?: string }
type Buyin = Cashout & {
  status: string
  isInitial?: boolean
  cancellationRequest?: { reason: string }
  cancelReason?: string
  cancelledAt?: DateValue
  cancelledBy?: string
  confirmedAt?: DateValue
  resolvedAt?: DateValue
  resolvedBy?: string
}
type EarlyExit = Movement & {
  status: string
  cashoutAmount: number
  buyinAmount?: number
  result?: number
  rootExitId?: string
  createdBy?: string
  confirmedBy?: string
  confirmedAt?: DateValue
  reenteredAt?: object
  correctionOf?: string
}
type ExitRecord = EarlyExit & { id: string, result: number }
type Payment = {
  fromPlayerId: string
  toPlayerId: string
  fromPlayerDisplayName?: string
  toPlayerDisplayName?: string
  amount: number
  status: string
  method?: string
  createdBy?: string
  createdAt?: DateValue
  updatedAt?: DateValue
  updatedBy?: string
  resolvedBy?: string
  resolvedAt?: DateValue
  sourceSettlementId?: string
  correctionOf?: string
  exitRootId?: string
  exitId?: string
}
type PaymentRecord = Payment & { id: string }
type CashPayment = Pick<Payment, 'fromPlayerId' | 'toPlayerId' | 'amount'> & { sessionId: string, closedAtMs: number | null }
type Transfer = { from: string, to: string, amount: number, status?: string, method?: string, id?: string }
type NamedTransfer = Transfer & { fromName: string, toName: string }
type DisplayTransfer = NamedTransfer & {
  id: string
  fromDisplayName?: string
  toDisplayName?: string
  fromSeatNumber?: number
  toSeatNumber?: number
}
type PlayerTotals = { buyins: number, cashouts: number }
type ResultSession = {
  id: string
  status: string
  players?: Player[]
  groupId?: string
  groupName?: string
  location?: string
  name?: string
  closedAt?: DbTime | null
  playerResults?: Record<string, PlayerTotals>
}
type PokerSession = ResultSession & {
  players: Player[]
  adminId?: string
  createdBy: string
  closedBy?: string
  createdAt?: DbTime
  stage?: string
  stageChangedAt?: DbTime
  adminDisplayName?: string
  cashoutDraft?: Cashout[]
  settlementCount?: number
}
type ResultFilters = { from?: string, to?: string, table?: string }
type ResultRow = PlayerTotals & {
  sessionId: string
  sessionName: string
  sessionLocation: string
  groupId: string
  groupName: string
  players: number
  closedAt: DateValue
  net: number
  unrecorded?: boolean
}
type ResultPage = { rows: ResultRow[], cursor: import('firebase/firestore').QueryDocumentSnapshot | null }
type LiveResults = { rows: ResultRow[], hasMore: boolean, fromCache: boolean }
type TableOption = { value: string, label: string }
type Suggestion = { id: string, status: string, title: string, description: string, createdAt?: DbTime, authorName: string }
type ActivityDetails = {
  playerName?: string
  fromName?: string
  toName?: string
  reason?: string
  amount?: number
  previousAmount?: number
  initial?: boolean
  status?: string
  transfers?: number
  preservedCashouts?: number
  discardedCashouts?: number
  amounts?: { playerName: string, amount: number }[]
}
type ActivityEvent = {
  id: string
  type: string
  entityId: string
  actorName?: string
  actorId?: string | null
  occurredAt?: DateValue
  details?: ActivityDetails
  legacy?: boolean
}
interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
interface Navigator { standalone?: boolean }
interface Window { __deferredPrompt?: InstallPrompt | null }
interface WindowEventMap {
  beforeinstallprompt: InstallPrompt
  'pokertrack:notification-state': CustomEvent<{ userId: string, ready: boolean }>
}
