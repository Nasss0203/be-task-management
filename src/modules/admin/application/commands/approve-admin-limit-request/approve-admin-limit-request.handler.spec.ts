import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import type {
  AdminLimitRequestItem,
  AdminLimitRequestStore,
} from '../../ports/admin-limit-request-store.port';
import { LimitRequestNotifier } from '../../services/limit-request-notifier.service';
import { RejectAdminLimitRequestCommand } from '../reject-admin-limit-request/reject-admin-limit-request.command';
import { RejectAdminLimitRequestHandler } from '../reject-admin-limit-request/reject-admin-limit-request.handler';
import { RevokeAdminLimitRequestCommand } from '../revoke-admin-limit-request/revoke-admin-limit-request.command';
import { RevokeAdminLimitRequestHandler } from '../revoke-admin-limit-request/revoke-admin-limit-request.handler';
import { ApproveAdminLimitRequestCommand } from './approve-admin-limit-request.command';
import { ApproveAdminLimitRequestHandler } from './approve-admin-limit-request.handler';

const client = { ipAddress: '::1', userAgent: 'Chrome' };

function requestItem(
  overrides: Partial<AdminLimitRequestItem> = {},
): AdminLimitRequestItem {
  return {
    id: 'request-1',
    workspace: { id: 'workspace-1', name: 'Acme' },
    featureCode: 'MAX_MEMBERS',
    requestedAmount: 40,
    reason: 'Hiring',
    status: 'PENDING',
    requester: { id: 'owner-1', email: 'owner@example.test' },
    grantedAmount: null,
    rejectionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    revokedBy: null,
    revokedAt: null,
    revocationReason: null,
    createdAt: new Date('2026-11-26T00:00:00.000Z'),
    ...overrides,
  };
}

function createStore(): jest.Mocked<AdminLimitRequestStore> {
  return {
    list: jest.fn(),
    findById: jest.fn(),
    approve: jest.fn(),
    reject: jest.fn(),
    revoke: jest.fn(),
  };
}

describe('admin limit request review handlers', () => {
  const realtime = {
    publish: jest.fn(),
    evict: jest.fn(),
    revalidateUser: jest.fn(),
    revalidateRoom: jest.fn(),
  };
  const createNotification = jest.fn();
  const notifier = new LimitRequestNotifier({
    createNotification,
    createNotificationOnce: jest.fn(),
  });
  const entitlements = {
    getEntitlements: jest.fn(),
    getPlans: jest.fn(),
    assertWithinLimit: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    entitlements.getEntitlements.mockResolvedValue({
      plan: { id: 'plan-plus' },
      features: [{ code: 'MAX_MEMBERS', limit: 25 }],
    });
  });

  it('approves with the current plan id and notifies the requester after the write', async () => {
    const store = createStore();
    const approved = requestItem({ status: 'APPROVED', grantedAmount: 50 });
    store.findById.mockResolvedValue(requestItem());
    store.approve.mockResolvedValue(approved);

    await expect(
      new ApproveAdminLimitRequestHandler(
        store,
        entitlements,
        notifier,
        realtime,
      ).execute(
        new ApproveAdminLimitRequestCommand('admin-1', 'request-1', 50, client),
      ),
    ).resolves.toBe(approved);

    expect(realtime.publish).toHaveBeenCalledTimes(1);
    expect(realtime.publish).toHaveBeenCalledWith('admin', {
      type: 'admin.changed',
      payload: { kind: 'limit-requests' },
    });
    expect(store.approve.mock.calls[0][0]).toEqual({
      requestId: 'request-1',
      grantedAmount: 50,
      planId: 'plan-plus',
      actor: { userId: 'admin-1', ...client },
    });
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        receiverId: 'owner-1',
        workspaceId: 'workspace-1',
        type: 'workspace.limit_request_approved',
        message: 'Acme now has up to 50 members.',
      }),
    );
    expect(store.approve.mock.invocationCallOrder[0]).toBeLessThan(
      createNotification.mock.invocationCallOrder[0],
    );
  });

  it('refuses a granted amount that does not raise the limit', async () => {
    const store = createStore();
    store.findById.mockResolvedValue(requestItem());

    await expect(
      new ApproveAdminLimitRequestHandler(
        store,
        entitlements,
        notifier,
        realtime,
      ).execute(
        new ApproveAdminLimitRequestCommand('admin-1', 'request-1', 25),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(store.approve.mock.calls).toHaveLength(0);
    expect(createNotification).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('refuses a pending request for a limit that can no longer be requested', async () => {
    const store = createStore();
    store.findById.mockResolvedValue(
      requestItem({ featureCode: 'MAX_FILE_SIZE_MB' }),
    );

    await expect(
      new ApproveAdminLimitRequestHandler(
        store,
        entitlements,
        notifier,
        realtime,
      ).execute(
        new ApproveAdminLimitRequestCommand('admin-1', 'request-1', 3000),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(store.approve.mock.calls).toHaveLength(0);
  });

  it('maps a missing request to 404 and a reviewed or raced request to 409', async () => {
    const store = createStore();
    const handler = new ApproveAdminLimitRequestHandler(
      store,
      entitlements,
      notifier,
      realtime,
    );
    const command = new ApproveAdminLimitRequestCommand(
      'admin-1',
      'request-1',
      50,
    );

    store.findById.mockResolvedValueOnce(null);
    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    store.findById.mockResolvedValueOnce(requestItem({ status: 'REJECTED' }));
    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      ConflictException,
    );

    store.findById.mockResolvedValueOnce(requestItem());
    store.approve.mockResolvedValueOnce(null);
    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(createNotification).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('rejects with the reason and tells the requester why', async () => {
    const store = createStore();
    const rejected = requestItem({
      status: 'REJECTED',
      rejectionReason: 'Use a second workspace',
    });
    store.reject.mockResolvedValue(rejected);

    await expect(
      new RejectAdminLimitRequestHandler(store, notifier, realtime).execute(
        new RejectAdminLimitRequestCommand(
          'admin-1',
          'request-1',
          'Use a second workspace',
          client,
        ),
      ),
    ).resolves.toBe(rejected);

    expect(store.reject.mock.calls[0][0]).toEqual({
      requestId: 'request-1',
      reason: 'Use a second workspace',
      actor: { userId: 'admin-1', ...client },
    });
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'workspace.limit_request_rejected',
        message:
          'Request for 40 members in Acme was rejected. Reason: Use a second workspace',
      }),
    );
  });

  it('maps a reject that changed nothing to 404 or 409', async () => {
    const store = createStore();
    const handler = new RejectAdminLimitRequestHandler(
      store,
      notifier,
      realtime,
    );
    const command = new RejectAdminLimitRequestCommand(
      'admin-1',
      'request-1',
      'No',
    );
    store.reject.mockResolvedValue(null);

    store.findById.mockResolvedValueOnce(null);
    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    store.findById.mockResolvedValueOnce(requestItem({ status: 'APPROVED' }));
    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(createNotification).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('keeps the review when the notification fails', async () => {
    const store = createStore();
    const rejected = requestItem({ status: 'REJECTED', rejectionReason: 'No' });
    store.reject.mockResolvedValue(rejected);
    createNotification.mockRejectedValueOnce(new Error('inbox down'));

    await expect(
      new RejectAdminLimitRequestHandler(store, notifier, realtime).execute(
        new RejectAdminLimitRequestCommand('admin-1', 'request-1', 'No'),
      ),
    ).resolves.toBe(rejected);
  });

  it('revokes an approved limit, then tells the requester the limit it is back to', async () => {
    const store = createStore();
    const revoked = requestItem({
      status: 'REVOKED',
      grantedAmount: 50,
      revocationReason: 'Violates our terms of service',
    });
    store.revoke.mockResolvedValue(revoked);

    await expect(
      new RevokeAdminLimitRequestHandler(
        store,
        entitlements,
        notifier,
        realtime,
      ).execute(
        new RevokeAdminLimitRequestCommand(
          'admin-1',
          'request-1',
          'Violates our terms of service',
          client,
        ),
      ),
    ).resolves.toBe(revoked);

    expect(store.revoke.mock.calls[0][0]).toEqual({
      requestId: 'request-1',
      reason: 'Violates our terms of service',
      actor: { userId: 'admin-1', ...client },
    });
    expect(store.revoke.mock.invocationCallOrder[0]).toBeLessThan(
      createNotification.mock.invocationCallOrder[0],
    );
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        receiverId: 'owner-1',
        type: 'workspace.limit_grant_revoked',
        message:
          'Acme is back to 25 members. Reason: Violates our terms of service',
      }),
    );
  });

  it('maps a revoke that changed nothing to 404 or 409', async () => {
    const store = createStore();
    const handler = new RevokeAdminLimitRequestHandler(
      store,
      entitlements,
      notifier,
      realtime,
    );
    const command = new RevokeAdminLimitRequestCommand(
      'admin-1',
      'request-1',
      'Granted by mistake',
    );
    store.revoke.mockResolvedValue(null);

    store.findById.mockResolvedValueOnce(null);
    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    store.findById.mockResolvedValueOnce(requestItem({ status: 'REJECTED' }));
    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(createNotification).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('keeps the revocation when reading the limit or notifying fails', async () => {
    const store = createStore();
    const revoked = requestItem({
      status: 'REVOKED',
      revocationReason: 'Granted by mistake',
    });
    store.revoke.mockResolvedValue(revoked);
    entitlements.getEntitlements.mockRejectedValueOnce(new Error('db down'));
    createNotification.mockRejectedValueOnce(new Error('inbox down'));

    await expect(
      new RevokeAdminLimitRequestHandler(
        store,
        entitlements,
        notifier,
        realtime,
      ).execute(
        new RevokeAdminLimitRequestCommand(
          'admin-1',
          'request-1',
          'Granted by mistake',
        ),
      ),
    ).resolves.toBe(revoked);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Acme is back to its plan limit. Reason: Granted by mistake',
      }),
    );
  });
});
