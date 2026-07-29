<script>
  import { link, push } from 'svelte-spa-router'
  import { register } from '../lib/auth.js'
  let displayName = $state('')
  let email = $state('')
  let password = $state('')
  let error = $state('')
  let loading = $state(false)

  async function handleSubmit(e) {
    e.preventDefault()
    loading = true
    error = ''
    try { await register(email, password, displayName); push('/dashboard') }
    catch (err) { error = err.message }
    finally { loading = false }
  }
</script>

<div class="auth-page">
  <div class="auth-card">
    <h1>Poker Track</h1>
    <p class="sub">Creá tu cuenta</p>
    <form onsubmit={handleSubmit}>
      {#if error}<p class="error">{error}</p>{/if}
      <input type="text" bind:value={displayName} placeholder="Nombre de usuario" required />
      <input type="email" bind:value={email} placeholder="Email" required />
      <input type="password" bind:value={password} placeholder="Contraseña" required />
      <button type="submit" disabled={loading}>{loading ? 'Registrando...' : 'Registrarse'}</button>
      <a href="/login" use:link>¿Ya tenés cuenta? Ingresá</a>
    </form>
  </div>
</div>

<style>
  .auth-page {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100dvh;
    padding: 1.5rem;
  }

  .auth-card {
    width: 100%;
    max-width: 380px;
    text-align: center;
  }

  h1 { font-size: 1.8rem; color: var(--primary); margin-bottom: 0.25rem; }
  .sub { color: var(--text-secondary); margin-bottom: 1.5rem; }

  form { display: flex; flex-direction: column; gap: 0.75rem; }

  input {
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    font-size: 1rem;
    background: var(--surface);
  }

  button {
    padding: 0.75rem;
    background: var(--primary);
    color: white;
    border: none;
    border-radius: var(--radius-sm);
    font-size: 1rem;
    font-weight: 600;
  }

  button:disabled { opacity: 0.6; }

  .error {
    color: var(--danger);
    font-size: 0.85rem;
    background: var(--danger-bg);
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-sm);
  }

  a { font-size: 0.9rem; color: #3b82f6; }
</style>
