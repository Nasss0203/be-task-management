import { stripInlineColors } from './inline-colors';

const LAN = '11111111-1111-4111-8111-111111111111';

describe('stripInlineColors', () => {
  it.each([
    ['[GET](color:green) /users', 'GET /users'],
    ['[[GET](color:green)](bg:red) /users', 'GET /users'],
    ['[DELETE /users/[id]](color:red)', 'DELETE /users/[id]'],
    ['[[GET](color:#1a7f5a)](bg:#FFEE00) /users', 'GET /users'],
    [
      '[see [docs](https://x.dev/#1a7f5a)](color:#1a7f5a)',
      'see [docs](https://x.dev/#1a7f5a)',
    ],
    ['[PUT /users/{id}](bg:blue)', 'PUT /users/{id}'],
    ['[**GET** `/users`](color:green)', '**GET** `/users`'],
    ['[see [docs](https://x.dev)](color:blue)', 'see [docs](https://x.dev)'],
    [`[ask @[Lan](user:${LAN})](color:pink)`, `ask @[Lan](user:${LAN})`],
    ['[a\\] b](color:gray) [c\\[ d](bg:gray)', 'a\\] b c\\[ d'],
    ['x [ [GET](color:green) y', 'x [ GET y'],
    ['[one\ntwo](color:green)', 'one\ntwo'],
  ])('reads %j as %j', (stored, text) => {
    expect(stripInlineColors(stored)).toBe(text);
  });

  it.each([
    '[GET](color:violet)',
    '[GET](color:#fff)',
    '[GET](color:#gggggg)',
    '[GET](color:#1a7f5a80)',
    '[docs](https://x.dev/#1a7f5a)',
    '[GET](color:Green)',
    '[GET](style:green)',
    '[GET](color:green',
    'GET](color:green)',
    '[](color:green)',
    '`[GET](color:green)`',
    '\\[GET](color:green)',
    '[docs](https://x.dev) and [1]',
  ])('leaves %j alone', (text) => {
    expect(stripInlineColors(text)).toBe(text);
  });

  it('stays fast on a long text full of brackets', () => {
    const text = `${'['.repeat(100_000)}x${'](color:red)'.repeat(100_000)}`;
    const startedAt = Date.now();
    expect(stripInlineColors(text)).toBe('x');
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });
});
