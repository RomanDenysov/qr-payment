export function Background() {
  return (
    <>
      {/* Noise grain layer - paper/terminal texture */}
      <div className="bg-noise pointer-events-none fixed inset-0 z-[-1] opacity-[0.035] dark:opacity-[0.05]" />
      {/* Scanlines for CRT/old terminal effect */}
      <div className="bg-scanlines pointer-events-none fixed inset-0 z-[-1]" />
      {/* Vignette - CRT edge darkening */}
      <div className="bg-vignette pointer-events-none fixed inset-0 z-[-2]" />
    </>
  );
}
