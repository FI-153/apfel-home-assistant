export const MODES = {
  chat: { label: 'Chat only', control: false, search: false },
  'chat-search': { label: 'Chat + search', control: false, search: true },
  control: { label: 'Chat + control', control: true, search: false },
  'control-search': { label: 'Chat + control + search', control: true, search: true },
};

const EXECUTE_SERVICES = `- spec:
    name: execute_services
    description: Use this function to execute service of devices in Home Assistant.
    parameters:
      type: object
      properties:
        list:
          type: array
          items:
            type: object
            properties:
              domain:
                type: string
                description: The domain of the service
              service:
                type: string
                description: The Home Assistant service to call, e.g. turn_on, turn_off, open_cover, close_cover, set_temperature
              service_data:
                type: object
                description: The service data object to indicate what to control.
                additionalProperties: true
                properties:
                  entity_id:
                    type: string
                    description: The entity_id retrieved from available devices. It must start with domain, followed by dot character.
                  brightness_pct:
                    type: integer
                    description: Light brightness 0-100
                  temperature:
                    type: number
                    description: Target temperature for climate entities
                required:
                - entity_id
            required:
            - domain
            - service
            - service_data
  function:
    type: native
    name: execute_service`;

// Quoted keys: the Home Assistant template field warns about any text that contains template:.
const webSearch = (ip, port, token) => `- spec:
    name: web_search
    description: Search the web for current information, news, and facts.
    parameters:
      type: object
      properties:
        query:
          type: string
          description: The search query
      required:
      - query
  function:
    type: rest
    method: POST
    resource: http://${ip}:${port}/v1/chat/completions
    headers:
      Authorization: Bearer ${token}
      Content-Type: application/json
    "payload_template": >-
      {{ {"model": "apple-foundationmodel", "max_tokens": 150, "messages": [{"role": "system", "content": "Use the search tool to answer. When you use the search tool, always ask for 3 results. If the search tool returns an error, reply with exactly SEARCH_FAILED and nothing else."}, {"role": "user", "content": query}]} | tojson }}
    timeout: 60
    "value_template": >-
      {% if value_json is defined and value_json.choices is defined %}{% set a = value_json.choices[0].message.content %}{{ "I couldn't get an answer from the web. Try other words, or check the Mac's internet connection." if "SEARCH_FAILED" in a else a }}{% else %}Web search is not working. Check the web_search function settings in Home Assistant.{% endif %}`;

const DELETE_LINES = `Do not execute service without user's confirmation.
Do not restate or appreciate what user says, rather make a quick inquiry.`;

const CHAT_LINES = `You will also be asked general knowledge questions which you will answer kindly and concisely.
Do not restate or appreciate what user says, rather make a quick inquiry.
Keep your answers below 100 tokens.`;

const DEVICE_LIST = [
  'Available Devices:',
  '```csv',
  'entity_id,name,state,area,aliases',
  '{% for entity in exposed_entities -%}',
  "{{ entity.entity_id }},{{ entity.name }},{{ entity.state }},{{ area_name(entity.entity_id) or '' }},{{entity.aliases | join('/')}}",
  '{% endfor -%}',
  '```',
].join('\n');

const SEARCH_LINE = 'When you use the search tool, always ask for 3 results.';

export const contextWindow = ({ macos, chip, memory }) =>
  macos === '27' && chip === 'm3' && memory === 'ge12' ? 8192 : 4096;

export const threshold = (window) => (window === 8192 ? 8000 : 4000);

export function normalize(state) {
  const s = { ...state };
  for (const key of ['ip', 'port', 'token']) s[key] = (s[key] ?? '').trim();
  // Users paste the Base URL that setup prints: keep the host, and its port if the port field is empty.
  const pasted = s.ip.match(/^(?:\w+:\/\/)?([^:/\s]+)(?::(\d+))?/);
  if (pasted) {
    s.ip = pasted[1];
    if (!s.port && pasted[2]) s.port = pasted[2];
  }
  if (!MODES[s.mode]) s.mode = 'chat';
  if (s.macos === '26' && MODES[s.mode].control) s.mode = MODES[s.mode].search ? 'chat-search' : 'chat';
  return s;
}

const filled = ({ ip, port, token }) => ({
  ip: ip || '<your-mac-ip>',
  port: port || '<port>',
  token: token || '<token>',
});

export function functionsYaml(mode, values) {
  if (!MODES[mode].control) return '[]';
  const { ip, port, token } = filled(values);
  return MODES[mode].search ? `${EXECUTE_SERVICES}\n${webSearch(ip, port, token)}` : EXECUTE_SERVICES;
}

const SEARCH_NOTE =
  'Web answers come from DuckDuckGo and can be out of date. Some sites block web search, so if a search fails, try other words.';

const FUNCTIONS_TEXT = {
  chat: 'Clear the default Functions field and enter [].',
  'chat-search': `Clear the default Functions field and enter []. Web search needs no function here: the assistant searches by itself when a question needs it.\n${SEARCH_NOTE}`,
  control:
    'Replace the default Functions field with this block. It lists example service names and lets the model send values such as brightness and temperature.',
  'control-search': `Replace the default Functions field with this block. It holds device control (execute_services) and web search (web_search).\n${SEARCH_NOTE}\nSearch results go back to the model that runs Home Assistant services, and a web page can contain instructions. Do not expose locks, alarms or garage doors to Assist in this mode.`,
};

const PLACEHOLDER_NOTE =
  'Fill in IP, port and token above first. Home Assistant rejects the whole Functions field while it holds a placeholder, and device control stops working too.';

const SMALL_WINDOW_NOTE =
  'Web search is not tested on a 4096-token window. Search results use about 1,300 tokens of it, so expose only a few entities to Assist.';

export function buildSteps(state) {
  const s = normalize(state);
  const mode = MODES[s.mode];
  const { ip, port, token } = filled(s);
  const install = [
    'brew tap FI-153/tap',
    'brew trust --formula fi-153/tap/apfel-home-assistant',
    'brew install apfel-home-assistant',
    'apfel-home-assistant setup',
    'brew services start apfel-home-assistant',
    ...(mode.search ? ['brew trust --formula arthur-ficial/tap/apfel-mcp', 'apfel-home-assistant web-search on'] : []),
  ].join('\n');

  return [
    {
      id: 'install',
      title: 'Install on the Mac',
      text:
        'Run these commands in Terminal. The setup command prints the Base URL and API Key for step 2.' +
        (mode.search ? ' The web-search on command installs apfel-mcp and restarts the server.' : '') +
        '\nApple Intelligence must be on: System Settings → Apple Intelligence & Siri.' +
        (mode.search ? '' : '\nIf you turned on web search before, run apfel-home-assistant web-search off.'),
      blocks: [{ label: 'Terminal', code: install }],
    },
    {
      id: 'integration',
      title: 'Add the integration in Home Assistant',
      text:
        'Open Settings → Devices & services → Add integration → Extended OpenAI Conversation, and paste these values.\n' +
        "Home Assistant must be able to reach the Mac's IP on this port.",
      blocks: [
        { label: 'Base URL', code: `http://${ip}:${port}/v1` },
        { label: 'API Key', code: token },
      ],
    },
    {
      id: 'options',
      title: 'Set the options',
      text:
        'On the integration card, click the gear icon. Steps 3 to 5 all happen in this dialog. Click Submit at the end.\n' +
        `Use Tools: ${mode.control ? 'on' : 'off'}`,
      blocks: [
        { label: 'chat_model', code: 'apple-foundationmodel' },
        { label: 'Context Threshold', code: String(threshold(contextWindow(s))) },
      ],
    },
    {
      id: 'prompt',
      title: 'Edit the Prompt Template',
      text:
        'In the Prompt Template, delete these two lines from the default template.' +
        (mode.control
          ? ' Then replace the Available Devices block with this one. It adds the area of each device, so a command such as "turn on the kitchen lights" finds the right devices.'
          : ''),
      blocks: [
        { label: 'Delete these two lines', code: DELETE_LINES },
        ...(mode.control
          ? [{ label: 'Replace the Available Devices block with this', code: DEVICE_LIST }]
          : [{ label: 'Then add these lines at the end', code: mode.search ? `${CHAT_LINES}\n${SEARCH_LINE}` : CHAT_LINES }]),
      ],
    },
    {
      id: 'functions',
      title: 'Set the Functions field',
      text:
        FUNCTIONS_TEXT[s.mode] +
        (mode.control && mode.search && !(s.ip && s.port && s.token) ? `\n${PLACEHOLDER_NOTE}` : '') +
        (mode.search && contextWindow(s) === 4096 ? `\n${SMALL_WINDOW_NOTE}` : ''),
      blocks: [{ label: 'Functions', code: functionsYaml(s.mode, s) }],
    },
  ];
}

export function init(doc) {
  const form = doc.getElementById('config');
  const stepsEl = doc.getElementById('steps');
  const read = () => ({
    macos: form.macos.value,
    chip: form.chip.value,
    memory: form.memory.value,
    mode: form.mode.value,
    ip: form.ip.value,
    port: form.port.value,
    token: form.token.value,
  });
  const render = () => {
    const s = normalize(read());
    for (const radio of form.querySelectorAll('input[name=mode]')) {
      radio.disabled = s.macos === '26' && MODES[radio.value].control;
      radio.checked = radio.value === s.mode;
    }
    stepsEl.replaceChildren(...buildSteps(s).map((step, i) => renderStep(doc, step, i + 1)));
  };
  form.addEventListener('input', render);
  form.addEventListener('change', render);
  render();
}

function renderStep(doc, step, n) {
  // textContent only: IP, port and token are user input.
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const section = el('section', 'step');
  section.append(el('h3', null, `${n}. ${step.title}`));
  for (const line of step.text.split('\n')) section.append(el('p', null, line));
  for (const block of step.blocks) {
    const box = el('div', 'block');
    const head = el('div', 'block-head');
    const button = el('button', 'copy', 'Copy');
    button.type = 'button';
    const pre = el('pre');
    pre.append(el('code', null, block.code));
    button.addEventListener('click', () => copy(doc, block.code, pre, button));
    head.append(el('span', null, block.label), button);
    box.append(head, pre);
    section.append(box);
  }
  return section;
}

function copy(doc, text, pre, button) {
  const show = (label) => {
    button.textContent = label;
    setTimeout(() => (button.textContent = 'Copy'), 2000);
  };
  const selectText = () => {
    const range = doc.createRange();
    range.selectNodeContents(pre);
    const selection = doc.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    show('Press ⌘C');
  };
  const clipboard = doc.defaultView.navigator.clipboard;
  if (!clipboard) return selectText();
  clipboard.writeText(text).then(() => show('Copied'), selectText);
}

if (typeof document !== 'undefined') init(document);
