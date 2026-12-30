<script>
  import { onMount } from 'svelte'

  let { title, onClose, closeDisabled = false, children } = $props()
  /** @type {HTMLElement} */
  let dialog
  // Selecting text inside and releasing outside must not close the dialog.
  let pressedOutside = false
  const titleId = `modal-${crypto.randomUUID()}`

  onMount(() => {
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    queueMicrotask(() => dialog?.focus())
    return () => {
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  })

  /** @param {KeyboardEvent} event */
  function handleKeydown(event) {
    if (event.key === 'Escape' && !closeDisabled) {
      event.preventDefault()
      onClose?.()
      return
    }
    if (event.key !== 'Tab') return

    const focusable = [...dialog.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    )].filter((element) => element instanceof HTMLElement).filter((element) => !element.matches(':disabled') && element.tabIndex >= 0 && element.getClientRects().length > 0)
    if (focusable.length === 0) {
      event.preventDefault()
      dialog.focus()
      return
    }
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!(document.activeElement instanceof HTMLElement) || !focusable.includes(document.activeElement)) {
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target.focus()
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
</script>

<div
  class="overlay"
  role="presentation"
  onpointerdown={(event) => pressedOutside = event.target === event.currentTarget}
  onclick={(event) => {
    if (pressedOutside && event.target === event.currentTarget && !closeDisabled) onClose?.()
  }}
>
  <div
    bind:this={dialog}
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-labelledby={titleId}
    tabindex="-1"
    onkeydown={handleKeydown}
  >
    <h2 id={titleId}>{title}</h2>
    {@render children?.()}
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    background: rgba(3, 18, 14, 0.68);
    backdrop-filter: blur(6px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 100;
    padding: 1rem;
  }

  .modal {
    background: var(--surface);
    color: var(--text);
    border-radius: var(--radius-lg);
    padding: clamp(1.25rem, 5vw, 2rem);
    width: 100%;
    max-width: 480px;
    max-height: 90dvh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    border: 1px solid var(--border);
    box-shadow: var(--shadow-lg);
    outline: none;
  }

  .modal:focus-visible { box-shadow: 0 0 0 3px var(--focus), var(--shadow-lg); }
  h2 { margin: 0; font-size: 1.3rem; letter-spacing: -0.025em; }

  @media (max-width: 520px) {
    .overlay { align-items: flex-end; padding: 0; }
    .modal {
      max-width: none;
      max-height: 92dvh;
      padding: 1.25rem 1rem calc(1.25rem + var(--safe-b));
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      border-bottom: 0;
    }
    .modal::before { content: ''; width: 42px; height: 4px; margin: -0.3rem auto 0.1rem; border-radius: 999px; background: var(--border-strong); }
  }
</style>
