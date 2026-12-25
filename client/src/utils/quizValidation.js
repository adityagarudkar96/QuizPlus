export const QUIZ_LIMITS = {
  MIN_TITLE_LENGTH: 1,
  MAX_TITLE_LENGTH: 120,
  MAX_DESCRIPTION_LENGTH: 500,
  MIN_QUESTION_TEXT_LENGTH: 1,
  MAX_QUESTION_TEXT_LENGTH: 500,
  OPTIONS_PER_QUESTION: 4,
  MIN_OPTION_TEXT_LENGTH: 1,
  MAX_OPTION_TEXT_LENGTH: 200,
  MIN_TIME_LIMIT_SECONDS: 5,
  MAX_TIME_LIMIT_SECONDS: 120,
  DEFAULT_TIME_LIMIT_SECONDS: 20,
};

export function createEmptyQuestion() {
  return {
    localKey: crypto.randomUUID(),
    questionText: "",
    options: ["", "", "", ""],
    correctOptionIndex: 0,
    timeLimit: QUIZ_LIMITS.DEFAULT_TIME_LIMIT_SECONDS,
  };
}

export function validateQuizForm({ title, description, questions }) {
  const trimmedTitle = title.trim();
  if (
    trimmedTitle.length < QUIZ_LIMITS.MIN_TITLE_LENGTH ||
    trimmedTitle.length > QUIZ_LIMITS.MAX_TITLE_LENGTH
  ) {
    return `Quiz title must be between ${QUIZ_LIMITS.MIN_TITLE_LENGTH} and ${QUIZ_LIMITS.MAX_TITLE_LENGTH} characters.`;
  }

  const trimmedDescription = description.trim();
  if (trimmedDescription.length > QUIZ_LIMITS.MAX_DESCRIPTION_LENGTH) {
    return `Quiz description must not exceed ${QUIZ_LIMITS.MAX_DESCRIPTION_LENGTH} characters.`;
  }

  const normalizedQuestions = [];
  for (let i = 0; i < questions.length; i += 1) {
    const question = questions[i];
    const label = `Question ${i + 1}`;
    const trimmedText = question.questionText.trim();

    if (
      trimmedText.length < QUIZ_LIMITS.MIN_QUESTION_TEXT_LENGTH ||
      trimmedText.length > QUIZ_LIMITS.MAX_QUESTION_TEXT_LENGTH
    ) {
      return `${label} text must be between ${QUIZ_LIMITS.MIN_QUESTION_TEXT_LENGTH} and ${QUIZ_LIMITS.MAX_QUESTION_TEXT_LENGTH} characters.`;
    }

    if (
      !Array.isArray(question.options) ||
      question.options.length !== QUIZ_LIMITS.OPTIONS_PER_QUESTION
    ) {
      return `${label} must have exactly ${QUIZ_LIMITS.OPTIONS_PER_QUESTION} options.`;
    }

    const seen = new Set();
    const normalizedOptions = [];
    for (let j = 0; j < question.options.length; j += 1) {
      const trimmedOption = question.options[j].trim();
      if (
        trimmedOption.length < QUIZ_LIMITS.MIN_OPTION_TEXT_LENGTH ||
        trimmedOption.length > QUIZ_LIMITS.MAX_OPTION_TEXT_LENGTH
      ) {
        return `${label}, option ${j + 1} must be between ${QUIZ_LIMITS.MIN_OPTION_TEXT_LENGTH} and ${QUIZ_LIMITS.MAX_OPTION_TEXT_LENGTH} characters.`;
      }

      const comparable = trimmedOption.toLowerCase();
      if (seen.has(comparable)) {
        return `${label} cannot contain duplicate options.`;
      }
      seen.add(comparable);
      normalizedOptions.push(trimmedOption);
    }

    const correctIndex = Number(question.correctOptionIndex);
    if (
      !Number.isInteger(correctIndex) ||
      correctIndex < 0 ||
      correctIndex >= QUIZ_LIMITS.OPTIONS_PER_QUESTION
    ) {
      return `${label} must have one valid correct option selected.`;
    }

    const parsedTimeLimit =
      question.timeLimit === "" || question.timeLimit === undefined
        ? QUIZ_LIMITS.DEFAULT_TIME_LIMIT_SECONDS
        : Number(question.timeLimit);

    if (
      !Number.isInteger(parsedTimeLimit) ||
      parsedTimeLimit < QUIZ_LIMITS.MIN_TIME_LIMIT_SECONDS ||
      parsedTimeLimit > QUIZ_LIMITS.MAX_TIME_LIMIT_SECONDS
    ) {
      return `${label} time limit must be a whole number between ${QUIZ_LIMITS.MIN_TIME_LIMIT_SECONDS} and ${QUIZ_LIMITS.MAX_TIME_LIMIT_SECONDS} seconds.`;
    }

    normalizedQuestions.push({
      questionText: trimmedText,
      options: normalizedOptions,
      correctOptionIndex: correctIndex,
      timeLimit: parsedTimeLimit,
    });
  }

  return {
    payload: {
      title: trimmedTitle,
      description: trimmedDescription,
      questions: normalizedQuestions,
    },
  };
}
