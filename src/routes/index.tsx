import { createFileRoute } from "@tanstack/react-router";
import { InterviewOverlay } from "@/components/InterviewOverlay";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Interview Copilot — Real-time AI Answers" },
      {
        name: "description",
        content:
          "A transparent on-screen AI copilot that listens to interview questions and streams answers instantly.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="min-h-dvh w-full">
      <InterviewOverlay />
    </main>
  );
}
