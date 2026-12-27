export function SectionTitle({
  children,
  id,
}: {
  children: string;
  id: string;
}) {
  return (
    <h2 className="text-xl font-semibold" id={id}>
      {children}
    </h2>
  );
}
