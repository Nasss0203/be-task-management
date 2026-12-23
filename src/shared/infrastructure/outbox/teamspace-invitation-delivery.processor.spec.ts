import { DataSource } from 'typeorm';

import {
  addWorkspaceMember,
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import { CreateNotificationServiceImpl } from 'src/modules/notifications/application/services/create-notification.service';
import { TypeOrmNotificationRepository } from 'src/modules/notifications/infrastructure/persistence/typeorm/repositories/typeorm-notification.repository';
import { Notification } from 'src/modules/notifications/infrastructure/persistence/typeorm/entities/notification.orm-entity';
import { TeamspaceInvitationDeliveryProcessor } from './teamspace-invitation-delivery.processor';
import { TypeOrmTeamspaceInvitationDeliveryOutbox } from './typeorm-teamspace-invitation-delivery-outbox';

describe('TeamspaceInvitationDeliveryProcessor', () => {
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let workspaceId: string;
  let teamspaceId: string;
  let inviterId: string;
  let invited = 0;
  const frontendUrl = process.env.FRONTEND_URL;

  const mail = {
    assertConfigured: jest.fn(),
    sendTeamspaceInvitation: jest.fn(),
  };

  const createProcessor = () =>
    new TeamspaceInvitationDeliveryProcessor(
      db,
      new CreateNotificationServiceImpl(
        new TypeOrmNotificationRepository(db.getRepository(Notification)),
        { emit: jest.fn() } as never,
        { publish: jest.fn() } as never,
      ),
      mail as never,
    );

  const invite = async (status: string, expiresIn: string) => {
    const userId = await createUser(db, `invited-${++invited}`);
    const memberId = await addWorkspaceMember(
      db,
      workspaceId,
      userId,
      'MEMBER',
    );
    const [{ id }] = await db.query<[{ id: string }]>(
      `INSERT INTO teamspace_invitations
         (teamspace_id, workspace_member_id, status, invited_by, expires_at)
       VALUES ($1, $2, $3, $4, now() + $5::interval) RETURNING id`,
      [teamspaceId, memberId, status, inviterId, expiresIn],
    );
    await db.transaction((manager) =>
      new TypeOrmTeamspaceInvitationDeliveryOutbox().enqueue(id, manager),
    );
    return { id, userId };
  };

  const deliveries = (invitationId: string) =>
    db.query<{ channel: string; status: string }[]>(
      `SELECT channel, status FROM outbox_deliveries WHERE aggregate_id = $1 ORDER BY channel`,
      [invitationId],
    );

  const notificationCount = async (userId: string) => {
    const [{ count }] = await db.query<[{ count: number }]>(
      `SELECT count(*)::int AS count FROM notifications WHERE receiver_id = $1`,
      [userId],
    );
    return count;
  };

  beforeAll(async () => {
    process.env.FRONTEND_URL = 'http://localhost:3000';
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect();
    inviterId = await createUser(db, 'inviter');
    workspaceId = await createWorkspace(db, inviterId, 'outbox');
    const [teamspace] = await db.query<[{ id: string }]>(
      `INSERT INTO teamspaces (workspace_id, name, slug, created_by)
       VALUES ($1, 'Design', 'design', $2) RETURNING id`,
      [workspaceId, inviterId],
    );
    teamspaceId = teamspace.id;
  }, 90000);

  beforeEach(() => jest.clearAllMocks());

  afterAll(async () => {
    if (frontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = frontendUrl;
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  it('delivers one notification and one email, once', async () => {
    const { id, userId } = await invite('PENDING', '1 day');

    await createProcessor()['poll']();
    await createProcessor()['poll']();

    expect(await deliveries(id)).toEqual([
      { channel: 'EMAIL', status: 'COMPLETED' },
      { channel: 'IN_APP_NOTIFICATION', status: 'COMPLETED' },
    ]);
    expect(await notificationCount(userId)).toBe(1);
    expect(mail.sendTeamspaceInvitation).toHaveBeenCalledTimes(1);
    expect(mail.sendTeamspaceInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        to: `invited-${invited}@example.test`,
        teamspaceName: 'Design',
      }),
    );
  });

  it.each([
    ['REVOKED', '1 day'],
    ['PENDING', '-1 day'],
  ])('skips a %s invitation expiring in %s', async (status, expiresIn) => {
    const { id, userId } = await invite(status, expiresIn);

    await createProcessor()['poll']();

    expect((await deliveries(id)).map((item) => item.status)).toEqual([
      'SKIPPED',
      'SKIPPED',
    ]);
    expect(await notificationCount(userId)).toBe(0);
    expect(mail.sendTeamspaceInvitation).not.toHaveBeenCalled();
  });

  it('retries an email that failed to send', async () => {
    const { id } = await invite('PENDING', '1 day');
    mail.sendTeamspaceInvitation.mockRejectedValueOnce(new Error('SMTP down'));

    await createProcessor()['poll']();
    expect((await deliveries(id))[0].status).toBe('PENDING');

    await db.query(
      `UPDATE outbox_deliveries SET next_attempt_at = now() WHERE aggregate_id = $1`,
      [id],
    );
    await createProcessor()['poll']();

    expect((await deliveries(id))[0].status).toBe('COMPLETED');
    expect(mail.sendTeamspaceInvitation).toHaveBeenCalledTimes(2);
  });

  it.each([
    [undefined, true],
    ['false', false],
  ])('with OUTBOX_PROCESSING_ENABLED=%s starts: %s', async (value, starts) => {
    const previous = process.env.OUTBOX_PROCESSING_ENABLED;
    if (value === undefined) delete process.env.OUTBOX_PROCESSING_ENABLED;
    else process.env.OUTBOX_PROCESSING_ENABLED = value;
    const processor = createProcessor();

    processor.onModuleInit();
    const started = processor['timer'] !== undefined;
    await processor.onModuleDestroy();
    if (previous === undefined) delete process.env.OUTBOX_PROCESSING_ENABLED;
    else process.env.OUTBOX_PROCESSING_ENABLED = previous;

    expect(started).toBe(starts);
  });
});
