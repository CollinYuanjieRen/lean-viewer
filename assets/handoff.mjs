/** Copy pointers to the entire proof edition plus the reader's current selection. */
export function mountContextButton(selection) {
  const button = document.getElementById('copy-context');
  const receipt = document.getElementById('context-receipt');
  const status = document.getElementById('context-status');
  const manual = document.getElementById('context-text');
  const base = new URL('.', document.baseURI);
  const loopback = /^(localhost|127(?:\.\d+){3}|\[::1\])$/.test(base.hostname);
  const folder = loopback && document.querySelector('meta[name="lean-viewer-local-folder"]')?.content;
  const pointer = filename => folder ? folder + '/' + filename : new URL(filename, base).href;

  button.disabled = false;
  button.onclick = async () => {
    const {title, term, glossary, name, source, line, commit, paper, topicSource} = selection();
    const text = [
      title,
      folder ? 'Proof folder on this computer: ' + folder : 'Proof website folder: ' + base.href,
      'Reading guide: ' + pointer('CONTEXT.md'),
      ...(glossary ? ['Notation and terminology: ' + pointer('notation.md')] : []),
      'Source index: ' + pointer('sources.md'),
      'Complete proof folder (ZIP): ' + pointer('proof-context.zip'),
      'Selected topic: ' + term,
      ...(name ? ['Selected declaration: ' + name] : []),
      ...(topicSource ? ['Selected topic reference: ' + topicSource] : []),
      ...(source ? ['Pinned Lean source: ' + pointer(source) + (line ? ' (line ' + line + ')' : '')] : []),
      'Current view: ' + location.href,
      'Edition: ' + commit,
      ...(paper ? ['Paper: ' + paper] : []),
    ].join('\n');
    manual.value = text;
    manual.hidden = true;
    receipt.hidden = false;
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = folder ? 'Folder and selection copied.' : 'Website and selection copied.';
    } catch {
      manual.hidden = false;
      manual.focus();
      manual.select();
      status.textContent = 'Select and copy the context below.';
    }
  };
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.context-control')) receipt.hidden = true;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !receipt.hidden) {
      event.preventDefault();
      receipt.hidden = true;
      button.focus();
    }
  }, true);
}
