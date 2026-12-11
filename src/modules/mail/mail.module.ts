import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsTemplateAdapter } from './infrastructure/handlebars-template.adapter';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { join } from 'path';
import { existsSync } from 'fs';
import { MailController } from './presentation/http/controllers/mail.controller';
import { MailService } from './application/services/mail.service';
import { MAIL_TYPES } from './mail.types';
import { SmtpMailSender } from './infrastructure/providers/smtp-mail.sender';
import { buildSmtpTransportOptions } from './infrastructure/smtp-transport-options';

@Module({
  imports: [
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        transport: buildSmtpTransportOptions(configService),
        defaults: {
          from: '"No Reply" <noreply@example.com>',
        },
        // preview: true,
        template: {
          dir: existsSync(
            join(
              process.cwd(),
              'src',
              'modules',
              'mail',
              'infrastructure',
              'templates',
            ),
          )
            ? join(
                process.cwd(),
                'src',
                'modules',
                'mail',
                'infrastructure',
                'templates',
              )
            : join(
                process.cwd(),
                'dist',
                'modules',
                'mail',
                'infrastructure',
                'templates',
              ),
          adapter: new HandlebarsTemplateAdapter(),
          options: {
            strict: true,
          },
        },
      }),
    }),
  ],
  controllers: [MailController],
  providers: [
    MailService,
    { provide: MAIL_TYPES.providers.MailSender, useClass: SmtpMailSender },
  ],
  exports: [MailService],
})
export class MailModule {}
