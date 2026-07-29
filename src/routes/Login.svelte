<script>
  import { link, push } from 'svelte-spa-router'
  import { login, loginWithGoogle } from '../lib/auth.js'
  let email = $state('')
  let password = $state('')
  let error = $state('')
  let loading = $state(false)

  async function handleSubmit(e) {
    e.preventDefault()
    loading = true
    error = ''
    try { await login(email, password); push('/dashboard') }
    catch (err) { error = err.message }
    finally { loading = false }
  }

  async function handleGoogle() {
    error = ''
    try { await loginWithGoogle(); push('/dashboard') }
    catch (err) { error = err.message }
  }
</script>

<div class="auth-page">
  <div class="auth-card">
    <h1>Poker Track</h1>
    <p class="sub">Ingresá a tu cuenta</p>
    <form onsubmit={handleSubmit}>
      {#if error}<p class="error">{error}</p>{/if}
      <input type="email" bind:value={email} placeholder="Email" required />
      <input type="password" bind:value={password} placeholder="Contraseña" required />
      <button type="submit" disabled={loading}>{loading ? 'Ingresando...' : 'Ingresar'}</button>
      <div class="divider">o</div>
      <button type="button" class="google-btn" onclick={handleGoogle}>Ingresar con Google</button>
      <a href="/register" use:link>¿No tenés cuenta? Registrate</a>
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

  .google-btn {
    background: white;
    color: #333;
    border: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
  }

  .divider {
    display: flex;
    align-items: center;
    gap: 1rem;
    color: var(--text-secondary);
    font-size: 0.85rem;
  }
  .divider::before, .divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--border);
  }

  .error {
    color: var(--danger);
    font-size: 0.85rem;
    background: var(--danger-bg);
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-sm);
  }

  a { font-size: 0.9rem; color: #3b82f6; }
</style>
