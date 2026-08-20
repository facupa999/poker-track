<script>
  import { onMount } from 'svelte'

  let { title, onClose, closeDisabled = false, children } = $props()
  let dialog
  const titleId = `modal-${crypto.randomUUID()}`

  onMount(() => {
    const previousFocus = document.activeElement
    queueMicrotask(() => dialog?.focus())
    return () => previousFocus?.focus?.()
  })

  function handleKeydown(event) {
    if (event.key === 'Escape' && !closeDisabled) {
      event.preventDefault()
      onClose?.()
      return
    }
    if (event.key !== 'Tab') return

    const focusable = [...dialog.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    )]
    if (focusable.length === 0) {
      event.preventDefault()
      return
    }
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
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
  onclick={() => !closeDisabled && onClose?.()}
>
  <div
    bind:this={dialog}
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-labelledby={titleId}
    tabindex="-1"
    onclick={(event) => event.stopPropagation()}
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
    background: rgba(0,0,0,0.55);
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
    padding: 1.5rem;
    width: 100%;
    max-width: 480px;
    max-height: 90dvh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    box-shadow: var(--shadow-lg);
    outline: none;
  }

  .modal:focus-visible { box-shadow: 0 0 0 3px var(--focus), var(--shadow-lg); }
  h2 { margin: 0; font-size: 1.15rem; }
</style>
