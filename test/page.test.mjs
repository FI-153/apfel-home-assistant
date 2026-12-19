import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODES, contextWindow, threshold, normalize, functionsYaml, buildSteps } from '../docs/app.js';

const mac = { macos: '27', chip: 'm3', memory: 'ge12' };
const values = { ip: '10.0.0.5', port: '11435', token: 'abc' };
const empty = { ip: '', port: '', token: '' };
const steps = (mode, extra = {}) => buildSteps({ ...mac, ...values, mode, ...extra });
const step = (all, id) => all.find((s) => s.id === id);
const textOf = (s) => [s.title, s.text, ...s.blocks.flatMap((b) => [b.label, b.code])].join('\n');

test('8192-token window only on macOS 27 with M3 or newer and 12 GB or more', () => {
  assert.equal(contextWindow({ macos: '27', chip: 'm3', memory: 'ge12' }), 8192);
  assert.equal(contextWindow({ macos: '27', chip: 'm3', memory: 'lt12' }), 4096);
  assert.equal(contextWindow({ macos: '27', chip: 'm2', memory: 'ge12' }), 4096);
  assert.equal(contextWindow({ macos: '26', chip: 'm3', memory: 'ge12' }), 4096);
});

test('threshold leaves headroom under the window', () => {
  assert.equal(threshold(8192), 8000);
  assert.equal(threshold(4096), 4000);
});

test('macOS 26 drops device control but keeps search', () => {
  assert.equal(normalize({ ...mac, ...empty, macos: '26', mode: 'control' }).mode, 'chat');
  assert.equal(normalize({ ...mac, ...empty, macos: '26', mode: 'control-search' }).mode, 'chat-search');
  assert.equal(normalize({ ...mac, ...empty, macos: '27', mode: 'control' }).mode, 'control');
});

test('pasted values are trimmed', () => {
  const s = normalize({ ...mac, mode: 'chat', ip: ' 10.0.0.5\n', port: '11435 ', token: '\tabc ' });
  assert.deepEqual([s.ip, s.port, s.token], ['10.0.0.5', '11435', 'abc']);
});

test('chat modes get an empty Functions list', () => {
  assert.equal(functionsYaml('chat', values), '[]');
  assert.equal(functionsYaml('chat-search', values), '[]');
});

test('control gets execute_services only', () => {
  const yaml = functionsYaml('control', values);
  assert.match(yaml, /name: execute_services/);
  assert.doesNotMatch(yaml, /web_search/);
});

test('control-search adds web_search with the Mac values', () => {
  const yaml = functionsYaml('control-search', values);
  assert.match(yaml, /name: execute_services/);
  assert.match(yaml, /name: web_search/);
  assert.match(yaml, /resource: http:\/\/10\.0\.0\.5:11435\/v1\/chat\/completions/);
  assert.match(yaml, /Authorization: Bearer abc/);
  assert.match(yaml, /SEARCH_FAILED/);
});

test('empty values render as placeholders, never undefined', () => {
  const all = buildSteps({ ...mac, ...empty, mode: 'control-search' }).map(textOf).join('\n');
  assert.match(all, /http:\/\/<your-mac-ip>:<port>\/v1/);
  assert.match(all, /Bearer <token>/);
  assert.doesNotMatch(all, /undefined/);
});

test('install trusts the formula, and only search modes add apfel-mcp and web-search on', () => {
  for (const mode of ['chat', 'control']) {
    const code = textOf(step(steps(mode), 'install'));
    assert.match(code, /brew trust --formula fi-153\/tap\/apfel-home-assistant/);
    assert.doesNotMatch(code, /apfel-mcp|web-search on/);
  }
  for (const mode of ['chat-search', 'control-search']) {
    const code = textOf(step(steps(mode), 'install'));
    assert.match(code, /brew trust --formula arthur-ficial\/tap\/apfel-mcp/);
    assert.match(code, /apfel-home-assistant web-search on/);
  }
});

test('integration step shows the base URL and API key', () => {
  const text = textOf(step(steps('chat'), 'integration'));
  assert.match(text, /http:\/\/10\.0\.0\.5:11435\/v1/);
  assert.match(text, /abc/);
});

test('options show the threshold, and Use Tools is on only for control modes', () => {
  assert.match(textOf(step(steps('chat'), 'options')), /8000/);
  assert.match(textOf(step(steps('chat', { chip: 'm2' }), 'options')), /4000/);
  for (const mode of ['chat', 'chat-search']) assert.match(textOf(step(steps(mode), 'options')), /Use Tools: off/);
  for (const mode of ['control', 'control-search']) assert.match(textOf(step(steps(mode), 'options')), /Use Tools: on/);
});

test('chat modes append the chat lines, control modes only delete', () => {
  const chat = textOf(step(steps('chat'), 'prompt'));
  const control = textOf(step(steps('control'), 'prompt'));
  for (const t of [chat, control]) assert.match(t, /Do not execute service without user's confirmation\./);
  assert.match(chat, /Keep your answers below 100 tokens\./);
  assert.doesNotMatch(control, /Keep your answers below 100 tokens\./);
});

test('a pasted Base URL in the IP field keeps only the host, and fills an empty port', () => {
  const s = normalize({ ...mac, mode: 'chat', ip: 'http://10.0.0.5:11434/v1', port: '', token: '' });
  assert.deepEqual([s.ip, s.port], ['10.0.0.5', '11434']);
  const t = normalize({ ...mac, mode: 'chat', ip: '10.0.0.5:11434', port: '11436', token: '' });
  assert.deepEqual([t.ip, t.port], ['10.0.0.5', '11436']);
});

test('web_search waits longer than the MCP timeout and survives error responses', () => {
  const yaml = functionsYaml('control-search', values);
  assert.match(yaml, /timeout: 60/);
  assert.match(yaml, /value_json\.choices is defined/);
});

test('search modes warn on a 4096-token window only', () => {
  assert.match(textOf(step(steps('chat-search', { chip: 'm2' }), 'functions')), /4096-token/);
  assert.doesNotMatch(textOf(step(steps('chat-search'), 'functions')), /4096-token/);
});

test('non-search modes tell how to turn web search off', () => {
  assert.match(textOf(step(steps('chat'), 'install')), /web-search off/);
  assert.doesNotMatch(textOf(step(steps('chat-search'), 'install')), /web-search off/);
});

test('control-search warns about devices that web text could reach', () => {
  assert.match(textOf(step(steps('control-search'), 'functions')), /locks/);
});

test('search modes ask the search tool for 3 results', () => {
  const ask = /When you use the search tool, always ask for 3 results\./;
  assert.match(textOf(step(steps('chat-search'), 'prompt')), ask);
  assert.doesNotMatch(textOf(step(steps('chat'), 'prompt')), ask);
  assert.match(functionsYaml('control-search', values), ask);
});

test('a failed search suggests other words, not only the connection', () => {
  const yaml = functionsYaml('control-search', values);
  assert.match(yaml, /I couldn't get an answer from the web\. Try other words, or check the Mac's internet connection\./);
  assert.doesNotMatch(yaml, /can't reach the web/);
  for (const mode of ['chat-search', 'control-search']) {
    assert.match(textOf(step(steps(mode), 'functions')), /Some sites block web search/);
  }
});

test('Functions blocks avoid the YAML warning of the Home Assistant template field', () => {
  // The words that ha-selector-template.ts warns about.
  for (const mode of Object.keys(MODES)) {
    for (const word of ['template:', 'sensor:', 'state:', 'trigger: template']) {
      assert.ok(!functionsYaml(mode, values).includes(word), `${mode} contains ${word}`);
    }
  }
});

test('control modes swap in a device list with an area column', () => {
  for (const mode of ['control', 'control-search']) {
    const text = textOf(step(steps(mode), 'prompt'));
    assert.match(text, /entity_id,name,state,area,aliases/);
    assert.match(text, /area_name\(entity\.entity_id\) or ''/);
  }
  for (const mode of ['chat', 'chat-search']) {
    assert.doesNotMatch(textOf(step(steps(mode), 'prompt')), /area_name/);
  }
});

test('control-search warns while a Functions value is still a placeholder', () => {
  const warn = /Fill in IP, port and token above first/;
  for (const key of ['ip', 'port', 'token']) {
    assert.match(textOf(step(steps('control-search', { [key]: '' }), 'functions')), warn);
  }
  assert.doesNotMatch(textOf(step(steps('control-search'), 'functions')), warn);
  assert.doesNotMatch(textOf(step(steps('control', { ip: '' }), 'functions')), warn);
});
