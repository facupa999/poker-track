<script>
  import { requireUser } from '../lib/auth.js'
  import { getAllPlayerResults } from '../lib/services/statsService.js'
  import { downloadCSV } from '../lib/utils/csv.js'
  import { personalResultsCSV } from '../lib/utils/personalResultsCSV.js'
  import { userFacingError } from '../lib/utils/errors.js'

  let { filters, rows = null } = $props()
  let loading = $state(false)
  let message = $state('')
  let failed = $state(false)

  $effect(() => {
    if (filters) message = ''
  })

  async function download() {
    if (loading) return
    const selected = filters
    loading = true
    message = ''
    failed = false
    try {
      const results = rows || await getAllPlayerResults(requireUser().uid, selected, null, () => selected === filters)
      if (selected !== filters) return
      if (!results.length) {
        message = 'No hay partidas para exportar.'
        return
      }
      const name = [selected.from, selected.to].filter(Boolean).join('_')
      downloadCSV(personalResultsCSV(results), name ? `mis-resultados_${name}.csv` : 'mis-resultados.csv')
      message = 'CSV descargado.'
    } catch (cause) {
      failed = true
      message = userFacingError(cause, 'No se pudo exportar tu historial')
    } finally {
      loading = false
    }
  }
</script>

<div class="export">
  <button type="button" onclick={download} disabled={loading}>{loading ? 'Preparando CSV…' : 'Exportar mis resultados'}</button>
  {#if message}<span role={failed ? 'alert' : 'status'} class:error={failed}>{message}</span>{/if}
</div>

<style>
  .export { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; margin-block: 0.6rem 1rem; }
  button { min-height: 44px; padding: 0.55rem 0.8rem; color: var(--link); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.85rem; font-weight: 650; }
  span { font-size: 0.8rem; color: var(--text-secondary); }
  .error { color: var(--danger); }
</style>
