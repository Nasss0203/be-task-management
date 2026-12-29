export interface AiGeneralQuestionTurn {
  question: string;
  answer: string;
}

export interface AiGeneralQuestionRequest {
  question: string;
  now: string;
  history?: AiGeneralQuestionTurn[];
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
