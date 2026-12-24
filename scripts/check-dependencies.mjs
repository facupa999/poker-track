import { spawnSync } from 'node:child_process'

// npm 11 exports .npmrc's allow-scripts as an environment flag in child
// scripts, then rejects that flag for project audits. Let npm read .npmrc.
const env = { ...process.env }
delete env.npm_config_allow_scripts
for (const cwd of ['.', 'functions']) {
  const { status, error } = spawnSync(process.execPath, [process.env.npm_execpath, 'audit', '--audit-level=high'], {
    cwd, env, stdio: 'inherit',
  })
  if (error) throw error
  if (status !== 0) process.exitCode = status ?? 1
}
