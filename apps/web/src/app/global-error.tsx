"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 text-zinc-100 antialiased">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-zinc-900 p-6 text-center shadow-xl">
          <h2 className="text-lg font-semibold text-rose-300">Application Error</h2>
          <p className="mt-2 text-xs text-zinc-400">
            {error.message || "An unexpected application error occurred."}
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            Try Again
          </button>
        </div>
      </body>
    </html>
  );
}
