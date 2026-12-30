import { afterEach, describe, expect, it, vi } from 'vitest'
import { discardRequest, pendingRequest, sendRecoverableRequest } from './recoverableRequest.js'

function installStorage() {
  const values = new Map()
  /** @type {Pick<Storage, 'getItem'|'setItem'|'removeItem'>} */
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
  vi.stubGlobal('localStorage', storage)
}

afterEach(() => vi.unstubAllGlobals())

describe('recoverable request', () => {
  it('reuses the persisted ID after a lost response and clears it after acknowledgement', async () => {
    installStorage()
    const data = { hostName: 'Ana', players: [{ userId: 'guest' }] }
    const send = vi.fn().mockRejectedValueOnce({ code: 'functions/unavailable' }).mockResolvedValueOnce('saved')
    await expect(sendRecoverableRequest('create', data, send)).rejects.toMatchObject({ code: 'functions/unavailable' })
    expect(pendingRequest('create')).toEqual(data)
    await expect(sendRecoverableRequest('create', { ...data, hostName: 'Laura' }, send)).rejects.toThrow('operación pendiente')
    await expect(sendRecoverableRequest('create', pendingRequest('create'), send)).resolves.toBe('saved')
    expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0])
    expect(pendingRequest('create')).toBeNull()
  })

  it('retains the retry key across reloads when local storage is full', async () => {
    installStorage()
    vi.stubGlobal('sessionStorage', localStorage)
    vi.stubGlobal('localStorage', { setItem() { throw new Error('quota') }, removeItem() {} })
    const data = { sessionId: 's', amount: 500 }
    const send = vi.fn().mockRejectedValueOnce({ code: 'functions/unavailable' }).mockResolvedValueOnce('ok')
    await expect(sendRecoverableRequest('cash', data, send)).rejects.toMatchObject({ code: 'functions/unavailable' })
    expect(sessionStorage.getItem('cash')).toBeTruthy()
    await sendRecoverableRequest('cash', pendingRequest('cash'), send)
    expect(send.mock.calls[1][0].requestId).toBe(send.mock.calls[0][0].requestId)
    expect(pendingRequest('cash')).toBeNull()
  })

  it('starts a new operation after the user discards an unconfirmed attempt', async () => {
    installStorage()
    const send = vi.fn().mockRejectedValueOnce({ code: 'functions/unavailable' }).mockResolvedValueOnce('saved')
    await expect(sendRecoverableRequest('buyin', { amount: 5000 }, send)).rejects.toMatchObject({ code: 'functions/unavailable' })
    discardRequest('buyin')
    expect(pendingRequest('buyin')).toBeNull()
    await expect(sendRecoverableRequest('buyin', { amount: 2000 }, send)).resolves.toBe('saved')
    expect(send.mock.calls[1][0].requestId).not.toBe(send.mock.calls[0][0].requestId)
  })

  it('allows a corrected submission after a definitive rejection', async () => {
    installStorage()
    const send = vi.fn().mockRejectedValueOnce({ code: 'functions/invalid-argument' }).mockResolvedValueOnce('saved')
    await expect(sendRecoverableRequest('buyin', { amount: -1 }, send)).rejects.toMatchObject({ code: 'functions/invalid-argument' })
    await expect(sendRecoverableRequest('buyin', { amount: 4000 }, send)).resolves.toBe('saved')
    expect(send.mock.calls[1][0].requestId).not.toBe(send.mock.calls[0][0].requestId)
  })
})
