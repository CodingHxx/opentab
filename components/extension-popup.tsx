"use client";

export function ExtensionPopup() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#050505] px-4 py-6 text-white">
      <section className="w-full max-w-[340px] border border-white/12 bg-white/[0.04] p-5 text-center backdrop-blur-sm">
        <p className="text-[11px] uppercase tracking-[0.24em] text-white/45">OpenTab</p>
        <h1 className="mt-3 text-xl font-semibold">New Tab Controls</h1>
        <p className="mt-3 text-sm leading-6 text-white/60">
          Open a new tab to use your clock layout, weather, media background, and saved sites.
        </p>
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex border border-white/15 px-4 py-2 text-sm uppercase tracking-[0.14em] text-white/80 transition hover:bg-white hover:text-black"
        >
          Open new tab view
        </a>
      </section>
    </main>
  );
}
