import { createHash } from 'node:crypto';

import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';

import { TypeOrmUnitOfWork } from 'src/common/helper/unit-work.typeorm';
import { EphemeralPostgres } from 'src/database/ephemeral-postgres.fixture';
import { TypeOrmAdminSessionWriter } from 'src/modules/admin/infrastructure/persistence/typeorm/writers/typeorm-admin-session.writer';
import { TypeOrmAdminUserWriter } from 'src/modules/admin/infrastructure/persistence/typeorm/writers/typeorm-admin-user.writer';
import { LoginAuthCommand } from './application/commands/login-auth/login-auth.command';
import { LoginAuthHandler } from './application/commands/login-auth/login-auth.handler';
import { RefreshAuthCommand } from './application/commands/refresh-auth/refresh-auth.command';
import { RefreshAuthHandler } from './application/commands/refresh-auth/refresh-auth.handler';
import { RegisterAuthCommand } from './application/commands/register-auth/register-auth.command';
import { RegisterAuthHandler } from './application/commands/register-auth/register-auth.handler';
import { AccountService } from './application/services/account.service';
import { AuthService } from './application/services/auth.service';
import { IssueAuthTokenServiceImpl } from './application/services/issue-auth-token.service';
import { ValidateUserAuthServiceImpl } from './application/services/validate-user-auth.service';
import { SystemRole } from './domain/enums/system-role.enum';
import { RefreshToken } from './infrastructure/persistence/typeorm/entities/refresh-token.orm-entity';
import { User } from './infrastructure/persistence/typeorm/entities/user.orm-entity';
import { TypeOrmRefreshTokenRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-refresh-token.repository';
import { TypeOrmUserRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-user.repository';
import { hashIdentityPassword } from './infrastructure/security/password/password-hasher';

const LOWERCASE_EMAILS_MIGRATION = '1795650000000';

describe('Identity on PostgreSQL', () => {
  let cluster: EphemeralPostgres;
  let db: DataSource;

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
  }, 90000);

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  it('lowercases stored emails, but stops when two accounts would collide', async () => {
    const before = await cluster.connect({
      migrationsBefore: LOWERCASE_EMAILS_MIGRATION,
    });
    const emails = async () =>
      (
        await before.query<{ email: string }[]>(
          `SELECT email FROM users ORDER BY username`,
        )
      ).map((row) => row.email);
    await before.query(
      `INSERT INTO users (email, username) VALUES
         ('An@Example.test', 'a'), ('an@example.test', 'b'), ('Binh@Example.test', 'c')`,
    );

    await expect(cluster.connect()).rejects.toThrow(
      'Cannot lowercase user emails: 1 email(s)',
    );
    expect(await emails()).toEqual([
      'An@Example.test',
      'an@example.test',
      'Binh@Example.test',
    ]);

    await before.query(`DELETE FROM users WHERE username = 'b'`);
    db = await cluster.connect();
    expect(await emails()).toEqual(['an@example.test', 'binh@example.test']);
    await expect(
      before.query(
        `INSERT INTO users (email, username) VALUES ('Chi@example.test', 'd')`,
      ),
    ).rejects.toThrow('CHK_users_email_lowercase');
    await before.destroy();
  }, 60000);

  describe('accounts', () => {
    const mail = {
      sendResetPasswordEmail: jest.fn(() => Promise.resolve()),
      sendVerificationEmail: jest.fn(() => Promise.resolve()),
    };
    let users: TypeOrmUserRepository;
    let tokens: TypeOrmRefreshTokenRepository;
    let issuer: IssueAuthTokenServiceImpl;
    let credentials: ValidateUserAuthServiceImpl;
    let accounts: AccountService;
    let auth: AuthService;
    let userId: string;

    const login = async (email: string) => {
      const user = await credentials.validateUser(email, 'old-secret');
      const { refresh_token } = await new LoginAuthHandler(users, issuer, {
        record: jest.fn(),
      }).execute(new LoginAuthCommand({ ...user!, email } as never, undefined));
      return refresh_token;
    };

    const refresh = (token: string) =>
      new RefreshAuthHandler(tokens, issuer).execute(
        new RefreshAuthCommand(token),
      );

    beforeEach(async () => {
      jest.clearAllMocks();
      const uow = new TypeOrmUnitOfWork(db);
      users = new TypeOrmUserRepository(db.getRepository(User));
      tokens = new TypeOrmRefreshTokenRepository(
        db.getRepository(RefreshToken),
      );
      issuer = new IssueAuthTokenServiceImpl(
        new JwtService({ secret: 'spec' }),
        tokens,
      );
      credentials = new ValidateUserAuthServiceImpl(users);
      accounts = new AccountService(users, {} as never, tokens, uow, issuer);
      auth = new AuthService(users, issuer, mail as never, tokens, uow);

      await db.query(`DELETE FROM users`);
      const user = await users.createLocalUser({
        email: 'Nam@X.test',
        username: 'nam',
        passwordHash: hashIdentityPassword('old-secret'),
        emailVerificationToken: 'token',
        emailVerificationExpires: new Date(),
      });
      user.isEmailVerified = true;
      await users.save(user);
      userId = user.id;
    });

    it('keeps this device signed in and signs the others out on a password change', async () => {
      const [deviceA, deviceB] = [
        await login('nam@x.test'),
        await login('nam@x.test'),
      ];

      const { refreshToken } = await accounts.changePassword(
        userId,
        'old-secret',
        'new-secret',
      );

      for (const token of [deviceA, deviceB]) {
        await expect(refresh(token)).rejects.toMatchObject({
          status: HttpStatus.UNAUTHORIZED,
        });
      }
      await expect(refresh(refreshToken)).resolves.toHaveProperty(
        'access_token',
      );
    });

    describe('a token that was already exchanged', () => {
      const unauthorized = { status: HttpStatus.UNAUTHORIZED };
      const realNow = Date.now;
      const elapse = (ms: number) =>
        jest.spyOn(Date, 'now').mockImplementation(() => realNow() + ms);

      afterEach(() => jest.spyOn(Date, 'now').mockRestore());

      it('works for ten seconds after the first exchange, however often it is used', async () => {
        const token = await login('nam@x.test');
        const { refresh_token: replacement } = await refresh(token);

        elapse(8_000);
        await expect(refresh(token)).resolves.toHaveProperty('access_token');

        elapse(10_500);
        await expect(refresh(token)).rejects.toMatchObject(unauthorized);
        await expect(refresh(replacement)).resolves.toHaveProperty(
          'access_token',
        );
      });

      it('stops at once when the password changes', async () => {
        const token = await login('nam@x.test');
        await refresh(token);
        await accounts.changePassword(userId, 'old-secret', 'new-secret');

        await expect(refresh(token)).rejects.toMatchObject(unauthorized);
      });

      it('stops at once when an admin ends every session of the user', async () => {
        const token = await login('nam@x.test');
        await refresh(token);
        await new TypeOrmAdminSessionWriter(db, {
          notify: jest.fn(),
        } as never).revokeUserSessions({
          userId,
          actor: { userId, ipAddress: null, userAgent: null },
        } as never);

        await expect(refresh(token)).rejects.toMatchObject(unauthorized);
      });

      it('is not brought back when it is revoked while being exchanged', async () => {
        const token = await login('nam@x.test');
        const otherRequest = new TypeOrmRefreshTokenRepository(
          db.getRepository(RefreshToken),
        );
        jest
          .spyOn(tokens, 'findByTokenHashWithUser')
          .mockImplementationOnce(async (hash) => {
            const stored = await otherRequest.findByTokenHashWithUser(hash);
            await otherRequest.revokeAllByUserId(userId);
            return stored;
          });

        await expect(refresh(token)).rejects.toMatchObject(unauthorized);
        expect(
          await db.query(
            `SELECT count(*)::int AS count FROM refresh_tokens WHERE revoked_at IS NULL`,
          ),
        ).toEqual([{ count: 0 }]);
      });
    });

    it('signs every device out when the password is reset by email', async () => {
      const devices = [await login('nam@x.test'), await login('nam@x.test')];
      await auth.forgotPassword('NAM@X.test');
      const [[{ resetUrl }]] = mail.sendResetPasswordEmail.mock
        .calls as unknown as [[{ resetUrl: string }]];

      await auth.resetPassword(
        new URL(resetUrl).searchParams.get('token')!,
        'new-secret',
      );

      for (const token of devices) {
        await expect(refresh(token)).rejects.toMatchObject({
          status: HttpStatus.UNAUTHORIZED,
        });
      }
    });

    it('keeps an admin invitation usable and renewable after a verification request', async () => {
      const writer = new TypeOrmAdminUserWriter(db, {
        notify: jest.fn(),
      } as never);
      const actor = { userId, ipAddress: null, userAgent: null } as never;
      const activationExpiresAt = new Date(Date.now() + 60_000);
      const invited = await writer.inviteAdmin({
        contactEmail: 'an@x.test',
        accountName: 'an',
        accountDomain: 'admin.x.test',
        isAccountNameGenerated: false,
        systemRole: SystemRole.SYSTEM_ADMIN,
        activationTokenHash: createHash('sha256').update('first').digest('hex'),
        activationExpiresAt,
        actor,
      });
      const { id } = (invited as { user: { id: string } }).user;

      await auth.resendVerificationEmail('an@admin.x.test');
      expect(mail.sendVerificationEmail).not.toHaveBeenCalled();
      await expect(auth.verifyEmail('first')).rejects.toMatchObject({
        status: HttpStatus.BAD_REQUEST,
      });
      await expect(auth.verifyActivationToken('first')).resolves.toMatchObject({
        email: 'an@admin.x.test',
      });

      await expect(
        writer.renewAdminInvitation({
          userId: id,
          activationTokenHash: createHash('sha256')
            .update('second')
            .digest('hex'),
          activationExpiresAt,
          actor,
        }),
      ).resolves.toMatchObject({ status: 'RENEWED' });
      await expect(
        auth.activateAdmin('second', 'new-secret'),
      ).resolves.toHaveProperty('access_token');
    });

    it('keeps the old password when the sessions cannot be revoked', async () => {
      jest
        .spyOn(tokens, 'revokeAllByUserId')
        .mockRejectedValueOnce(new Error('connection lost'));

      await expect(
        accounts.changePassword(userId, 'old-secret', 'new-secret'),
      ).rejects.toThrow('connection lost');

      await expect(
        credentials.validateUser('nam@x.test', 'old-secret'),
      ).resolves.not.toBeNull();
    });

    it('ignores letter case when signing in, registering and looking an email up', async () => {
      await expect(login('NAM@x.TEST')).resolves.toEqual(expect.any(String));
      await expect(users.findUserByEmail('NAM@x.TEST')).resolves.not.toBeNull();
      await expect(
        users.createGoogleUser({
          email: 'Google@X.test',
          username: 'google',
          googleId: 'google-1',
          avatarUrl: null,
        }),
      ).resolves.toHaveProperty('email', 'google@x.test');

      const register = new RegisterAuthHandler(
        users,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
      await expect(
        register.execute(
          new RegisterAuthCommand({
            email: 'NAM@x.test',
            username: 'someone-else',
            password: 'secret-123',
          } as never),
        ),
      ).rejects.toMatchObject({ response: { code: 'USER_ALREADY_EXISTS' } });
    });
  });
});
