import { api } from './api.js';
import { cloneTemplate, refs } from './dom.js';
import { toast, toastError } from './toast.js';

/** Instagram login session (cookies) panel at the top of the Instagram tab. */
export function mountInstagramSession(slot) {
  slot.append(cloneTemplate('instagram-session-template'));
  const ui = refs(slot);
  const cookiesField = ui.form.elements.cookies;

  function setOpen(open) {
    ui.form.hidden = !open;
    ui.toggle.setAttribute('aria-expanded', String(open));
    if (open) cookiesField.focus();
  }

  async function refresh() {
    try {
      const { configured, updatedAt } = await api.instagramSession.get();
      ui.dot.classList.toggle('is-active', configured);
      ui.status.textContent = configured
        ? `Sessão ativa · salva em ${new Date(updatedAt).toLocaleDateString('pt-BR')}`
        : 'Sem sessão · Reels públicos funcionam sem login';
      ui.remove.hidden = !configured;
    } catch {
      ui.status.textContent = 'Não foi possível verificar a sessão.';
    }
  }

  ui.toggle.addEventListener('click', () => setOpen(ui.form.hidden));

  ui.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api.instagramSession.save(cookiesField.value);
      ui.form.reset();
      setOpen(false);
      toast('Sessão do Instagram salva.', { tone: 'success' });
      await refresh();
    } catch (error) {
      toastError(error);
    }
  });

  ui.remove.addEventListener('click', async () => {
    try {
      await api.instagramSession.clear();
      setOpen(false);
      toast('Sessão do Instagram removida.', { tone: 'success' });
      await refresh();
    } catch (error) {
      toastError(error);
    }
  });

  refresh();
  return { open: () => setOpen(true) };
}
