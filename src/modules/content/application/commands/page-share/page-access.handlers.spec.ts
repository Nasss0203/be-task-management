import 'reflect-metadata';
import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { PageAccessRequestStatus } from 'src/modules/content/domain/constants/page-access-request-status.constant';
import { PageEditRequestStatus } from 'src/modules/content/domain/constants/page-edit-request-status.constant';
import { PageShareStatus } from 'src/modules/content/domain/constants/page-share-status.constant';
import { ResourceAccessLevel } from 'src/modules/content/domain/constants/resource-access-level.constant';
import { PageAccessRequest } from 'src/modules/content/domain/entities/page-access-request.entity';
import { PageEditRequest } from 'src/modules/content/domain/entities/page-edit-request.entity';
import { PageShareLink } from 'src/modules/content/domain/entities/page-share-link.entity';
import { PageShare } from 'src/modules/content/domain/entities/page-share.entity';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';
import { WorkspaceMember } from 'src/modules/workspace/domain/aggregates/workspace-member/workspace-member.aggregate';
import { WorkspaceMembershipType } from 'src/modules/workspace/domain/enums/workspace-membership-type.enum';
import { PageShareLinkTokenService } from 'src/shared/security/page-share-link-token.service';
import { ResolvePageShareLinkHandler } from '../../queries/page-share/resolve-page-share-link/resolve-page-share-link.handler';
import { ResolvePageShareLinkQuery } from '../../queries/page-share/resolve-page-share-link/resolve-page-share-link.query';
import { ApprovePageAccessRequestCommand } from '../page-access-request/approve-page-access-request/approve-page-access-request.command';
import { ApprovePageAccessRequestHandler } from '../page-access-request/approve-page-access-request/approve-page-access-request.handler';
import { RejectPageAccessRequestCommand } from '../page-access-request/reject-page-access-request/reject-page-access-request.command';
import { RejectPageAccessRequestHandler } from '../page-access-request/reject-page-access-request/reject-page-access-request.handler';
import { ApprovePageEditRequestCommand } from '../page-edit-request/approve-page-edit-request/approve-page-edit-request.command';
import { ApprovePageEditRequestHandler } from '../page-edit-request/approve-page-edit-request/approve-page-edit-request.handler';
import { CreatePageEditRequestCommand } from '../page-edit-request/create-page-edit-request/create-page-edit-request.command';
import { CreatePageEditRequestHandler } from '../page-edit-request/create-page-edit-request/create-page-edit-request.handler';
import { RejectPageEditRequestCommand } from '../page-edit-request/reject-page-edit-request/reject-page-edit-request.command';
import { RejectPageEditRequestHandler } from '../page-edit-request/reject-page-edit-request/reject-page-edit-request.handler';
import { AcceptPageShareLinkCommand } from './accept-page-share-link/accept-page-share-link.command';
import { AcceptPageShareLinkHandler } from './accept-page-share-link/accept-page-share-link.handler';
import { CreatePageShareLinkCommand } from './create-page-share-link/create-page-share-link.command';
import { CreatePageShareLinkHandler } from './create-page-share-link/create-page-share-link.handler';
import { RejectPageShareLinkCommand } from './reject-page-share-link/reject-page-share-link.command';
import { RejectPageShareLinkHandler } from './reject-page-share-link/reject-page-share-link.handler';
import { SharePageCommand } from './share-page/share-page.command';
import { SharePageHandler } from './share-page/share-page.handler';
import { UpdatePageShareCommand } from './update-page-share/update-page-share.command';
import { UpdatePageShareHandler } from './update-page-share/update-page-share.handler';

const WORKSPACE = 'workspace-1';
const PAGE = 'page-1';
const OWNER = 'owner-user';
const GUEST = 'guest-user';
const { VIEWER, COMMENTER, EDITOR, FULL_ACCESS } = ResourceAccessLevel;
const context = { transaction: true };
const originalSecret = process.env.SHARE_LINK_SECRET;

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

function shareWith(
  status: PageShareStatus,
  accessLevel: ResourceAccessLevel = VIEWER,
) {
  return PageShare.create({
    pageId: PAGE,
    userId: GUEST,
    accessLevel,
    status,
    createdBy: OWNER,
  });
}

function setup(share: PageShare | null = null) {
  const state = {
    page: { getWorkspaceId: () => WORKSPACE } as {
      getWorkspaceId(): string;
    } | null,
    member: null as WorkspaceMember | null,
    link: null as PageShareLink | null,
    linkAccessLevel: null as ResourceAccessLevel | null,
    denied: [] as string[],
  };
  const pages = { findById: jest.fn(() => Promise.resolve(state.page)) };
  const shares = {
    findById: jest.fn((id: string) =>
      Promise.resolve(share?.getId() === id ? share : null),
    ),
    findByPageAndUser: jest.fn((pageId: string, userId: string) =>
      Promise.resolve(
        share?.getPageId() === pageId && share.getUserId() === userId
          ? share
          : null,
      ),
    ),
    save: jest.fn<Promise<PageShare>, [PageShare, unknown]>((value) =>
      Promise.resolve(value),
    ),
  };
  const members = {
    findByWorkspaceAndUser: jest.fn(() => Promise.resolve(state.member)),
    save: jest.fn<Promise<WorkspaceMember>, [WorkspaceMember, unknown]>(
      (value) => Promise.resolve(value),
    ),
  };
  const links = {
    findById: jest.fn((id: string) =>
      Promise.resolve(state.link?.getId() === id ? state.link : null),
    ),
    findActiveByPageId: jest.fn(() => Promise.resolve(state.link)),
    save: jest.fn((value: PageShareLink, received: unknown) => {
      if (received === context) state.link = value;
      return Promise.resolve(value);
    }),
  };
  const uow = {
    runInTransaction: jest.fn((work: (value: unknown) => Promise<unknown>) =>
      work(context),
    ),
  };
  const authorization = {
    authorize: jest.fn((input: { permissions: string[] }) =>
      Promise.resolve(
        !input.permissions.some((permission) =>
          state.denied.includes(permission),
        ),
      ),
    ),
  };
  const generalAccess = {
    findByPageId: jest.fn(() =>
      Promise.resolve({ linkAccessLevel: state.linkAccessLevel }),
    ),
  };
  const workspaces = {
    findById: jest.fn(() => Promise.resolve<object | null>({})),
  };
  const tokens = new PageShareLinkTokenService();
  tokens.onModuleInit();

  return {
    state,
    workspaces,
    pages,
    shares,
    members,
    links,
    uow,
    authorization,
    generalAccess,
    tokens,
  };
}

type Setup = ReturnType<typeof setup>;

function addLink(
  s: Setup,
  overrides: { expiresAt?: Date | null; revokedAt?: Date | null } = {},
) {
  const token = s.tokens.generate('link-1');
  s.state.link = PageShareLink.restore({
    id: 'link-1',
    pageId: PAGE,
    tokenHash: sha256(token),
    createdBy: OWNER,
    expiresAt: null,
    revokedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
  return token;
}

function expectGuestSaved(s: Setup) {
  expect(s.members.save).toHaveBeenCalledTimes(1);
  const [guest, received] = s.members.save.mock.calls[0];
  expect(guest.getWorkspaceId()).toBe(WORKSPACE);
  expect(guest.getUserId()).toBe(GUEST);
  expect(guest.getMembershipType()).toBe(WorkspaceMembershipType.GUEST);
  expect(received).toBe(context);
}

function existingMember() {
  return WorkspaceMember.createGuest({ workspaceId: WORKSPACE, userId: GUEST });
}

beforeEach(() => {
  process.env.SHARE_LINK_SECRET = 'unit-test-only';
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(() => {
  if (originalSecret === undefined) delete process.env.SHARE_LINK_SECRET;
  else process.env.SHARE_LINK_SECRET = originalSecret;
});

const realtime = { publish: jest.fn(), evict: jest.fn() };
const expectAccessChanged = () =>
  expect(realtime.publish).toHaveBeenCalledWith(`page:${PAGE}`, {
    type: 'page.access-changed',
    payload: { pageId: PAGE },
  });

beforeEach(() => realtime.publish.mockClear());

describe('SharePageHandler', () => {
  const shareNotifier = { notifyShared: jest.fn() };

  beforeEach(() => shareNotifier.notifyShared.mockClear());

  function run(
    s: Setup,
    accessLevel: ResourceAccessLevel = VIEWER,
    target = GUEST,
  ) {
    return new SharePageHandler(
      s.pages as never,
      s.shares as never,
      s.members as never,
      s.uow as never,
      s.authorization as never,
      realtime as never,
      shareNotifier as never,
    ).execute(new SharePageCommand(OWNER, PAGE, target, accessLevel));
  }

  it('adds an outsider as a guest with an accepted share', async () => {
    const s = setup();

    const result = await run(s, EDITOR);

    expectGuestSaved(s);
    const workspaceChanged = {
      type: 'workspace.changed',
      payload: { workspaceId: WORKSPACE },
    };
    expect(realtime.publish).toHaveBeenCalledWith(
      `workspace:${WORKSPACE}`,
      workspaceChanged,
    );
    expect(realtime.publish).toHaveBeenCalledWith(
      `user:${GUEST}`,
      workspaceChanged,
    );
    expect(s.shares.save).toHaveBeenCalledTimes(1);
    const [share, received] = s.shares.save.mock.calls[0];
    expect(share.getStatus()).toBe(PageShareStatus.ACCEPTED);
    expect(received).toBe(context);
    expect(result).toMatchObject({
      id: share.getId(),
      userId: GUEST,
      accessLevel: EDITOR,
      createdBy: OWNER,
    });
    expectAccessChanged();
    expect(shareNotifier.notifyShared).toHaveBeenCalledWith({
      pageId: PAGE,
      receiverId: GUEST,
      actorId: OWNER,
      accessLevel: EDITOR,
    });
  });

  it('does not change an existing workspace membership', async () => {
    const s = setup();
    s.state.member = existingMember();

    await run(s);

    expect(s.members.save).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalledWith(
      `workspace:${WORKSPACE}`,
      expect.anything(),
    );
    expect(s.shares.save).toHaveBeenCalledTimes(1);
  });

  it.each([PageShareStatus.PENDING, PageShareStatus.REJECTED])(
    'reuses a %s share and applies the new level',
    async (status) => {
      const share = shareWith(status);
      const s = setup(share);

      await run(s, EDITOR);

      expect(share.getStatus()).toBe(PageShareStatus.ACCEPTED);
      expect(share.getAccessLevel()).toBe(EDITOR);
      expect(s.shares.save).toHaveBeenCalledWith(share, context);
    },
  );

  it('keeps an accepted share unchanged', async () => {
    const share = shareWith(PageShareStatus.ACCEPTED);
    const s = setup(share);
    s.state.member = existingMember();

    await expect(run(s, EDITOR)).rejects.toBeInstanceOf(ConflictException);

    expect(share.getAccessLevel()).toBe(VIEWER);
    expect(s.shares.save).not.toHaveBeenCalled();
    expect(s.members.save).not.toHaveBeenCalled();
    expect(shareNotifier.notifyShared).not.toHaveBeenCalled();
  });

  it('reuses an accepted share left behind after the user left the workspace', async () => {
    const share = shareWith(PageShareStatus.ACCEPTED);
    const s = setup(share);

    await run(s, EDITOR);

    expectGuestSaved(s);
    expect(share.getAccessLevel()).toBe(EDITOR);
    expect(s.shares.save).toHaveBeenCalledWith(share, context);
  });

  it('needs share management permission only for full access', async () => {
    const s = setup();
    s.state.denied = [PERMISSIONS.PAGE_SHARE_UPDATE];

    await expect(run(s, FULL_ACCESS)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(s.uow.runInTransaction).not.toHaveBeenCalled();

    await expect(run(s, EDITOR)).resolves.toMatchObject({
      accessLevel: EDITOR,
    });
  });

  it('rejects sharing with yourself, without permission or a missing page', async () => {
    const self = setup();
    await expect(run(self, VIEWER, OWNER)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const denied = setup();
    denied.state.denied = [PERMISSIONS.PAGE_SHARE_ADD];
    await expect(run(denied)).rejects.toBeInstanceOf(ForbiddenException);

    const missing = setup();
    missing.state.page = null;
    await expect(run(missing)).rejects.toBeInstanceOf(NotFoundException);

    for (const s of [self, denied, missing]) {
      expect(s.members.save).not.toHaveBeenCalled();
      expect(s.shares.save).not.toHaveBeenCalled();
    }
  });
});

describe('UpdatePageShareHandler', () => {
  function run(s: Setup, shareId: string) {
    return new UpdatePageShareHandler(
      s.shares as never,
      s.uow as never,
      s.authorization as never,
      realtime as never,
    ).execute(new UpdatePageShareCommand(OWNER, shareId, EDITOR));
  }

  it('checks permission on the page of the share and saves the new level', async () => {
    const share = shareWith(PageShareStatus.ACCEPTED);
    const s = setup(share);

    await expect(run(s, share.getId())).resolves.toMatchObject({
      id: share.getId(),
      accessLevel: EDITOR,
    });

    expect(s.authorization.authorize).toHaveBeenCalledWith({
      userId: OWNER,
      permissions: [PERMISSIONS.PAGE_SHARE_UPDATE],
      target: { type: 'page', id: PAGE },
    });
    expect(s.shares.save).toHaveBeenCalledWith(share, context);
    expectAccessChanged();
  });

  it('keeps the level when the share is missing or permission is denied', async () => {
    const share = shareWith(PageShareStatus.ACCEPTED);
    const s = setup(share);

    await expect(run(s, 'missing')).rejects.toBeInstanceOf(NotFoundException);
    s.state.denied = [PERMISSIONS.PAGE_SHARE_UPDATE];
    await expect(run(s, share.getId())).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    expect(share.getAccessLevel()).toBe(VIEWER);
    expect(s.shares.save).not.toHaveBeenCalled();
  });
});

describe('CreatePageShareLinkHandler', () => {
  function run(s: Setup, expiresAt?: Date) {
    return new CreatePageShareLinkHandler(
      s.pages as never,
      s.links as never,
      s.uow as never,
      s.authorization as never,
      s.tokens,
      realtime as never,
    ).execute(new CreatePageShareLinkCommand(OWNER, PAGE, expiresAt));
  }

  it('stores only the token hash and reuses the active link', async () => {
    const s = setup();
    const expiresAt = new Date(Date.now() + 60_000);

    const first = await run(s, expiresAt);
    const link = s.state.link!;

    expect(first.expiresAt).toEqual(expiresAt);
    expect(link.getTokenHash()).toBe(sha256(first.token));
    expect(link.getPageId()).toBe(PAGE);
    expect(link.getCreatedBy()).toBe(OWNER);
    expect(s.tokens.verify(first.token)).toEqual({ linkId: link.getId() });

    await expect(run(s)).resolves.toEqual(first);
    expect(s.links.save).toHaveBeenCalledTimes(1);
    expectAccessChanged();
  });

  it('creates a new link when the active one was signed with another secret', async () => {
    const s = setup();
    const oldToken = (await run(s)).token;
    process.env.SHARE_LINK_SECRET = 'another-unit-test-only';
    s.tokens.onModuleInit();

    const { token } = await run(s);

    expect(token).not.toBe(oldToken);
    expect(s.links.save).toHaveBeenCalledTimes(2);
    expect(s.state.link!.getTokenHash()).toBe(sha256(token));
  });

  it('creates nothing without permission or for a missing page', async () => {
    const denied = setup();
    denied.state.denied = [PERMISSIONS.PAGE_SHARE_ADD];
    await expect(run(denied)).rejects.toBeInstanceOf(ForbiddenException);
    expect(denied.uow.runInTransaction).not.toHaveBeenCalled();

    const missing = setup();
    missing.state.page = null;
    await expect(run(missing)).rejects.toBeInstanceOf(NotFoundException);
    expect(missing.links.save).not.toHaveBeenCalled();
  });
});

describe('answering a share link invitation', () => {
  const answers = {
    accept: (s: Setup, token: string) =>
      new AcceptPageShareLinkHandler(
        s.links as never,
        s.shares as never,
        s.pages as never,
        s.members as never,
        s.uow as never,
        s.generalAccess as never,
        s.tokens,
        realtime as never,
        s.workspaces as never,
      ).execute(new AcceptPageShareLinkCommand(GUEST, token)),
    reject: (s: Setup, token: string) =>
      new RejectPageShareLinkHandler(
        s.links as never,
        s.shares as never,
        s.generalAccess as never,
        s.uow as never,
        s.tokens,
        realtime as never,
      ).execute(new RejectPageShareLinkCommand(GUEST, token)),
  };
  const both = ['accept', 'reject'] as const;

  it('refuses an invitation into a deleted workspace', async () => {
    const share = shareWith(PageShareStatus.PENDING);
    const s = setup(share);
    s.workspaces.findById.mockResolvedValue(null);

    await expect(answers.accept(s, addLink(s))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(s.members.save).not.toHaveBeenCalled();
    expect(s.shares.save).not.toHaveBeenCalled();
  });

  it('accepts once and adds an outsider as a guest', async () => {
    const share = shareWith(PageShareStatus.PENDING);
    const s = setup(share);
    const token = addLink(s);

    await expect(answers.accept(s, token)).resolves.toEqual({
      pageId: PAGE,
      shareId: share.getId(),
    });

    expectGuestSaved(s);
    expect(share.getStatus()).toBe(PageShareStatus.ACCEPTED);
    expect(s.shares.save).toHaveBeenCalledWith(share, context);

    await expect(answers.accept(s, token)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(s.shares.save).toHaveBeenCalledTimes(1);
    expectAccessChanged();
  });

  it('rejects once without adding the user to the workspace', async () => {
    const share = shareWith(PageShareStatus.PENDING);
    const s = setup(share);
    const token = addLink(s);

    await expect(answers.reject(s, token)).resolves.toEqual({
      pageId: PAGE,
      shareId: share.getId(),
    });

    expect(share.getStatus()).toBe(PageShareStatus.REJECTED);
    expect(s.shares.save).toHaveBeenCalledWith(share, context);
    expect(s.members.save).not.toHaveBeenCalled();
    await expect(answers.reject(s, token)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expectAccessChanged();
  });

  it('accepts as an existing workspace member without adding a guest', async () => {
    const s = setup(shareWith(PageShareStatus.PENDING));
    s.state.member = existingMember();

    await answers.accept(s, addLink(s));

    expect(s.members.save).not.toHaveBeenCalled();
  });

  const refusals = [
    {
      name: 'the token was changed',
      error: NotFoundException,
      prepare: (s: Setup) =>
        addLink(s).replace(/^[^.]+/, Buffer.from('link-2').toString('base64')),
    },
    {
      name: 'the link no longer exists',
      error: NotFoundException,
      prepare: (s: Setup) => s.tokens.generate('missing-link'),
    },
    {
      name: 'the link was revoked',
      error: GoneException,
      prepare: (s: Setup) => addLink(s, { revokedAt: new Date() }),
    },
    {
      name: 'the link has expired',
      error: GoneException,
      prepare: (s: Setup) =>
        addLink(s, { expiresAt: new Date(Date.now() - 1) }),
    },
    {
      name: 'link access is enabled',
      error: ConflictException,
      prepare: (s: Setup) => {
        s.state.linkAccessLevel = VIEWER;
        return addLink(s);
      },
    },
  ];

  describe.each(both)('%s', (action) => {
    it.each(refusals)('is refused when $name', async ({ error, prepare }) => {
      const share = shareWith(PageShareStatus.PENDING);
      const s = setup(share);
      const token = prepare(s);

      await expect(answers[action](s, token)).rejects.toBeInstanceOf(error);

      expect(share.getStatus()).toBe(PageShareStatus.PENDING);
      expect(s.shares.save).not.toHaveBeenCalled();
      expect(s.members.save).not.toHaveBeenCalled();
    });

    it('is refused for a user without an invitation', async () => {
      const s = setup();

      await expect(answers[action](s, addLink(s))).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(s.members.save).not.toHaveBeenCalled();
    });
  });

  it('cannot accept after the page was deleted', async () => {
    const s = setup(shareWith(PageShareStatus.PENDING));
    s.state.page = null;

    await expect(answers.accept(s, addLink(s))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(s.members.save).not.toHaveBeenCalled();
  });
});

describe('ResolvePageShareLinkHandler', () => {
  function run(s: Setup, token: string) {
    return new ResolvePageShareLinkHandler(
      s.links as never,
      s.shares as never,
      s.generalAccess as never,
      s.tokens,
    ).execute(new ResolvePageShareLinkQuery(GUEST, token));
  }

  it('shows the invitation of the current user', async () => {
    const share = shareWith(PageShareStatus.PENDING, COMMENTER);
    const s = setup(share);

    await expect(run(s, addLink(s))).resolves.toEqual({
      pageId: PAGE,
      linkAccessLevel: null,
      invitation: {
        shareId: share.getId(),
        accessLevel: COMMENTER,
        status: PageShareStatus.PENDING,
      },
    });
  });

  it('returns no invitation to another user or when link access applies', async () => {
    const stranger = setup();
    await expect(run(stranger, addLink(stranger))).resolves.toEqual({
      pageId: PAGE,
      linkAccessLevel: null,
      invitation: null,
    });

    const open = setup(shareWith(PageShareStatus.PENDING));
    open.state.linkAccessLevel = VIEWER;
    await expect(run(open, addLink(open))).resolves.toEqual({
      pageId: PAGE,
      linkAccessLevel: VIEWER,
      invitation: null,
    });
    expect(open.shares.findByPageAndUser).not.toHaveBeenCalled();
  });

  it.each([
    ['a forged token', ForbiddenException, () => 'forged.token'],
    [
      'a missing link',
      NotFoundException,
      (s: Setup) => s.tokens.generate('missing-link'),
    ],
    [
      'a revoked link',
      ForbiddenException,
      (s: Setup) => addLink(s, { revokedAt: new Date() }),
    ],
    [
      'an expired link',
      ForbiddenException,
      (s: Setup) => addLink(s, { expiresAt: new Date(Date.now() - 1) }),
    ],
  ])('refuses %s', async (_name, error, prepare) => {
    const s = setup(shareWith(PageShareStatus.PENDING));

    await expect(run(s, prepare(s))).rejects.toBeInstanceOf(error);
    expect(s.shares.findByPageAndUser).not.toHaveBeenCalled();
  });
});

describe('reviewing an access request', () => {
  function setupRequest(share: PageShare | null = null) {
    const s = setup(share);
    const request = PageAccessRequest.create({ pageId: PAGE, userId: GUEST });
    const requests = {
      findById: jest.fn((id: string) =>
        Promise.resolve(id === request.getId() ? request : null),
      ),
      save: jest.fn((value: PageAccessRequest) => Promise.resolve(value)),
    };
    const order: string[] = [];
    const notifications = {
      createNotification: jest.fn(() => {
        order.push('notify requester');
        return Promise.resolve();
      }),
    };
    const notificationRepository = {
      updatePageAccessRequestNotificationStatus: jest
        .fn()
        .mockResolvedValue(undefined),
    };
    s.uow.runInTransaction.mockImplementation(async (work) => {
      const result = await work(context);
      order.push('commit');
      return result;
    });
    const approve = (id = request.getId()) =>
      new ApprovePageAccessRequestHandler(
        requests as never,
        s.shares as never,
        s.pages as never,
        s.members as never,
        notifications as never,
        notificationRepository as never,
        s.uow as never,
        s.authorization as never,
        realtime as never,
      ).execute(new ApprovePageAccessRequestCommand(OWNER, id, EDITOR));
    const reject = (id = request.getId()) =>
      new RejectPageAccessRequestHandler(
        requests as never,
        s.pages as never,
        notifications as never,
        notificationRepository as never,
        s.uow as never,
        s.authorization as never,
        realtime as never,
      ).execute(new RejectPageAccessRequestCommand(OWNER, id));
    return {
      ...s,
      request,
      requests,
      notifications,
      notificationRepository,
      order,
      actions: { approve, reject },
    };
  }

  it('approval adds a guest, shares the page, then notifies after commit', async () => {
    const s = setupRequest();

    const result = await s.actions.approve();

    expectGuestSaved(s);
    const [share, received] = s.shares.save.mock.calls[0];
    expect(share.getUserId()).toBe(GUEST);
    expect(share.getStatus()).toBe(PageShareStatus.ACCEPTED);
    expect(share.getAccessLevel()).toBe(EDITOR);
    expect(received).toBe(context);
    expect(s.request.getReviewedBy()).toBe(OWNER);
    expect(s.requests.save).toHaveBeenCalledWith(s.request, context);
    expect(
      s.notificationRepository.updatePageAccessRequestNotificationStatus,
    ).toHaveBeenCalledWith(
      {
        accessRequestId: s.request.getId(),
        status: PageAccessRequestStatus.APPROVED,
        reviewerId: OWNER,
        accessLevel: EDITOR,
      },
      context,
    );
    expect(s.notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        receiverId: GUEST,
        actorId: OWNER,
        sourceId: PAGE,
        workspaceId: WORKSPACE,
      }),
    );
    expect(s.order).toEqual(['commit', 'notify requester']);
    expect(result).toEqual({
      requestId: s.request.getId(),
      pageId: PAGE,
      userId: GUEST,
      status: PageAccessRequestStatus.APPROVED,
      accessLevel: EDITOR,
    });
    expectAccessChanged();
  });

  it.each([
    PageShareStatus.PENDING,
    PageShareStatus.REJECTED,
    PageShareStatus.ACCEPTED,
  ])('approval reuses a %s share', async (status) => {
    const share = shareWith(status);
    const s = setupRequest(share);
    s.state.member = existingMember();

    await s.actions.approve();

    expect(s.shares.save).toHaveBeenCalledWith(share, context);
    expect(share.getStatus()).toBe(PageShareStatus.ACCEPTED);
    expect(share.getAccessLevel()).toBe(EDITOR);
    expect(s.members.save).not.toHaveBeenCalled();
  });

  it('rejection gives no access and notifies after commit', async () => {
    const s = setupRequest();

    await expect(s.actions.reject()).resolves.toEqual({
      requestId: s.request.getId(),
      pageId: PAGE,
      userId: GUEST,
      status: PageAccessRequestStatus.REJECTED,
    });

    expect(s.shares.save).not.toHaveBeenCalled();
    expect(s.members.save).not.toHaveBeenCalled();
    expect(s.requests.save).toHaveBeenCalledWith(s.request, context);
    expect(
      s.notificationRepository.updatePageAccessRequestNotificationStatus,
    ).toHaveBeenCalledWith(
      {
        accessRequestId: s.request.getId(),
        status: PageAccessRequestStatus.REJECTED,
        reviewerId: OWNER,
      },
      context,
    );
    expect(s.order).toEqual(['commit', 'notify requester']);
    expectAccessChanged();
  });

  describe.each(['approve', 'reject'] as const)('%s', (action) => {
    it('keeps the saved result when the notification fails', async () => {
      const s = setupRequest();
      const logged = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      s.notifications.createNotification.mockRejectedValue(
        new Error('notification down'),
      );

      await expect(s.actions[action]()).resolves.toMatchObject({
        requestId: s.request.getId(),
      });
      expect(s.requests.save).toHaveBeenCalledTimes(1);
      expect(logged).toHaveBeenCalledTimes(1);
    });

    it('cannot review the same request twice', async () => {
      const s = setupRequest();
      await s.actions.reject();
      s.requests.save.mockClear();

      await expect(s.actions[action]()).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(s.requests.save).not.toHaveBeenCalled();
      expect(s.shares.save).not.toHaveBeenCalled();
    });

    it('writes nothing for a missing request, denied reviewer or missing page', async () => {
      const s = setupRequest();
      await expect(s.actions[action]('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );

      s.state.denied = [PERMISSIONS.PAGE_SHARE_UPDATE];
      await expect(s.actions[action]()).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      s.state.denied = [];
      s.state.page = null;
      await expect(s.actions[action]()).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(s.request.getStatus()).toBe(PageAccessRequestStatus.PENDING);
      expect(s.requests.save).not.toHaveBeenCalled();
      expect(s.shares.save).not.toHaveBeenCalled();
      expect(s.members.save).not.toHaveBeenCalled();
      expect(s.notifications.createNotification).not.toHaveBeenCalled();
    });
  });
});

describe('edit requests', () => {
  function setupEdit(
    share = shareWith(PageShareStatus.ACCEPTED),
    owner = { pageId: PAGE, userId: GUEST },
  ) {
    const s = setup(share);
    const request = PageEditRequest.create({
      pageShareId: share.getId(),
      ...owner,
    });
    const requests = {
      findById: jest.fn((id: string) =>
        Promise.resolve(id === request.getId() ? request : null),
      ),
      findPendingByPageShareId: jest
        .fn<Promise<PageEditRequest | null>, [string]>()
        .mockResolvedValue(null),
      save: jest.fn((value: PageEditRequest) => Promise.resolve(value)),
    };
    const notifier = {
      notifyReviewed: jest.fn().mockResolvedValue(undefined),
      notifyReviewers: jest.fn().mockResolvedValue(undefined),
    };
    const reader = {
      findEffectiveShare: jest.fn().mockResolvedValue({
        shareId: share.getId(),
        sharedPageId: PAGE,
        accessLevel: share.getAccessLevel(),
      }),
    };
    const approve = (id = request.getId()) =>
      new ApprovePageEditRequestHandler(
        requests as never,
        s.shares as never,
        s.authorization as never,
        s.uow as never,
        notifier as never,
        realtime as never,
      ).execute(new ApprovePageEditRequestCommand(OWNER, id));
    const reject = (id = request.getId()) =>
      new RejectPageEditRequestHandler(
        requests as never,
        s.authorization as never,
        s.uow as never,
        notifier as never,
        realtime as never,
      ).execute(new RejectPageEditRequestCommand(OWNER, id));
    const create = () =>
      new CreatePageEditRequestHandler(
        requests as never,
        reader as never,
        notifier as never,
        realtime as never,
      ).execute(new CreatePageEditRequestCommand(GUEST, 'child-page'));
    return {
      ...s,
      share,
      request,
      requests,
      notifier,
      reader,
      create,
      actions: { approve, reject },
    };
  }

  it('asks to edit the shared parent page and notifies its reviewers', async () => {
    const s = setupEdit();

    await expect(s.create()).resolves.toMatchObject({
      pageId: PAGE,
      userId: GUEST,
      status: PageEditRequestStatus.PENDING,
    });

    expect(s.reader.findEffectiveShare).toHaveBeenCalledWith(
      'child-page',
      GUEST,
    );
    const [saved] = s.requests.save.mock.calls[0];
    expect(saved.getPageShareId()).toBe(s.share.getId());
    expect(s.notifier.notifyReviewers).toHaveBeenCalledWith(saved);
    expectAccessChanged();
  });

  it('reuses a pending edit request', async () => {
    const s = setupEdit();
    s.requests.findPendingByPageShareId.mockResolvedValue(s.request);

    await expect(s.create()).resolves.toMatchObject({
      id: s.request.getId(),
    });

    expect(s.requests.save).not.toHaveBeenCalled();
    expect(s.notifier.notifyReviewers).toHaveBeenCalledWith(s.request);
  });

  it('cannot ask without a share or with edit access', async () => {
    const s = setupEdit();
    s.reader.findEffectiveShare.mockResolvedValueOnce(null);
    await expect(s.create()).rejects.toBeInstanceOf(ForbiddenException);

    const editor = setupEdit(shareWith(PageShareStatus.ACCEPTED, EDITOR));
    await expect(editor.create()).rejects.toBeInstanceOf(ConflictException);

    for (const each of [s, editor]) {
      expect(each.requests.save).not.toHaveBeenCalled();
      expect(each.notifier.notifyReviewers).not.toHaveBeenCalled();
    }
  });

  it.each([
    [VIEWER, EDITOR],
    [COMMENTER, EDITOR],
    [FULL_ACCESS, FULL_ACCESS],
  ])('approval changes %s to %s', async (before, after) => {
    const s = setupEdit(shareWith(PageShareStatus.ACCEPTED, before));

    await expect(s.actions.approve()).resolves.toMatchObject({
      status: PageEditRequestStatus.APPROVED,
    });

    expect(s.share.getAccessLevel()).toBe(after);
    expect(s.shares.save).toHaveBeenCalledWith(s.share, context);
    expect(s.requests.save).toHaveBeenCalledWith(s.request, context);
    expect(s.notifier.notifyReviewed).toHaveBeenCalledWith(s.request, OWNER);
  });

  it('rejection keeps the current level', async () => {
    const s = setupEdit();

    await expect(s.actions.reject()).resolves.toMatchObject({
      status: PageEditRequestStatus.REJECTED,
    });

    expect(s.share.getAccessLevel()).toBe(VIEWER);
    expect(s.shares.save).not.toHaveBeenCalled();
    expect(s.notifier.notifyReviewed).toHaveBeenCalledWith(s.request, OWNER);
    expectAccessChanged();
  });

  it.each([
    ['another page', { pageId: 'other-page', userId: GUEST }],
    ['another user', { pageId: PAGE, userId: 'other-user' }],
  ])('cannot approve with a share of %s', async (_name, owner) => {
    const s = setupEdit(shareWith(PageShareStatus.ACCEPTED), owner);

    await expect(s.actions.approve()).rejects.toBeInstanceOf(ConflictException);

    expect(s.share.getAccessLevel()).toBe(VIEWER);
    expect(s.shares.save).not.toHaveBeenCalled();
    expect(s.requests.save).not.toHaveBeenCalled();
  });

  it('cannot approve after the share was removed', async () => {
    const s = setupEdit();
    s.shares.findById.mockResolvedValue(null);

    await expect(s.actions.approve()).rejects.toBeInstanceOf(NotFoundException);
    expect(s.requests.save).not.toHaveBeenCalled();
  });

  it.each(['approve', 'reject'] as const)(
    '%s is refused for a missing, forbidden or reviewed request',
    async (action) => {
      const s = setupEdit();
      await expect(s.actions[action]('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );

      s.state.denied = [PERMISSIONS.PAGE_SHARE_UPDATE];
      await expect(s.actions[action]()).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      s.state.denied = [];
      s.request.reject(OWNER);
      await expect(s.actions[action]()).rejects.toBeInstanceOf(
        ConflictException,
      );

      expect(s.share.getAccessLevel()).toBe(VIEWER);
      expect(s.shares.save).not.toHaveBeenCalled();
      expect(s.requests.save).not.toHaveBeenCalled();
      expect(s.notifier.notifyReviewed).not.toHaveBeenCalled();
    },
  );
});
