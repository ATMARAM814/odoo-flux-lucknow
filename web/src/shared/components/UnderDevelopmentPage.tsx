export function UnderDevelopmentPage({ moduleName }: { moduleName?: string }) {
  return (
    <div className="min-h-[60vh] bg-white text-black flex flex-col items-center justify-center rounded-lg border border-neutral-200 p-8 text-center">
      <h1 className="text-xl font-semibold text-black">Under Development</h1>
      {moduleName && <p className="mt-2 text-sm text-black">{moduleName} is currently under development.</p>}
    </div>
  );
}
