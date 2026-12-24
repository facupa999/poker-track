<script>
  import { buildSessionResults } from '../lib/utils/sessionResults.js'

  let { players = [], buyins = [], cashouts = [], earlyExits = [], currentUserId = '', preliminary = false } = $props()

  let rows = $derived(buildSessionResults(players, buyins, cashouts, earlyExits))
  let ownResult = $derived(rows.find((row) => Boolean(currentUserId) && row.playerId === currentUserId))
  let totalBuyins = $derived(rows.reduce((sum, row) => sum + row.buyins, 0))
  let totalCashouts = $derived(rows.reduce((sum, row) => sum + row.cashouts, 0))
  let totalNet = $derived(totalCashouts - totalBuyins)

  /** @param {number} amount */
  const money = (amount) => '$' + Math.abs(amount).toLocaleString('es-AR')
  /** @param {number} amount */
  const signedMoney = (amount) => (amount > 0 ? '+' : amount < 0 ? '-' : '') + money(amount)
</script>

<section class="session-results" aria-labelledby="session-results-title">
  <div class="results-heading">
    <h3 id="session-results-title">{preliminary ? 'Resultados preliminares' : 'Resultados de la partida'}</h3>
    {#if ownResult}
      <p class="own-result" class:gain={ownResult.net > 0} class:loss={ownResult.net < 0}>
        <span>{preliminary ? 'Tu resultado preliminar' : 'Tu resultado'}</span>
        <strong>{signedMoney(ownResult.net)}</strong>
      </p>
    {/if}
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to reach the horizontally scrollable table.) -->
  <div class="table-scroll" tabindex="0" role="region" aria-label="Resultados por jugador">
    <table>
      <thead>
        <tr>
          <th scope="col">Jugador</th>
          <th scope="col" class="amount">Compras</th>
          <th scope="col" class="amount">Fichas retiradas</th>
          <th scope="col" class="amount">Ganancia / p&eacute;rdida</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.playerId)}
          <tr class:mine={Boolean(currentUserId) && row.playerId === currentUserId}>
            <th scope="row">
              <span class="player-name">{row.displayName}</span>
              <span class="player-detail">
                {#if row.seatNumber}Lugar {row.seatNumber}{/if}
                {#if !row.userId}<span>Invitado</span>{/if}
                {#if Boolean(currentUserId) && row.playerId === currentUserId}<span>Vos</span>{/if}
              </span>
            </th>
            <td class="amount">{money(row.buyins)}</td>
            <td class="amount">{money(row.cashouts)}</td>
            <td class="amount result" class:gain={row.net > 0} class:loss={row.net < 0}>{signedMoney(row.net)}</td>
          </tr>
        {/each}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total de la mesa</th>
          <td class="amount">{money(totalBuyins)}</td>
          <td class="amount">{money(totalCashouts)}</td>
          <td class="amount" class:balanced={totalNet === 0} class:loss={totalNet !== 0}>{signedMoney(totalNet)}</td>
        </tr>
      </tfoot>
    </table>
  </div>

  <p class="balance-note" class:balanced={totalNet === 0} class:loss={totalNet !== 0}>
    {totalNet === 0 ? 'Mesa balanceada' : `Diferencia de la mesa: ${signedMoney(totalNet)}`}
  </p>
</section>

<style>
  .session-results { min-width: 0; padding-block: 0.25rem 1rem; }
  .results-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.75rem; }
  h3 { font-size: 1.04rem; font-weight: 700; }
  .own-result { display: flex; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; font-size: 0.85rem; }
  .own-result span { color: var(--text-secondary); }
  .own-result strong { font-size: 1.15rem; font-variant-numeric: tabular-nums; }
  .table-scroll { max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain; }
  table { width: 100%; min-width: 480px; border-collapse: collapse; font-size: 0.9rem; }
  th, td { padding: 0.75rem 0.6rem; border-bottom: 1px solid var(--border); vertical-align: middle; }
  th { text-align: left; }
  th:first-child { padding-left: 0; min-width: 135px; }
  th:last-child, td:last-child { padding-right: 0; }
  thead th { color: var(--text-secondary); font-size: 0.78rem; font-weight: 600; }
  tbody th { font-weight: 600; }
  .player-name { display: block; overflow-wrap: anywhere; }
  .player-detail { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.2rem; color: var(--text-secondary); font-size: 0.75rem; font-weight: 400; }
  .amount { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .result { font-weight: 750; }
  .mine { background: var(--surface-alt); }
  .mine th:first-child { box-shadow: inset 3px 0 var(--focus); padding-left: 0.6rem; }
  tfoot th, tfoot td { padding-block: 0.85rem; font-weight: 700; }
  .gain, .balanced { color: var(--success); }
  .loss { color: var(--danger); }
  .balance-note { margin-top: 0.6rem; font-size: 0.8rem; font-weight: 600; }
  @media (max-width: 480px) {
    th, td { padding-inline: 0.5rem; }
    .results-heading { align-items: flex-start; }
    .own-result { width: 100%; justify-content: space-between; }
  }
</style>
