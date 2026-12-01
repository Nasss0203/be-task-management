import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_COMMISSION_RATE_BPS } from 'src/modules/marketplace/domain/constants/marketplace-commission.constant';
import { MarketplaceCommissionRate } from 'src/modules/marketplace/domain/entities/marketplace-commission-rate.entity';
import { GetMarketplaceCommissionRateHandler } from '../queries/marketplace-commission/get-marketplace-commission-rate/get-marketplace-commission-rate.handler';
import { GetMarketplaceCommissionRateQuery } from '../queries/marketplace-commission/get-marketplace-commission-rate/get-marketplace-commission-rate.query';
import { UpdateMarketplaceCommissionRateCommand } from './marketplace-commission/update-marketplace-commission-rate/update-marketplace-commission-rate.command';
import { UpdateMarketplaceCommissionRateHandler } from './marketplace-commission/update-marketplace-commission-rate/update-marketplace-commission-rate.handler';
import { SetTemplateLikeCommand } from './template-feedback/set-template-like/set-template-like.command';
import { SetTemplateLikeHandler } from './template-feedback/set-template-like/set-template-like.handler';

describe('marketplace commission', () => {
  function setup(history: MarketplaceCommissionRate[] = []) {
    const repository = {
      create: jest.fn((rate: MarketplaceCommissionRate) => {
        history.unshift(rate);
        return Promise.resolve(rate);
      }),
      findRecent: jest.fn((limit: number) =>
        Promise.resolve(history.slice(0, limit)),
      ),
    };
    return {
      repository,
      read: () =>
        new GetMarketplaceCommissionRateHandler(repository as never).execute(
          new GetMarketplaceCommissionRateQuery(),
        ),
      update: (rateBps: number, actorId = 'admin-1') =>
        new UpdateMarketplaceCommissionRateHandler(repository as never).execute(
          new UpdateMarketplaceCommissionRateCommand(rateBps, actorId),
        ),
    };
  }

  it('uses the default until an admin sets a rate, then the latest one', async () => {
    const s = setup();
    await expect(s.read()).resolves.toEqual({
      rateBps: DEFAULT_COMMISSION_RATE_BPS,
      history: [],
    });

    await s.update(700);
    await s.update(0, 'admin-2');

    const settings = await s.read();
    expect(settings.rateBps).toBe(0);
    expect(settings.history.map((rate) => rate.rateBps)).toEqual([0, 700]);
  });

  it.each([-1, 10001, 1.5])('does not save rate %p', async (rate) => {
    const s = setup();

    await expect(s.update(rate)).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.update(500, ' ')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(s.repository.create).not.toHaveBeenCalled();
  });
});

describe('SetTemplateLikeHandler', () => {
  function setup(creator: string | null = 'creator-1') {
    const liked = new Set<string>();
    const templates = {
      findPublicById: jest
        .fn()
        .mockResolvedValue(
          creator ? { template: { getCreatedBy: () => creator } } : null,
        ),
    };
    const likes = {
      add: jest.fn((_templateId: string, userId: string) => {
        liked.add(userId);
        return Promise.resolve();
      }),
      remove: jest.fn((_templateId: string, userId: string) => {
        liked.delete(userId);
        return Promise.resolve();
      }),
    };
    const reader = {
      getSummaries: jest.fn(([id]: string[]) =>
        Promise.resolve(
          new Map(liked.size ? [[id, { likeCount: liked.size }]] : []),
        ),
      ),
    };
    const run = (value: boolean, userId = 'user-1') =>
      new SetTemplateLikeHandler(
        templates as never,
        likes as never,
        reader as never,
      ).execute(new SetTemplateLikeCommand('template-1', userId, value));
    return { templates, likes, run };
  }

  it('returns the new count after liking and removing the like', async () => {
    const s = setup();

    await expect(s.run(true)).resolves.toEqual({ liked: true, like_count: 1 });
    await expect(s.run(false)).resolves.toEqual({
      liked: false,
      like_count: 0,
    });
  });

  it('can remove a like after the template stops being public', async () => {
    const s = setup(null);

    await expect(s.run(false)).resolves.toMatchObject({ liked: false });
    expect(s.likes.remove).toHaveBeenCalledWith('template-1', 'user-1');
  });

  it('does not add a like to a hidden template or your own template', async () => {
    const hidden = setup(null);
    await expect(hidden.run(true)).rejects.toBeInstanceOf(NotFoundException);

    const own = setup('user-1');
    await expect(own.run(true)).rejects.toBeInstanceOf(ForbiddenException);

    expect(hidden.likes.add).not.toHaveBeenCalled();
    expect(own.likes.add).not.toHaveBeenCalled();
  });
});
