/* global Node, document */
/* ==========================================================================
   dom.js — element factory, icon system, CSP-safe style application
   The server sends `style-src 'self'`, so inline style attributes are never
   used: every dynamic value is written through CSSOM (style.setProperty).
   ========================================================================== */

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'g', 'circle', 'rect', 'line', 'polyline', 'polygon', 'text', 'defs', 'clipPath', 'linearGradient', 'stop', 'use', 'tspan']);

/**
 * Hyperscript element factory.
 * props: { class, text, on:{}, attrs:{}, data:{}, aria:{}, vars:{}, ref }
 */
export function h(tag, props = null, ...children) {
  const node = SVG_TAGS.has(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === null || value === undefined || value === false) continue;
      switch (key) {
        case 'class':
          node.setAttribute('class', Array.isArray(value) ? value.filter(Boolean).join(' ') : String(value));
          break;
        case 'text':
          node.textContent = String(value);
          break;
        case 'on':
          for (const [type, handler] of Object.entries(value)) {
            if (typeof handler === 'function') node.addEventListener(type, handler);
            else if (handler) node.addEventListener(type, handler.handler, handler.options);
          }
          break;
        case 'attrs':
          for (const [name, val] of Object.entries(value)) setAttr(node, name, val);
          break;
        case 'data':
          for (const [name, val] of Object.entries(value)) {
            if (val === null || val === undefined || val === false) continue;
            node.dataset[name] = String(val);
          }
          break;
        case 'aria':
          for (const [name, val] of Object.entries(value)) setAttr(node, `aria-${name}`, val);
          break;
        case 'vars':
          setVars(node, value);
          break;
        case 'ref':
          if (typeof value === 'function') value(node);
          break;
        default:
          setAttr(node, key, value);
      }
    }
  }
  append(node, children);
  return node;
}

function setAttr(node, name, value) {
  if (value === null || value === undefined || value === false) {
    node.removeAttribute(name);
    return;
  }
  if (value === true) {
    node.setAttribute(name, '');
    return;
  }
  node.setAttribute(name, String(value));
}

export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

export function setVars(node, vars) {
  for (const [name, value] of Object.entries(vars)) {
    if (value === null || value === undefined) node.style.removeProperty(name.startsWith('--') ? name : `--${name}`);
    else node.style.setProperty(name.startsWith('--') ? name : `--${name}`, String(value));
  }
  return node;
}
