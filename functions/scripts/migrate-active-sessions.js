import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const apply = process.argv.includes('--apply')
const projectFlagIndex = process.argv.indexOf('--project')
const projectFromFlag = projectFlagIndex >= 0 ? process.argv[projectFlagIndex + 1] : null

function defaultProjectId() {
  try {
    const config = JSON.parse(readFileSync(new URL('../../.firebaserc', import.meta.url), 'utf8'))
    return config.projects?.default
  } catch {
    return null
  }
}

const projectId = projectFromFlag || process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || defaultProjectId()
if (!projectId) {
  console.error('No se encontró un proyecto. Indicá --project <id> o configurá .firebaserc.')
  process.exit(1)
}

const applicationDefaultPath = join(process.env.APPDATA || homedir(), 'gcloud', 'application_default_credentials.json')
const hasCredentials = Boolean(process.env.FIRESTORE_EMULATOR_HOST)
  || Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS)
  || existsSync(applicationDefaultPath)
if (!hasCredentials) {
  console.error('Faltan credenciales de Firebase Admin.')
  console.error('Configurá GOOGLE_APPLICATION_CREDENTIALS con una cuenta de servicio o ejecutá `gcloud auth application-default login`.')
  process.exit(1)
}

initializeApp({ credential: applicationDefault(), projectId })
const db = getFirestore()

const report = {
  sessions: 0,
  sessionsToUpdate: 0,
  guestBuyinsToConfirm: 0,
  ambiguousLegacyBuyins: [],
}

try {
  const activeSessions = await db.collection('sessions').where('status', '==', 'active').get()
  for (const sessionDoc of activeSessions.docs) {
    const session = sessionDoc.data()
    const players = [...(session.players || [])]
    const adminProfile = (await db.collection('publicProfiles').doc(session.createdBy).get()).data()
    const adminDisplayName = session.adminDisplayName || adminProfile?.displayName || 'Jugador'
    const updates = {}

    if (!players.some((player) => player.userId === session.createdBy)) {
      players.unshift({ userId: session.createdBy, displayName: adminDisplayName })
      updates.players = players
      updates.playerIds = [...new Set([...(session.playerIds || []), session.createdBy])]
      updates.playerKeys = [...new Set([...(session.playerKeys || []), session.createdBy])]
    }
    if (session.adminDisplayName !== adminDisplayName) updates.adminDisplayName = adminDisplayName

    const guestsById = new Map(players.filter((player) => !player.userId).map((player) => [player.playerId, player]))
    const guestsByName = new Map()
    for (const guest of guestsById.values()) {
      const matches = guestsByName.get(guest.displayName) || []
      matches.push(guest)
      guestsByName.set(guest.displayName, matches)
    }

    const buyins = await db.collection('buyins').where('sessionId', '==', sessionDoc.id).get()
    const batch = db.batch()
    let totalPot = 0
    let hasBuyinUpdate = false
    for (const buyinDoc of buyins.docs) {
      const buyin = buyinDoc.data()
      let guest = guestsById.get(buyin.playerId)
      if (!guest && !buyin.playerId) {
        const candidates = guestsByName.get(buyin.playerDisplayName) || []
        if (candidates.length === 1) guest = candidates[0]
        if (candidates.length > 1) {
          report.ambiguousLegacyBuyins.push({ sessionId: sessionDoc.id, buyinId: buyinDoc.id, name: buyin.playerDisplayName })
          continue
        }
      }
      if (guest && buyin.status === 'pending') {
        batch.update(buyinDoc.ref, {
          playerId: guest.playerId,
          playerDisplayName: guest.displayName,
          status: 'confirmed',
          confirmedAt: FieldValue.serverTimestamp(),
        })
        hasBuyinUpdate = true
        report.guestBuyinsToConfirm++
        totalPot += buyin.amount
      } else if (buyin.status === 'confirmed') {
        totalPot += buyin.amount
      }
    }
    if (session.totalPot !== totalPot) updates.totalPot = totalPot
    if (Object.keys(updates).length > 0) {
      batch.update(sessionDoc.ref, updates)
      report.sessionsToUpdate++
    }
    if (apply && (Object.keys(updates).length > 0 || hasBuyinUpdate)) await batch.commit()
    report.sessions++
  }

  console.log(JSON.stringify({ projectId, mode: apply ? 'apply' : 'dry-run', ...report }, null, 2))
  if (!apply) console.log('Sin cambios. Ejecutá con --apply después de revisar este reporte.')
} catch (error) {
  console.error(`No se pudo ejecutar la migración para ${projectId}: ${error.message}`)
  if (!process.env.FIRESTORE_EMULATOR_HOST && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Configurá GOOGLE_APPLICATION_CREDENTIALS con la ruta de una cuenta de servicio o ejecutá `gcloud auth application-default login`.')
  }
  process.exitCode = 1
}
