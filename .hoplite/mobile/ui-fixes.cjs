#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const acorn = require('../animation-tools/node_modules/acorn');

const args = process.argv.slice(2);
if (!args[0]) {
  console.error('Usage: node .hoplite/mobile/ui-fixes.cjs <input-file> [output-file]');
  process.exit(2);
}

const inputPath = path.resolve(args[0]);
const outputPath = args[1] ? path.resolve(args[1]) : null;
if (outputPath && inputPath === outputPath) {
  console.error('Choose a separate output path; the input file is never overwritten.');
  process.exit(2);
}

function parse(source, filename) {
  try {
    return acorn.parse(source, {
      ecmaVersion: 'latest',
      sourceType: 'script',
      allowHashBang: true
    });
  } catch (error) {
    error.message = filename + ': ' + error.message;
    throw error;
  }
}

function walk(node, visit, parent) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach(function (child) { walk(child, visit, parent); });
    return;
  }
  if (typeof node.type === 'string') visit(node, parent);
  Object.keys(node).forEach(function (key) {
    const value = node[key];
    if (value && typeof value === 'object') walk(value, visit, node);
  });
}

function functionNodes(ast, name) {
  const found = [];
  walk(ast, function (node) {
    if (node.type === 'FunctionDeclaration' && node.id && node.id.name === name) {
      found.push(node);
    } else if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier'
      && node.id.name === name && node.init
      && (node.init.type === 'FunctionExpression' || node.init.type === 'ArrowFunctionExpression')) {
      found.push(node.init);
    }
  });
  return found;
}

function propertyName(property) {
  if (!property || property.type !== 'Property') return '';
  if (!property.computed && property.key.type === 'Identifier') return property.key.name;
  if (property.key.type === 'Literal') return String(property.key.value);
  return '';
}

function insertProperties(source, objectNode, properties) {
  if (!properties.length) return source;
  if (!objectNode.properties.length) {
    return source.slice(0, objectNode.start + 1)
      + '\n' + properties.join(',\n') + ',\n'
      + source.slice(objectNode.start + 1);
  }
  const last = objectNode.properties[objectNode.properties.length - 1];
  let comma = last.end;
  while (comma < objectNode.end && /\s/.test(source[comma])) comma++;
  const hasComma = source[comma] === ',';
  const lineStart = source.lastIndexOf('\n', last.start) + 1;
  const indentMatch = source.slice(lineStart, last.start).match(/^[ \t]*/);
  const indent = indentMatch ? indentMatch[0] : '            ';
  const additions = properties.map(function (property) {
    return indent + property;
  }).join(',\n');
  if (hasComma) {
    const cursor = comma + 1;
    return source.slice(0, cursor) + '\n' + additions + ',\n' + source.slice(cursor);
  }
  return source.slice(0, last.end) + ',\n' + additions + ',\n' + source.slice(last.end);
}

function addBridgeGetters(source, ast) {
  const matches = functionNodes(ast, 'createATHRV26WalletBridge');
  if (matches.length !== 1) return source;
  const bridgeNode = matches[0];
  let returnObject = null;
  walk(bridgeNode.body, function (node) {
    if (!returnObject && node.type === 'ReturnStatement'
      && node.argument && node.argument.type === 'ObjectExpression') {
      returnObject = node.argument;
    }
  });
  if (!returnObject) return source;

  const existing = new Set(returnObject.properties.map(propertyName));
  const additions = [];
  const bridgeSource = source.slice(bridgeNode.start, bridgeNode.end);
  if (!existing.has('isReadOnly') && /\bactiveBetSession\b/.test(bridgeSource)) {
    additions.push('isReadOnly: () => Boolean(activeBetSession)');
  }
  if (!existing.has('getDisplayMode') && /\bgetDisplayAmountMode\s*\(/.test(source)) {
    additions.push('getDisplayMode: () => getDisplayAmountMode()');
  }
  if (!existing.has('getDisplayCurrency')
    && /\bgetStakeDisplayCurrencyCode\s*\(/.test(source)
    && /\bgetBetSessionCurrency\s*\(/.test(source)) {
    additions.push('getDisplayCurrency: () => getStakeDisplayCurrencyCode(getBetSessionCurrency())');
  }
  if (!existing.has('isDisplayRateReady')
    && /\bgetEffectiveFiatRate\s*\(/.test(source)
    && /\bgetLocalCurrencyCode\s*\(/.test(source)
    && /\bgetDisplayAmountMode\s*\(/.test(source)) {
    additions.push('isDisplayRateReady: () => getDisplayAmountMode() !== \'LOCAL\' || getEffectiveFiatRate(getLocalCurrencyCode()) > 0');
  }
  return insertProperties(source, returnObject, additions);
}

function replaceOuterDisclosure(source, ast) {
  const matches = functionNodes(ast, 'ensureATHRReplacementWallet');
  if (matches.length !== 1) return source;
  const functionNode = matches[0];
  let target = null;
  walk(functionNode.body, function (node) {
    if (node.type !== 'Literal' || typeof node.value !== 'string') return;
    if (node.value === 'MINES TOOLS · LOCAL DEMO') target = node;
  });
  if (!target) return source;
  return source.slice(0, target.start)
    + "'LOCAL DEMO \\u00B7 NOT REAL FUNDS'"
    + source.slice(target.end);
}

function transform(source, filename) {
  let ast = parse(source, filename);
  const installNodes = functionNodes(ast, 'installATHRV26WalletEditor');
  if (installNodes.length !== 1) {
    throw new Error(filename + ': expected exactly one installATHRV26WalletEditor function.');
  }

  const editorPath = path.join(__dirname, 'compact-editor.js');
  const editorSource = fs.readFileSync(editorPath, 'utf8');
  const editorAst = parse(editorSource, editorPath);
  const editorNodes = functionNodes(editorAst, 'installATHRV26WalletEditor');
  if (editorNodes.length !== 1) {
    throw new Error(editorPath + ': expected exactly one installATHRV26WalletEditor function.');
  }
  const editorNode = editorNodes[0];
  const editorDeclaration = editorSource.slice(editorNode.start, editorNode.end);
  const installNode = installNodes[0];
  let output = source.slice(0, installNode.start)
    + editorDeclaration
    + source.slice(installNode.end);

  ast = parse(output, filename + ' (editor replacement)');
  output = addBridgeGetters(output, ast);
  ast = parse(output, filename + ' (bridge getters)');
  output = replaceOuterDisclosure(output, ast);
  parse(output, filename + ' (final)');
  return output;
}

try {
  const source = fs.readFileSync(inputPath, 'utf8');
  const output = transform(source, inputPath);
  if (outputPath) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, output, 'utf8');
    console.log('Wrote compact wallet candidate: ' + outputPath);
  } else {
    process.stdout.write(output);
  }
} catch (error) {
  console.error(error.message || error);
  process.exitCode = 1;
}
