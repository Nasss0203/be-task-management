import { check, sleep } from 'k6';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

import { API, openSession, report } from './common.js';

const PROFILE = __ENV.PROFILE || 'load';

if (!['load', 'limit'].includes(PROFILE)) {
  throw new Error('PROFILE must be load or limit');
}

const PAGE_ID = __ENV.PAGE_ID;
const DATABASE_ID = __ENV.DATABASE_ID;

if (Boolean(PAGE_ID) !== Boolean(DATABASE_ID)) {
  throw new Error('PAGE_ID and DATABASE_ID must be given together');
}

const WORKSPACE_ENDPOINTS = {
  me: () => '/auth/me',
  workspaces: () => '/workspaces',
  overview: (workspaceId) => `/workspaces/${workspaceId}/overview`,
  pages: (workspaceId) => `/page/workspace/${workspaceId}`,
  search: (workspaceId) => `/page/workspace/${workspaceId}/search?q=a`,
};
const CONTENT_ENDPOINTS = PAGE_ID
  ? {
      page: () => `/page/${PAGE_ID}`,
      pageBlocks: () => `/pageBlock/page/${PAGE_ID}`,
      database: () => `/databases/${DATABASE_ID}`,
      databaseViews: () => `/databases/${DATABASE_ID}/views`,
      databaseRows: () => `/databases/${DATABASE_ID}/rows`,
    }
  : {};
const CONTENT_READS_PER_ITERATION = 2;

const ENDPOINTS = { ...WORKSPACE_ENDPOINTS, ...CONTENT_ENDPOINTS };
const ENDPOINT_NAMES = Object.keys(ENDPOINTS);
const READS = [
  ...Object.keys(WORKSPACE_ENDPOINTS),
  ...Array(CONTENT_READS_PER_ITERATION)
    .fill(Object.keys(CONTENT_ENDPOINTS))
    .flat(),
];
const LIMIT_REQUESTS_PER_SECOND = [100, 200, 300, 400, 600, 800];
const LIMIT_STEP_SECONDS = 60;

const rateLimited = new Counter('rate_limited');

const loadScenarios = {
  load: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '1m', target: 20 },
      { duration: '3m', target: 20 },
      { duration: '30s', target: 0 },
    ],
  },
};

const limitScenarios = Object.fromEntries(
  LIMIT_REQUESTS_PER_SECOND.map((requests, index) => [
    `rps_${requests}`,
    {
      executor: 'constant-arrival-rate',
      rate: requests,
      timeUnit: `${READS.length}s`,
      duration: `${LIMIT_STEP_SECONDS}s`,
      startTime: `${index * LIMIT_STEP_SECONDS}s`,
      gracefulStop: '0s',
      preAllocatedVUs: 100,
      maxVUs: 500,
    },
  ]),
);

const loadThresholds = {
  'http_req_duration{type:read}': ['p(95)<500'],
  'http_req_failed{type:read}': ['rate<0.01'],
  ...Object.fromEntries(
    ENDPOINT_NAMES.map((name) => [
      `http_req_duration{endpoint:${name}}`,
      ['p(95)<500'],
    ]),
  ),
};

const limitThresholds = {
  'http_req_failed{type:read}': [
    { threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '10s' },
  ],
  ...Object.fromEntries(
    LIMIT_REQUESTS_PER_SECOND.flatMap((requests) => [
      [
        `http_req_duration{scenario:rps_${requests}}`,
        [
          'p(95)<500',
          {
            threshold: 'p(95)<3000',
            abortOnFail: true,
            delayAbortEval: '10s',
          },
        ],
      ],
      [`http_reqs{scenario:rps_${requests}}`, ['count>0']],
    ]),
  ),
};

export const options = {
  scenarios: PROFILE === 'load' ? loadScenarios : limitScenarios,
  thresholds: {
    rate_limited: ['count==0'],
    ...(PROFILE === 'load' ? loadThresholds : limitThresholds),
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  const session = openSession();
  if (PAGE_ID) {
    const blocks = countItems(session, 'pageBlocks');
    const rows = countItems(session, 'databaseRows');
    console.log(`Page blocks: ${blocks}, database rows: ${rows}`);
  }
  return session;
}

function countItems({ token, workspaceId }, name) {
  const response = http.get(`${API}${ENDPOINTS[name](workspaceId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { type: 'setup' },
  });
  if (response.status !== 200) {
    throw new Error(`${name} failed with status ${response.status}`);
  }
  return response.json('data.#');
}

export default function ({ token, workspaceId }) {
  for (const name of READS) {
    const response = http.get(`${API}${ENDPOINTS[name](workspaceId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      tags: { type: 'read', endpoint: name, name },
    });
    check(response, { 'status is 200': ({ status }) => status === 200 });
    if (response.status === 429) {
      rateLimited.add(1);
    }
  }
  if (PROFILE === 'load') {
    sleep(1);
  }
}

export function handleSummary(data) {
  return report(
    PAGE_ID ? `${PROFILE}-content` : PROFILE,
    /^http_req_duration|^http_req_failed|^http_reqs|^dropped|^rate_limited/,
    data,
  );
}
