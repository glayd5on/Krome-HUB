import { toast, toastError } from './toast.js';

/**
 * Wires a link form: submit/Enter analyses the link, "Colar" pastes from the
 * clipboard and analyses straight away, example chips fill in a link.
 *
 * @param {object} ui  form, input, paste and submit elements, plus optional examples
 * @param {(url: string) => Promise<void>} onSubmit
 */
export function bindUrlForm({ form, input, paste, submit, examples }, onSubmit) {
  let busy = false;

  async function analyze(url = input.value) {
    const link = url.trim();
    if (!link) {
      toast('Cole um link primeiro.', { tone: 'error' });
      input.focus();
      return;
    }
    if (busy) return;

    input.value = link;
    setBusy(true);
    try {
      await onSubmit(link);
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  }

  function setBusy(value) {
    busy = value;
    submit.disabled = value;
    submit.classList.toggle('is-loading', value);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    analyze();
  });

  paste.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) analyze(text);
      else toast('A área de transferência está vazia.', { tone: 'error' });
    } catch {
      input.focus();
      toast('Não foi possível ler a área de transferência — use Ctrl+V no campo.', { tone: 'error' });
    }
  });

  examples?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-example-url]');
    if (chip) analyze(chip.dataset.exampleUrl);
  });

  return { analyze };
}
