import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

const email = 'facundo.pazabella99@gmail.com'
const projectId = process.argv[2]

if (!projectId || process.argv.length !== 3) {
  console.error('Uso: npm --prefix functions run grant:global-admin -- <id-del-proyecto>')
  process.exitCode = 1
} else {
  try {
    const auth = getAuth(initializeApp({ credential: applicationDefault(), projectId }))
    const user = await auth.getUserByEmail(email)
    if (user.disabled) throw new Error(`La cuenta ${email} está deshabilitada`)
    if (user.customClaims?.globalAdmin !== true) {
      await auth.setCustomUserClaims(user.uid, { ...user.customClaims, globalAdmin: true })
    }
    console.log(`Administrador global habilitado para ${email} en ${projectId}.`)
  } catch (cause) {
    console.error(`No se pudo habilitar el rol: ${cause.message}`)
    process.exitCode = 1
  }
}
