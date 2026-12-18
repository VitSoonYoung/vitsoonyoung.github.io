(() => {
  const picker = document.querySelector('#website-language');
  const supported = code => code === 'en' || Object.hasOwn(window.rabbitTranslations, code);
  let saved;
  try { saved = localStorage.getItem('rabbit-interface'); } catch {}
  const browser = navigator.language.split('-')[0];
  let language = supported(saved) ? saved : supported(browser) ? browser : 'en';
  const t = window.rabbitTranslate = text => window.rabbitTranslations[language]?.[text] ?? text;
  // Capture source copy once, before practice starts. Never translate lesson targets.
  const nodes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.data.trim() && !node.parentElement.closest('script,svg,select,h1:not(article h1),#words,#keys,#message,#hint')) {
      nodes.push([node, node.data]);
    }
  }
  const attributes = [...document.querySelectorAll('[aria-label],meta[name=description],meta[property^="og:"]')].map(el => {
    const attr = el.hasAttribute('aria-label') ? 'aria-label' : 'content';
    return [el, attr, el.getAttribute(attr)];
  });
  const title = document.title;
  const hero = document.querySelector('.intro h1');
  function apply() {
    document.documentElement.lang = picker.value = language;
    document.title = title.endsWith(' | Type Rabbit') ? t(title.split(' | ')[0]) + ' | Type Rabbit' : t(title);
    for (const [node, source] of nodes) node.data = source.replace(source.trim(), () => t(source.trim()));
    for (const [el, attr, source] of attributes) el.setAttribute(attr, t(source));
    if (hero) {
      const phrase = t('Type a little. Learn a lot.');
      const split = phrase.search(/[.,、]/) + 1;
      hero.firstChild.data = phrase.slice(0, split) + (language === 'ja' ? '' : ' ');
      hero.querySelector('em').firstChild.data = phrase.slice(split).trim();
    }
    window.dispatchEvent(new Event('rabbit-language'));
  }
  picker.addEventListener('change', () => {
    language = picker.value;
    try { localStorage.setItem('rabbit-interface', language); } catch {}
    apply();
    picker.blur();
  });
  apply();
})();
