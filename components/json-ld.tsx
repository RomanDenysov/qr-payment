/**
 * Renders one schema.org object as a JSON-LD script tag. "<" is escaped so
 * that no string in the data can close the tag.
 */
export function JsonLdScript({ data }: { data: object }) {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD structured data requires script injection
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replaceAll("<", "\\u003c"),
      }}
      type="application/ld+json"
    />
  );
}
