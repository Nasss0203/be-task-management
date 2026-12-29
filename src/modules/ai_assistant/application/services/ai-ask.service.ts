import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  Optional,
} from '@nestjs/common';
import { AI_ASSISTANT_TYPES } from '../../ai-assistant.types';
import { AiConversationScope } from '../../domain/enums/ai-conversation-scope.enum';
import { AiConversationStatus } from '../../domain/enums/ai-conversation-status.enum';
import type { AiConversationRepository } from '../../domain/repositories/ai-conversation.repository';
import { AiAskEventRecorder } from '../ask-log/ai-ask-event-recorder.service';
import { CreateConversationCommand } from '../commands/create-conversation/create-conversation.command';
import { CreateConversationHandler } from '../commands/create-conversation/create-conversation.handler';
import { PAGE_COMPOSITION_CAPABILITY } from '../constants/page-composition.constant';
import { AI_MODIFICATION_PLAN_CAPABILITY } from '../constants/ai-modification-plan.constant';
import type { AskAiRequestDto } from '../dto/request/ask-ai.request.dto';
import type { AiAskResponse } from '../dto/response/ai-ask.response';
import { AiModificationPlanPreviewResponseDto } from '../dto/response/ai-modification-plan-preview.response.dto';
import type {
  AiIntentPort,
  AiIntent,
  AiIntentRequest,
  AiIntentResult,
} from '../ports/ai-intent.port';
import type { AiGenerationResponseDto } from '../dto/response/ai-generation.response.dto';
import { AiAssistantService } from './ai-assistant.service';
import { AiConversationAccessService } from './ai-conversation-access.service';
import { AiPageInstructionPlannerService } from './ai-page-instruction-planner.service';
import { AiFollowUpService } from './ai-follow-up.service';
import {
  AiGeneralQuestionService,
  GENERAL_QUESTION_CAPABILITY,
} from './ai-general-question.service';
import {
  AiPageQuestionService,
  PAGE_QUESTION_CAPABILITY,
  type PageQuestionOutcome,
} from './ai-page-question.service';
import { asksWritingWithoutText } from './ai-writing-inline-text';
import {
  addSuggestedTodosSentence,
  asksForSuggestedTodos,
  asksToAddSuggestedTodos,
  namesThisPage,
} from './ai-page-suggestion';
import { readShortAdd } from './ai-short-add';
import { resolveWritingSource } from './ai-writing-source';
import type { PageInstructionPlanningResult } from '../resolution/page-instruction-planning.types';
import { PageReferenceResolver } from '../resolution/page-reference-resolver.service';
import { normalizeForTitleMatch } from '../resolution/page-title-sentence-matcher';
import type { PageResolutionCandidate } from '../resolution/page-resolution.types';
import type { UnsupportedModificationDetail } from './ai-modification-operation.policy';
import { foldInstruction } from './ai-instruction-evidence';
import { vocabularyPattern } from './ai-vi-vocabulary-words';

/** Chat nhiều lượt: the draft lives in another conversation than the one sent. */
function conversationSwitch(
  sent: string | null | undefined,
  used: string,
): { conversationSwitched?: true } {
  return sent && sent !== used ? { conversationSwitched: true } : {};
}

/** Kế hoạch câu tự nhiên (N4): an example in the order the AI reads, no quotes. */
function misplacedVerbMessage(term: string): string {
  const verb = foldInstruction(term);
  const example = /^(?:xoa|bo|go|delete|remove)$/u.test(verb)
    ? `${term} dòng Gọi khách ở trang Họp tuần`
    : /^(?:them|chen|bo sung|add|insert)/u.test(verb)
      ? `${term} to-do Gọi khách vào trang Họp tuần`
      : `${term} Báo cáo tháng 9 thành Báo cáo tháng 10 ở trang Họp tuần`;
  return `AI chưa hiểu cách sắp xếp câu này. Bạn thử viết việc cần làm trước, tên trang sau, ví dụ: "${example}".`;
}

/** UNCLEAR intent: what AI can do, with one example each (kế hoạch sửa lỗi người dùng giả lập). */
const UNCLEAR_MESSAGE =
  'Mình chưa hiểu bạn muốn làm gì. Bạn có thể thử: tạo trang ("Tạo trang Họp tuần gồm: chuẩn bị slide, gửi lịch"), sửa trang ("thêm to-do Gọi khách vào trang Họp tuần", "sửa A thành B ở trang Họp tuần", "tích xong Gọi khách ở trang Họp tuần"), hoặc dịch / viết lại một đoạn chữ.';

const MISSING_WRITING_TEXT_MESSAGE =
  'Bạn dán đoạn văn cần xử lý vào sau yêu cầu nhé, ví dụ: "viết lại cho lịch sự hơn: Mai anh gửi báo cáo cho em". Nếu đoạn đó nằm trong trang, hãy mở trang và bôi đen đoạn cần xử lý.';

const MISSING_ADDED_CONTENT_MESSAGE =
  'Bạn muốn thêm gì, vào trang nào? Ví dụ: thêm to-do Gọi khách vào trang Họp tuần.';

const MAX_ECHOED_PAGE_NAME = 120;

function missingPageMessage(instruction: string): string | null {
  const add = readShortAdd(instruction);
  const name = add?.exactTitleOnly ? null : add?.target;
  return name && name.length <= MAX_ECHOED_PAGE_NAME
    ? `Không tìm thấy trang "${name}" mà bạn có quyền truy cập trong workspace này. Hãy ghi đúng tên trang, ví dụ: thêm to-do Gọi khách vào trang Họp tuần.`
    : null;
}

const SUGGEST_TODOS_INTENT: Pick<AiIntentResult, 'result'> = {
  result: {
    intent: 'PAGE_QUESTION',
    writingAction: null,
    language: null,
    needsClarification: false,
    questionKind: 'SUGGEST_TODOS',
  },
};

const SUGGESTED_FOR_OTHER_PAGE_MESSAGE =
  'Các việc vừa gợi ý thuộc một trang khác. Bạn mở trang đó rồi nhắn lại, hoặc ghi rõ việc cần thêm vào trang này.';

/** OTHER intent: not something AI does yet; what it does instead. */
const OTHER_MESSAGE =
  'AI chưa làm được yêu cầu này. Hiện AI làm được: tạo trang, thêm / sửa chữ / xoá / tích to-do trong trang, thêm dòng vào bảng, và dịch / viết lại / tóm tắt một đoạn chữ. Ví dụ: "thêm to-do Gọi khách vào trang Họp tuần".';

function pageQuestionMessage(
  outcome: Exclude<PageQuestionOutcome, { status: 'ANSWERED' }>,
): string {
  switch (outcome.status) {
    case 'AMBIGUOUS_PAGE':
      if (outcome.resolutionMethod === 'FUZZY_TITLE')
        return outcome.candidates.length === 1
          ? `Ý bạn là trang "${outcome.candidates[0].title}"? Chọn trang để AI trả lời:`
          : 'Có phải một trong các trang này? Chọn trang bạn muốn hỏi:';
      if (outcome.resolutionMethod === 'TITLE_IN_SENTENCE')
        return outcome.candidates.length === 1
          ? `Ý bạn là trang "${outcome.candidates[0].title}"? Chọn trang để AI trả lời:`
          : 'Bạn muốn hỏi trang nào? Chọn một trang:';
      return 'Có nhiều trang trùng tên. Chọn trang bạn muốn hỏi:';
    case 'PAGE_NOT_FOUND':
      return outcome.name
        ? `Không tìm thấy trang hoặc bảng "${outcome.name}" mà bạn có quyền xem. Kiểm tra lại tên.`
        : 'Không tìm thấy trang mà bạn có quyền xem. Kiểm tra lại tên trang.';
    case 'PAGE_TOO_LONG':
      return 'Trang này quá dài để AI đọc hết (hơn 200 block), nên AI chưa trả lời được câu hỏi về cả trang.';
    default:
      return 'Bạn muốn hỏi trang nào? Hãy ghi tên trang, ví dụ: trang Họp tuần còn việc nào chưa xong?';
  }
}

/** Kế hoạch sửa tính năng viết (V4): the AI service's code, mapped by the runtime adapter. */
const WRITING_NOT_DONE = 'WRITING_NOT_DONE';
const DRAFT_NOT_DONE = 'DRAFT_NOT_DONE';

/** Names what was refused, so the user knows how to rephrase (kế hoạch sửa nhỏ, D3). */
function unsupportedMessage(detail?: UnsupportedModificationDetail): string {
  switch (detail?.kind) {
    case 'BLOCKED_WORD':
      if (detail.misplaced) return misplacedVerbMessage(detail.term);
      return detail.pageAction
        ? `Hiện tại AI chưa làm được "${detail.term}": AI chỉ thay đổi nội dung bên trong trang.`
        : `Hiện tại AI chưa làm được "${detail.term}". Nếu "${detail.term}" là nội dung cần thêm hoặc chữ mới, hãy đặt nó trong ngoặc kép.`;

    case 'PUNCTUATION':
      return `Hãy viết yêu cầu thành một câu lệnh, không dùng dấu "${detail.term}".`;

    case 'MIXED':
      return 'Mỗi câu chỉ một loại việc: hãy gửi riêng từng yêu cầu.';

    case 'BULK':
      return 'AI chỉ xoá từng block được nêu tên (tối đa 10 block mỗi câu), không xoá hàng loạt.';

    default:
      return 'Hiện tại AI chỉ thêm block, thêm dòng database, tích / bỏ tích to-do, sửa chữ hoặc xoá block có chữ. Mỗi câu chỉ một loại việc, hãy gửi từng yêu cầu riêng.';
  }
}

/**
 * M7 (H5): "tìm trang có nói về X" / "trang nào có nhắc tới X" without an
 * edit only asks where something is; the reply says how to add the edit.
 */
const FIND_ONLY = new RegExp(
  `^(?:${vocabularyPattern('lead')} )?(?:tim (?:(?:mot|1|cai) )?(?:trang|page)|(?:trang|page) nao) (?:nao )?(?:co noi ve|co nhac|co chua|chua|co ghi|noi ve)\\b`,
  'u',
);

function isFindOnlyRequest(instruction: string): boolean {
  const text = foldInstruction(instruction).replace(/\s+/gu, ' ').trim();
  return (
    FIND_ONLY.test(text) ||
    /^(?:please )?(?:find|which) (?:the )?page\b/u.test(text)
  );
}

/** M2: "bạn sửa hôm qua", "bạn sửa gần đây nhất có "release" trong tên". */
function activityLabel(
  intent: PageInstructionPlanningResult['intent'],
): string | null {
  if (intent?.referenceType !== 'ACTIVITY') return null;
  const { relative, days, titleHint } = intent.activity;
  const when = {
    LATEST: 'gần đây nhất',
    TODAY: 'hôm nay',
    YESTERDAY: 'hôm qua',
    N_DAYS_AGO: `${days} ngày trước`,
    LAST_WEEK: 'tuần trước',
    RECENT: 'gần đây',
  }[relative];
  return `bạn sửa ${when}${titleHint ? ` có "${titleHint}" trong tên` : ''}`;
}

/** Tells the user what went wrong finding the Page and how to phrase a retry. */
function pageResolutionMessage(
  planning: PageInstructionPlanningResult,
): string {
  const name = planning.intent?.pageReference?.trim();
  const activity = activityLabel(planning.intent);
  switch (planning.status) {
    case 'PAGE_NOT_FOUND':
      if (activity)
        return `Không thấy trang nào ${activity} mà bạn còn quyền truy cập. Hãy ghi tên trang, ví dụ: thêm checklist vào trang "Kế hoạch Q4".`;
      if (planning.intent?.referenceType === 'CONTENT')
        return `Không tìm thấy trang nào có nhắc tới "${planning.intent.topic}" mà bạn có quyền truy cập. Hãy ghi tên trang, ví dụ: thêm checklist vào trang "Kế hoạch Q4".`;
      if (planning.intent?.referenceType === 'DESCRIPTION')
        return `Không tìm thấy trang nào gần với mô tả "${planning.intent.description}" mà bạn có quyền truy cập. Hãy ghi tên trang, ví dụ: thêm checklist vào trang "Kế hoạch Q4".`;
      return name
        ? `Không tìm thấy trang "${name}" mà bạn có quyền truy cập trong workspace này. Kiểm tra lại tên trang.`
        : 'Không tìm thấy trang mà bạn có quyền truy cập trong workspace này. Kiểm tra lại tên trang.';
    case 'AMBIGUOUS_PAGE':
      // M2: always confirmed, even a single Page.
      if (planning.resolutionMethod === 'ACTIVITY' && activity) {
        return planning.candidates.length === 1
          ? `Trang ${activity} là "${planning.candidates[0].title}". Chọn trang để tiếp tục:`
          : `Các trang ${activity}. Chọn một trang:`;
      }
      // M4: no Page with the title is in the place the user named.
      if (
        planning.scopeUnmatched &&
        planning.intent.referenceType === 'TITLE'
      ) {
        const scope = planning.intent.scope;
        const place = scope?.parentTitle
          ? `"${scope.parentTitle}"`
          : `teamspace "${scope?.teamspaceName ?? ''}"`;
        return `Không có trang "${name}" nào trong ${place}. Chọn một trang:`;
      }
      // M7: Pages whose text holds the words, always picked by the user.
      if (
        planning.resolutionMethod === 'CONTENT' &&
        planning.intent.referenceType === 'CONTENT'
      ) {
        const topic = planning.intent.topic;
        return planning.candidates.length === 1
          ? `Trang có nhắc tới "${topic}" là "${planning.candidates[0].title}". Chọn trang để tiếp tục:`
          : `Các trang có nhắc tới "${topic}". Chọn một trang:`;
      }
      // M6: Pages close to a description, always picked by the user.
      if (planning.resolutionMethod === 'SEMANTIC') {
        const described =
          planning.intent.referenceType === 'DESCRIPTION'
            ? planning.intent.description
            : name;
        const typed =
          planning.intent.referenceType === 'DESCRIPTION'
            ? ''
            : 'Không có trang nào tên như vậy. ';
        return planning.candidates.length === 1
          ? `${typed}Trang gần với mô tả "${described}" là "${planning.candidates[0].title}". Chọn trang để tiếp tục:`
          : `${typed}Các trang gần với mô tả "${described}". Chọn một trang:`;
      }
      // M3: the typed name matched nothing; close titles need a choice.
      if (planning.resolutionMethod === 'FUZZY_TITLE') {
        const typed = name ? `Không có trang "${name}". ` : '';
        return planning.candidates.length === 1
          ? `${typed}Ý bạn là trang "${planning.candidates[0].title}"? Chọn trang để tiếp tục:`
          : `${typed}Có phải một trong các trang này? Chọn một trang:`;
      }
      if (planning.resolutionMethod === 'TITLE_IN_SENTENCE') {
        return planning.candidates.length === 1
          ? `Ý bạn là trang "${planning.candidates[0].title}"? Chọn trang để tiếp tục:`
          : 'Bạn muốn sửa trang nào? Chọn một trang:';
      }
      return name
        ? `Có nhiều trang tên "${name}". Chọn trang bạn muốn sửa:`
        : 'Có nhiều trang trùng tên. Chọn trang bạn muốn sửa:';
    case 'UNSUPPORTED_OPERATION':
      return unsupportedMessage(planning.detail);
    case 'NEEDS_CLARIFICATION':
      if (planning.reason === 'MISSING_SOURCE') {
        const intent = planning.intent;
        const source =
          intent?.intent === 'MODIFY_PAGE' ? (intent.basedOn ?? '') : '';
        return `Không tìm thấy nội dung nào về "${source}" mà bạn có quyền xem. Hãy ghi tên trang nguồn, ví dụ: … dựa trên trang "Bug tracker".`;
      }
      if (planning.reason === 'RULE_DRAFT_REQUIRED')
        return `Mình chưa chắc nội dung cần thêm. Bạn ghi rõ loại và nội dung, ví dụ: thêm to-do Gọi khách vào trang "${planning.pageTitle || name || 'Kế hoạch Q4'}".`;
      if (planning.reason === 'MISSING_CHECKLIST_ITEMS')
        return `Checklist gồm những mục nào? Gửi lại cả câu kèm các mục, ví dụ: thêm checklist gồm in tài liệu, đặt phòng vào trang "${planning.pageTitle || name || 'Kế hoạch Q4'}".`;
      return planning.reason === 'UNCLEAR_INTENT'
        ? 'Bạn muốn thay đổi gì trên trang? Hãy mô tả rõ nội dung cần thêm.'
        : 'Bạn muốn sửa trang nào? Ghi kèm tên trang, ví dụ: Thêm checklist vào trang Kế hoạch Q4. Nếu tên trang có dấu phẩy hoặc chữ như "thêm", "xoá" thì đặt trong ngoặc kép.';
    default:
      return 'Yêu cầu này không sửa một trang có sẵn. Hãy mô tả lại yêu cầu.';
  }
}

export type AskAiInput = Omit<AskAiRequestDto, 'requestId'> & {
  userId: string;
  requestId: string;
  shareToken?: string;
};

@Injectable()
export class AiAskService {
  constructor(
    @Inject(AI_ASSISTANT_TYPES.ports.AiIntent)
    private readonly intentRuntime: AiIntentPort,
    @Inject(AI_ASSISTANT_TYPES.services.AiConversationAccess)
    private readonly access: AiConversationAccessService,
    @Inject(AI_ASSISTANT_TYPES.repositories.AiConversationRepository)
    private readonly conversations: AiConversationRepository,
    private readonly createConversation: CreateConversationHandler,
    private readonly assistant: AiAssistantService,
    private readonly pagePlanner: AiPageInstructionPlannerService,
    private readonly askLog: AiAskEventRecorder,
    @Optional() private readonly followUps?: AiFollowUpService,
    @Optional() private readonly pageQuestions?: AiPageQuestionService,
    @Optional() private readonly pageTitles?: PageReferenceResolver,
    @Optional() private readonly generalQuestions?: AiGeneralQuestionService,
  ) {}

  /** Kế hoạch ghi log Ask (L3): every Ask is recorded once, however it ends. */
  async ask(input: AskAiInput): Promise<AiAskResponse> {
    return this.askLog.trackAsk(
      {
        userId: input.userId,
        workspaceId: input.workspaceId,
        requestId: input.requestId,
        instruction: String(input.instruction ?? ''),
        currentPageId: input.currentPageId,
        selectedPageId: input.selectedPageId,
        selectedText: input.selectedText,
        shareToken: input.shareToken,
        findOnly:
          typeof input.instruction === 'string' &&
          isFindOnlyRequest(input.instruction),
      },
      () => this.answer(input),
    );
  }

  private async pageFromReply(
    input: AskAiInput,
  ): Promise<string | AiAskResponse> {
    if (input.currentPageId || !this.pageTitles)
      throw new BadRequestException(
        'pageReply requires a request without a current Page',
      );
    const title = String(input.pageReply)
      .trim()
      .replace(/^["“'‘]+|["”'’]+$/gu, '')
      .trim();
    const found = title
      ? await this.pageTitles.resolveFromSentence({
          userId: input.userId,
          workspaceId: input.workspaceId,
          instruction: `trang ${title}`,
          shareToken: input.shareToken,
        })
      : { status: 'NOT_FOUND' as const, candidates: [] };
    const candidates: PageResolutionCandidate[] = found.candidates;
    if (input.selectedPageId) {
      const picked = candidates.find(
        (candidate) => candidate.pageId === input.selectedPageId,
      );
      if (!picked)
        throw new BadRequestException('Selected Page does not match pageReply');
      return picked.pageId;
    }
    if (found.status === 'CANDIDATES' && found.candidates.length === 1)
      return found.candidates[0].pageId;
    const intent = {
      intent: 'MODIFY_PAGE' as const,
      referenceType: 'UNRESOLVED' as const,
      pageReference: null,
      instruction: input.instruction,
      needsClarification: true,
    };
    const planning: PageInstructionPlanningResult =
      found.status === 'CANDIDATES'
        ? {
            status: 'AMBIGUOUS_PAGE',
            intent,
            candidates: found.candidates,
            resolutionMethod: 'TITLE_IN_SENTENCE',
          }
        : { status: 'NEEDS_CLARIFICATION', reason: 'UNRESOLVED_PAGE', intent };
    return {
      requestId: input.requestId,
      intent: 'MODIFY_PAGE',
      capability: AI_MODIFICATION_PLAN_CAPABILITY,
      status: planning.status,
      planning,
      assistantMessage:
        planning.status === 'AMBIGUOUS_PAGE'
          ? pageResolutionMessage(planning)
          : found.status === 'TOO_MANY'
            ? `Có quá nhiều trang khớp với "${title}". Hãy ghi rõ hơn tên trang.`
            : `Không tìm thấy trang "${title}". Hãy ghi lại đúng tên trang.`,
    } as AiAskResponse;
  }

  private async titlesIn(
    input: AskAiInput,
    instruction: string,
  ): Promise<string[]> {
    return (
      (await this.pageTitles?.titlesInSentence({
        userId: input.userId,
        workspaceId: input.workspaceId,
        instruction,
        shareToken: input.shareToken,
      })) ?? []
    );
  }

  private async fullAddSentence(input: AskAiInput): Promise<string | null> {
    const add = readShortAdd(input.instruction);
    if (!add || (add.namesKind && input.currentPageId)) return null;
    if (!add.target) return add.sentence;
    const name = normalizeForTitleMatch(add.target);
    const titles = await this.titlesIn(input, add.sentence);
    if (titles.some((title) => normalizeForTitleMatch(title) === name))
      return add.sentence;
    if (input.currentPageId || add.exactTitleOnly) return null;
    const similar = await this.pageTitles?.resolveSimilarTitles({
      userId: input.userId,
      workspaceId: input.workspaceId,
      title: add.target,
      shareToken: input.shareToken,
    });
    if (similar?.status !== 'CANDIDATES') return null;
    return /["“”]/u.test(add.target)
      ? add.sentence
      : `${add.sentence.slice(0, -add.target.length)}"${add.target}"`;
  }

  private async answer(input: AskAiInput): Promise<AiAskResponse> {
    let payload: AiIntentRequest = {
      instruction: input.instruction,
      ...(input.selectedText != null
        ? { selectedText: input.selectedText }
        : {}),
      ...(input.currentPageId != null
        ? { currentPageId: input.currentPageId }
        : {}),
    };
    if (
      typeof input.instruction !== 'string' ||
      !input.instruction.trim() ||
      input.instruction.length > 4000 ||
      (input.selectedText != null &&
        (typeof input.selectedText !== 'string' ||
          !input.selectedText.trim() ||
          input.selectedText.length > 8000)) ||
      Buffer.byteLength(JSON.stringify(payload), 'utf8') > 10000
    ) {
      throw new BadRequestException(
        'AI input exceeds text limits or the 10000-byte UTF-8 budget',
      );
    }
    await this.access.assertWorkspaceRead(input.userId, input.workspaceId);
    if (input.pageReply != null) {
      const replied = await this.pageFromReply(input);
      if (typeof replied !== 'string') return replied;
      input = {
        ...input,
        currentPageId: replied,
        selectedPageId: undefined,
        pageReply: undefined,
      };
      payload = { ...payload, currentPageId: replied };
    }
    if (input.currentPageId) {
      const page = await this.access.getReadablePage(
        input.userId,
        input.currentPageId,
        input.shareToken,
      );
      if (page.getWorkspaceId() !== input.workspaceId)
        throw new NotFoundException('Page not found');
    }
    const conversation = input.conversationId
      ? await this.conversations.findByIdAndUserId(
          input.conversationId,
          input.userId,
        )
      : null;
    if (input.conversationId) {
      if (
        !conversation ||
        conversation.getUserId() !== input.userId ||
        conversation.getWorkspaceId() !== input.workspaceId ||
        conversation.getScope() === AiConversationScope.LEGACY
      ) {
        throw new NotFoundException('AI conversation not found');
      }
      await this.access.assertCanRead(
        conversation,
        input.userId,
        input.shareToken,
      );
      if (conversation.getStatus() !== AiConversationStatus.ACTIVE)
        throw new BadRequestException('AI conversation is archived');
    }

    const followUp = await this.followUps?.resolve(
      input.instruction,
      conversation,
      input.shareToken,
    );
    if (followUp?.kind === 'ASK' || followUp?.kind === 'DISCARD') {
      if (followUp.kind === 'DISCARD')
        await this.followUps?.discard(
          input.userId,
          followUp.generationId,
          input.shareToken,
        );
      return {
        requestId: input.requestId,
        intent: 'MODIFY_PAGE',
        status: 'NEEDS_CLARIFICATION',
        reason:
          followUp.kind === 'DISCARD' ? 'DRAFT_DISCARDED' : 'FOLLOW_UP_UNCLEAR',
        assistantMessage: followUp.message,
        capability: null,
      };
    }
    const followUpPageId =
      followUp?.kind === 'SENTENCE'
        ? (followUp.pageId ?? conversation?.getPageId())
        : null;
    let typedInstruction =
      followUp?.kind === 'SENTENCE' && followUpPageId
        ? input.instruction
        : undefined;
    if (followUp?.kind === 'SENTENCE' && followUpPageId) {
      if (followUp.replaces)
        await this.followUps?.discard(
          input.userId,
          followUp.replaces,
          input.shareToken,
        );
      input = {
        ...input,
        instruction: followUp.instruction,
        currentPageId: followUpPageId,
        ...(followUp.pageId ? { selectedPageId: followUp.pageId } : {}),
      };
      payload = {
        ...payload,
        instruction: followUp.instruction,
        currentPageId: followUpPageId,
      };
    }

    const lastPageAnswer = input.shareToken
      ? null
      : ((await this.pageQuestions?.lastAnswer(conversation)) ?? null);
    let sentence: string | null = null;
    if (!followUp && !input.selectedText) {
      if (asksToAddSuggestedTodos(input.instruction)) {
        const otherPage =
          !!lastPageAnswer?.suggestedTodos.length &&
          !!input.currentPageId &&
          input.currentPageId !== lastPageAnswer.pageId;
        if (!lastPageAnswer?.suggestedTodos.length || otherPage)
          return {
            requestId: input.requestId,
            intent: 'MODIFY_PAGE',
            status: 'NEEDS_CLARIFICATION',
            reason: 'MISSING_CONTENT',
            assistantMessage: otherPage
              ? SUGGESTED_FOR_OTHER_PAGE_MESSAGE
              : MISSING_ADDED_CONTENT_MESSAGE,
            capability: null,
          };
        const page = await this.access.getReadablePage(
          input.userId,
          lastPageAnswer.pageId,
        );
        sentence = addSuggestedTodosSentence(
          lastPageAnswer.suggestedTodos,
          page.getTitle(),
        );
        input = {
          ...input,
          currentPageId: lastPageAnswer.pageId,
          selectedPageId: lastPageAnswer.pageId,
        };
        payload = { ...payload, currentPageId: lastPageAnswer.pageId };
      } else sentence = await this.fullAddSentence(input);
    }
    if (sentence) {
      typedInstruction = input.instruction;
      input = { ...input, instruction: sentence };
      payload = { ...payload, instruction: sentence };
    }
    const suggestsFor =
      !followUp &&
      !input.selectedText &&
      lastPageAnswer &&
      asksForSuggestedTodos(input.instruction)
        ? ((namesThisPage(input.instruction) ? input.currentPageId : null) ??
          lastPageAnswer.pageId)
        : null;

    const titles = await this.titlesIn(input, payload.instruction);
    if (titles.length) payload = { ...payload, pageTitles: titles };
    const history =
      (await this.generalQuestions?.recentTurns(conversation)) ?? [];
    const lastAskedPageId =
      (input.currentPageId ? null : lastPageAnswer?.pageId) ?? null;
    if (history.length) payload = { ...payload, afterAnswer: true };
    if (lastAskedPageId) payload = { ...payload, afterPageAnswer: true };
    const { result } = suggestsFor
      ? SUGGEST_TODOS_INTENT
      : await this.intentRuntime.classify(payload);
    const business = (
      status:
        | 'NEEDS_CLARIFICATION'
        | 'UNSUPPORTED_REQUEST'
        | 'UNSUPPORTED_OPERATION',
      reason: string,
      assistantMessage: string,
    ): AiAskResponse => ({
      requestId: input.requestId,
      intent: result.intent,
      status,
      reason,
      assistantMessage,
      capability: null,
    });
    if (result.intent === 'PAGE_QUESTION' && result.questionKind) {
      if (!this.pageQuestions)
        return business(
          'UNSUPPORTED_REQUEST',
          'M0_CAPABILITY_UNAVAILABLE',
          OTHER_MESSAGE,
        );
      if (
        conversation &&
        input.shareToken &&
        conversation.getScope() !== AiConversationScope.PAGE
      )
        throw new BadRequestException(
          'Page question requires a PAGE conversation',
        );
      let outcome: PageQuestionOutcome;
      try {
        outcome = await this.pageQuestions.answer({
          userId: input.userId,
          workspaceId: input.workspaceId,
          requestId: input.requestId,
          instruction: input.instruction,
          questionKind: result.questionKind,
          pageReference: result.pageReference ?? null,
          databaseReference: result.databaseReference ?? null,
          currentPageId:
            suggestsFor ??
            input.currentPageId ??
            (result.pageReference ? undefined : lastAskedPageId),
          selectedPageId: input.selectedPageId,
          conversation,
          shareToken: input.shareToken,
        });
      } catch (error) {
        if (
          error instanceof UnprocessableEntityException &&
          error.message === WRITING_NOT_DONE
        )
          return business(
            'NEEDS_CLARIFICATION',
            WRITING_NOT_DONE,
            'AI chưa trả lời chắc chắn được câu này từ nội dung trang. Hãy hỏi cụ thể hơn, ví dụ: trang Họp tuần còn việc nào chưa xong?',
          );
        throw error;
      }
      if (outcome.status === 'ANSWERED')
        return {
          requestId: input.requestId,
          intent: 'PAGE_QUESTION',
          status: 'ANSWERED',
          capability: PAGE_QUESTION_CAPABILITY,
          reason: result.questionKind,
          conversationId: outcome.conversationId,
          ...(outcome.conversationSwitched
            ? { conversationSwitched: true as const }
            : {}),
          page: { pageId: outcome.page.pageId, title: outcome.page.title },
          usedModel: outcome.usedModel,
          assistantMessage: outcome.answer,
        };
      if (outcome.status === 'AMBIGUOUS_PAGE')
        return {
          requestId: input.requestId,
          intent: 'PAGE_QUESTION',
          status: 'AMBIGUOUS_PAGE',
          capability: PAGE_QUESTION_CAPABILITY,
          candidates: outcome.candidates,
          ...(outcome.resolutionMethod
            ? { resolutionMethod: outcome.resolutionMethod }
            : {}),
          assistantMessage: pageQuestionMessage(outcome),
        };
      return business(
        'NEEDS_CLARIFICATION',
        outcome.status === 'NEEDS_PAGE' ? 'UNRESOLVED_PAGE' : outcome.status,
        pageQuestionMessage(outcome),
      );
    }
    if (result.intent === 'GENERAL_QUESTION') {
      if (!this.generalQuestions)
        return business(
          'UNSUPPORTED_REQUEST',
          'M0_CAPABILITY_UNAVAILABLE',
          OTHER_MESSAGE,
        );
      const outcome = await this.generalQuestions.answer({
        userId: input.userId,
        workspaceId: input.workspaceId,
        requestId: input.requestId,
        instruction: input.instruction,
        currentPageId: input.currentPageId,
        conversation,
        history,
      });
      return {
        requestId: input.requestId,
        intent: 'GENERAL_QUESTION',
        status: 'ANSWERED',
        capability: GENERAL_QUESTION_CAPABILITY,
        conversationId: outcome.conversationId,
        ...(outcome.conversationSwitched
          ? { conversationSwitched: true as const }
          : {}),
        usedModel: outcome.usedModel,
        assistantMessage: outcome.answer,
      };
    }
    if (
      result.intent === 'UNCLEAR' &&
      !input.selectedText &&
      asksWritingWithoutText(input.instruction)
    )
      return business(
        'NEEDS_CLARIFICATION',
        'MISSING_WRITING_SOURCE_OR_LANGUAGE',
        MISSING_WRITING_TEXT_MESSAGE,
      );
    // M1b: an edit with an unclear Page name still goes to the planner, which
    // looks for real Page names in the sentence and asks if it finds none.
    if (
      result.intent === 'UNCLEAR' ||
      (result.needsClarification && result.intent !== 'MODIFY_PAGE')
    )
      return business(
        'NEEDS_CLARIFICATION',
        'UNCLEAR_INTENT',
        (input.currentPageId || input.selectedText
          ? null
          : missingPageMessage(input.instruction)) ?? UNCLEAR_MESSAGE,
      );
    if (result.intent === 'OTHER')
      return business(
        'UNSUPPORTED_REQUEST',
        'M0_CAPABILITY_UNAVAILABLE',
        isFindOnlyRequest(input.instruction)
          ? 'AI chưa trả lời câu chỉ tìm trang. Hãy ghi thêm việc cần làm, ví dụ: tìm trang có nói về OAuth rồi thêm checklist gồm test, review.'
          : OTHER_MESSAGE,
      );
    if (result.intent === 'MODIFY_PAGE') {
      // Admission is checked by the planner: only it knows which words are
      // the Page name (M1b, hướng A). It always checks before any draft.
      const pageConversation =
        conversation?.getScope() === AiConversationScope.PAGE
          ? conversation
          : null;
      // A share-token request keeps the strict scope check (chat nhiều lượt, D4).
      if (conversation && !pageConversation && input.shareToken)
        throw new BadRequestException(
          'Page modification requires a PAGE conversation',
        );
      const draftConversation = pageConversation ?? conversation;
      let planning: PageInstructionPlanningResult;
      try {
        planning = await this.pagePlanner.generate({
          ...input,
          currentPageId: input.currentPageId ?? undefined,
          selectedPageId: input.selectedPageId ?? undefined,
          typedInstruction,
          // A GLOBAL conversation keeps the draft; a PAGE conversation of
          // another Page makes the planner open a PAGE conversation.
          conversationId: draftConversation?.getId(),
          conversationPageId: input.shareToken
            ? undefined
            : (pageConversation?.getPageId() ?? undefined),
        });
      } catch (error) {
        // Kế hoạch trang dài (E1): over 200 blocks here, or over the AI
        // service's budget, the user is told how to narrow the request.
        if (error instanceof PayloadTooLargeException)
          return business(
            'NEEDS_CLARIFICATION',
            'PAGE_TOO_LONG',
            'Trang này quá dài để AI đọc hết. Hãy nói rõ phần cần sửa, ví dụ: thêm to-do … vào phần "Tên mục".',
          );
        if (
          error instanceof UnprocessableEntityException &&
          error.message === DRAFT_NOT_DONE
        )
          return business(
            'NEEDS_CLARIFICATION',
            DRAFT_NOT_DONE,
            'AI chưa lập được bản nháp cho câu này. Hãy nói rõ thêm gì và vào đâu, ví dụ: thêm to-do Gọi khách vào phần Việc tuần sau.',
          );
        throw error;
      }
      const base = {
        requestId: input.requestId,
        intent: result.intent,
        capability: AI_MODIFICATION_PLAN_CAPABILITY,
      };
      if (
        planning.status === 'PLAN_GENERATED' ||
        planning.status === 'PLAN_NEEDS_MORE_CONTEXT'
      ) {
        return {
          ...base,
          status: planning.status,
          planning,
          generationId: planning.plan.generationId,
          conversationId: planning.plan.conversationId,
          ...conversationSwitch(
            input.conversationId,
            planning.plan.conversationId,
          ),
          preview: AiModificationPlanPreviewResponseDto.fromPlan(planning.plan),
          assistantMessage: planning.plan.summary,
        } as AiAskResponse;
      }
      return {
        ...base,
        status: planning.status,
        planning,
        assistantMessage: pageResolutionMessage(planning),
      } as AiAskResponse;
    }

    let capability: string = PAGE_COMPOSITION_CAPABILITY;
    let generationInput: Record<string, unknown> = {
      instruction: input.instruction,
      requestId: input.requestId,
    };
    if (result.intent === 'WRITING') {
      const source = resolveWritingSource(
        input.instruction,
        input.selectedText,
        result,
      );
      if (!source || !result.writingAction)
        return business(
          'NEEDS_CLARIFICATION',
          'MISSING_WRITING_SOURCE_OR_LANGUAGE',
          'Bạn vui lòng cung cấp đoạn văn và ngôn ngữ đích nếu cần dịch.',
        );
      capability = `writing.${result.writingAction.toLowerCase()}`;
      generationInput = { ...source, requestId: input.requestId };
    }
    const fitsConversation =
      !conversation ||
      (result.intent === 'CREATE_PAGE'
        ? conversation.getScope() === AiConversationScope.GLOBAL
        : conversation.getScope() !== AiConversationScope.PAGE ||
          conversation.getPageId() === input.currentPageId);
    // Chat nhiều lượt: a conversation of another kind is left untouched and a
    // new GLOBAL one is opened below. A share-token request stays strict (D4).
    if (!fitsConversation && input.shareToken) {
      throw new BadRequestException(
        'AI conversation scope does not match this request',
      );
    }
    const context =
      result.intent === 'CREATE_PAGE' && input.selectedText
        ? { selectedText: input.selectedText }
        : undefined;
    const capabilityPayload =
      result.intent === 'CREATE_PAGE'
        ? { instruction: input.instruction, ...(context ? { context } : {}) }
        : {
            action: result.writingAction,
            text: generationInput.text,
            language: generationInput.language ?? null,
          };
    if (
      (context && Buffer.byteLength(JSON.stringify(context), 'utf8') > 8000) ||
      Buffer.byteLength(JSON.stringify(capabilityPayload), 'utf8') > 10000
    ) {
      throw new BadRequestException(
        'AI capability input exceeds the UTF-8 budget',
      );
    }
    const conversationId =
      (fitsConversation ? conversation?.getId() : undefined) ??
      (
        await this.createConversation.execute(
          new CreateConversationCommand(
            input.userId,
            input.workspaceId,
            input.instruction.slice(0, 255),
            AiConversationScope.GLOBAL,
          ),
        )
      ).id;
    let generation: AiGenerationResponseDto;
    try {
      generation = await this.assistant.submit({
        userId: input.userId,
        requestId: input.requestId,
        conversationId,
        capability,
        content: input.instruction,
        input: generationInput,
        ...(context ? { context } : {}),
        metadata: { intent: result.intent satisfies AiIntent },
        shareToken: input.shareToken,
      });
    } catch (error) {
      // Kế hoạch sửa tính năng viết (V4): a result that failed the checks twice.
      if (
        error instanceof UnprocessableEntityException &&
        error.message === WRITING_NOT_DONE
      )
        return business(
          'NEEDS_CLARIFICATION',
          WRITING_NOT_DONE,
          'AI chưa làm tốt yêu cầu này với đoạn chữ của bạn. Hãy thử lại, hoặc bôi đen đoạn ngắn hơn và ghi rõ việc cần làm.',
        );
      if (
        error instanceof UnprocessableEntityException &&
        error.message === DRAFT_NOT_DONE &&
        result.intent === 'CREATE_PAGE'
      )
        return business(
          'NEEDS_CLARIFICATION',
          DRAFT_NOT_DONE,
          'AI chưa dựng được trang từ câu này. Hãy viết ngắn hơn hoặc liệt kê rõ, ví dụ: tạo trang Chi tiêu có bảng Chi tiêu với cột Khoản chi, Số tiền, Ngày.',
        );
      throw error;
    }
    return {
      requestId: input.requestId,
      intent: result.intent,
      status: 'GENERATION_CREATED',
      capability,
      conversationId,
      ...conversationSwitch(input.conversationId, conversationId),
      generationId: generation.id,
      generation,
      assistantMessage:
        typeof generation.output_data === 'object' &&
        generation.output_data !== null &&
        'text' in generation.output_data &&
        typeof generation.output_data.text === 'string'
          ? generation.output_data.text
          : 'Bản nháp đã sẵn sàng để xem trước.',
    };
  }
}
