import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

initializeApp()

const messaging = getMessaging()
const db = getFirestore()

export const notifyBuyin = onDocumentCreated('buyins/{buyinId}', async (event) => {
  const buyin = event.data.data()
  if (buyin.status !== 'pending') return

  const session = await db.collection('sessions').doc(buyin.sessionId).get()
  const sessionData = session.data()
  if (!sessionData) return

  const player = sessionData.players.find((p) => p.userId === buyin.playerId)
  if (!player || !player.userId) return

  const userDoc = await db.collection('users').doc(player.userId).get()
  const user = userDoc.data()
  if (!user?.fcmToken) return

  await messaging.send({
    token: user.fcmToken,
    notification: {
      title: `Compra pendiente en ${sessionData.name || 'partida de poker'}`,
      body: `$${buyin.amount} ARS - Confirmala en la app`,
    },
  })
})

export const notifyRejected = onDocumentUpdated('buyins/{buyinId}', async (event) => {
  const before = event.data.before.data()
  const after = event.data.after.data()
  if (before.status !== 'pending' || after.status !== 'rejected') return

  const session = await db.collection('sessions').doc(after.sessionId).get()
  const sessionData = session.data()
  if (!sessionData) return

  const adminDoc = await db.collection('users').doc(sessionData.createdBy).get()
  const admin = adminDoc.data()
  if (!admin?.fcmToken) return

  await messaging.send({
    token: admin.fcmToken,
    notification: {
      title: 'Compra rechazada',
      body: `${after.playerDisplayName} rechazó una compra de $${after.amount}`,
    },
  })
})
