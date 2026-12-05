/**
 * Small DOM and browser helpers shared by the questionnaire and results pages.
 * All dynamic text is inserted with textContent, never HTML strings.
 */

export function el(tag, options = {}, children = []) {
  const node = document.createElement(tag);

  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = String(options.text);
  if (options.id) node.id = options.id;

  if (options.attrs) {
    for (const [name, value] of Object.entries(options.attrs)) {
      if (value === null || value === undefined || value === false) continue;
      node.setAttribute(name, value === true ? "" : String(value));
    }
  }

  if (options.dataset) {
    for (const [name, value] of Object.entries(options.dataset)) {
      if (value !== undefined && value !== null) node.dataset[name] = String(value);
    }
  }

  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    node.append(
      typeof child === "string" ? document.createTextNode(child) : child,
    );
  }

  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function show(node) {
  if (node) node.hidden = false;
}

export function hide(node) {
  if (node) node.hidden = true;
}

export function setNotice(node, message, tone = "info") {
  if (!node) return;
  node.classList.toggle("notice--warning", tone === "warning");
  node.textContent = message;
  node.hidden = !message;
}

export function showErrorPanel(
  container,
  { kicker = "Questionnaire error", title, message, issues = [] },
) {
  if (!container) return;
  clear(container);
  container.append(
    el("p", { className: "error-kicker", text: kicker }),
    el("h2", { className: "error-title", text: title }),
  );
  if (message) container.append(el("p", { text: message }));
  if (issues.length) {
    const list = el("ul", { className: "error-list" });
    for (const issue of issues) {
      list.append(el("li", { text: issue }));
    }
    container.append(list);
  }
  container.hidden = false;
}

export function formatClock(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "just now";
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatDateTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path.
  }

  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

export function downloadText(filename, content, mime = "text/plain") {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  globalThis.setTimeout?.(() => URL.revokeObjectURL(url), 1000);
}
