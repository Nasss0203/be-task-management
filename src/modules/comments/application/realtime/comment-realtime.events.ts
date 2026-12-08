import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';
import type { Comment } from '../../domain/aggregates/comment/comment.aggregate';

export const COMMENT_CHANGED = 'comment.changed';

export function commentChanged(
  comment: Pick<Comment, 'getTargetType' | 'getTargetId'>,
): RealtimeEvent {
  return {
    type: COMMENT_CHANGED,
    payload: {
      targetType: comment.getTargetType(),
      targetId: comment.getTargetId(),
    },
  };
}
