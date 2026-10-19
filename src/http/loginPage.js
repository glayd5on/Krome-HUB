/** The only page served before the password: self-contained, so nothing else is exposed. */

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function loginPage({ error = '' } = {}) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#000000">
  <meta name="robots" content="noindex">
  <title>Entrar · Hub do Editor</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@800&family=Inter:opsz,wght@14..32,400..600&display=swap">
  <style>
    :root {
      color-scheme: dark;
      --text: #f5f5f7;
      --text-2: #86868b;
      --text-3: #6e6e73;
      --danger: #ff453a;
      --font: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', system-ui, sans-serif;
      --ease-spring: cubic-bezier(0.3, 1.25, 0.5, 1);
    }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { background: #000; }
    body {
      display: grid;
      grid-template-rows: 1fr auto;
      min-height: 100svh;
      padding: 0 16px;
      color: var(--text);
      font: 17px/1.47 var(--font);
      letter-spacing: -0.022em;
      -webkit-font-smoothing: antialiased;
    }
    main {
      display: grid;
      align-content: center;
      justify-items: center;
      gap: 14px;
      width: 100%;
      max-width: 420px;
      margin: 0 auto;
      text-align: center;
    }
    .wordmark {
      display: inline-flex;
      gap: 0.24em;
      font: 800 44px/1 'Outfit', var(--font);
      letter-spacing: -0.045em;
    }
    .lead { color: var(--text-2); margin-bottom: 18px; }
    form { width: 100%; }
    .field {
      display: flex;
      align-items: center;
      gap: 4px;
      height: 58px;
      padding: 0 7px 0 22px;
      border-radius: 999px;
      background: rgb(29 29 31 / 0.72);
      box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.16);
      transition: box-shadow 0.3s ease, background 0.3s ease;
    }
    .field:focus-within {
      background: rgb(29 29 31 / 0.86);
      box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.6), 0 0 0 5px rgb(255 255 255 / 0.08);
    }
    .field input {
      flex: 1;
      min-width: 0;
      height: 100%;
      padding: 0 8px;
      border: none;
      outline: none;
      background: transparent;
      color: inherit;
      font: inherit;
    }
    .field input::placeholder { color: var(--text-3); }
    .field button {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      flex-shrink: 0;
      border: none;
      border-radius: 50%;
      background: var(--text);
      color: #000;
      cursor: pointer;
      transition: transform 0.45s var(--ease-spring), background 0.2s ease;
    }
    .field button:hover { background: #fff; transform: scale(1.06); }
    .field button:active { transform: scale(0.92); transition-duration: 0.1s; }
    .field svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    .error { min-height: 1.47em; color: var(--danger); font-size: 14px; }
    :focus-visible { outline: 2px solid rgb(255 255 255 / 0.8); outline-offset: 3px; }
    footer { padding: 24px 0; color: var(--text-3); font-size: 12px; text-align: center; }
    footer strong { color: var(--text-2); font-weight: 600; }
  </style>
</head>
<body>
  <main>
    <h1 class="wordmark" aria-label="Hub do Editor"><span>hub</span><span>do</span><span>editor</span></h1>
    <p class="lead">Digite a senha para entrar.</p>
    <form method="post" action="/login">
      <label class="field">
        <input type="password" name="password" placeholder="Senha" aria-label="Senha" autocomplete="current-password" required autofocus>
        <button type="submit" aria-label="Entrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13.5"/><path d="m13 6 6 6-6 6"/></svg></button>
      </label>
    </form>
    <p class="error" role="alert">${escapeHtml(error)}</p>
  </main>
  <footer>UX Design por <strong>Glaydson Andrade</strong></footer>
</body>
</html>
`;
}
