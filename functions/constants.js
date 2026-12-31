export const INITIAL_BUYIN_AMOUNT = 4000

// Both are over and stay in the history. An 'unrecorded' game closed without final chips, so it has no results:
// every query that adds up money keeps asking only for 'closed'.
export const FINISHED_STATUSES = ['closed', 'unrecorded']
