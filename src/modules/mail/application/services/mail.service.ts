import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MAIL_TYPES } from '../../mail.types';
import { type MailSender } from '../ports/mail-sender.port';

export type SendEmailTemplateInput = {
  to: string;
  from?: string;
  subject: string;
  text?: string;
  template: string;
  context?: Record<string, unknown>;
};

type MailTransportError = {
  code?: string;
  command?: string;
  responseCode?: number;
  message?: string;
};

const MAX_LOGGED_ERROR_MESSAGE_LENGTH = 300;

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    @Inject(MAIL_TYPES.providers.MailSender)
    private readonly mailSender: MailSender,
  ) {}

  assertConfigured(): void {
    const user = process.env.USER_EMAIL?.trim();
    const password = process.env.PASSWORD_EMAIL?.trim();

    if (!user || !password) {
      throw new ServiceUnavailableException({
        code: 'MAIL_SERVICE_NOT_CONFIGURED',
        message:
          'Email service is not configured. Set USER_EMAIL and PASSWORD_EMAIL.',
      });
    }
  }

  async sendEmailTemplates({
    to,
    from,
    subject,
    text,
    template,
    context,
  }: SendEmailTemplateInput): Promise<void> {
    try {
      await this.mailSender.sendMail({
        to,
        from: from ?? `"Nass" <${process.env.USER_EMAIL}>`,
        subject,
        ...(text ? { text } : {}),
        template,
        context,
      });
    } catch (error) {
      const transportError = (error ?? {}) as MailTransportError;
      const code = transportError.code;
      const message = String(transportError.message ?? '')
        .split(to)
        .join('<recipient>')
        .slice(0, MAX_LOGGED_ERROR_MESSAGE_LENGTH);

      this.logger.warn(
        `Mail send failed: template=${template} code=${code ?? 'none'} command=${transportError.command ?? 'none'} responseCode=${transportError.responseCode ?? 'none'} message=${message}`,
      );

      if (code === 'EAUTH') {
        throw new BadGatewayException({
          code: 'MAIL_AUTH_FAILED',
          message:
            'SMTP authentication failed. Check USER_EMAIL and the Gmail App Password in PASSWORD_EMAIL.',
        });
      }

      if (['ECONNECTION', 'ESOCKET', 'ETIMEDOUT'].includes(code ?? '')) {
        throw new BadGatewayException({
          code: 'MAIL_CONNECTION_FAILED',
          message: 'Could not connect to the configured SMTP server.',
        });
      }

      throw new BadGatewayException({
        code: 'MAIL_SEND_FAILED',
        message: 'Could not send the credentials email.',
      });
    }
  }

  async sendInviteMember(input: {
    to: string;
    workspaceName: string;
    inviterName: string;
    roleName: string;
    acceptUrl: string;
  }): Promise<void> {
    await this.sendEmailTemplates({
      to: input.to,
      subject: 'Lời mời tham gia workspace',
      template: 'invite-member',
      context: {
        recipientName: input.to,
        workspaceName: input.workspaceName,
        inviterName: input.inviterName,
        roleName: input.roleName,
        acceptUrl: input.acceptUrl,
        expiredAt: '7 ngày kể từ lúc nhận email',
        year: new Date().getFullYear(),
        appName: 'Task Management',
      },
    });
  }

  async sendTeamspaceInvitation(input: {
    to: string;
    recipientName: string;
    inviterName: string;
    teamspaceName: string;
    workspaceName: string;
    invitationUrl: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.sendEmailTemplates({
      to: input.to,
      from: process.env.FROM_EMAIL?.trim() || undefined,
      subject: 'Lời mời tham gia Teamspace trên Taskmanly',
      template: 'teamspace-invitation',
      text: `Xin chào ${input.recipientName},\n\n${input.inviterName} đã mời bạn tham gia Teamspace "${input.teamspaceName}" trong Workspace "${input.workspaceName}".\n\nĐăng nhập Taskmanly để xem và phản hồi lời mời: ${input.invitationUrl}\n\nLời mời có hiệu lực đến ${input.expiresAt.toISOString()} (UTC).`,
      context: {
        recipientName: input.recipientName,
        inviterName: input.inviterName,
        teamspaceName: input.teamspaceName,
        workspaceName: input.workspaceName,
        invitationUrl: input.invitationUrl,
        expiresAt: input.expiresAt.toISOString(),
        year: new Date().getFullYear(),
        appName: 'Taskmanly',
      },
    });
  }

  async sendVerificationEmail(input: {
    to: string;
    recipientName: string;
    verifyUrl: string;
  }): Promise<void> {
    await this.sendEmailTemplates({
      to: input.to,
      subject: 'Xác nhận địa chỉ email của bạn',
      template: 'verify-email',
      context: {
        recipientName: input.recipientName,
        verifyUrl: input.verifyUrl,
        year: new Date().getFullYear(),
        appName: 'Task Management',
      },
    });
  }

  async sendResetPasswordEmail(input: {
    to: string;
    recipientName: string;
    resetUrl: string;
  }): Promise<void> {
    await this.sendEmailTemplates({
      to: input.to,
      subject: 'Khôi phục mật khẩu',
      template: 'reset-password',
      context: {
        recipientName: input.recipientName,
        resetUrl: input.resetUrl,
        year: new Date().getFullYear(),
        appName: 'Task Management',
      },
    });
  }

  async sendSystemAdminInvitation(input: {
    to: string;
    accountEmail: string;
    activationUrl: string;
  }): Promise<void> {
    await this.sendEmailTemplates({
      to: input.to,
      subject: 'Kích hoạt tài khoản quản trị hệ thống của bạn',
      template: 'system-admin-credentials',
      context: {
        accountEmail: input.accountEmail,
        activationUrl: input.activationUrl,
        year: new Date().getFullYear(),
        appName: 'Task Management',
      },
    });
  }

  async templateInviteMember(): Promise<void> {
    await this.sendEmailTemplates({
      to: 'anhnamnguyen0203@gmail.com',
      subject: 'Test',
      template: 'invite-member',
      context: {
        recipientName: 'Anh Nam',
        workspaceName: 'Task Management',
        inviterName: 'Nass',
        roleName: 'MEMBER',
        acceptUrl: 'http://localhost:3000/invite/accept?token=test-token',
        expiredAt: '7 ngày kể từ lúc nhận email',
        year: new Date().getFullYear(),
        appName: 'Task Management',
      },
    });
  }
}
