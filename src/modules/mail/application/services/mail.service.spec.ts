import { BadGatewayException, Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { MailService } from './mail.service';
import { MAIL_TYPES } from '../../mail.types';

describe('MailService', () => {
  let service: MailService;

  const mockMailerService = {
    sendMail: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        {
          provide: MAIL_TYPES.providers.MailSender,
          useValue: mockMailerService,
        },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('sendEmailTemplates', () => {
    it('should send email with given input', async () => {
      process.env.USER_EMAIL = 'test@example.com';

      await service.sendEmailTemplates({
        to: 'recipient@example.com',
        subject: 'Test Subject',
        template: 'test-template',
        context: { key: 'value' },
      });

      expect(mockMailerService.sendMail).toHaveBeenCalledWith({
        to: 'recipient@example.com',
        from: '"Nass" <test@example.com>',
        subject: 'Test Subject',
        template: 'test-template',
        context: { key: 'value' },
      });
    });

    it('should use provided from address', async () => {
      await service.sendEmailTemplates({
        to: 'recipient@example.com',
        from: 'custom@example.com',
        subject: 'Test Subject',
        template: 'test-template',
      });

      expect(mockMailerService.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'custom@example.com',
        }),
      );
    });
  });

  describe('sendEmailTemplates failures', () => {
    const input = {
      to: 'recipient@example.com',
      subject: 'Test Subject',
      template: 'verify-email',
    };
    let warnSpy: jest.SpyInstance;

    beforeEach(() => {
      warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    const loggedLine = () => String((warnSpy.mock.calls as unknown[][])[0][0]);

    const sendAndCatch = async () => {
      try {
        await service.sendEmailTemplates(input);
      } catch (error) {
        return error as BadGatewayException;
      }
      throw new Error('expected sendEmailTemplates to throw');
    };

    it('logs the original timeout error and keeps MAIL_CONNECTION_FAILED', async () => {
      mockMailerService.sendMail.mockRejectedValueOnce({
        code: 'ETIMEDOUT',
        command: 'CONN',
        message: 'Connection timeout',
      });

      const error = await sendAndCatch();

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.getResponse()).toMatchObject({
        code: 'MAIL_CONNECTION_FAILED',
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = loggedLine();
      expect(logged).toContain('template=verify-email');
      expect(logged).toContain('code=ETIMEDOUT');
      expect(logged).toContain('command=CONN');
      expect(logged).toContain('Connection timeout');
    });

    it('logs the SMTP response code for authentication failures', async () => {
      mockMailerService.sendMail.mockRejectedValueOnce({
        code: 'EAUTH',
        command: 'AUTH PLAIN',
        responseCode: 535,
        message: 'Invalid login',
      });

      const error = await sendAndCatch();

      expect(error.getResponse()).toMatchObject({ code: 'MAIL_AUTH_FAILED' });
      const logged = loggedLine();
      expect(logged).toContain('code=EAUTH');
      expect(logged).toContain('responseCode=535');
    });

    it('logs errors without a code as MAIL_SEND_FAILED', async () => {
      mockMailerService.sendMail.mockRejectedValueOnce(
        new Error('Template not found'),
      );

      const error = await sendAndCatch();

      expect(error.getResponse()).toMatchObject({ code: 'MAIL_SEND_FAILED' });
      const logged = loggedLine();
      expect(logged).toContain('code=none');
      expect(logged).toContain('Template not found');
    });

    it('cuts long messages and hides the recipient address', async () => {
      const tail = 'x'.repeat(400);
      mockMailerService.sendMail.mockRejectedValueOnce({
        code: 'EENVELOPE',
        responseCode: 550,
        message: `Recipient rejected: recipient@example.com ${tail}`,
      });

      await sendAndCatch();

      const logged = loggedLine();
      expect(logged).not.toContain('recipient@example.com');
      expect(logged).toContain('<recipient>');
      const loggedMessage = logged.slice(logged.indexOf('message=') + 8);
      expect(loggedMessage).toHaveLength(300);
    });

    it('does not log when the mail is sent', async () => {
      mockMailerService.sendMail.mockResolvedValueOnce(undefined);

      await service.sendEmailTemplates(input);

      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe('sendInviteMember', () => {
    it('should call sendEmailTemplates with correct arguments', async () => {
      const sendSpy = jest
        .spyOn(service, 'sendEmailTemplates')
        .mockResolvedValue();
      const currentYear = new Date().getFullYear();

      await service.sendInviteMember({
        to: 'invitee@example.com',
        workspaceName: 'My Workspace',
        inviterName: 'John',
        roleName: 'MEMBER',
        acceptUrl: 'http://accept.com',
      });

      expect(sendSpy).toHaveBeenCalledWith({
        to: 'invitee@example.com',
        subject: 'Lời mời tham gia workspace',
        template: 'invite-member',
        context: {
          recipientName: 'invitee@example.com',
          workspaceName: 'My Workspace',
          inviterName: 'John',
          roleName: 'MEMBER',
          acceptUrl: 'http://accept.com',
          expiredAt: '7 ngày kể từ lúc nhận email',
          year: currentYear,
          appName: 'Task Management',
        },
      });
    });
  });

  describe('templateInviteMember', () => {
    it('should call sendEmailTemplates with default test data', async () => {
      const sendSpy = jest
        .spyOn(service, 'sendEmailTemplates')
        .mockResolvedValue();
      const currentYear = new Date().getFullYear();

      await service.templateInviteMember();

      expect(sendSpy).toHaveBeenCalledWith({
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
          year: currentYear,
          appName: 'Task Management',
        },
      });
    });
  });
});
