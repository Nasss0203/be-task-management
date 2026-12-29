import { AiConversation } from '../../../domain/aggregates/ai-conversation/ai-conversation.aggregate';
import { AiMessage } from '../../../domain/entities/ai-message.entity';
import { AiMessageRole } from '../../../domain/enums/ai-message-role.enum';
import { ListConversationMessagesHandler } from './list-conversation-messages.handler';
import { ListConversationMessagesQuery } from './list-conversation-messages.query';

const chat = AiConversation.create({
  userId: 'user-1',
  workspaceId: 'workspace-1',
});

const message = (
  role: AiMessageRole,
  content: string,
  metadata: Record<string, unknown>,
) =>
  AiMessage.create({ conversationId: chat.getId(), role, content, metadata });

const aboutPage = (pageId: string) => ({
  capability: 'PAGE_QUESTION',
  pageId,
});

function list(canReadPage: jest.Mock) {
  const handler = new ListConversationMessagesHandler(
    { findByIdAndUserId: jest.fn().mockResolvedValue(chat) } as never,
    {
      findByConversationId: jest.fn().mockResolvedValue([
        message(AiMessageRole.USER, 'hỏi trang mở', aboutPage('open')),
        message(AiMessageRole.ASSISTANT, 'việc A', aboutPage('open')),
        message(AiMessageRole.USER, 'hỏi trang khoá', aboutPage('revoked')),
        message(AiMessageRole.ASSISTANT, 'bí mật', aboutPage('revoked')),
        message(AiMessageRole.ASSISTANT, 'bí mật 2', aboutPage('revoked')),
        message(AiMessageRole.ASSISTANT, 'React', {
          capability: 'GENERAL_QUESTION',
        }),
      ]),
    } as never,
    { assertCanRead: jest.fn(), canReadPage } as never,
  );
  return handler.execute(
    new ListConversationMessagesQuery('user-1', chat.getId()),
  );
}

describe('ListConversationMessagesHandler', () => {
  it('hides answers about a Page the user can no longer read', async () => {
    const canReadPage = jest.fn((_user: string, pageId: string) =>
      Promise.resolve(pageId === 'open'),
    );
    const { items } = await list(canReadPage);
    const hidden =
      'Không còn xem được câu trả lời này: trang đã bị xoá hoặc bạn không còn quyền xem.';
    expect(items.map((item) => item.content)).toEqual([
      'hỏi trang mở',
      'việc A',
      'hỏi trang khoá',
      hidden,
      hidden,
      'React',
    ]);
    expect(canReadPage).toHaveBeenCalledTimes(2);
  });

  it('fails instead of showing the answer when the check fails', async () => {
    await expect(
      list(jest.fn().mockRejectedValue(new Error('db'))),
    ).rejects.toThrow('db');
  });
});
