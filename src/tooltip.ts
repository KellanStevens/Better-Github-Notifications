// Primer may mount a tooltip outside the header after hover begins.
// Preserve the label and shortcut for assistive technology.
const tooltipSelector = 'tool-tip, [role="tooltip"], [class*="prc-Tooltip-Tooltip"]';

export function watchTooltip(button: HTMLAnchorElement) {
  const linked = button.id ? `tool-tip[for="${CSS.escape(button.id)}"]` : null;

  function mark(tip: Element | null) {
    if (tip?.matches(tooltipSelector)) tip.setAttribute('data-inbox-hover-tooltip', '');
  }

  function markLabels() {
    for (const name of ['aria-labelledby', 'aria-describedby']) {
      for (const id of button.getAttribute(name)?.split(/\s+/) ?? []) {
        mark(document.getElementById(id));
      }
    }
    const sibling = button.nextElementSibling;
    if (!sibling?.hasAttribute('for')) mark(sibling);
  }

  markLabels();
  if (linked) document.querySelectorAll(linked).forEach(mark);

  // Inspect only newly inserted subtrees on busy pages such as live action logs.
  const observer = new MutationObserver((records) => {
    if (!button.isConnected) return observer.disconnect();
    for (const record of records) {
      if (record.type === 'attributes') markLabels();
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(tooltipSelector) || node.querySelector(tooltipSelector)) {
          markLabels();
          if (linked && node.matches(linked)) mark(node);
          if (linked) node.querySelectorAll(linked).forEach(mark);
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  observer.observe(button, {
    attributes: true,
    attributeFilter: ['aria-labelledby', 'aria-describedby'],
  });
  button.addEventListener('pointerleave', () => observer.disconnect(), { once: true });
}
