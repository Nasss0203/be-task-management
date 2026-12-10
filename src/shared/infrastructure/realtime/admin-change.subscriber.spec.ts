import type { DataSource, EntityMetadata } from 'typeorm';

import type { AdminChangeBroadcaster } from './admin-change.broadcaster';
import { AdminChangeSubscriber } from './admin-change.subscriber';

const event = (tableName: string) =>
  ({ metadata: { tableName } as EntityMetadata }) as never;

describe('AdminChangeSubscriber', () => {
  let notify: jest.Mock;
  let subscribers: unknown[];
  let subscriber: AdminChangeSubscriber;

  beforeEach(() => {
    notify = jest.fn();
    subscribers = [];
    subscriber = new AdminChangeSubscriber(
      { subscribers } as unknown as DataSource,
      { notify } as unknown as AdminChangeBroadcaster,
    );
  });

  it('registers itself on the data source and listens to every entity', () => {
    expect(subscribers).toEqual([subscriber]);
    expect('listenTo' in subscriber).toBe(false);
  });

  it('maps an update of payment_orders to billing', () => {
    subscriber.afterUpdate(event('payment_orders'));

    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('billing');
  });

  it.each(['page_blocks', 'comments', 'page_visits', 'ai_generations'])(
    'ignores writes to %s',
    (tableName) => {
      subscriber.afterUpdate(event(tableName));
      subscriber.afterInsert(event(tableName));

      expect(notify).not.toHaveBeenCalled();
    },
  );

  it('maps an insert of users to users', () => {
    subscriber.afterInsert(event('users'));

    expect(notify).toHaveBeenCalledWith('users');
  });

  it('maps a remove of workspace_invites to workspaces', () => {
    subscriber.afterRemove(event('workspace_invites'));

    expect(notify).toHaveBeenCalledWith('workspaces');
  });

  it('maps a soft remove of pages to workspaces', () => {
    subscriber.afterSoftRemove(event('pages'));

    expect(notify).toHaveBeenCalledWith('workspaces');
  });

  it('maps a recover of template_listings to templates', () => {
    subscriber.afterRecover(event('template_listings'));

    expect(notify).toHaveBeenCalledWith('templates');
  });

  it('notifies both users and workspaces for workspace_members', () => {
    subscriber.afterInsert(event('workspace_members'));

    expect(notify.mock.calls).toEqual([['users'], ['workspaces']]);
  });

  it('ignores an event without metadata', () => {
    expect(() =>
      subscriber.afterUpdate({ metadata: undefined } as never),
    ).not.toThrow();
    expect(notify).not.toHaveBeenCalled();
  });
});
