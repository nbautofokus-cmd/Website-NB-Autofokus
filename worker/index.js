const recipient = 'info@nb-autofokus.de';
const packages = new Map([
  ['', 'Keine Auswahl'], ['S', 'Paket S'], ['M', 'Paket M'], ['L', 'Paket L'],
  ['eventbegleitung', 'Eventbegleitung'], ['custom', 'Individuelle Anfrage'],
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/kontakt') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') {
      return new Response('Bitte das Kontaktformular verwenden.', { status: 405, headers: { Allow: 'POST' } });
    }
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return new Response('Ungültiger Ursprung.', { status: 403 });
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return new Response('Unbekanntes Formularformat.', { status: 415 });
    }
    // URL encoding can expand a single character into multiple bytes.
    const maxBytes = 65536;
    if (Number(request.headers.get('Content-Length')) > maxBytes) {
      return new Response('Die Anfrage ist zu lang.', { status: 413 });
    }
    const reader = request.body?.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let body = '';
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return new Response('Die Anfrage ist zu lang.', { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    const fields = new URLSearchParams(body + decoder.decode());
    const name = fields.get('name')?.trim();
    const email = fields.get('email')?.trim();
    const message = fields.get('message')?.trim() || '';
    const packageId = fields.get('paket') || '';
    const selectedPackage = packages.get(packageId);
    if (!name || name.length > 120 || !email || email.length > 254 ||
        !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(email) ||
        message.length > 5000 || !selectedPackage) {
      return new Response('Bitte gehe zurück und prüfe deine Angaben.', { status: 400 });
    }
    let subject = 'Anfrage bei NB Autofokus';
    if (['S', 'M', 'L'].includes(packageId)) {
      subject = `Shooting-Anfrage bei NB Autofokus – ${selectedPackage}`;
    } else if (packageId === 'eventbegleitung') {
      subject = 'Eventanfrage bei NB Autofokus';
    }
    try {
      await env.EMAIL.send({
        from: 'kontakt@formular.nb-autofokus.de',
        to: recipient,
        replyTo: email,
        subject,
        text: [`Name: ${name}`, `E-Mail: ${email}`, `Paket: ${selectedPackage}`, '', message].join('\n'),
      });
    } catch {
      return new Response('Der Versand ist fehlgeschlagen. Bitte versuche es erneut oder schreibe an info@nb-autofokus.de.', { status: 502 });
    }
    return Response.redirect(new URL('/danke/', url), 303);
  },
};
