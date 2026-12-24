export function QuestionsPage() {
  return <p className="p-6">QuestionsPage</p>;
}
export function QuestionPage() {
  return <p className="p-6">QuestionPage</p>;
}
export function QuestionPanel({ questionId }: { questionId: string }) {
  return <p className="p-6">{questionId}</p>;
}
