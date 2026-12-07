import { ConfigService } from '@nestjs/config';

const DEFAULT_SMTP_HOST = 'smtp.gmail.com';
const DEFAULT_SMTP_PORT = 465;
const IMPLICIT_TLS_PORT = 465;

export function buildSmtpTransportOptions(configService: ConfigService) {
  const port = Number(configService.get('PORT_EMAIL')) || DEFAULT_SMTP_PORT;

  return {
    host: configService.get<string>('HOST_EMAIL') || DEFAULT_SMTP_HOST,
    port,
    secure: port === IMPLICIT_TLS_PORT,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    auth: {
      user: configService.get<string>('USER_EMAIL'),
      pass: configService.get<string>('PASSWORD_EMAIL')?.replace(/\s/g, ''),
    },
  };
}
