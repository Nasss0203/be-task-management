import http from 'k6/http';

const BASE_URL = __ENV.BASE_URL;
const EMAIL = __ENV.K6_EMAIL;
const PASSWORD = __ENV.K6_PASSWORD;

if (!BASE_URL || !EMAIL || !PASSWORD) {
  throw new Error('BASE_URL, K6_EMAIL and K6_PASSWORD are required');
}

export const API = `${BASE_URL.replace(/\/$/, '')}/api/v1`;

export function openSession() {
  const login = http.post(
    `${API}/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { type: 'setup' },
    },
  );
  if (!String(login.status).startsWith('2')) {
    throw new Error(`Login failed with status ${login.status}`);
  }
  const token = login.json('data.access_token');
  const workspaces = http.get(`${API}/workspaces`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { type: 'setup' },
  });
  const workspaceId = workspaces.json('data.0.id');
  if (!workspaceId) {
    throw new Error('The test account has no workspace');
  }
  return { token, workspaceId };
}

export function report(profile, shownMetrics, { metrics, state }) {
  if (!metrics.checks) {
    return {
      stdout: 'NO RESULT: the test stopped before any measured request\n',
    };
  }
  const summary = {
    profile,
    target: BASE_URL,
    finishedAt: new Date().toISOString(),
    durationMs: state.testRunDurationMs,
    metrics,
  };
  const rows = Object.entries(metrics)
    .filter(([name]) => shownMetrics.test(name))
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([name, { values, thresholds }]) => {
      const passed = Object.values(thresholds || {}).every(({ ok }) => ok);
      const numbers = Object.entries(values)
        .map(([key, value]) => `${key}=${Number(value).toFixed(2)}`)
        .join(' ');
      return `${thresholds ? (passed ? 'PASS' : 'FAIL') : '    '}  ${name}  ${numbers}`;
    });
  const stamp = summary.finishedAt.replace(/[:.]/g, '-');
  return {
    stdout: `${rows.join('\n')}\n`,
    [`results/${profile}-${stamp}.json`]: JSON.stringify(summary, null, 2),
  };
}
