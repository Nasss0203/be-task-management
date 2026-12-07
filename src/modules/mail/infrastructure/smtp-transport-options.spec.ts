import { ConfigService } from '@nestjs/config';
import { buildSmtpTransportOptions } from './smtp-transport-options';

const configWith = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

describe('buildSmtpTransportOptions', () => {
  it('uses implicit TLS on port 465 when PORT_EMAIL is not set', () => {
    const options = buildSmtpTransportOptions(configWith({}));

    expect(options.host).toBe('smtp.gmail.com');
    expect(options.port).toBe(465);
    expect(options.secure).toBe(true);
  });

  it('uses implicit TLS when PORT_EMAIL is 465', () => {
    const options = buildSmtpTransportOptions(
      configWith({ PORT_EMAIL: '465' }),
    );

    expect(options.port).toBe(465);
    expect(options.secure).toBe(true);
  });

  it('does not use implicit TLS on port 587', () => {
    const options = buildSmtpTransportOptions(
      configWith({ PORT_EMAIL: '587', HOST_EMAIL: 'smtp.example.test' }),
    );

    expect(options.host).toBe('smtp.example.test');
    expect(options.port).toBe(587);
    expect(options.secure).toBe(false);
  });

  it('falls back to port 465 with TLS when PORT_EMAIL is not a number', () => {
    const options = buildSmtpTransportOptions(
      configWith({ PORT_EMAIL: 'abc' }),
    );

    expect(options.port).toBe(465);
    expect(options.secure).toBe(true);
  });

  it('removes spaces from the app password', () => {
    const options = buildSmtpTransportOptions(
      configWith({
        USER_EMAIL: 'sender@example.test',
        PASSWORD_EMAIL: 'ab cd ef',
      }),
    );

    expect(options.auth).toEqual({
      user: 'sender@example.test',
      pass: 'abcdef',
    });
  });
});
