import { useParams, Link } from "react-router-dom";

export default function LearnPlaceholderPage() {
  const { courseId } = useParams();
  return (
    <div className="panel mx-auto max-w-xl text-center">
      <h1 className="text-2xl font-black">Course player coming from Member-4</h1>
      <p className="mt-3 text-sm text-slate-600">Course ID: {courseId}</p>
      <Link className="btn-secondary mt-5 inline-block" to="/learner/enrollments">Back to enrollments</Link>
    </div>
  );
}
