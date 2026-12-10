export interface AiGeneralQuestionRequest {
  question: string;
  now: string;
}

export interface AiGeneralQuestionResult {
  answer: string;
  usedModel: boolean;
  provider: string;
  model: string;
}

export interface AiGeneralQuestionPort {
  answerGeneralQuestion(
    request: AiGeneralQuestionRequest,
  ): Promise<AiGeneralQuestionResult>;
}
