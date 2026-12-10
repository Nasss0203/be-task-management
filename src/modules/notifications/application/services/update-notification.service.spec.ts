import { NotificationSourceType } from '../../domain/entities/notification.entity';
import type { NotificationRepository } from '../../domain/repositories/notification.repository';
import type { RealtimePublisher } from 'src/shared/application/ports/realtime-publisher.port';
import { UpdateNotificationServiceImpl } from './update-notification.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333';
const NOTIFICATION_ID = '22222222-2222-4222-8222-222222222222';
const WORKSPACE_ID = '44444444-4444-4444-8444-444444444444';

describe('UpdateNotificationServiceImpl realtime events', () => {
  const repository = {
    markAsRead: jest.fn(),
    markAllAsRead: jest.fn(),
    archiveBySources: jest.fn(),
    updateInviteNotificationStatus: jest.fn(),
  };
  const publish = jest.fn();
  const service = new UpdateNotificationServiceImpl(
    repository as unknown as NotificationRepository,
    {
      publish,
      evict: jest.fn(),
      revalidateUser: jest.fn(),
      revalidateRoom: jest.fn(),
    } as RealtimePublisher,
  );

  beforeEach(() => jest.clearAllMocks());

  it('tells the reader other tabs when one notification becomes read', async () => {
    repository.markAsRead.mockResolvedValue(1);

    await expect(service.markAsRead(NOTIFICATION_ID, USER_ID)).resolves.toBe(1);

    expect(publish).toHaveBeenCalledWith(`user:${USER_ID}`, {
      type: 'notification.read',
      payload: { notificationId: NOTIFICATION_ID },
    });
  });

  it('publishes nothing when the notification was already read', async () => {
    repository.markAsRead.mockResolvedValue(0);
    repository.markAllAsRead.mockResolvedValue(0);

    await service.markAsRead(NOTIFICATION_ID, USER_ID);
    await service.markAllAsRead(USER_ID, WORKSPACE_ID);

    expect(publish).not.toHaveBeenCalled();
  });

  it('publishes the workspace scope of mark all as read', async () => {
    repository.markAllAsRead.mockResolvedValue(3);

    await service.markAllAsRead(USER_ID, WORKSPACE_ID);
    await service.markAllAsRead(USER_ID);

    expect(publish).toHaveBeenNthCalledWith(1, `user:${USER_ID}`, {
      type: 'notification.read',
      payload: { workspaceId: WORKSPACE_ID },
    });
    expect(publish).toHaveBeenNthCalledWith(2, `user:${USER_ID}`, {
      type: 'notification.read',
      payload: { workspaceId: null },
    });
  });

  it('publishes one change per receiver of archived notifications', async () => {
    repository.archiveBySources.mockResolvedValue([
      USER_ID,
      OTHER_USER_ID,
      USER_ID,
    ]);

    await expect(
      service.archiveBySources(NotificationSourceType.COMMENT, ['comment-1']),
    ).resolves.toBe(3);

    expect(publish).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenCalledWith(`user:${USER_ID}`, {
      type: 'notification.changed',
      payload: {},
    });
    expect(publish).toHaveBeenCalledWith(`user:${OTHER_USER_ID}`, {
      type: 'notification.changed',
      payload: {},
    });
  });

  it('publishes a change to the invitee when an invite notification changes status', async () => {
    repository.updateInviteNotificationStatus.mockResolvedValue([USER_ID]);

    await expect(
      service.updateInviteNotificationStatus({
        inviteId: 'invite-1',
        inviteStatus: 'ACCEPTED',
      } as Parameters<
        UpdateNotificationServiceImpl['updateInviteNotificationStatus']
      >[0]),
    ).resolves.toBe(1);

    expect(publish).toHaveBeenCalledWith(`user:${USER_ID}`, {
      type: 'notification.changed',
      payload: {},
    });
  });

  it('publishes nothing when no notification was archived', async () => {
    repository.archiveBySources.mockResolvedValue([]);

    await service.archiveBySources(NotificationSourceType.COMMENT, []);

    expect(publish).not.toHaveBeenCalled();
  });
});
