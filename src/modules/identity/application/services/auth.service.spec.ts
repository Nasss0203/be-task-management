import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { IDENTITY_TYPES } from 'src/modules/identity/identity.types';
import { MailService } from 'src/modules/mail/application/services/mail.service';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import { HttpStatus } from '@nestjs/common';
import * as crypto from 'crypto';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { IssueAuthTokenServiceImpl } from './issue-auth-token.service';
import { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';
import { verifyIdentityPassword } from 'src/modules/identity/infrastructure/security/password/password-hasher';

describe('AuthService', () => {
  let service: AuthService;

  const mockUserRepository = {
    findByEmail: jest.fn(),
    findByEmailVerificationToken: jest.fn(),
    findByResetPasswordToken: jest.fn(),
    save: jest.fn(),
  };

  const mockIssueAuthTokenService = {
    issueTokens: jest.fn(),
  };

  const mockMailService = {
    sendVerificationEmail: jest.fn(),
    sendResetPasswordEmail: jest.fn(),
  };

  const mockRefreshTokenRepository = { revokeAllByUserId: jest.fn() };
  const transaction = {};
  const mockUow = {
    runInTransaction: (work: (context: unknown) => Promise<unknown>) =>
      work(transaction),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: IDENTITY_TYPES.repositories.UserRepository,
          useValue: mockUserRepository,
        },
        {
          provide: IssueAuthTokenServiceImpl,
          useValue: mockIssueAuthTokenService,
        },
        { provide: MailService, useValue: mockMailService },
        {
          provide: IDENTITY_TYPES.repositories.RefreshTokenRepository,
          useValue: mockRefreshTokenRepository,
        },
        { provide: PERSISTENCE_TYPES.UnitOfWork, useValue: mockUow },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('verifyEmail', () => {
    const token = 'some-token';
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    it('should verify email and issue tokens when user is active and token is valid', async () => {
      const mockUser = {
        id: 'user-1',
        email: 'test@example.com',
        username: 'test',
        isEmailVerified: false,
        isActive: true,
        emailVerificationToken: hashedToken,
        emailVerificationExpires: new Date(Date.now() + 60_000),
      };

      mockUserRepository.findByEmailVerificationToken.mockResolvedValue(
        mockUser,
      );
      mockUserRepository.save.mockResolvedValue(mockUser);
      mockIssueAuthTokenService.issueTokens.mockResolvedValue({
        access_token: 'mock-access-token',
        refresh_token: 'mock-refresh-token',
      });

      const result = await service.verifyEmail(token, {
        ipAddress: '203.0.113.5',
        userAgent: 'Jest browser',
      });

      expect(
        mockUserRepository.findByEmailVerificationToken,
      ).toHaveBeenCalledWith(hashedToken);
      expect(mockUser.isEmailVerified).toBe(true);
      expect(mockUser.emailVerificationToken).toBeNull();
      expect(mockUser.emailVerificationExpires).toBeNull();
      expect(mockUserRepository.save).toHaveBeenCalledWith(mockUser);
      expect(mockIssueAuthTokenService.issueTokens).toHaveBeenCalledWith(
        mockUser,
        { ipAddress: '203.0.113.5', userAgent: 'Jest browser' },
      );
      expect(result).toEqual({
        success: true,
        access_token: 'mock-access-token',
        refresh_token: 'mock-refresh-token',
      });
    });

    it('should throw BadRequestException when token is invalid', async () => {
      mockUserRepository.findByEmailVerificationToken.mockResolvedValue(null);

      await expect(service.verifyEmail(token)).rejects.toMatchObject({
        response: {
          code: ErrorCode.INVALID_VERIFICATION_TOKEN,
        },
        status: HttpStatus.BAD_REQUEST,
      });
      expect(mockIssueAuthTokenService.issueTokens).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException when user is inactive', async () => {
      const mockUser = {
        id: 'user-1',
        isActive: false,
        emailVerificationToken: hashedToken,
      };

      mockUserRepository.findByEmailVerificationToken.mockResolvedValue(
        mockUser,
      );

      await expect(service.verifyEmail(token)).rejects.toMatchObject({
        response: {
          code: ErrorCode.USER_INACTIVE,
        },
        status: HttpStatus.FORBIDDEN,
      });
      expect(mockIssueAuthTokenService.issueTokens).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when token is expired', async () => {
      const mockUser = {
        id: 'user-1',
        isActive: true,
        emailVerificationToken: hashedToken,
        emailVerificationExpires: new Date(Date.now() - 60_000), // expired
      };

      mockUserRepository.findByEmailVerificationToken.mockResolvedValue(
        mockUser,
      );

      await expect(service.verifyEmail(token)).rejects.toMatchObject({
        response: {
          code: ErrorCode.EMAIL_VERIFICATION_EXPIRED,
        },
        status: HttpStatus.BAD_REQUEST,
      });
      expect(mockIssueAuthTokenService.issueTokens).not.toHaveBeenCalled();
    });
  });

  const sha256 = (value: string) =>
    crypto.createHash('sha256').update(value).digest('hex');

  function account(overrides: Record<string, unknown> = {}) {
    return {
      id: 'user-1',
      email: 'test@example.com',
      username: 'test',
      googleId: null as string | null,
      systemRole: SystemRole.USER,
      passwordHash: 'old-hash' as string | null,
      isActive: true,
      isEmailVerified: false,
      emailVerificationToken: sha256('raw-token') as string | null,
      emailVerificationExpires: new Date(Date.now() + 60_000) as Date | null,
      resetPasswordToken: sha256('raw-token') as string | null,
      resetPasswordExpires: new Date(Date.now() + 60_000) as Date | null,
      ...overrides,
    };
  }

  function sentToken(send: jest.Mock, field: string): string {
    const [input] = send.mock.calls[0] as [Record<string, string>];
    return new URL(input[field]).searchParams.get('token')!;
  }

  describe('resendVerificationEmail', () => {
    it('stores only the hash of the emailed token for 24 hours', async () => {
      const user = account({
        emailVerificationToken: null,
        emailVerificationExpires: null,
      });
      mockUserRepository.findByEmail.mockResolvedValue(user);
      mockMailService.sendVerificationEmail.mockResolvedValue(undefined);
      const startedAt = Date.now();

      await service.resendVerificationEmail(user.email);

      const rawToken = sentToken(
        mockMailService.sendVerificationEmail,
        'verifyUrl',
      );
      expect(rawToken).toHaveLength(64);
      expect(user.emailVerificationToken).toBe(sha256(rawToken));
      const lifetime = user.emailVerificationExpires!.getTime() - startedAt;
      expect(Math.abs(lifetime - 24 * 60 * 60 * 1000)).toBeLessThan(5_000);
      expect(mockUserRepository.save).toHaveBeenCalledWith(user);
    });

    it.each([
      ['an unknown email', null],
      ['a verified account', account({ isEmailVerified: true })],
    ])('sends nothing for %s', async (_name, user) => {
      mockUserRepository.findByEmail.mockResolvedValue(user);

      await expect(
        service.resendVerificationEmail('test@example.com'),
      ).resolves.toBeUndefined();

      expect(mockUserRepository.save).not.toHaveBeenCalled();
      expect(mockMailService.sendVerificationEmail).not.toHaveBeenCalled();
    });
  });

  describe('forgotPassword and resetPassword', () => {
    it('resets the password once with the emailed token', async () => {
      const user = account({
        resetPasswordToken: null,
        resetPasswordExpires: null,
      });
      mockUserRepository.findByEmail.mockResolvedValue(user);
      mockUserRepository.findByResetPasswordToken.mockImplementation(
        (hash: string) =>
          Promise.resolve(user.resetPasswordToken === hash ? user : null),
      );
      mockMailService.sendResetPasswordEmail.mockResolvedValue(undefined);
      const startedAt = Date.now();

      await service.forgotPassword(user.email);

      const rawToken = sentToken(
        mockMailService.sendResetPasswordEmail,
        'resetUrl',
      );
      expect(user.resetPasswordToken).toBe(sha256(rawToken));
      const lifetime = user.resetPasswordExpires!.getTime() - startedAt;
      expect(Math.abs(lifetime - 60 * 60 * 1000)).toBeLessThan(5_000);

      await expect(
        service.resetPassword(rawToken, 'new-password'),
      ).resolves.toEqual({ success: true });
      expect(verifyIdentityPassword('new-password', user.passwordHash!)).toBe(
        true,
      );
      expect(user.resetPasswordToken).toBeNull();
      expect(user.resetPasswordExpires).toBeNull();
      expect(mockUserRepository.save).toHaveBeenLastCalledWith(
        user,
        transaction,
      );
      expect(mockRefreshTokenRepository.revokeAllByUserId).toHaveBeenCalledWith(
        user.id,
        transaction,
      );

      await expect(
        service.resetPassword(rawToken, 'second-password'),
      ).rejects.toMatchObject({
        response: { code: ErrorCode.INVALID_RESET_TOKEN },
        status: HttpStatus.BAD_REQUEST,
      });
      expect(verifyIdentityPassword('new-password', user.passwordHash!)).toBe(
        true,
      );
      expect(
        mockRefreshTokenRepository.revokeAllByUserId,
      ).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['nam@gmail.com', 'nam@gmail.com'],
      [null, 'test@example.com'],
    ])(
      'sends account emails to the contact address %p as %s',
      async (contactEmail, to) => {
        mockMailService.sendResetPasswordEmail.mockResolvedValue(undefined);
        mockMailService.sendVerificationEmail.mockResolvedValue(undefined);
        mockUserRepository.findByEmail.mockImplementation(() =>
          Promise.resolve(account({ contactEmail })),
        );

        await service.forgotPassword('test@example.com');
        await service.resendVerificationEmail('test@example.com');

        expect(mockMailService.sendResetPasswordEmail).toHaveBeenCalledWith(
          expect.objectContaining({ to }),
        );
        expect(mockMailService.sendVerificationEmail).toHaveBeenCalledWith(
          expect.objectContaining({ to }),
        );
      },
    );

    it('does not reveal that an email is unknown', async () => {
      mockUserRepository.findByEmail.mockResolvedValue(null);

      await expect(
        service.forgotPassword('missing@example.com'),
      ).resolves.toBeUndefined();

      expect(mockUserRepository.save).not.toHaveBeenCalled();
      expect(mockMailService.sendResetPasswordEmail).not.toHaveBeenCalled();
    });

    it('keeps the password when the reset token has expired', async () => {
      const user = account({
        resetPasswordExpires: new Date(Date.now() - 60_000),
      });
      mockUserRepository.findByResetPasswordToken.mockResolvedValue(user);

      await expect(
        service.resetPassword('raw-token', 'new-password'),
      ).rejects.toMatchObject({
        response: { code: ErrorCode.RESET_TOKEN_EXPIRED },
        status: HttpStatus.BAD_REQUEST,
      });

      expect(user.passwordHash).toBe('old-hash');
      expect(mockUserRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('pending admin invitation', () => {
    const invitedAdmin = (overrides: Record<string, unknown> = {}) =>
      account({
        systemRole: SystemRole.SYSTEM_ADMIN,
        passwordHash: null,
        ...overrides,
      });

    it('keeps the activation link when a verification email is requested', async () => {
      const user = invitedAdmin();
      mockUserRepository.findByEmail.mockResolvedValue(user);

      await expect(
        service.resendVerificationEmail(user.email),
      ).resolves.toBeUndefined();

      expect(user.emailVerificationToken).toBe(sha256('raw-token'));
      expect(mockUserRepository.save).not.toHaveBeenCalled();
      expect(mockMailService.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('cannot sign in by verifying the email instead of setting a password', async () => {
      const user = invitedAdmin();
      mockUserRepository.findByEmailVerificationToken.mockResolvedValue(user);

      await expect(service.verifyEmail('raw-token')).rejects.toMatchObject({
        response: { code: ErrorCode.INVALID_VERIFICATION_TOKEN },
        status: HttpStatus.BAD_REQUEST,
      });

      expect(user.isEmailVerified).toBe(false);
      expect(mockUserRepository.save).not.toHaveBeenCalled();
      expect(mockIssueAuthTokenService.issueTokens).not.toHaveBeenCalled();
    });

    it.each([
      ['an admin with a password', invitedAdmin({ passwordHash: 'old-hash' })],
      ['an admin with Google', invitedAdmin({ googleId: 'google-1' })],
      ['a user', account()],
    ])(
      'still sends and accepts a verification link for %s',
      async (_, user) => {
        mockUserRepository.findByEmail.mockResolvedValue(user);
        mockUserRepository.findByEmailVerificationToken.mockImplementation(
          (hash: string) =>
            Promise.resolve(user.emailVerificationToken === hash ? user : null),
        );
        mockMailService.sendVerificationEmail.mockResolvedValue(undefined);
        mockIssueAuthTokenService.issueTokens.mockResolvedValue({
          access_token: 'access',
          refresh_token: 'refresh',
        });

        await service.resendVerificationEmail(user.email);
        const token = sentToken(
          mockMailService.sendVerificationEmail,
          'verifyUrl',
        );

        await expect(service.verifyEmail(token)).resolves.toMatchObject({
          access_token: 'access',
        });
        expect(user.isEmailVerified).toBe(true);
      },
    );
  });

  describe('admin activation', () => {
    it('shows the account behind a valid activation token', async () => {
      mockUserRepository.findByEmailVerificationToken.mockResolvedValue(
        account(),
      );

      await expect(service.verifyActivationToken('raw-token')).resolves.toEqual(
        { success: true, email: 'test@example.com', username: 'test' },
      );
      expect(
        mockUserRepository.findByEmailVerificationToken,
      ).toHaveBeenCalledWith(sha256('raw-token'));
    });

    it('sets the password, verifies the email and signs in', async () => {
      const user = account();
      const client = { ipAddress: '203.0.113.5', userAgent: 'Jest browser' };
      mockUserRepository.findByEmailVerificationToken.mockResolvedValue(user);
      mockIssueAuthTokenService.issueTokens.mockResolvedValue({
        access_token: 'access',
        refresh_token: 'refresh',
      });

      await expect(
        service.activateAdmin('raw-token', 'new-password', client),
      ).resolves.toEqual({
        success: true,
        access_token: 'access',
        refresh_token: 'refresh',
      });

      expect(verifyIdentityPassword('new-password', user.passwordHash!)).toBe(
        true,
      );
      expect(user).toMatchObject({
        isActive: true,
        isEmailVerified: true,
        emailVerificationToken: null,
        emailVerificationExpires: null,
      });
      expect(mockUserRepository.save).toHaveBeenCalledWith(user);
      expect(mockIssueAuthTokenService.issueTokens).toHaveBeenCalledWith(
        user,
        client,
      );
    });

    it('does not let a locked account unlock itself with a resent token', async () => {
      const user = account({ isActive: false });
      mockUserRepository.findByEmail.mockResolvedValue(user);
      mockUserRepository.findByEmailVerificationToken.mockImplementation(
        (hash: string) =>
          Promise.resolve(user.emailVerificationToken === hash ? user : null),
      );
      mockMailService.sendVerificationEmail.mockResolvedValue(undefined);
      await service.resendVerificationEmail(user.email);
      mockUserRepository.save.mockClear();

      await expect(
        service.activateAdmin(
          sentToken(mockMailService.sendVerificationEmail, 'verifyUrl'),
          'new-password',
        ),
      ).rejects.toMatchObject({
        response: { code: ErrorCode.USER_INACTIVE },
        status: HttpStatus.FORBIDDEN,
      });

      expect(user).toMatchObject({
        isActive: false,
        isEmailVerified: false,
        passwordHash: 'old-hash',
      });
      expect(mockUserRepository.save).not.toHaveBeenCalled();
      expect(mockIssueAuthTokenService.issueTokens).not.toHaveBeenCalled();
    });

    it.each([
      ['an unknown token', null, ErrorCode.INVALID_VERIFICATION_TOKEN],
      [
        'an expired token',
        account({ emailVerificationExpires: new Date(Date.now() - 60_000) }),
        ErrorCode.EMAIL_VERIFICATION_EXPIRED,
      ],
    ])('rejects %s', async (_name, user, code) => {
      mockUserRepository.findByEmailVerificationToken.mockResolvedValue(user);
      const rejection = {
        response: { code },
        status: HttpStatus.BAD_REQUEST,
      };

      await expect(
        service.verifyActivationToken('raw-token'),
      ).rejects.toMatchObject(rejection);
      await expect(
        service.activateAdmin('raw-token', 'new-password'),
      ).rejects.toMatchObject(rejection);

      expect(mockUserRepository.save).not.toHaveBeenCalled();
      expect(mockIssueAuthTokenService.issueTokens).not.toHaveBeenCalled();
    });
  });
});
