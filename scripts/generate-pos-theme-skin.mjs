#!/usr/bin/env node
/**
 * Generates src/client/features/pos/pos-theme-skin.generated.css.
 *
 * The POS stylesheets hard-code the store's blue brand colour hundreds of times. For the full
 * festive themes (Noel / Tết) every one of those declarations is re-emitted under
 * `html[data-pos-skin]` with the blue replaced by a skin variable (--skin-50 … --skin-700), so the
 * whole POS — including antd portals (modals, drawers) — switches colour consistently.
 *
 * Run after changing the source stylesheets:  node scripts/generate-pos-theme-skin.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// postcss is not a direct dependency; resolve the copy Vite ships with.
const requireFromVite = createRequire(createRequire(import.meta.url).resolve('vite'));
const postcss = requireFromVite('postcss');

/*
 * Every emitted rule gets the same extra specificity (the scope), so the skin wins whatever order
 * the stylesheets load in. To keep the sources' own cascade (paused / warning / disabled states
 * overriding a blue default), rules of the same BEM block that set the same property family are
 * re-emitted too, in source order, even when their colour is not blue.
 */
const SOURCES = [
  'src/client/styles/base.css',
  'src/client/styles/areas.css',
  'src/client/features/pos/mobile-product-picker.css',
  'src/client/features/pos/mobile-add-dish-tab.css',
  'src/client/features/pos/staff-broadcast-modal.css',
];
const OUTPUT = 'src/client/features/pos/pos-theme-skin.generated.css';
const SCOPE = 'html[data-pos-skin]';

const COLOR_RE =
  /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*[\d.]+\s*)?\)/gi;

function parseColor(token) {
  if (token.startsWith('#')) {
    let hex = token.slice(1);
    if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: null,
    };
  }
  const parts = token.match(/[\d.]+/g).map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : null };
}

/** Saturated blues (brand, links, tints) — but not slate greys, which share the hue. */
function isBrandBlue({ r, g, b }) {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const chroma = max - min;
  if (chroma < 0.05) return false;
  const lightness = (max + min) / 2;
  const saturation = chroma / (1 - Math.abs(2 * lightness - 1));
  if (saturation < 0.6) return false;
  let hue;
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  if (max === rn) hue = 60 * (((gn - bn) / chroma) % 6);
  else if (max === gn) hue = 60 * ((bn - rn) / chroma + 2);
  else hue = 60 * ((rn - gn) / chroma + 4);
  if (hue < 0) hue += 360;
  return hue >= 196 && hue <= 232;
}

function skinStep({ r, g, b }) {
  const lightness = (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / 255;
  if (lightness >= 0.955) return 50;
  if (lightness >= 0.9) return 100;
  if (lightness >= 0.8) return 200;
  if (lightness >= 0.64) return 300;
  if (lightness >= 0.42) return 500;
  return 700;
}

function reskinValue(value) {
  let changed = false;
  const next = value.replace(COLOR_RE, (token) => {
    const color = parseColor(token);
    if (!isBrandBlue(color)) return token;
    changed = true;
    const step = skinStep(color);
    return color.a === null ? `var(--skin-${step})` : `rgba(var(--skin-${step}-rgb), ${color.a})`;
  });
  return changed ? next : null;
}

function scopeSelector(selector) {
  const scope = SCOPE;
  return selector
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      if (part === ':root' || part === 'html') return scope;
      if (part.startsWith('html ')) return `${scope} ${part.slice(5)}`;
      return `${scope} ${part}`;
    })
    .join(',\n');
}

const out = postcss.root();
let declarations = 0;
const seen = new Set();

const COLOR_FAMILIES = new Set([
  'color',
  'background',
  'border',
  'box',
  'outline',
  'fill',
  'stroke',
]);
const family = (prop) => prop.split('-')[0];
const setsColor = (value) =>
  new RegExp(COLOR_RE.source, 'i').test(value) ||
  /\b(?:transparent|none|inherit|currentcolor|white|black)\b|var\(/i.test(value);
const blocksOf = (selector) =>
  new Set([...selector.matchAll(/\.([a-z][\w-]*)/gi)].map(([, cls]) => cls.split(/__|--/)[0]));

function emit(rule, decls) {
  const scoped = postcss.rule({ selector: scopeSelector(rule.selector) });
  decls.forEach((decl) => scoped.append(decl));
  // Rebuild the @media / @supports chain around the rule.
  let node = scoped;
  let parent = rule.parent;
  const chain = [];
  while (parent && parent.type === 'atrule') {
    chain.push(`@${parent.name} ${parent.params}`);
    const wrapper = postcss.atRule({ name: parent.name, params: parent.params });
    wrapper.append(node);
    node = wrapper;
    parent = parent.parent;
  }
  const key = `${chain.join('|')}::${scoped.toString()}`;
  if (seen.has(key)) return;
  seen.add(key);
  declarations += decls.length;
  out.append(node);
}

const parsedSources = SOURCES.map((source) =>
  postcss.parse(readFileSync(new URL(source, `file://${root}`), 'utf8'), { from: source }),
);
const isKeyframeStep = (rule) =>
  rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name);

// Pass 1: which (block, property family) pairs carry a blue declaration.
const blueFamilies = new Set();
for (const parsed of parsedSources) {
  parsed.walkRules((rule) => {
    if (isKeyframeStep(rule)) return;
    rule.each((node) => {
      if (node.type !== 'decl' || node.prop.startsWith('--') || !reskinValue(node.value)) return;
      for (const block of blocksOf(rule.selector))
        blueFamilies.add(`${block}::${family(node.prop)}`);
    });
  });
}

// Pass 2: re-emit blue declarations re-coloured, and competing declarations unchanged.
for (const parsed of parsedSources) {
  parsed.walkRules((rule) => {
    if (isKeyframeStep(rule)) return;
    const blocks = [...blocksOf(rule.selector)];
    const decls = [];
    rule.each((node) => {
      if (node.type !== 'decl' || node.prop.startsWith('--')) return;
      const value = reskinValue(node.value);
      if (value) {
        decls.push(postcss.decl({ prop: node.prop, value, important: node.important }));
        return;
      }
      const fam = family(node.prop);
      if (!COLOR_FAMILIES.has(fam)) return;
      if (!setsColor(node.value)) return;
      if (blocks.some((block) => blueFamilies.has(`${block}::${fam}`))) {
        decls.push(postcss.decl({ prop: node.prop, value: node.value, important: node.important }));
      }
    });
    if (decls.length) emit(rule, decls);
  });
}

const header = `/* Generated by scripts/generate-pos-theme-skin.mjs — do not edit by hand.
 * Re-colours every brand-blue declaration of the POS stylesheets for festive skins
 * (html[data-pos-skin]); the palette lives in pos-theme-skins.css. */\n`;
writeFileSync(new URL(OUTPUT, `file://${root}`), header + out.toString() + '\n');
execFileSync('npx', ['prettier', '--write', OUTPUT], { cwd: root, stdio: 'ignore' });
console.log(`Wrote ${OUTPUT}: ${seen.size} rules, ${declarations} declarations.`);
